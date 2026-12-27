import unittest
from pydantic import ValidationError
from app.schemas import Event, SourceEvidence, reject_reason

def evidence(**over):
    base = dict(source="telegram:radarrossiirf", weight_base=0.8, weight_effective=0.8, message_id="1",
                published_at="2026-01-01T10:00:00Z", received_at="2026-01-01T10:00:01Z")
    base.update(over)
    return SourceEvidence(**base)

def event(**over):
    base = dict(id="550e8400-e29b-41d4-a716-446655440000", type="drone", confidence=0.8, status="confirmed",
                sources=[evidence()], text="БПЛА", published_at="2026-01-01T10:00:00Z",
                first_seen_at="2026-01-01T10:00:01Z", updated_at="2026-01-01T10:00:02Z",
                expires_at="2026-01-01T10:45:00Z", lat=50.5, lon=36.5)
    base.update(over)
    return Event(**base)

class Validators(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(event().schema_version, 1)

    def test_latitude_range(self):
        with self.assertRaises(ValidationError): event(lat=95.0)

    def test_longitude_range(self):
        with self.assertRaises(ValidationError): event(lon=181.0)

    def test_confidence_range(self):
        with self.assertRaises(ValidationError): event(confidence=1.5)

    def test_text_limit(self):
        with self.assertRaises(ValidationError): event(text="x" * 4097)

    def test_requires_sources(self):
        with self.assertRaises(ValidationError): event(sources=[])

    def test_future_published(self):
        with self.assertRaises(ValidationError): event(published_at="2099-01-01T00:00:00Z")

    def test_weight_effective_range(self):
        with self.assertRaises(ValidationError): evidence(weight_effective=2.0)

    def test_reject_reason(self):
        try: event(lat=999)
        except ValidationError as error: self.assertEqual(reject_reason(error), "out_of_range")

if __name__ == "__main__": unittest.main()
