"""Track stitching, ETA and duplicate-track merging (spec 2.6, 7)."""
from app.border import haversine

ETA_STEPS = (15, 30, 45)
MERGE_DISTANCE_KM = 10.0
MERGE_WINDOW_SEC = 300.0
MAX_POINTS = 24


def merge_points(track, lat, lon, observed_at, confidence=0.0):
    """Append a point unless it duplicates the previous one (< 10 km and < 5 min)."""
    if track:
        last = track[-1]
        same_time = abs(_seconds(observed_at) - _seconds(last["observed_at"])) < MERGE_WINDOW_SEC
        if same_time and haversine((last["lat"], last["lon"]), (lat, lon)) < MERGE_DISTANCE_KM:
            merged = {**last, "confidence": max(last.get("confidence", 0), confidence)}
            return track[:-1] + [merged], False
    point = {"lat": lat, "lon": lon, "eta_min": ETA_STEPS[0], "observed_at": observed_at, "confidence": confidence}
    return (track + [point])[-MAX_POINTS:], True


def with_eta(track):
    """Assign the documented +15 / +30 / +45 minute ETAs along the track."""
    if not track:
        return []
    last = len(track) - 1
    return [{**point, "eta_min": ETA_STEPS[min(last - index, len(ETA_STEPS) - 1)] if index >= last - len(ETA_STEPS) + 1 else ETA_STEPS[0]}
            for index, point in enumerate(track)]


def distance_km(track):
    """Haversine distance along the track (the on-map counter)."""
    total = 0.0
    for a, b in zip(track, track[1:]):
        total += haversine((a["lat"], a["lon"]), (b["lat"], b["lon"]))
    return round(total, 1)


def speed_kmh(track):
    if len(track) < 2:
        return 0.0
    hours = (_seconds(track[-1]["observed_at"]) - _seconds(track[0]["observed_at"])) / 3600.0
    return round(distance_km(track) / hours, 1) if hours > 0 else 0.0


def stitch(a, b):
    """Join two partial tracks of the same drone by direction/time order."""
    combined = sorted(list(a) + list(b), key=lambda p: _seconds(p["observed_at"]))
    result = []
    for point in combined:
        result, _ = merge_points(result, point["lat"], point["lon"], point["observed_at"], point.get("confidence", 0))
    return result


def is_single_point(track):
    """One point -> geo_status 'approximate' and the 'позиция приблизительна' note."""
    return len(track) <= 1


def _seconds(iso):
    import datetime
    try:
        return datetime.datetime.fromisoformat(str(iso).replace("Z", "+00:00")).timestamp()
    except (ValueError, TypeError):
        return 0.0
