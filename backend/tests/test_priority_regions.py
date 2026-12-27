import json, unittest
from app.config import priority_regions, regions
from app import regions_api

EXPECTED = [("RU-ROS", 1), ("RU-KDA", 2), ("RU-BEL", 3), ("RU-BRY", 4), ("RU-KRS", 5), ("RU-VOR", 6), ("RU-SMO", 7)]

class PriorityRegions(unittest.TestCase):
    def test_exactly_seven(self):
        self.assertEqual(len(priority_regions()), 7)
        self.assertEqual([(p["id"], p["priority_rank"]) for p in priority_regions()], EXPECTED)

    def test_no_crimea_sevastopol_kaliningrad(self):
        ids = {p["id"] for p in priority_regions()}
        self.assertFalse(ids & {"RU-CR", "RU-SEV", "RU-KGD"})

    def test_region_count_and_fields(self):
        self.assertGreaterEqual(len(regions()), 85)
        for r in regions():
            for field in ("id", "name", "federal_district", "lat", "lon", "zoom", "priority", "priority_rank"):
                self.assertIn(field, r)

    def test_coordinates(self):
        by_id = {r["id"]: r for r in regions()}
        self.assertAlmostEqual(by_id["RU-ROS"]["lat"], 47.2357, places=3)
        self.assertEqual(by_id["RU-SMO"]["name"], "Смоленская область")

    def test_chips_and_default_view(self):
        by_id = {r["id"]: r for r in regions()}
        self.assertEqual([by_id[p["id"]]["chip_city"] for p in priority_regions()], ["Ростов-на-Дону", "Краснодар", "Белгород", "Брянск", "Курск", "Воронеж", "Смоленск"])
        self.assertEqual(regions_api.default_view(), {"center": [37.5, 50.0], "zoom": 6})

    def test_priority_first_in_groups(self):
        groups = regions_api.grouped()
        self.assertEqual(groups[0]["title"], "Приоритетные приграничные")
        self.assertEqual(len(groups[0]["regions"]), 7)
        self.assertGreaterEqual(sum(len(g["regions"]) for g in groups), 85)

    def test_json_files_in_sync(self):
        for path in ("../backend/data/priority_regions.json", "../mobile/public/priority_regions.json"):
            data = json.load(open(path, encoding="utf-8"))
            self.assertEqual(len(data), 7)

if __name__ == "__main__": unittest.main()
