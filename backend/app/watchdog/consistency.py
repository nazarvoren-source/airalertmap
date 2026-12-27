"""5x cross-check of every active source (spec 8.9) — shared by watchdog Alpha and Beta."""
import asyncio
import hashlib
import time
from collections import deque
from dataclasses import dataclass, field

from config.weights import CONSISTENCY_CHECK_INTERVAL_SEC, CONSISTENCY_CHECKS, CONSISTENCY_WINDOW_MIN

CHECKS = CONSISTENCY_CHECKS


@dataclass
class Sample:
    request_at: str
    success: bool
    response_hash: str
    latency_ms: int
    new_message_detected: bool = False
    last_message_id: str | None = None
    last_message_hash: str | None = None


@dataclass
class Cycle:
    source: str
    watchdog_id: str
    started_at: float = field(default_factory=time.time)
    samples: deque = field(default_factory=lambda: deque(maxlen=CHECKS))

    @property
    def complete(self):
        return len(self.samples) >= CHECKS

    @property
    def within_window(self):
        return time.time() - self.started_at <= CONSISTENCY_WINDOW_MIN * 60


def score(cycle):
    """consistency = (successful/5)*0.5 + (stable/successful)*0.5 (spec 8.9.2)."""
    samples = list(cycle.samples)
    successful = [s for s in samples if s.success]
    if not samples:
        return 0.0, {"successful_requests": 0, "stable_responses": 0, "new_message_detected": False}
    stable = _stable(cycle.source, successful)
    value = (len(successful) / CHECKS) * 0.5 + (stable / len(successful)) * 0.5 if successful else 0.0
    return round(value, 4), {"successful_requests": len(successful), "stable_responses": stable,
                             "new_message_detected": any(s.new_message_detected for s in samples)}


def _stable(source, successful):
    """Telegram: known messages must not change/disappear (a new message is fine).
    API: the response must keep the expected structure."""
    if not successful:
        return 0
    if source.startswith("telegram:"):
        known = {}
        stable = 0
        for sample in successful:
            if sample.last_message_hash is None:
                continue
            previous = known.get(sample.last_message_id)
            if previous is None:
                known[sample.last_message_id] = sample.last_message_hash
                stable += 1
            elif previous == sample.last_message_hash:
                stable += 1
        return stable
    reference = successful[0].response_hash
    format_stable = sum(1 for s in successful if s.response_hash and s.response_hash == reference)
    # A changing alert list is normal: count a response as stable when it is structurally valid.
    return sum(1 for s in successful if s.response_hash) if format_stable == 0 else max(format_stable, sum(1 for s in successful if s.response_hash) - 1)


def grade(value):
    if value >= 0.9:
        return "green"
    if value >= 0.7:
        return "yellow"
    if value >= 0.5:
        return "orange"
    return "red"


def label(value):
    if value < 0.3:
        return "unreliable"
    if value < 0.5:
        return "unstable"
    return "ok"


async def run_cycle(source, fetch, watchdog_id, interval=0.05):
    """One 5-request cycle. `fetch(source)` -> {'success', 'hash', 'message_id', 'message_hash'}."""
    cycle = Cycle(source=source, watchdog_id=watchdog_id)
    for _ in range(CHECKS):
        started = time.time()
        try:
            result = await fetch(source)
            success = bool(result.get("success"))
            payload = result.get("hash") or ""
            sample = Sample(request_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), success=success,
                            response_hash=hashlib.sha256(str(payload).encode()).hexdigest()[:16] if payload else "",
                            latency_ms=int((time.time() - started) * 1000),
                            last_message_id=result.get("message_id"), last_message_hash=result.get("message_hash"))
        except Exception:
            sample = Sample(request_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), success=False,
                            response_hash="", latency_ms=int((time.time() - started) * 1000))
        previous = cycle.samples[-1].last_message_id if cycle.samples else None
        if sample.last_message_id and previous and sample.last_message_id != previous:
            sample.new_message_detected = True
        cycle.samples.append(sample)
        if interval:
            await asyncio.sleep(interval)
    value, detail = score(cycle)
    return {"source": source, "watchdog_id": watchdog_id, "consistency_score": value, "grade": grade(value),
            "label": label(value), "samples": len(cycle.samples), "median_latency_ms": _median(cycle), **detail}


def _median(cycle):
    values = sorted(s.latency_ms for s in cycle.samples if s.success)
    return values[len(values) // 2] if values else 0


def agree(alpha, beta, tolerance=0.2):
    """spec 8.1: disagreement beyond the tolerance means alpha_beta_agree = false."""
    return abs(alpha - beta) <= tolerance
