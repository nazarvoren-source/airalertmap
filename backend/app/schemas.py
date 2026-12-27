"""Pydantic validation for the event schema (spec 3.2, 3.3)."""
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

from config.weights import MAX_TEXT_CHARS, THRESHOLD_CONFIRMED

EventType = Literal["alert", "drone", "missile", "all_clear", "unknown", "drone_destroyed"]
Status = Literal["confirmed", "probable", "unconfirmed"]
OriginSource = Literal["text", "track", "border", "border_default", "unknown"]
DestroyedType = Literal["shot_down", "exploded", "crashed", "intercepted", "destroyed"]
DestroyedLocation = Literal["text", "media_geotag", "last_track_point", "settlement_center", "border_reconstruction", "unknown"]


class SourceEvidence(BaseModel):
    source: str = Field(min_length=3, max_length=120)
    source_type: Literal["telegram", "official_api", "aggregator"] = "telegram"
    weight_base: float = Field(ge=0, le=1)
    quality_score: float = Field(default=1.0, ge=0, le=1)
    consistency_score: float = Field(default=1.0, ge=0, le=1)
    specialization_bonus: float = Field(default=0.0, ge=0, le=1)
    track_bonus: float = Field(default=0.0, ge=0, le=1)
    multi_bonus: float = Field(default=0.0, ge=0, le=1)
    priority_bonus: float = Field(default=0.0, ge=0, le=1)
    destroyed_bonus: float = Field(default=0.0, ge=0, le=1)
    conflict_penalty: float = Field(default=0.0, ge=0, le=1)
    weight_effective: float = Field(ge=0, le=1)
    message_id: str = Field(min_length=1, max_length=80)
    source_url: str = ""
    published_at: str
    received_at: str
    latency_ms: int = Field(default=0, ge=0)
    text_hash: str = ""
    simhash: str = ""


class TrackPoint(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    eta_min: int = Field(default=15, ge=0, le=600)
    observed_at: str
    confidence: float = Field(default=0.0, ge=0, le=1)


class WatchdogVerdict(BaseModel):
    verified_by_alpha: bool = False
    verified_by_beta: bool = False
    alpha_beta_agree: bool = True
    last_check_at: str = ""
    anomaly_flags: list[str] = Field(default_factory=list)


class Event(BaseModel):
    schema_version: int = Field(default=1, ge=1)
    id: str = Field(min_length=8, max_length=64)
    type: EventType
    severity: Literal["low", "medium", "high"] = "medium"
    confidence: float = Field(ge=0, le=1)
    status: Status
    sources: list[SourceEvidence] = Field(min_length=1)
    region: str = ""
    region_id: str = ""
    region_priority: bool = False
    region_priority_rank: int = 99
    settlement: str = ""
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lon: Optional[float] = Field(default=None, ge=-180, le=180)
    geo_status: Literal["ok", "approximate", "invalid", "unknown"] = "unknown"
    geo_confidence: float = Field(default=0.0, ge=0, le=1)
    origin_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    origin_lon: Optional[float] = Field(default=None, ge=-180, le=180)
    origin_source: OriginSource = "unknown"
    origin_label: Optional[str] = None
    track: list[TrackPoint] = Field(default_factory=list)
    destroyed: bool = False
    destroyed_type: Optional[DestroyedType] = None
    destroyed_at: Optional[str] = None
    destroyed_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    destroyed_lon: Optional[float] = Field(default=None, ge=-180, le=180)
    destroyed_location_source: Optional[DestroyedLocation] = None
    destroyed_geo_confidence: Optional[float] = Field(default=None, ge=0, le=1)
    destroyed_confidence: Optional[float] = Field(default=None, ge=0, le=1)
    destroyed_source: Optional[str] = None
    destroyed_disputed: bool = False
    text: str = Field(min_length=1, max_length=MAX_TEXT_CHARS)
    text_normalized: str = ""
    published_at: str
    first_seen_at: str
    updated_at: str
    expires_at: str
    is_active: bool = True
    watchdog: WatchdogVerdict = Field(default_factory=WatchdogVerdict)
    shadow_mode: bool = False
    degraded: bool = False
    stale: bool = False

    @field_validator("published_at")
    @classmethod
    def not_in_future(cls, value):
        try:
            moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as error:
            raise ValueError("published_at must be ISO-8601") from error
        if moment.tzinfo is None:
            moment = moment.replace(tzinfo=timezone.utc)
        if moment > datetime.now(timezone.utc).fromtimestamp(datetime.now(timezone.utc).timestamp() + 300, timezone.utc):
            raise ValueError("published_at is too far in the future (> 5 min)")
        return value

    @field_validator("geo_status")
    @classmethod
    def null_island(cls, value, info):
        return value

    @property
    def threshold(self):
        return THRESHOLD_CONFIRMED.get(self.type, 0.75)


def reject_reason(error):
    """Metric label for invalid_events_total{reason}."""
    text = str(error)
    for reason in ("out_of_range", "too_long", "future", "missing", "invalid"):
        if reason in text.lower():
            return reason
    if "greater than" in text or "less than" in text:
        return "out_of_range"
    return "schema"
