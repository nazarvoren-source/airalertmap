import unittest
from app.tracking import origin

class Origin(unittest.TestCase):
    def test_text(self):
        r = origin.detect("БПЛА со стороны Курской области летит на Белгород")
        self.assertEqual(r["origin_source"], "text")
        self.assertIn("Курск", r["origin_label"])

    def test_track_first_point(self):
        r = origin.detect("дрон", [{"lat": 50.1, "lon": 36.1, "observed_at": "2026-01-01T10:00:00Z"}], 50.5, 36.5)
        self.assertEqual(r["origin_source"], "track")
        self.assertEqual(r["origin_lat"], 50.1)

    def test_border_along_heading(self):
        track = [{"lat": 50.0, "lon": 34.0, "observed_at": "2026-01-01T10:00:00Z"}, {"lat": 50.5, "lon": 35.5, "observed_at": "2026-01-01T10:10:00Z"}]
        r = origin.detect("движется на северо-восток", track, 50.5, 35.5)
        self.assertIn(r["origin_source"], ("border", "border_default", "track"))

    def test_border_default(self):
        r = origin.from_border(51.0, 36.0)
        self.assertEqual(r["origin_source"], "border_default")
        self.assertEqual(r["origin_label"], "граница РФ (реконструкция)")

    def test_unknown(self):
        r = origin.detect("", None, None, None)
        self.assertEqual(r["origin_source"], "unknown")
        self.assertIsNone(r["origin_lat"])

    def test_priority_text_before_track(self):
        r = origin.detect("со стороны Брянской области", [{"lat": 1, "lon": 1, "observed_at": "2026-01-01T10:00:00Z"}], 53.0, 34.0)
        self.assertEqual(r["origin_source"], "text")

if __name__ == "__main__": unittest.main()
