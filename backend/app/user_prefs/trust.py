"""User trust preferences (spec 4.3): server-side filtering of events by user-selected sources.

The client sends the selection in the `X-User-Trusted-Sources` header (comma-separated source ids).
The backend recomputes confidence/status using ONLY the selected sources, so the client receives
already-filtered events. An empty header means "all sources" (the default preset).

Rules (spec 4.3.2):
- an event is shown only if it has at least one selected source;
- confidence is recomputed over selected sources only;
- `confirmed` requires >= 2 selected independent sources, or one level-A source with
  w_drone_effective >= 0.85 (same rule as the global consensus);
- sources outside the selection are kept in the payload for transparency but marked `user_trusted=false`.
"""
from config.weights import LEVEL_A, WEIGHTS

HEADER = "X-User-Trusted-Sources"
PRESETS = ("all", "official", "priority", "strict", "custom")

# Region coverage: which sources cover which region (used by /api/v1/regions/{id}/sources and the
# "Приоритетные регионы" preset). Keys are region ids (RU-*) or "priority" for the 7 border regions.
PRIORITY_REGION_IDS = ("RU-ROS", "RU-KDA", "RU-BEL", "RU-BRY", "RU-KRS", "RU-VOR", "RU-SMO")
REGION_SOURCES = {
    "RU-BEL": ["telegram:BelgorodDRONE", "telegram:rchs_belgorod", "telegram:channel_Belgorodbplaa", "telegram:radarrossiirf"],
    "RU-BRY": ["telegram:radar_bryansk", "telegram:radarrossiirf"],
    "RU-KRS": ["telegram:radar_kursk", "telegram:radarrossiirf"],
    "RU-ROS": ["telegram:radar_rostov", "telegram:radarrossiirf", "telegram:mymoscow_radar"],
    "RU-KDA": ["telegram:radar_krasnodar", "telegram:radarrossiirf"],
    "RU-VOR": ["telegram:radarrossiirf", "telegram:radarrussiia"],
    "RU-SMO": ["telegram:radarrossiirf", "telegram:radarrussiia"],
    "RU-MOS": ["telegram:mymoscow_radar", "telegram:radar_msk"],
    "RU-MOW": ["telegram:mymoscow_radar", "telegram:radar_msk"],
    "RU-TUL": ["telegram:regionbez71", "telegram:radarrossiirf"],
    "RU-SPE": ["telegram:radar_piter", "telegram:radar_spb"],
    "RU-LEN": ["telegram:radar_piter", "telegram:radar_spb"],
    "RU-SVE": ["telegram:radar_ural"],
    "RU-CHE": ["telegram:radar_ural"],
    "RU-PER": ["telegram:radar_ural"],
}
AGGREGATORS = [s for s in WEIGHTS if s.startswith("aggregator:")]
PRIORITY_SOURCES = sorted({s for region in PRIORITY_REGION_IDS for s in REGION_SOURCES.get(region, [])} | set(AGGREGATORS))


def parse_header(value):
    """Return a set of selected source ids, or None for 'all sources' (empty header)."""
    if not value:
        return None
    selected = {part.strip() for part in value.split(",") if part.strip() in WEIGHTS}
    return selected or None


def preset_sources(preset, consistency=None):
    """Resolve a preset name to a concrete source set. `consistency` maps source -> score for 'strict'."""
    if preset == "all":
        return set(WEIGHTS)
    if preset == "official":
        return {s for s in WEIGHTS if s in LEVEL_A or s.startswith("official:")}
    if preset == "priority":
        return set(PRIORITY_SOURCES)
    if preset == "strict":
        consistency = consistency or {}
        return {s for s in WEIGHTS if s in LEVEL_A or (s.startswith("telegram:") and consistency.get(s, 1.0) >= 0.9)}
    return set(WEIGHTS)


def sources_for_region(region_id):
    """Sources covering a region: explicit mapping + aggregators + the head radar channel."""
    found = set(REGION_SOURCES.get(region_id, [])) | set(AGGREGATORS) | {"telegram:radarrossiirf"}
    return sorted(s for s in found if s in WEIGHTS)


def combined_confidence(weights):
    result = 1.0
    for w in weights:
        result *= 1.0 - max(0.0, min(1.0, w))
    return max(0.0, min(1.0, 1.0 - result))


def status_for(kind, confidence, unique_sources, level_a_weight=0.0):
    from config.weights import THRESHOLD_CONFIRMED, THRESHOLD_PROBABLE, LEVEL_A_SOLO_WEIGHT
    threshold = THRESHOLD_CONFIRMED.get(kind, 0.75)
    if confidence >= threshold and (unique_sources >= 2 or level_a_weight >= LEVEL_A_SOLO_WEIGHT):
        return "confirmed"
    if confidence >= THRESHOLD_PROBABLE:
        return "probable"
    return "unconfirmed"


def apply_trust(event, selected):
    """Return (visible, adjusted_event, trusted_count, total_weight) for the given selection.

    `selected=None` means all sources. The returned event is a shallow copy with recomputed
    confidence/status and `user_trusted` flags on each source.
    """
    if selected is None:
        sources = event.get("sources", [])
        confidence = combined_confidence([s.get("weight_effective", 0.0) for s in sources])
        level_a = max((s.get("weight_effective", 0.0) for s in sources if s.get("source") in LEVEL_A), default=0.0)
        adjusted = {**event, "confidence": round(confidence, 4),
                    "status": status_for(event.get("type", "unknown"), confidence, len({s["source"] for s in sources}), level_a)}
        return True, adjusted, len(sources), sum(s.get("weight_effective", 0.0) for s in sources)
    sources = []
    for source in event.get("sources", []):
        trusted = source.get("source") in selected
        sources.append({**source, "user_trusted": trusted})
    trusted = [s for s in sources if s["user_trusted"]]
    if not trusted:
        return False, {**event, "sources": sources}, 0, 0.0
    confidence = combined_confidence([s.get("weight_effective", 0.0) for s in trusted])
    level_a = max((s.get("weight_effective", 0.0) for s in trusted if s.get("source") in LEVEL_A), default=0.0)
    status = status_for(event.get("type", "unknown"), confidence, len({s["source"] for s in trusted}), level_a)
    adjusted = {**event, "sources": sources, "confidence": round(confidence, 4), "status": status,
                "user_trusted_count": len({s["source"] for s in trusted}),
                "user_trusted_weight": round(sum(s.get("weight_effective", 0.0) for s in trusted), 4)}
    return True, adjusted, len({s["source"] for s in trusted}), adjusted["user_trusted_weight"]


def filter_events(events, selected, show_hidden=False):
    """Apply the trust filter. Returns (visible_events, hidden_count).

    When `show_hidden` is true, events without a trusted source are kept but marked
    `hidden_by_user_trust` so the UI can render them greyed out with the note
    «Не подтверждено вашими источниками» (spec 4.3.2, optional).
    """
    visible, hidden = [], 0
    for event in events:
        ok, adjusted, _, _ = apply_trust(event, selected)
        if ok:
            visible.append(adjusted)
        else:
            hidden += 1
            if show_hidden:
                visible.append({**adjusted, "hidden_by_user_trust": True})
    return visible, hidden
