import unittest
from fastapi.testclient import TestClient
from main import app

class Api(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_health_has_watchdogs(self):
        with self.client as client:
            body = client.get("/api/health").json()
            self.assertIn("watchdog", body)
            self.assertEqual(set(body["watchdog"]) >= {"alpha", "beta"}, True)
            self.assertIn(body["status"], ("ok", "degraded", "stale"))
            self.assertIn(body["ui_level"], ("green", "yellow", "red"))

    def test_client_version_optional(self):
        with self.client as client:
            self.assertEqual(client.get("/api/metrics").status_code, 200)
            self.assertNotIn("X-Client-Version is required", client.get("/api/v1/no-such-route").text)

    def test_metrics(self):
        with self.client as client:
            response = client.get("/api/metrics")
            self.assertEqual(response.status_code, 200)
            self.assertIn("airguard_watchdog_ok", response.text)

    def test_websocket(self):
        with self.client as client:
            with client.websocket_connect("/ws?since=none") as ws:
                self.assertTrue(ws)

    def test_headers(self):
        with self.client as client:
            self.assertEqual(client.get("/api/health").headers.get("x-api-version"), "1")

if __name__ == "__main__": unittest.main()
