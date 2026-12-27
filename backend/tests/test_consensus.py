import unittest
from consensus import confidence, status, simhash, hamming, distance, can_clear, window_for

class ConsensusTests(unittest.TestCase):
    def test_combined_confidence(self):
        self.assertAlmostEqual(confidence([0.9, 0.9]), 0.99)
    def test_thresholds(self):
        self.assertEqual(status(0.75), "confirmed")
        self.assertEqual(status(0.5), "probable")
        self.assertEqual(status(0.49), "unconfirmed")
    def test_simhash(self):
        self.assertEqual(hamming(simhash("БПЛА Одесса"), simhash("БПЛА Одесса")), 0)
    def test_distance(self):
        self.assertLess(distance((46.48, 30.72), (46.48, 30.73)), 2)
    def test_clear(self):
        self.assertTrue(can_clear([{"source": "telegram:kpszsu", "weight_effective": 1}]))
        self.assertTrue(can_clear([{"source": "telegram:a", "weight_effective": 0.6}, {"source": "telegram:b", "weight_effective": 0.5}]))
        self.assertFalse(can_clear([{"source": "telegram:a", "weight_effective": 0.6}]))
    def test_windows(self):
        self.assertEqual(window_for("drone"), 600)
        self.assertEqual(window_for("missile"), 300)
        self.assertEqual(window_for("alert"), 900)

if __name__ == "__main__": unittest.main()
