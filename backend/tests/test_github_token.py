import unittest
from app import github_updates as gh

RELEASE = {"tag_name": "v1.2.0", "name": "AirAlertMap 1.2.0", "body": "Исправления", "published_at": "2026-01-01T00:00:00Z",
           "assets": [{"name": "AirAlertMap-debug.apk", "size": 18874368, "browser_download_url": "https://example/AirAlertMap-debug.apk"},
                      {"name": "output-metadata.json", "size": 100, "browser_download_url": "https://example/m.json"}]}

class GithubToken(unittest.TestCase):
    def test_with_token(self):
        headers = gh.auth_headers("ghp_secret")
        self.assertEqual(headers["Authorization"], "Bearer ghp_secret")

    def test_without_token(self):
        self.assertNotIn("Authorization", gh.auth_headers(None))
        self.assertNotIn("Authorization", gh.auth_headers(""))

    def test_token_not_logged(self):
        text = str(gh.auth_headers("ghp_secret"))
        self.assertNotIn("ghp_secret", gh.latest_release_url("owner", "repo"))

    def test_url(self):
        self.assertEqual(gh.latest_release_url("o", "r"), "https://api.github.com/repos/o/r/releases/latest")

    def test_newer(self):
        self.assertTrue(gh.is_newer("v1.2.0", "1.0.0"))
        self.assertFalse(gh.is_newer("v1.0.0", "1.0.0"))
        self.assertFalse(gh.is_newer("v0.9.9", "1.0.0"))

    def test_asset_pick(self):
        self.assertEqual(gh.apk_asset(RELEASE)["name"], "AirAlertMap-debug.apk")
        self.assertIsNone(gh.apk_asset({"assets": []}))

    def test_describe(self):
        info = gh.describe(RELEASE, "1.0.0")
        self.assertTrue(info["newer"])
        self.assertEqual(info["download_url"], "https://example/AirAlertMap-debug.apk")

    def test_errors(self):
        self.assertIn("недействителен", gh.error_message(401))
        self.assertIn("недействителен", gh.error_message(403))
        self.assertIn("не найден", gh.error_message(404))
        self.assertEqual(gh.error_message(0, network_error=True), "Нет соединения")

    def test_release_page(self):
        self.assertEqual(gh.release_page("o", "r", "v1.2.0"), "https://github.com/o/r/releases/tag/v1.2.0")

if __name__ == "__main__": unittest.main()
