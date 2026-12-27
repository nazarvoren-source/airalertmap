"""Extended trust model (spec 1.3) and combined confidence (spec 2.2)."""
from config.weights import (LEVEL_A, LEVEL_A_SOLO_WEIGHT, MIN_INDEPENDENT_SOURCES, P_CONFLICT,
                            S_DESTROYED, S_MULTI, S_PRIORITY, S_SPEC, S_TRACK,
                            THRESHOLD_CONFIRMED, THRESHOLD_PROBABLE, SPECIALIZATION_WORDS, TRACK_WORDS,
                            CONSISTENCY_HIGH_BONUS, CONSISTENCY_UNSTABLE)


def clamp(value, low=0.0, high=1.0):
    return max(low, min(high, value))


def bonuses(source, text="", event=None):
    """Return the individual bonus/penalty components for one source contribution."""
    name = source.split(":", 1)[-1].lower()
    low = (text or "").lower()
    spec = S_SPEC if any(w in name for w in SPECIALIZATION_WORDS) or any(w in low for w in ("бпла", "дрон", "радар")) else 0.0
    track = S_TRACK if any(w in low for w in TRACK_WORDS) else 0.0
    multi = S_MULTI if event and event.get("multi_report", False) else 0.0
    priority = S_PRIORITY if event and event.get("region_priority", False) else 0.0
    destroyed = S_DESTROYED if event and event.get("destroyed", False) else 0.0
    conflict = P_CONFLICT if source_conflict(source) else 0.0
    return {"specialization_bonus": spec, "track_bonus": track, "multi_bonus": multi,
            "priority_bonus": priority, "destroyed_bonus": destroyed, "conflict_penalty": conflict}


_conflicts = set()


def mark_conflict(source):
    """Called by the watchdog when a source produced an unconfirmed false alarm in 24 h."""
    _conflicts.add(source)


def clear_conflict(source):
    _conflicts.discard(source)


def source_conflict(source):
    return source in _conflicts


def effective_weight(source, quality_score=1.0, consistency_score=1.0, event=None, text=""):
    """w_effective = w_base * quality * consistency + bonuses - penalties, clamped to [0, 1]."""
    from config.weights import WEIGHTS
    base = WEIGHTS.get(source, 0.5)
    b = bonuses(source, text, event)
    value = base * clamp(quality_score) * clamp(consistency_score)
    value += b["specialization_bonus"] + b["track_bonus"] + b["multi_bonus"] + b["priority_bonus"] + b["destroyed_bonus"]
    value -= b["conflict_penalty"]
    if consistency_score >= 0.9:
        value += CONSISTENCY_HIGH_BONUS
    return clamp(value), b


def combined_confidence(weights):
    """1 - Π(1 - w_effective_i)"""
    result = 1.0
    for w in weights:
        result *= (1.0 - clamp(w))
    return clamp(1.0 - result)


def is_unstable(consistency_score):
    return consistency_score < CONSISTENCY_UNSTABLE


def status_for(kind, confidence, unique_sources, level_a_weight=0.0):
    """confirmed requires >= 2 independent sources OR one level-A source at >= 0.85 effective weight."""
    threshold = THRESHOLD_CONFIRMED.get(kind, 0.75)
    if confidence >= threshold and (unique_sources >= MIN_INDEPENDENT_SOURCES or level_a_weight >= LEVEL_A_SOLO_WEIGHT):
        return "confirmed"
    if confidence >= THRESHOLD_PROBABLE:
        return "probable"
    return "unconfirmed"


def level_a_weight(sources):
    return max((s.get("weight_effective", 0.0) for s in sources if s.get("source") in LEVEL_A), default=0.0)


def can_clear(sources):
    """All-clear: one level-A source with w_base >= 0.8, or >= 2 B/C sources summing to >= 1.0."""
    from config.weights import WEIGHTS
    unique = {s["source"]: s for s in sources}
    if any(s in LEVEL_A and WEIGHTS.get(s, 0) >= 0.8 for s in unique):
        return True
    others = [s for k, s in unique.items() if k not in LEVEL_A]
    return len(others) >= 2 and sum(s.get("weight_effective", 0.0) for s in others) >= 1.0


def quality_score(uptime, latency_ms, error_rate, duplicate_rate, latency_norm_ms=5000.0):
    """spec 8.4: 0.4*uptime + 0.3*(1-latency_norm) + 0.2*(1-error_rate) + 0.1*(1-duplicate_rate)"""
    latency_norm = clamp(latency_ms / latency_norm_ms)
    return clamp(0.4 * clamp(uptime) + 0.3 * (1 - latency_norm) + 0.2 * (1 - clamp(error_rate)) + 0.1 * (1 - clamp(duplicate_rate)))
