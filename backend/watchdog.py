"""Two mutually verifying watchdogs (Alpha and Beta) and a supervisor that restarts stalled tasks.

- Alpha watches ingestion liveness and reports Beta's liveness.
- Beta watches Alpha's liveness and cross-checks ingestion freshness.
- Supervisor restarts any task that exited or stopped heartbeating, and records the anomaly.
Every heartbeat is sent to the Next.js API (/api/v1/watchdog/heartbeat), so the UI shows a mutual-check state.
Limit: this is in-process self-healing. Full process crashes are handled by the Docker restart policy.
"""
import asyncio
import time
from datetime import datetime, timezone

STALE = 60.0
INGEST_STALL = 120.0


def iso(ts=None):
    return datetime.fromtimestamp(ts or time.time(), timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class Supervisor:
    def __init__(self, factories):
        self.factories = factories
        self.tasks = {}
        self.beats = {}
        self.restarts = {name: 0 for name in factories}
        self.anomalies = []

    def beat(self, name):
        self.beats[name] = time.time()

    def age(self, name):
        return time.time() - self.beats.get(name, 0.0)

    def spawn(self, name):
        self.beat(name)
        self.tasks[name] = asyncio.create_task(self.factories[name](self))

    def start(self):
        for name in self.factories:
            self.spawn(name)

    async def run(self):
        while True:
            await asyncio.sleep(5)
            for name, task in list(self.tasks.items()):
                if task.done() or self.age(name) > STALE:
                    reason = "exited" if task.done() else "stalled"
                    self.anomalies = (self.anomalies + [{"at": iso(), "task": name, "reason": reason}])[-20:]
                    if not task.done():
                        task.cancel()
                    self.restarts[name] += 1
                    self.spawn(name)


async def ingest_loop(sup, state, poll_all):
    while True:
        sup.beat("ingest")
        task = asyncio.create_task(poll_all())
        while not task.done():
            sup.beat("ingest")
            await asyncio.sleep(5)
        try:
            task.result()
        except Exception:
            pass
        state["last_ingest"] = time.time()
        await asyncio.sleep(15)


async def alpha_loop(sup, state, report):
    while True:
        sup.beat("alpha")
        flags = []
        if not state["demo"] and time.time() - state.get("last_ingest", 0) > INGEST_STALL:
            flags.append("ingest_stalled")
        peer_ok = sup.age("beta") < STALE
        if not peer_ok:
            flags.append("peer_beta_silent")
        await report("alpha", {"status": "ok" if not flags else "degraded", "peer_ok": peer_ok, "anomalies": sup.anomalies[-5:], "restarts": sup.restarts})
        await asyncio.sleep(15)


async def beta_loop(sup, state, report):
    while True:
        sup.beat("beta")
        flags = []
        if not state["demo"] and time.time() - state.get("last_ingest", 0) > INGEST_STALL:
            flags.append("ingest_stalled_cross_check")
        peer_ok = sup.age("alpha") < STALE
        if not peer_ok:
            flags.append("peer_alpha_silent")
        await report("beta", {"status": "ok" if not flags else "degraded", "peer_ok": peer_ok, "anomalies": sup.anomalies[-5:], "restarts": sup.restarts})
        await asyncio.sleep(15)
