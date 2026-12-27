import asyncio, unittest
from app.watchdog import consistency
from app.watchdog.beta import main as beta
from app.watchdog.shared import store

async def fetch_ok(source): return {"success": True, "hash": "h", "message_id": "1", "message_hash": "m"}
async def fetch_flaky(source):
    fetch_flaky.n = getattr(fetch_flaky, "n", 0) + 1
    return {"success": fetch_flaky.n <= 2, "hash": "h", "message_id": "1", "message_hash": "m"}

class ConsistencyWatchdog(unittest.TestCase):
    def test_independent_scores(self):
        alpha = asyncio.run(consistency.run_cycle("telegram:radar_msk", fetch_ok, "alpha", interval=0))
        b = asyncio.run(consistency.run_cycle("telegram:radar_msk", fetch_ok, "beta", interval=0))
        self.assertEqual(alpha["watchdog_id"], "alpha")
        self.assertEqual(b["watchdog_id"], "beta")
        self.assertEqual(alpha["consistency_score"], b["consistency_score"])
        self.assertTrue(consistency.agree(alpha["consistency_score"], b["consistency_score"]))

    def test_disagreement_flag(self):
        alpha = asyncio.run(consistency.run_cycle("telegram:radar_ural", fetch_ok, "alpha", interval=0))["consistency_score"]
        b = asyncio.run(consistency.run_cycle("telegram:radar_ural", fetch_flaky, "beta", interval=0))["consistency_score"]
        self.assertGreater(abs(alpha - b), 0.2)
        self.assertFalse(consistency.agree(alpha, b))

    def test_merge_quality(self):
        self.assertEqual(beta.merge_quality(0.9, 0.88), 0.89)
        self.assertEqual(beta.merge_quality(0.9, 0.4, alpha_age=10, beta_age=1), 0.4)

    def test_cross_check_conflict(self):
        store._state["checks"].clear()
        store._state["beats"].clear()
        store.publish("alpha", {"check": "run", "verdict": "green", "sources_down": 0})
        store.beat("beta")
        store.publish("beta", {"check": "run", "verdict": "red", "sources_down": 3})
        cross = store.cross_check()
        self.assertFalse(cross["alpha_beta_agree"])
        self.assertTrue(cross["watchdog_conflict"])

    def test_peer_silent(self):
        store._state["checks"].clear()
        store._state["beats"].clear()
        store.publish("alpha", {"check": "run", "verdict": "green", "sources_down": 0})
        store._state["beats"]["beta"] = 0
        self.assertFalse(store.alive("beta"))
        self.assertFalse(store.cross_check()["alpha_beta_agree"])

    def test_fix_not_duplicated(self):
        store._state["actions"].clear()
        first = store.record_action("alpha", "failover", "telegram:radar_msk")
        second = store.record_action("beta", "failover", "telegram:radar_msk")
        self.assertTrue(first["applied"])
        self.assertFalse(second["applied"])
        self.assertEqual(second["fix_applied_by"], "alpha")

if __name__ == "__main__": unittest.main()
