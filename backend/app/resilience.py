"""Resilience primitives (spec 6, 3.6): circuit breaker, retry backoff, rate limiter, throttle."""
import asyncio
import collections
import time

OPEN_SEC = 60
FAILURE_THRESHOLD = 3
RETRY_DELAYS = (1, 2, 4)


class CircuitBreaker:
    def __init__(self, name, threshold=FAILURE_THRESHOLD, open_sec=OPEN_SEC):
        self.name = name
        self.threshold = threshold
        self.open_sec = open_sec
        self.failures = 0
        self.opened_at = 0.0
        self.state = "closed"

    def allow(self):
        if self.state == "open":
            if time.time() - self.opened_at >= self.open_sec:
                self.state = "half-open"
                return True
            return False
        return True

    def success(self):
        self.failures = 0
        self.state = "closed"

    def failure(self):
        self.failures += 1
        if self.failures >= self.threshold:
            self.state = "open"
            self.opened_at = time.time()

    def describe(self):
        return {"name": self.name, "state": self.state, "failures": self.failures}


class RateLimiter:
    """Global outbound limit (<= RATE_LIMIT_PER_SEC) and per-key limits."""

    def __init__(self, per_second=10):
        self.per_second = per_second
        self.calls = collections.deque()

    async def acquire(self):
        while True:
            now = time.time()
            while self.calls and now - self.calls[0] >= 1.0:
                self.calls.popleft()
            if len(self.calls) < self.per_second:
                self.calls.append(now)
                return
            await asyncio.sleep(0.05)


class PerKeyLimiter:
    """Telegram: 1 request/minute per channel; Nominatim: 1/second."""

    def __init__(self, interval_sec=60.0):
        self.interval = interval_sec
        self.last = {}

    def wait_time(self, key):
        previous = self.last.get(key, 0.0)
        return max(0.0, self.interval - (time.time() - previous))

    def mark(self, key):
        self.last[key] = time.time()


class SpikeThrottle:
    """Thundering herd: > 50 events in 10 s from one source -> <= 10/s."""

    def __init__(self, window=10.0, burst=50, per_second=10):
        self.window = window
        self.burst = burst
        self.per_second = per_second
        self.hits = collections.deque()
        self.triggered = 0

    def ingest(self):
        now = time.time()
        while self.hits and now - self.hits[0] > self.window:
            self.hits.popleft()
        self.hits.append(now)
        if len(self.hits) > self.burst:
            self.triggered += 1
            return 1.0 / self.per_second
        return 0.0


def retry_delays(attempt):
    """1s -> 2s -> 4s, max 3 retries; respects 429 / FloodWait when provided."""
    if attempt >= len(RETRY_DELAYS):
        return None
    return RETRY_DELAYS[attempt]


def backoff_for(status=None, retry_after=None, attempt=0):
    if retry_after:
        return float(retry_after)
    if status == 429:
        return 60.0
    delay = retry_delays(attempt)
    return delay if delay is not None else None


def priority_key(event):
    """Escalations first, then missile -> drone -> alert, priority regions ahead of the rest."""
    order = {"missile": 0, "drone_destroyed": 1, "drone": 2, "alert": 3, "all_clear": 4, "unknown": 5}
    return (0 if event.get("severity") == "high" else 1, order.get(event.get("type"), 6),
            0 if event.get("region_priority") else 1, -event.get("confidence", 0))
