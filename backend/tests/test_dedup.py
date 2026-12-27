import unittest
from consensus import duplicate, hamming, simhash, distance

class Dedup(unittest.TestCase):
    def test_identical(self):
        a = {"type": "drone", "published_at": "2026-01-01T10:00:00Z", "text": "БПЛА над Белгородом"}
        self.assertTrue(duplicate(a, dict(a)))

    def test_within_15_seconds(self):
        a = {"type": "drone", "published_at": "2026-01-01T10:00:00Z", "text": "БПЛА над Белгородом, работает ПВО"}
        b = {"type": "drone", "published_at": "2026-01-01T10:00:12Z", "text": "БПЛА над Белгородом, работает ПВО!"}
        self.assertTrue(duplicate(a, b))

    def test_outside_window(self):
        a = {"type": "drone", "published_at": "2026-01-01T10:00:00Z", "text": "БПЛА над Белгородом"}
        b = {"type": "drone", "published_at": "2026-01-01T10:01:00Z", "text": "БПЛА над Белгородом"}
        self.assertFalse(duplicate(a, b))

    def test_different_type(self):
        a = {"type": "drone", "published_at": "2026-01-01T10:00:00Z", "text": "БПЛА над Белгородом"}
        b = {"type": "alert", "published_at": "2026-01-01T10:00:00Z", "text": "БПЛА над Белгородом"}
        self.assertFalse(duplicate(a, b))

    def test_hamming_threshold(self):
        self.assertLessEqual(hamming(simhash("дрон летит на ростов"), simhash("дрон летит на Ростов")), 6)

    def test_distance(self):
        self.assertLess(distance((50.5, 36.5), (50.55, 36.55)), 50)

if __name__ == "__main__": unittest.main()
