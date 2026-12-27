"""Drone entry-point (origin) detection — spec 2.7 priority order."""
import re

from app.border import azimuth_from_points, nearest_border_point
from app.config import regions

DIRECTION = re.compile(
    r"(?:со стороны|из|с территории|из-за|курс из)\s+([А-ЯЁA-Z][\wё\-\s]{2,40}?)(?=[,\.!\n]|в\s|$)", re.UNICODE)
INTO = re.compile(r"(?:в\s+сторону|на\s+|в)\s+([А-ЯЁA-Z][\wё\-]{2,30})", re.UNICODE)
REGION_NAMES = {r["name"].lower(): r for r in regions()}
DEFAULT_AZIMUTH = 225.0  # south-west, the typical inbound direction (spec 2.7 step 4)


def unknown_origin():
    return {"origin_lat": None, "origin_lon": None, "origin_source": "unknown", "origin_label": None}


def from_text(text):
    match = DIRECTION.search(text or "")
    if not match:
        return None
    label = match.group(1).strip()
    low = label.lower()
    stem = low[:5]
    hit = next((r for name, r in REGION_NAMES.items() if name[:5] == stem or name.split()[0][:5] == stem or low in name), None)
    if hit:
        return {"origin_lat": hit["lat"], "origin_lon": hit["lon"], "origin_source": "text", "origin_label": f"со стороны {label}"}
    return {"origin_lat": None, "origin_lon": None, "origin_source": "text", "origin_label": f"со стороны {label}"}


def from_track(track):
    if not track:
        return None
    first = track[0]
    return {"origin_lat": first["lat"], "origin_lon": first["lon"], "origin_source": "track",
            "origin_label": "первая точка трека"}


def from_border(lat, lon, track=None):
    if lat is None or lon is None:
        return None
    azimuth = azimuth_from_points(track) if track else None
    if azimuth is None:
        # No heading known: project back from the current position along the default azimuth.
        point, km, source = nearest_border_point(lat, lon, DEFAULT_AZIMUTH)
        if point and source == "border":
            return {"origin_lat": point[0], "origin_lon": point[1], "origin_source": "border_default",
                    "origin_label": "граница РФ (реконструкция)"}
        if point:
            return {"origin_lat": point[0], "origin_lon": point[1], "origin_source": "border_default",
                    "origin_label": "граница РФ (реконструкция)"}
        return None
    reverse = (azimuth + 180.0) % 360.0
    point, km, source = nearest_border_point(lat, lon, reverse)
    if not point:
        return None
    return {"origin_lat": point[0], "origin_lon": point[1], "origin_source": source,
            "origin_label": "граница РФ (реконструкция)", "distance_km": round(km, 1)}


def detect(text="", track=None, lat=None, lon=None):
    """text -> first track point -> border along heading -> border default -> unknown."""
    for candidate in (from_text(text), from_track(track), from_border(lat, lon, track)):
        if candidate:
            return candidate
    return unknown_origin()
