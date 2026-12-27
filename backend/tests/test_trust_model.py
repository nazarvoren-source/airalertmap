import unittest
from app.consensus import trust
from config.weights import WEIGHTS

class TrustModel(unittest.TestCase):
    def test_bonuses(self):
        _, b = trust.effective_weight("telegram:radarrossiirf", 1, 1, {"region_priority": True, "multi_report": True, "destroyed": True}, "БПЛА курс на Ростов")
        self.assertEqual((b["specialization_bonus"], b["track_bonus"], b["multi_bonus"], b["priority_bonus"], b["destroyed_bonus"]), (0.1, 0.05, 0.05, 0.05, 0.1))

    def test_conflict_penalty_and_clamp(self):
        trust.mark_conflict("telegram:LPRalarm")
        w, b = trust.effective_weight("telegram:LPRalarm", 1, 1, None, "")
        self.assertEqual(b["conflict_penalty"], 0.1)
        self.assertTrue(0 <= w <= 1)
        trust.clear_conflict("telegram:LPRalarm")

    def test_effective_weight_formula(self):
        w, _ = trust.effective_weight("telegram:BelgorodDRONE", 0.9, 0.95, None, "")
        self.assertAlmostEqual(w, min(1.0, 0.9 * 0.9 * 0.95 + 0.05), places=4)

    def test_confidence_two_sources(self):
        c = trust.combined_confidence([0.8, 0.9])
        self.assertGreaterEqual(c, 0.75)
        self.assertEqual(trust.status_for("drone", c, 2), "confirmed")

    def test_single_b_source_not_confirmed(self):
        self.assertEqual(trust.status_for("drone", 0.75, 1), "probable")

    def test_single_level_a_confirmed(self):
        w, _ = trust.effective_weight("telegram:BelgorodDRONE", 1, 1, {"region_priority": True}, "БПЛА")
        self.assertEqual(trust.status_for("drone", trust.combined_confidence([w]), 1, w), "confirmed")

    def test_thresholds(self):
        self.assertEqual(trust.status_for("drone", 0.7, 2), "confirmed")
        self.assertEqual(trust.status_for("missile", 0.7, 2), "probable")
        self.assertEqual(trust.status_for("drone_destroyed", 0.66, 2), "confirmed")
        self.assertEqual(trust.status_for("alert", 0.49, 2), "unconfirmed")

    def test_unstable_excluded(self):
        self.assertTrue(trust.is_unstable(0.4))
        self.assertFalse(trust.is_unstable(0.6))

    def test_clear_rules(self):
        self.assertTrue(trust.can_clear([{"source": "telegram:BelgorodDRONE", "weight_effective": 0.9}]))
        self.assertTrue(trust.can_clear([{"source": "telegram:radar_msk", "weight_effective": 0.6}, {"source": "telegram:radar_ural", "weight_effective": 0.5}]))
        self.assertFalse(trust.can_clear([{"source": "telegram:radar_msk", "weight_effective": 0.6}]))

    def test_quality_formula(self):
        self.assertAlmostEqual(trust.quality_score(1, 0, 0, 0), 1.0)
        self.assertLess(trust.quality_score(0.5, 2500, 0.2, 0.1), 0.8)

    def test_weights_present(self):
        for name in ("telegram:radarrossiirf","telegram:radarrussiia","telegram:mymoscow_radar","telegram:BelgorodDRONE","telegram:regionbez71","telegram:rchs_belgorod","telegram:channel_Belgorodbplaa","telegram:LPRalarm","telegram:vrv_radar","telegram:Supernova_plus","telegram:Exilenova_plus","telegram:bplarussia","aggregator:bplarussia","aggregator:drone-radar","aggregator:migalka"):
            self.assertIn(name, WEIGHTS)
        self.assertNotIn("telegram:war_monitor", WEIGHTS)

if __name__ == "__main__": unittest.main()
