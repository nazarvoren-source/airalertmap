import asyncio, unittest
from app.watchdog.alpha import main as alpha
from app.watchdog.beta import main as beta
from app.watchdog.shared import store

STATE = {"sources": {"telegram:radar_msk": {"status": "online", "latency_ms": 900}}, "integrity_ok": True, "demo": True, "last_ingest": __import__("time").time(), "restarts": {}}

class MutualWatchdog(unittest.TestCase):
    def setUp(self):
        store._state["checks"].clear()
        store._state["beats"].clear()
        store._state["actions"].clear()

    def test_alpha_publishes(self):
        check = asyncio.run(alpha.run_once(dict(STATE)))
        self.assertIn(check["verdict"], ("green", "yellow", "red"))
        self.assertIsNotNone(store.latest("alpha"))

    def test_beta_publishes_and_agrees(self):
        asyncio.run(alpha.run_once(dict(STATE)))
        check = asyncio.run(beta.run_once(dict(STATE)))
        self.assertEqual(check["verdict"], store.latest("alpha")["verdict"])
        self.assertTrue(check["alpha_beta_agree"])

    def test_beta_detects_alpha_down(self):
        check = asyncio.run(beta.run_once(dict(STATE)))
        self.assertFalse(check["peer_alive"])
        self.assertIn("peer_alpha_silent", check["flags"])

    def test_alpha_detects_beta_down(self):
        check = asyncio.run(alpha.run_once(dict(STATE)))
        self.assertFalse(check["peer_alive"])

    def test_degradation_red(self):
        state = dict(STATE)
        state["sources"] = {f"s{i}": {"status": "offline"} for i in range(3)}
        self.assertEqual(asyncio.run(alpha.run_once(state))["verdict"], "red")

    def test_latency_yellow(self):
        state = dict(STATE)
        state["sources"] = {"s": {"status": "online", "latency_ms": 9000}}
        self.assertEqual(asyncio.run(alpha.run_once(state))["verdict"], "yellow")

    def test_integrity_red(self):
        state = dict(STATE)
        state["integrity_ok"] = False
        self.assertEqual(asyncio.run(alpha.run_once(state))["verdict"], "red")

    def test_self_healing_idempotent(self):
        self.assertTrue(store.record_action("alpha", "failover", "telegram:radar_msk")["applied"])
        self.assertFalse(store.record_action("beta", "failover", "telegram:radar_msk")["applied"])

    def test_logging(self):
        asyncio.run(alpha.run_once(dict(STATE)))
        line = store.log("alpha", "info", "smoke")
        self.assertIn("watchdog-alpha", line)

if __name__ == "__main__": unittest.main()
