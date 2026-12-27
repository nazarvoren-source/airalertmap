"""Shared runtime configuration: regions, priority regions, border geometry, weights."""
import json
import os
from functools import lru_cache

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(BASE, "data")
CONFIG = os.path.join(BASE, "config")


@lru_cache(maxsize=1)
def regions():
    with open(os.path.join(DATA, "ru_regions.json"), encoding="utf-8") as fh:
        return json.load(fh)


@lru_cache(maxsize=1)
def priority_regions():
    with open(os.path.join(DATA, "priority_regions.json"), encoding="utf-8") as fh:
        return json.load(fh)


@lru_cache(maxsize=1)
def border_lines():
    with open(os.path.join(DATA, "ru_border.geojson"), encoding="utf-8") as fh:
        return json.load(fh)["features"][0]["geometry"]["coordinates"]


@lru_cache(maxsize=1)
def region_by_code():
    return {r["id"]: r for r in regions()}


@lru_cache(maxsize=1)
def priority_codes():
    return {r["id"] for r in priority_regions()}


DEFAULT_VIEW = {"lat": 50.0, "lon": 37.5, "zoom": 6}
RUSSIA_CENTER = {"lat": 61.524, "lon": 105.318, "zoom": 3}
