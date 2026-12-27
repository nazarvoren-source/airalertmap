import time, unittest
from app import resilience

class Chaos(unittest.TestCase):
    def test_circuit_breaker_opens(self):
        breaker = resilience.CircuitBreaker("telegram:radar_msk", threshold=3, open_sec=60)
        for _ in range(3):
            self.assertTrue(breaker.allow())
            breaker.failure()
        self.assertEqual(breaker.state, "open")
        self.assertFalse(breaker.allow())

    def test_half_open_after_timeout(self):
        breaker = resilience.CircuitBreaker("x", threshold=1, open_sec=0)
        breaker.failure()
        self.assertTrue(breaker.allow())
        self.assertEqual(breaker.state, "half-open")
        breaker.success()
        self.assertEqual(breaker.state, "closed")

    def test_backoff(self):
        self.assertEqual([resilience.retry_delays(i) for i in range(3)], [1, 2, 4])
        self.assertIsNone(resilience.retry_delays(3))
        self.assertEqual(resilience.backoff_for(status=429), 60.0)
        self.assertEqual(resilience.backoff_for(retry_after=7), 7.0)

    def test_thundering_herd(self):
        throttle = resilience.SpikeThrottle(window=10, burst=5, per_second=10)
        delays = [throttle.ingest() for _ in range(8)]
        self.assertEqual(delays[:5], [0.0] * 5)
        self.assertTrue(all(d > 0 for d in delays[5:]))
        self.assertEqual(throttle.triggered, 3)

    def test_priority_order(self):
        events = [{"type": "alert", "region_priority": False, "confidence": 0.9},
                  {"type": "drone", "region_priority": True, "confidence": 0.8},
                  {"type": "missile", "region_priority": False, "confidence": 0.6}]
        ordered = sorted(events, key=resilience.priority_key)
        self.assertEqual([e["type"] for e in ordered], ["missile", "drone", "alert"])

    def test_priority_region_first_within_type(self):
        events = [{"type": "drone", "region_priority": False, "confidence": 0.95},
                  {"type": "drone", "region_priority": True, "confidence": 0.6}]
        ordered = sorted(events, key=resilience.priority_key)
        self.assertTrue(ordered[0]["region_priority"])

    def test_per_key_limiter(self):
        limiter = resilience.PerKeyLimiter(interval_sec=60)
        self.assertEqual(limiter.wait_time("telegram:radar_msk"), 0.0)  # first call is immediate
        limiter.mark("telegram:radar_msk")
        self.assertLess(limiter.wait_time("telegram:radar_msk"), 60.0)

if __name__ == "__main__": unittest.main()
