import unittest
from app.destruction import locator

SETTLEMENTS = {"белгород": {"lat": 50.5952, "lon": 36.5873}}

class Locator(unittest.TestCase):
    def test_text_coordinates(self):
        r = locator.locate("сбит над точкой 50.5952, 36.5873")
        self.assertEqual(r["destroyed_location_source"], "text")
        self.assertGreaterEqual(r["destroyed_geo_confidence"], 0.8)

    def test_media_geotag(self):
        r = locator.locate("взорвался дрон", media={"lat": 50.6, "lon": 36.6})
        self.assertEqual(r["destroyed_location_source"], "media_geotag")

    def test_last_track_point(self):
        r = locator.locate("сбит БПЛА", track=[{"lat": 50.1, "lon": 36.1}, {"lat": 50.4, "lon": 36.4}])
        self.assertEqual(r["destroyed_location_source"], "last_track_point")
        self.assertEqual(r["destroyed_lat"], 50.4)

    def test_settlement_center(self):
        r = locator.locate("обломки упали в районе Белгород", settlements=SETTLEMENTS)
        self.assertEqual(r["destroyed_location_source"], "settlement_center")

    def test_border_reconstruction(self):
        r = locator.locate("дрон сбит", border_point=(50.1, 35.0))
        self.assertEqual(r["destroyed_location_source"], "border_reconstruction")
        self.assertLessEqual(r["destroyed_geo_confidence"], 0.4)

    def test_unknown_hidden(self):
        r = locator.locate("что-то произошло")
        self.assertEqual(r["destroyed_location_source"], "unknown")
        self.assertIsNone(r["destroyed_lat"])
        self.assertEqual(locator.show_on_map(r), "none")

    def test_map_display(self):
        self.assertEqual(locator.show_on_map({"destroyed_geo_confidence": 0.85}), "exact")
        self.assertEqual(locator.show_on_map({"destroyed_geo_confidence": 0.35}), "approximate")

if __name__ == "__main__": unittest.main()
