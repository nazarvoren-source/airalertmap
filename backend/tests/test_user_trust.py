import unittest
from app.user_prefs import trust
from config.weights import WEIGHTS

def event(sources, kind="drone"):
    return {"type": kind, "sources": [{"source": s, "weight_effective": WEIGHTS[s]} for s in sources]}

class UserTrust(unittest.TestCase):
    def test_parse_header(self):
        self.assertIsNone(trust.parse_header(None))
        self.assertIsNone(trust.parse_header(""))
        self.assertEqual(trust.parse_header("telegram:radar_msk, telegram:radar_ural"), {"telegram:radar_msk", "telegram:radar_ural"})
        self.assertIsNone(trust.parse_header("unknown:channel"))  # unknown ids are ignored

    def test_presets(self):
        self.assertEqual(trust.preset_sources("all"), set(WEIGHTS))
        official = trust.preset_sources("official")
        self.assertIn("telegram:BelgorodDRONE", official)
        self.assertNotIn("telegram:radar_msk", official)
        priority = trust.preset_sources("priority")
        self.assertIn("telegram:radar_rostov", priority)
        self.assertIn("aggregator:drone-radar", priority)
        strict = trust.preset_sources("strict", {"telegram:radar_msk": 0.95, "telegram:radar_ural": 0.4})
        self.assertIn("telegram:radar_msk", strict)
        self.assertNotIn("telegram:radar_ural", strict)

    def test_sources_for_region(self):
        belgorod = trust.sources_for_region("RU-BEL")
        self.assertIn("telegram:BelgorodDRONE", belgorod)
        self.assertIn("telegram:rchs_belgorod", belgorod)
        self.assertIn("aggregator:bplarussia", belgorod)
        self.assertEqual(trust.sources_for_region("RU-UNKNOWN"), sorted(set(trust.AGGREGATORS) | {"telegram:radarrossiirf"}))

    def test_filter_recomputes_confidence(self):
        ev = event(["telegram:radarrossiirf", "telegram:BelgorodDRONE"])
        visible, adjusted, count, weight = trust.apply_trust(ev, {"telegram:BelgorodDRONE"})
        self.assertTrue(visible)
        self.assertEqual(count, 1)
        self.assertAlmostEqual(adjusted["confidence"], WEIGHTS["telegram:BelgorodDRONE"], places=4)
        self.assertEqual(adjusted["status"], "confirmed")  # level A solo at >= 0.85
        self.assertTrue(adjusted["sources"][1]["user_trusted"])

    def test_single_b_source_not_confirmed(self):
        ev = event(["telegram:radarrossiirf", "telegram:BelgorodDRONE"])
        visible, adjusted, _, _ = trust.apply_trust(ev, {"telegram:radarrossiirf"})
        self.assertTrue(visible)
        self.assertEqual(adjusted["status"], "probable")  # 0.8 >= 0.7 but only 1 independent source -> probable
        self.assertEqual(adjusted["user_trusted_count"], 1)

    def test_no_trusted_source_hidden(self):
        ev = event(["telegram:radarrossiirf"])
        visible, _, count, weight = trust.apply_trust(ev, {"telegram:BelgorodDRONE"})
        self.assertFalse(visible)
        self.assertEqual(count, 0)
        self.assertEqual(weight, 0.0)

    def test_all_sources_unchanged(self):
        ev = event(["telegram:radarrossiirf", "telegram:radar_msk"])
        visible, adjusted, count, _ = trust.apply_trust(ev, None)
        self.assertTrue(visible)
        self.assertEqual(count, 2)
        self.assertEqual(adjusted["status"], "confirmed")

    def test_filter_events_hidden_count(self):
        events = [event(["telegram:radarrossiirf"]), event(["telegram:BelgorodDRONE"])]
        visible, hidden = trust.filter_events(events, {"telegram:BelgorodDRONE"})
        self.assertEqual(len(visible), 1)
        self.assertEqual(hidden, 1)
        visible2, hidden2 = trust.filter_events(events, {"telegram:BelgorodDRONE"}, show_hidden=True)
        self.assertEqual(len(visible2), 2)
        self.assertTrue(visible2[0].get("hidden_by_user_trust"))

    def test_combined_confidence(self):
        self.assertAlmostEqual(trust.combined_confidence([0.8, 0.9]), 0.98)
        self.assertEqual(trust.combined_confidence([]), 0.0)

if __name__ == "__main__": unittest.main()
