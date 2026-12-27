"""Border helpers: nearest point on the simplified RF border along an azimuth (spec 2.7)."""
import math

from app.config import border_lines


def haversine(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, [a[0], a[1], b[0], b[1]])
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(min(1, math.sqrt(h)))


def destination(lat, lon, azimuth_deg, km):
    """Point at distance km along azimuth (degrees clockwise from north)."""
    brng = math.radians(azimuth_deg)
    lat1, lon1 = math.radians(lat), math.radians(lon)
    angular = km / 6371.0
    lat2 = math.asin(math.sin(lat1) * math.cos(angular) + math.cos(lat1) * math.sin(angular) * math.cos(brng))
    lon2 = lon1 + math.atan2(math.sin(brng) * math.sin(angular) * math.cos(lat1),
                             math.cos(angular) - math.sin(lat1) * math.sin(lat2))
    return math.degrees(lat2), math.degrees(lon2)


def nearest_border_point(lat, lon, azimuth=None, search_km=900.0, steps=180):
    """Walk along the azimuth to the closest border vertex; fall back to the global nearest vertex."""
    vertices = [tuple(point) for line in border_lines() for segment in line for point in (segment,) ] if border_lines() and isinstance(border_lines()[0][0][0], list) else [tuple(p) for line in border_lines() for p in line]
    if not vertices:
        return None, None, "unknown"
    best = min(vertices, key=lambda v: haversine((lat, lon), (v[1], v[0])))
    if azimuth is None:
        return (best[1], best[0]), haversine((lat, lon), (best[1], best[0])), "border_default"
    step = search_km / steps
    for i in range(1, steps + 1):
        point = destination(lat, lon, azimuth, step * i)
        candidate = min(vertices, key=lambda v: haversine(point, (v[1], v[0])))
        if haversine(point, (candidate[1], candidate[0])) <= 60.0:
            return (candidate[1], candidate[0]), step * i, "border"
    return (best[1], best[0]), haversine((lat, lon), (best[1], best[0])), "border_default"


def azimuth_from_points(points):
    """Bearing (deg) between the first and last track point."""
    if len(points) < 2:
        return None
    lat1, lon1 = math.radians(points[0]["lat"]), math.radians(points[0]["lon"])
    lat2, lon2 = math.radians(points[-1]["lat"]), math.radians(points[-1]["lon"])
    y = math.sin(lon2 - lon1) * math.cos(lat2)
    x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(lon2 - lon1)
    return (math.degrees(math.atan2(y, x)) + 360) % 360
