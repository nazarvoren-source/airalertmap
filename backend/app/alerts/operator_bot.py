"""Operator alerts over Telegram (spec 8.8). No-op when OPERATOR_BOT_TOKEN / OPERATOR_CHAT_ID are absent."""
import os
import time

import httpx

TOKEN = os.getenv("OPERATOR_BOT_TOKEN", "")
CHAT = os.getenv("OPERATOR_CHAT_ID", "")
DEDUP_SEC = 600
_sent = {}

ALERTS = (
    "source_down_5min", "source_degraded_15min", "latency_high", "integrity_failed",
    "rss_high", "full_degradation", "watchdog_disagree", "watchdog_silent", "consistency_low",
)


def should_send(kind):
    if kind not in ALERTS:
        return False
    previous = _sent.get(kind, 0.0)
    return time.time() - previous >= DEDUP_SEC


async def send(kind, text, link=None):
    """Deduplicated alert: at most once per 10 minutes per type."""
    if not TOKEN or not CHAT or not should_send(kind):
        return {"sent": False, "reason": "disabled_or_deduped"}
    body = text if not link else f"{text}\n\nПодробнее: {link}"
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.post(f"https://api.telegram.org/bot{TOKEN}/sendMessage",
                                         json={"chat_id": CHAT, "text": body[:4000], "disable_web_page_preview": True})
        ok = response.status_code == 200
    except httpx.HTTPError:
        ok = False
    if ok:
        _sent[kind] = time.time()
    return {"sent": ok, "kind": kind}
