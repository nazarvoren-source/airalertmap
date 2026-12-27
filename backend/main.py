"""AirGuard worker (RU scope): ingestion, Alpha/Beta mutual watchdogs, WebSocket and API proxy.
PostgreSQL is owned by Next.js/Drizzle; this worker talks only to the Next.js API."""
import asyncio
import hashlib
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import httpx
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from config.weights import WEIGHTS, SCOPE
from sources import fetch_messages, utc_iso
from watchdog import STALE, Supervisor, alpha_loop, beta_loop, ingest_loop

API = os.getenv("NEXT_API_URL", "http://localhost:3000").rstrip("/")
WORKER_KEY = os.getenv("WORKER_KEY", "")
DEMO = os.getenv("DEMO_MODE", "true") == "true"
state = {"demo": DEMO, "scope": SCOPE, "sources": {}, "events": [], "last_ingest": time.time(), "retry_at": {}, "seen": set(), "sup": None}
clients: set[WebSocket] = set()


class ClientMetrics(BaseModel):
    display_latency_ms: int = Field(ge=0, le=600000)


def headers():
    h = {"X-Client-Version": "1.0.0"}
    if WORKER_KEY:
        h["X-Worker-Key"] = WORKER_KEY
    return h


async def post(path, payload):
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            return await client.post(API + path, headers=headers(), json=payload)
    except Exception:
        return None


async def report_heartbeat(name, payload):
    await post("/api/v1/watchdog/heartbeat", {"name": name, **payload})


async def report_source(source, error, latency):
    kind, name = source.split(":", 1)
    st = state["sources"].get(source, {})
    payload = {
        "source": source, "name": name, "type": "aggregator" if kind == "aggregator" else "telegram",
        "weight_base": WEIGHTS[source], "quality_score": st.get("quality_score", 1.0), "status": st.get("status", "offline"),
        "last_success_at": st.get("last_success_at"), "latency_ms": latency, "latency_median_ms": latency, "latency_p95_ms": latency,
        "error": error, "failures": st.get("failures", 0), "circuit_open": st.get("failures", 0) >= 3, "retry_at": st.get("retry_at"),
    }
    await post("/api/v1/health/sources", payload)


async def ingest(source, text, message_id, published_at, url):
    key = f"{source}:{message_id}"
    if key in state["seen"]:
        return
    state["seen"].add(key)
    if len(state["seen"]) > 20000:
        state["seen"].clear()
    response = await post("/api/v1/ingest", {
        "source": source, "text": text, "message_id": message_id, "published_at": published_at,
        "received_at": utc_iso(), "latency_ms": 0, "source_url": url,
    })
    if response is not None and response.is_success:
        event = response.json().get("event")
        if event:
            state["events"] = (state["events"] + [event])[-500:]
            for ws in list(clients):
                try:
                    await ws.send_json({"type": "event", "event": event})
                except Exception:
                    clients.discard(ws)


def epoch(iso):
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()
    except (ValueError, AttributeError):
        return time.time()


async def poll(source):
    if state["retry_at"].get(source, 0) > time.time():
        return
    started = time.time()
    st = state["sources"].setdefault(source, {})
    try:
        messages = await fetch_messages(source)
        for m in messages:
            if time.time() - epoch(m["published_at"]) > 3600:
                continue
            await ingest(source, m["text"], m["message_id"], m["published_at"], m["url"])
        st.update({"status": "online", "last_success_at": utc_iso(), "failures": 0, "quality_score": 1.0, "retry_at": None})
        state["retry_at"][source] = 0
        await report_source(source, None, int((time.time() - started) * 1000))
    except Exception as error:
        failures = st.get("failures", 0) + 1
        backoff = min(300, 10 * 2 ** min(failures, 5))
        st.update({
            "status": "offline" if failures >= 3 else "degraded", "failures": failures,
            "quality_score": max(0.1, 1 - failures * 0.1),
            "retry_at": utc_iso(time.time() + backoff) if failures >= 3 else None,
        })
        state["retry_at"][source] = time.time() + backoff if failures >= 3 else 0
        await report_source(source, str(error)[:300], 0)


