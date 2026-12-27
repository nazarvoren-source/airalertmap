import hashlib
import math
from datetime import datetime, timezone
from config.weights import CONSENSUS_WINDOW_DRONE_SEC, CONSENSUS_WINDOW_MISSILE_SEC, CONSENSUS_WINDOW_ALERT_SEC, CONSENSUS_MAX_DISTANCE_KM, DEDUP_WINDOW_SEC, DEDUP_HAMMING_THRESHOLD


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def confidence(weights):
    return 1 - math.prod(1 - min(1, max(0, w)) for w in weights)


def status(value):
    return "confirmed" if value >= 0.75 else "probable" if value >= 0.5 else "unconfirmed"


def simhash(text):
    vector = [0] * 64
    for word in text.lower().split():
        digest = hashlib.sha256(word.encode()).digest()
        for i in range(64):
            vector[i] += 1 if digest[i // 8] & (1 << (i % 8)) else -1
    return sum((1 << i) for i, v in enumerate(vector) if v > 0)


def hamming(a, b):
    return (a ^ b).bit_count()


def distance(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, [a[0], a[1], b[0], b[1]])
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(min(1, math.sqrt(h)))


def window_for(kind):
    return {"drone": CONSENSUS_WINDOW_DRONE_SEC, "missile": CONSENSUS_WINDOW_MISSILE_SEC, "alert": CONSENSUS_WINDOW_ALERT_SEC}.get(kind, 900)


def can_clear(sources):
    unique = {s["source"]: s for s in sources}
    return any(s.startswith("official:") or s == "telegram:kpszsu" for s in unique) or (len(unique) >= 2 and sum(s["weight_effective"] for s in unique.values()) >= 1)


def duplicate(a, b):
    return a["type"] == b["type"] and abs((datetime.fromisoformat(a["published_at"].replace("Z", "+00:00")) - datetime.fromisoformat(b["published_at"].replace("Z", "+00:00"))).total_seconds()) <= DEDUP_WINDOW_SEC and hamming(simhash(a["text"]), simhash(b["text"])) <= DEDUP_HAMMING_THRESHOLD
