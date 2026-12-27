"""Source adapters for the RU scope. Each adapter returns normalized messages:
{"message_id": str, "text": str, "published_at": ISO-8601 Z, "url": str}.

Telegram: public web preview https://t.me/s/<channel> (no API key needed).
Aggregators (bplarussia, drone-radar): endpoints are configurable via env. Their response formats are NOT verified:
JSON lists/objects are parsed generically, HTML falls back to keyword-filtered lines. Check health/sources for errors.
"""
import hashlib
import html
import json
import os
import re
from datetime import datetime, timezone

import httpx

UA = {"User-Agent": "Mozilla/5.0 (compatible; AirGuard/2.0)"}
KEYWORDS = re.compile(r"бпла|беспилот|дрон|ракет|тревог|геран|шахед|опасност", re.IGNORECASE)
AGG_URLS = {
    "bplarussia": ("RU_AGG_BPLARUSSIA_URL", "https://bplarussia.ru/"),
    "drone-radar": ("RU_AGG_DRONE_RADAR_URL", "https://drone-radar-api.vercel.app/"),
}


def utc_iso(ts=None):
    d = datetime.fromtimestamp(ts, timezone.utc) if ts else datetime.now(timezone.utc)
    return d.isoformat(timespec="seconds").replace("+00:00", "Z")


def norm_time(value):
    if not value:
        return utc_iso()
    try:
        if isinstance(value, (int, float)):
            return utc_iso(float(value))
        d = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if d.tzinfo is None:
            d = d.replace(tzinfo=timezone.utc)
        return d.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    except (ValueError, OSError):
        return utc_iso()


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def strip(raw):
    return html.unescape(re.sub(r"<[^>]+>", " ", raw)).strip()


def parse_telegram(body):
    out = []
    for block in body.split("tgme_widget_message_wrap")[1:][-12:]:
        post = re.search(r'data-post="([^"/]+)/(\d+)"', block)
        text = re.search(r'<div class="tgme_widget_message_text[^>]*>([\s\S]*?)</div>', block)
        when = re.search(r'datetime="([^"]+)"', block)
        if not post or not text:
            continue
        clean = re.sub(r"\s+", " ", strip(text.group(1)))
        if not clean:
            continue
        out.append({
            "message_id": post.group(2),
            "text": clean,
            "published_at": norm_time(when.group(1) if when else None),
            "url": f"https://t.me/{post.group(1)}/{post.group(2)}",
        })
    return out


def parse_json_items(data):
    if isinstance(data, dict):
        data = data.get("items") or data.get("data") or data.get("events") or data.get("messages") or []
    if not isinstance(data, list):
        return []
    out = []
    for item in data[-20:]:
        if isinstance(item, str):
            text, mid, when, url = item.strip(), sha(item), None, ""
        elif isinstance(item, dict):
            text = str(item.get("text") or item.get("message") or item.get("title") or item.get("description") or "").strip()
            mid = str(item.get("id") or sha(text))
            when = item.get("published_at") or item.get("date") or item.get("time") or item.get("createdAt")
            url = str(item.get("url") or item.get("link") or "")
        else:
            continue
        if text:
            out.append({"message_id": mid, "text": text, "published_at": norm_time(when), "url": url})
    return out


def parse_html_lines(body):
    text = strip(body)
    out = []
    for line in re.split(r"[\n\r]+|(?<=[.!?])\s+", text)[-200:]:
        line = line.strip()
        if len(line) > 15 and KEYWORDS.search(line):
            out.append({"message_id": sha(line), "text": line[:1000], "published_at": utc_iso(), "url": ""})
    return out[-20:]


async def fetch_messages(source):
    kind, name = source.split(":", 1)
    async with httpx.AsyncClient(timeout=httpx.Timeout(7.0), follow_redirects=True, headers=UA) as client:
        if kind == "telegram":
            response = await client.get(f"https://t.me/s/{name}")
            response.raise_for_status()
            return parse_telegram(response.text)
        if kind == "aggregator":
            if name not in AGG_URLS:
                raise ValueError(f"unknown aggregator {name}")
            env_name, default = AGG_URLS[name]
            response = await client.get(os.getenv(env_name, default))
            response.raise_for_status()
            if "json" in response.headers.get("content-type", ""):
                return parse_json_items(response.json())
            try:
                return parse_json_items(json.loads(response.text))
            except ValueError:
                return parse_html_lines(response.text)
    raise ValueError(f"unsupported source {source}")
