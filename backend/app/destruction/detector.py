"""Explosion / drone-destruction detection (spec 2.8.1)."""
import re
import unicodedata

from config.weights import DESTROYED_WORDS

PATTERNS = {
    "shot_down": (r"сбит\w*|сбита|сбили|shot\s+down|поражён\w*|поражен\w*",),
    "intercepted": (r"перехвачен\w*|перехватили|intercepted|нейтрализован\w*|подавлен\w*",),
    "exploded": (r"взорван\w*|взорвался|детонац\w*|подорван\w*|exploded|explosion",),
    "crashed": (r"упал\w*|падение|обломк\w*|место падения|crashed|fell",),
    "destroyed": (r"уничтожен\w*|ликвидирован\w*|destroyed|eliminated",),
}
COMPILED = {kind: re.compile("|".join(p), re.IGNORECASE) for kind, p in PATTERNS.items()}
DISPUTE = re.compile(r"не подтвердил\w*|опроверг\w*|не соответствует|refuted|not confirmed", re.IGNORECASE)
ZERO_WIDTH = re.compile(r"[\u200b-\u200f\u2060\ufeff]")


def normalize(text):
    """NFKC + zero-width removal (spec 11). Returns (normalized, changed)."""
    if not text:
        return "", False
    cleaned = ZERO_WIDTH.sub("", text)
    nfkc = unicodedata.normalize("NFKC", cleaned)
    return nfkc, nfkc != text


def detect(text, kind="drone"):
    """Return None or {'destroyed_type': str, 'pattern': str} when destruction is reported."""
    normalized, _ = normalize(text)
    if kind not in ("drone", "drone_destroyed"):
        return None
    if not any(w in normalized.lower() for w in DESTROYED_WORDS):
        return None
    for detected, pattern in COMPILED.items():
        match = pattern.search(normalized)
        if match:
            return {"destroyed_type": detected, "pattern": match.group(0).lower()}
    return {"destroyed_type": "destroyed", "pattern": ""}


def disputed(text):
    normalized, _ = normalize(text)
    return bool(DISPUTE.search(normalized))
