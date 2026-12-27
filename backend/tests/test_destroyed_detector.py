import unittest
from app.destruction import detector

class Detector(unittest.TestCase):
    def test_shot_down(self):
        self.assertEqual(detector.detect("БПЛА сбит ПВО над Белгородом")["destroyed_type"], "shot_down")

    def test_intercepted(self):
        self.assertEqual(detector.detect("дрон перехвачен ПВО")["destroyed_type"], "intercepted")

    def test_exploded(self):
        self.assertEqual(detector.detect("произошла детонация БПЛА")["destroyed_type"], "exploded")

    def test_crashed(self):
        self.assertEqual(detector.detect("обломки упали на территории района")["destroyed_type"], "crashed")

    def test_destroyed(self):
        self.assertEqual(detector.detect("цель уничтожена")["destroyed_type"], "destroyed")

    def test_english(self):
        self.assertEqual(detector.detect("UAV shot down near Rostov")["destroyed_type"], "shot_down")

    def test_not_destroyed(self):
        self.assertIsNone(detector.detect("БПЛА летит в сторону Ростова"))

    def test_non_drone_ignored(self):
        self.assertIsNone(detector.detect("ракетная опасность, сбит объект", kind="missile"))

    def test_normalization(self):
        text, changed = detector.normalize("БПЛА\u200b сбит ПВО")
        self.assertTrue(changed)
        self.assertEqual(detector.detect(text)["destroyed_type"], "shot_down")

    def test_disputed(self):
        self.assertTrue(detector.disputed("информация о взрыве не подтвердилась"))

if __name__ == "__main__": unittest.main()
