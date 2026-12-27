import unittest
from app.tracking import tracker

T = "2026-01-01T10:00:00Z"

class Tracker(unittest.TestCase):
    def test_append(self):
        track, added = tracker.merge_points([], 50.0, 36.0, T, 0.8)
        self.assertTrue(added)
        self.assertEqual(track[0]["lat"], 50.0)

    def test_duplicate_merged(self):
        track, _ = tracker.merge_points([{"lat": 50.0, "lon": 36.0, "observed_at": T, "confidence": 0.5}], 50.01, 36.01, T, 0.9)
        self.assertEqual(len(track), 1)
        self.assertEqual(track[0]["confidence"], 0.9)

    def test_far_point_kept(self):
        track, added = tracker.merge_points([{"lat": 50.0, "lon": 36.0, "observed_at": T, "confidence": 0.5}], 51.0, 37.0, T, 0.9)
        self.assertTrue(added)
        self.assertEqual(len(track), 2)

    def test_eta_steps(self):
        track = [{"lat": 50.0 + i * 0.2, "lon": 36.0, "observed_at": T, "confidence": 0.8} for i in range(4)]
        etas = [p["eta_min"] for p in tracker.with_eta(track)]
        self.assertEqual(etas[-3:], [45, 30, 15])  # newest point -> +15 min

    def test_distance(self):
        track = [{"lat": 50.0, "lon": 36.0}, {"lat": 50.5, "lon": 36.0}]
        self.assertGreater(tracker.distance_km(track), 50)

    def test_stitch(self):
        a = [{"lat": 50.0, "lon": 36.0, "observed_at": "2026-01-01T10:00:00Z"}]
        b = [{"lat": 50.5, "lon": 36.5, "observed_at": "2026-01-01T10:05:00Z"}]
        self.assertEqual(len(tracker.stitch(a, b)), 2)

    def test_single_point_approximate(self):
        self.assertTrue(tracker.is_single_point([{"lat": 50.0, "lon": 36.0}]))
        self.assertFalse(tracker.is_single_point([{"lat": 50.0, "lon": 36.0}, {"lat": 50.5, "lon": 36.5}]))

    def test_speed(self):
        track = [{"lat": 50.0, "lon": 36.0, "observed_at": "2026-01-01T10:00:00Z"},
                 {"lat": 50.5, "lon": 36.0, "observed_at": "2026-01-01T10:30:00Z"}]
        self.assertGreater(tracker.speed_kmh(track), 50)

if __name__ == "__main__": unittest.main()
