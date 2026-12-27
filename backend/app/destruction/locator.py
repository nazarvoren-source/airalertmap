"""Destroyed-location resolution (spec 2.8.2) with the documented priority order."""
import re

GEO_CONFIDENCE = {"text": 0.85, "media_geotag": 0.9, "last_track_point": 0.65,
                  "settlement_center": 0.55, "border_reconstruction": 0.35, "unknown": 0.0}
PLACE = re.compile(r"(?:в районе|над|возле|около|рядом с|на территории|в|вблизи)\s+([А-ЯЁA-Z][\wё\-\.]{2,})", re.UNICODE)
COORDS = re.compile(r"(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})")


def unknown():
    return {"destroyed_lat": None, "destroyed_lon": None, "destroyed_location_source": "unknown",
            "destroyed_geo_confidence": None}


def locate(text="", media=None, track=None, settlements=None, border_point=None):
    """Priority: text -> media geotag -> last track point -> settlement center -> border reconstruction -> unknown."""
    normalized = text or ""
    if COORDS.search(normalized):
        lat, lon = COORDS.search(normalized).groups()
        return {"destroyed_lat": float(lat), "destroyed_lon": float(lon), "destroyed_location_source": "text",
                "destroyed_geo_confidence": GEO_CONFIDENCE["text"]}
    if PLACE.search(normalized):
        name = PLACE.search(normalized).group(1).strip(".,;:")
        hit = (settlements or {}).get(name.lower())
        if hit:
            return {"destroyed_lat": hit["lat"], "destroyed_lon": hit["lon"], "destroyed_location_source": "settlement_center",
                    "destroyed_geo_confidence": GEO_CONFIDENCE["settlement_center"], "settlement": name}
    if media and media.get("lat") is not None and media.get("lon") is not None:
        return {"destroyed_lat": media["lat"], "destroyed_lon": media["lon"], "destroyed_location_source": "media_geotag",
                "destroyed_geo_confidence": GEO_CONFIDENCE["media_geotag"]}
    if track:
        last = track[-1]
        return {"destroyed_lat": last["lat"], "destroyed_lon": last["lon"], "destroyed_location_source": "last_track_point",
                "destroyed_geo_confidence": GEO_CONFIDENCE["last_track_point"]}
    if PLACE.search(normalized):
        return {"destroyed_lat": None, "destroyed_lon": None, "destroyed_location_source": "settlement_center",
                "destroyed_geo_confidence": GEO_CONFIDENCE["settlement_center"], "settlement": PLACE.search(normalized).group(1)}
    if border_point:
        return {"destroyed_lat": border_point[0], "destroyed_lon": border_point[1],
                "destroyed_location_source": "border_reconstruction", "destroyed_geo_confidence": GEO_CONFIDENCE["border_reconstruction"],
                "reconstructed": True}
    return unknown()


def show_on_map(result):
    """Exact marker at >= 0.6, dashed approximate circle below that, nothing when unknown."""
    confidence = result.get("destroyed_geo_confidence")
    if confidence is None:
        return "none"
    return "exact" if confidence >= 0.6 else "approximate"