async def poll_all():
    if SCOPE != "ru" or DEMO:
        return
    await asyncio.gather(*(poll(s) for s in WEIGHTS), return_exceptions=True)


@asynccontextmanager
async def lifespan(app):
    sup = Supervisor({
        "ingest": lambda s: ingest_loop(s, state, poll_all),
        "alpha": lambda s: alpha_loop(s, state, report_heartbeat),
        "beta": lambda s: beta_loop(s, state, report_heartbeat),
    })
    state["sup"] = sup
    sup.start()
    runner = asyncio.create_task(sup.run())
    try:
        yield
    finally:
        runner.cancel()
        for task in sup.tasks.values():
            task.cancel()


app = FastAPI(title="AirGuard RU worker", version="2.0.0", lifespan=lifespan)


@app.middleware("http")
async def base_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Api-Version"] = "1"
    return response


def node(name):
    sup = state["sup"]
    if sup is None:
        return "stale"
    return "ok" if sup.age(name) < STALE else "stale"


@app.get("/api/health")
async def health():
    alpha, beta = node("alpha"), node("beta")
    sup = state["sup"]
    ok = alpha == "ok" and beta == "ok"
    return {
        "status": "ok" if ok else "degraded", "ui_level": "green" if ok else "yellow", "version": "2.0.0",
        "last_success_at": max((s.get("last_success_at") or "" for s in state["sources"].values()), default=None) or None,
        "watchdog": {"alpha": alpha, "beta": beta, "restarts": sup.restarts if sup else {}},
    }


@app.get("/api/v1/events")
@app.get("/api/v1/events/active")
@app.get("/api/v1/events/confirmed")
@app.get("/api/v1/events/destroyed")
@app.get("/api/v1/events/{event_id}")
@app.get("/api/v1/stats")
@app.get("/api/v1/health/sources")
@app.get("/api/v1/features")
@app.get("/api/v1/watchdog")
@app.get("/api/v1/regions")
@app.get("/api/v1/regions/priority")
@app.get("/api/v1/regions/{region_id}/sources")
async def proxy(request: Request):
    path = request.url.path + ("?" + request.url.query if request.url.query else "")
    forwarded = dict(headers())
    # Forward the user's trust selection so the Next.js API can recompute confidence server-side (spec 4.3.3).
    for name in ("X-User-Trusted-Sources", "X-Show-Hidden-By-Trust"):
        if request.headers.get(name):
            forwarded[name] = request.headers[name]
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(API + path, headers=forwarded)
        return JSONResponse(response.json(), status_code=response.status_code)


@app.get("/api/metrics")
async def metrics():
    lines = ["# HELP airguard_source_online Source online (1) or not (0)", "# TYPE airguard_source_online gauge"]
    lines += [f'airguard_source_online{{source="{s}"}} {int(v.get("status") == "online")}' for s, v in state["sources"].items()]
    sup = state["sup"]
    if sup:
        for name, count in sup.restarts.items():
            lines.append(f'airguard_watchdog_restarts_total{{task="{name}"}} {count}')
    for name in ("alpha", "beta"):
        lines.append(f'airguard_watchdog_ok{{name="{name}"}} {int(node(name) == "ok")}')
    return Response("\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")


@app.post("/api/v1/client-metrics")
async def client_metrics(payload: ClientMetrics):
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(API + "/api/v1/client-metrics", headers=headers(), json=payload.model_dump())
        return JSONResponse(response.json(), status_code=response.status_code)


@app.websocket("/ws")
async def websocket(ws: WebSocket, since: str = ""):
    await ws.accept()
    clients.add(ws)
    try:
        history = state["events"]
        index = next((i for i, event in enumerate(history) if event["id"] == since), -1)
        for event in history[index + 1:]:
            await ws.send_json({"type": "event", "event": event})
        while True:
            await asyncio.sleep(10)
            await ws.send_json({"type": "heartbeat", "timestamp": utc_iso()})
    except WebSocketDisconnect:
        pass
    finally:
        clients.discard(ws)
