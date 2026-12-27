import unittest
from app import regions_api
from app.config import regions

EVENTS = [{"id": "a", "region_id": "RU-ROS"}, {"id": "b", "region_id": "RU-BEL"}, {"id": "c", "region_id": "RU-MOW"}]

class RegionFlyTo(unittest.TestCase):
    def test_fly_to_region(self):
        rostov = next(r for r in regions() if r["id"] == "RU-ROS")
        params = regions_api.fly_to(rostov)
        self.assertEqual(params["center"], [39.7015, 47.2357])
        self.assertEqual(params["zoom"], 8)
        self.assertEqual(params["duration"], 1200)

    def test_fly_to_all_russia(self):
        params = regions_api.fly_to(None)
        self.assertEqual(params["center"], [105.318, 61.524])
        self.assertEqual(params["zoom"], 3)

    def test_filter_events_after_moveend(self):
        self.assertEqual([e["id"] for e in regions_api.filter_events(EVENTS, "RU-ROS")], ["a"])
        self.assertEqual(len(regions_api.filter_events(EVENTS, "all")), 3)

    def test_search_autocomplete(self):
        self.assertTrue(all("ростов" in r["name"].lower() for r in regions_api.search("ростов")))
        self.assertEqual(len(regions_api.search("")), 85)

    def test_priority_marked(self):
        first = regions_api.grouped()[0]["regions"]
        self.assertTrue(all(r["priority"] for r in first))

    def test_custom_zoom(self):
        moscow = next(r for r in regions() if r["id"] == "RU-MOW")
        self.assertEqual(regions_api.fly_to(moscow)["zoom"], 9)

if __name__ == "__main__": unittest.main()
