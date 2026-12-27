"""Region helpers shared by the API and the client (spec 4.1.4, 4.1.5)."""
from app.config import DEFAULT_VIEW, RUSSIA_CENTER, priority_regions, regions

FLY_DURATION_MS = 1200
FEDERAL_ORDER = ["Центральный", "Северо-Западный", "Южный", "Северо-Кавказский", "Приволжский", "Уральский", "Сибирский", "Дальневосточный"]


def all_regions():
    return regions()


def priority():
    return priority_regions()


def grouped():
    """Priority regions first (with 🔥), then grouped by federal district."""
    prio = priority()
    prio_ids = {p["id"] for p in prio}
    groups = [{"title": "Приоритетные приграничные", "regions": [r for r in regions() if r["id"] in prio_ids]}]
    for district in FEDERAL_ORDER:
        items = [r for r in regions() if r["federal_district"] == district and r["id"] not in prio_ids]
        if items:
            groups.append({"title": district + " ФО", "regions": items})
    return groups


def search(query):
    text = (query or "").strip().lower()
    if not text:
        return regions()
    return [r for r in regions() if text in r["name"].lower()]


def fly_to(region):
    """map.flyTo parameters for a region (or the whole-Russia reset)."""
    if not region:
        return {"center": [RUSSIA_CENTER["lon"], RUSSIA_CENTER["lat"]], "zoom": RUSSIA_CENTER["zoom"], "duration": FLY_DURATION_MS}
    return {"center": [region["lon"], region["lat"]], "zoom": region.get("zoom") or 8, "duration": FLY_DURATION_MS}


def default_view():
    return {"center": [DEFAULT_VIEW["lon"], DEFAULT_VIEW["lat"]], "zoom": DEFAULT_VIEW["zoom"]}


def filter_events(events, region_id):
    """After moveend: only events of the selected region remain visible."""
    if not region_id or region_id == "all":
        return list(events)
    return [e for e in events if e.get("region_id") == region_id]
