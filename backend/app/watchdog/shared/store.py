"""Shared watchdog store: results of each check plus the mutual cross-verification state (spec 8.1)."""
import json
import os
import time
from collections import deque

BASE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LOG_DIR = os.path.join(BASE, "logs")
os.makedirs(LOG_DIR, exist_ok=True)
PEER_TIMEOUT = 90.0

_state = {"checks": deque(maxlen=500), "actions": deque(maxlen=200), "beats": {}}


def now():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def beat(watchdog_id):
    _state["beats"][watchdog_id] = time.time()


def alive(watchdog_id):
    return time.time() - _state["beats"].get(watchdog_id, 0.0) < PEER_TIMEOUT


def publish(watchdog_id, check):
    record = {"watchdog_id": watchdog_id, "at": now(), **check}
    _state["checks"].append(record)
    beat(watchdog_id)
    return record


def latest(watchdog_id, kind=None):
    for record in reversed(_state["checks"]):
        if record["watchdog_id"] == watchdog_id and (kind is None or record.get("check") == kind):
            return record
    return None


def cross_check():
    """Compare the most recent Alpha and Beta verdicts; disagreement -> watchdog_conflict."""
    alpha, beta = latest("alpha"), latest("beta")
    if not alpha or not beta:
        return {"alpha_beta_agree": False, "watchdog_conflict": False, "reason": "missing_report",
                "alpha": None, "beta": None}
    agree = alpha.get("verdict") == beta.get("verdict") and alpha.get("sources_down") == beta.get("sources_down")
    alpha_alive, beta_alive = alive("alpha"), alive("beta")
    return {"alpha_beta_agree": agree and alpha_alive and beta_alive,
            "watchdog_conflict": not agree,
            "alpha_down": not alpha_alive, "beta_down": not beta_alive,
            "alpha_verdict": alpha.get("verdict"), "beta_verdict": beta.get("verdict"),
            "alpha_at": alpha.get("at"), "beta_at": beta.get("at")}


def record_action(watchdog_id, fix_type, target):
    """Idempotent self-healing: skip a fix that was already applied to the same target."""
    for action in reversed(_state["actions"]):
        if action["fix_type"] == fix_type and action["target"] == target and time.time() - action["ts"] < 600:
            return {"applied": False, "fix_applied_by": action["watchdog_id"]}
    _state["actions"].append({"watchdog_id": watchdog_id, "fix_type": fix_type, "target": target, "ts": time.time(), "at": now()})
    return {"applied": True, "fix_applied_by": watchdog_id}


def log(watchdog_id, level, message, **fields):
    line = json.dumps({"ts": now(), "level": level, "module": f"watchdog-{watchdog_id}", "msg": message,
                       "watchdog_id": watchdog_id, **fields}, ensure_ascii=False)
    path = os.path.join(LOG_DIR, f"watchdog-{watchdog_id}.log")
    try:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(line + "\n")
            handle.truncate(min(10 * 1024 * 1024, max(0, handle.tell())))
    except OSError:
        pass
    return line


def snapshot():
    return {"checks": list(_state["checks"])[-50:], "actions": list(_state["actions"])[-50:],
            "beats": {k: now() for k, v in _state["beats"].items() if time.time() - v < PEER_TIMEOUT}}
