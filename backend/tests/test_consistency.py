import asyncio, unittest
from app.watchdog import consistency

def fetcher(success_map=None, changing_id=False):
    calls = {"n": 0}
    async def fetch(source):
        calls["n"] += 1
        ok = True if success_map is None else success_map[min(calls["n"] - 1, len(success_map) - 1)]
        if not ok:
            return {"success": False, "hash": None}
        mid = str(calls["n"]) if changing_id else "42"
        return {"success": True, "hash": "stable", "message_id": mid, "message_hash": "h" + mid}
    return fetch

class Consistency(unittest.TestCase):
    def run_cycle(self, fetch, source="telegram:radar_msk"):
        return asyncio.run(consistency.run_cycle(source, fetch, "alpha", interval=0))

    def test_five_identical(self):
        r = self.run_cycle(fetcher())
        self.assertEqual(r["consistency_score"], 1.0)
        self.assertEqual(r["grade"], "green")
        self.assertEqual(r["samples"], 5)

    def test_three_successful(self):
        r = self.run_cycle(fetcher([True, True, True, False, False]))
        self.assertAlmostEqual(r["consistency_score"], (3 / 5) * 0.5 + 1.0 * 0.5, places=4)

    def test_all_failed(self):
        r = self.run_cycle(fetcher([False] * 5))
        self.assertEqual(r["consistency_score"], 0.0)
        self.assertEqual(r["label"], "unreliable")

    def test_new_message_not_instability(self):
        r = self.run_cycle(fetcher(changing_id=True))
        self.assertTrue(r["new_message_detected"])
        self.assertEqual(r["consistency_score"], 1.0)

    def test_api_format_stability(self):
        r = self.run_cycle(fetcher(), source="aggregator:drone-radar")
        self.assertEqual(r["consistency_score"], 1.0)

    def test_grades(self):
        self.assertEqual(consistency.grade(0.95), "green")
        self.assertEqual(consistency.grade(0.8), "yellow")
        self.assertEqual(consistency.grade(0.6), "orange")
        self.assertEqual(consistency.grade(0.4), "red")

if __name__ == "__main__": unittest.main()
