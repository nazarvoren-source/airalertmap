"""Watchdog Alpha (spec 8): liveness of ingestion, source freshness, DB, latency, WS, resources,
anomaly detection and the 5x consistency cross-check. Publishes results into the shared store and
reports a heartbeat to the Next.js API so both bots can verify each other."""
import asyncio
import os
import resource
import time

import httpx

from app.alerts import operator_bot
from app.watchdog import consistency
from app.watchdog.shared import store
from config.weights import CONSISTENCY_CHECK_INTERVAL_SEC, LATENCY_ALERT_MS, RSS_LOG_MB, RSS_RESTART_MB, WATCHDOG_INTERVAL_SEC

API = os.getenv("NEXT_API_URL", "http://localhost:3000").rstrip("/")
WORKER_KEY = os.getenv("WORKER_KEY", "")
ID = "alpha"


def rss_mb():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0


async def report(payload):
    headers = {"X-Client-Version": "1.0.0"}
    if WORKER_KEY:
        headers["X-Worker-Key"] = WORKER_KEY
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            await client.post(f"{API}/api/v1/watchdog/heartbeat", headers=headers, json={"name": ID, **payload})
    except httpx.HTTPError:
        pass


def verdict(sources_down, sources_degraded, latency_median, integrity_ok, agree):
    if sources_down >= 3 or not integrity_ok:
        return "red"
    if sources_down or sources_degraded >= 2 or latency_median > LATENCY_ALERT_MS or not agree:
        return "yellow"
    return "green"


async def run_once(state, fetch=None):
    started = time.time()
    sources = state.get("sources", {})
    down = sum(1 for s in sources.values() if s.get("status") == "offline")
    degraded = sum(1 for s in sources.values() if s.get("status") == "degraded")
    latencies = sorted(s.get("latency_ms", 0) for s in sources.values() if s.get("latency_ms"))
    latency_median = latencies[len(latencies) // 2] if latencies else 0
    integrity = state.get("integrity_ok", True)
    memory = rss_mb()
    peer = store.alive("beta")
    peer_report = store.latest("beta")
    base = verdict(down, degraded, latency_median, integrity, True)
    # Bootstrap: the peer has never reported yet, so there is nothing to disagree with.
    agree = True if (peer_report is None and not peer) else bool(peer and (peer_report is None or peer_report.get("verdict") == base))
    result = verdict(down, degraded, latency_median, integrity, agree)
    flags = []
    if not peer:
        flags.append("peer_beta_silent")
    if down >= 3:
        flags.append("full_degradation")
    if memory > RSS_LOG_MB:
        flags.append("rss_high")
    if latency_median > LATENCY_ALERT_MS:
        flags.append("latency_high")
    if not state.get("demo") and time.time() - state.get("last_ingest", 0) > 120:
        flags.append("ingest_stalled")
    check = {"check": "run", "verdict": result, "sources_down": down, "sources_degraded": degraded,
             "latency_median_ms": latency_median, "integrity_ok": integrity, "rss_mb": round(memory, 1),
             "peer_alive": peer, "alpha_beta_agree": agree, "flags": flags,
             "duration_ms": int((time.time() - started) * 1000)}
    store.publish(ID, check)
    store.log(ID, "info", "watchdog_run", status=result, duration_ms=check["duration_ms"], fixes_applied=0)
    await report({"status": "ok" if result != "red" else "degraded", "peer_ok": peer,
                  "anomalies": [{"at": store.now(), "task": f, "reason": result} for f in flags],
                  "restarts": state.get("restarts", {}), "verdict": result, "consistency": state.get("consistency", {})})
    if memory > RSS_RESTART_MB:
        store.record_action(ID, "graceful_restart", "worker")
    if down >= 3:
        await operator_bot.send("full_degradation", f"AirGuard Alpha: {down} источников недоступно, вердикт {result}")
    if not agree:
        await operator_bot.send("watchdog_disagree", "AirGuard: Alpha и Beta не согласованы (alpha_beta_agree=false)")
    if not peer:
        await operator_bot.send("watchdog_silent", "AirGuard Alpha: Beta не публиковал результат более 90 секунд")
    return check


async def consistency_round(state, fetch, sources=None):
    """5x cross-check of the active sources; results are stored per watchdog."""
    results = {}
    for source in (sources or list(state.get("sources", {}).keys()))[:8]:
        outcome = await consistency.run_cycle(source, fetch, ID, interval=CONSISTENCY_CHECK_INTERVAL_SEC if state.get("live") else 0)
        results[source] = outcome["consistency_score"]
        state.setdefault("consistency", {})[source] = outcome
        if outcome["consistency_score"] < 0.3:
            await operator_bot.send("consistency_low", f"AirGuard Alpha: источник {source} ненадёжен "
                                                       f"(consistency {outcome['consistency_score']:.2f})")
    return results


async def loop(state, fetch=None):
    while True:
        store.beat(ID)
        try:
            await run_once(state, fetch)
        except Exception as error:  # never let the watchdog die silently
            store.log(ID, "error", "watchdog_failed", error=str(error)[:200])
        await asyncio.sleep(WATCHDOG_INTERVAL_SEC)
