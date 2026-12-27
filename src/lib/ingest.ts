import { randomUUID } from "node:crypto";
import type { AirEvent, SourceEvidence, SourceHealth, TrackPoint } from "./types";
import { sourceWeights, featureFlags, utc, shadowChannels } from "./config";
import { classify, normalize, simhash, textHash } from "./consensus";
import { regionAliases, regionByCode, priorityCodes, priorityRank } from "./regions";
import { getSources, saveEvent, saveSource } from "./store";
import { verifyEvent, detectOrigin, detectDestroyed, locateDestroyed, effectiveWeight, combinedConfidence, statusFor, levelAWeightOf, REFERENCE_ONLY } from "./verify";
import { regionCodes } from "./regions";
import { SCOPE } from "./scope";

const lastModified = new Map<string, string>();
const validCodes = new Set(Object.values(regionCodes));
const settlements: Record<string, { lat: number; lon: number }> = {};
let polling = false;
let lastPoll = 0;
const seen = new Set<string>();

function decode(s: string) { return s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))); }
function strip(s: string) { return decode(s.replace(/<br\s*\/?\s*>/g, "\n").replace(/<[^>]+>/g, " ").trim()); }
function regionFor(text: string) {
  const low = normalize(text);
  for (const [stem, id] of Object.entries(regionAliases)) if (low.includes(stem)) return regionByCode(id);
  return undefined;
}

export async function ingestMessage(source: string, text: string, messageId: string, publishedAt: string, latency: number, received: string, url: string) {
  const key = `${source}:${messageId}`;
  if (seen.has(key)) return;
  seen.add(key);
  if (seen.size > 20000) seen.clear();
  if (REFERENCE_ONLY.has(source)) return;      // kpszsu: cross-check context only, never displayed
  const weights = sourceWeights();
  const weightBase = weights[source];
  if (weightBase === undefined) return;
  const truncated = text.length > 4096;
  const body = truncated ? text.slice(0, 4096) : text;
  const region = regionFor(body);
  if (!region) return;
  const kind = classify(body);
  if (kind === "unknown") return;
  const priority = priorityCodes.has(region.id);
  const quality = (await getSources()).find((s) => s.source === source);
  const qualityScore = quality?.quality_score ?? 1;
  const consistencyScore = quality?.consistency_score ?? 1;
  const destroyedHit = detectDestroyed(body, kind);
  const computed = effectiveWeight(source, weightBase, qualityScore, consistencyScore, body, { region_priority: priority, destroyed: Boolean(destroyedHit) });
  const evidence: SourceEvidence = {
    source, source_type: source.startsWith("official:") ? "official_api" : source.startsWith("aggregator:") ? "aggregator" : "telegram",
    weight_base: weightBase, quality_score: qualityScore, consistency_score: consistencyScore, ...computed,
    message_id: messageId, source_url: url, published_at: publishedAt, received_at: received,
    latency_ms: latency, text_hash: textHash(body), simhash: simhash(body),
  };
  const confidence = combinedConfidence([evidence.weight_effective]);
  const status = statusFor(kind, confidence, 1, levelAWeightOf([evidence]));
  const track: TrackPoint[] = [];
  const origin = detectOrigin(body, track, region.lat, region.lon, [{ name: region.name, lat: region.lat, lon: region.lon }]);
  const location = destroyedHit ? locateDestroyed(body, track, settlements, region.lat, region.lon) : null;
  const event: AirEvent = {
    schema_version: 2, id: randomUUID(), type: kind, severity: kind === "missile" ? "high" : kind.startsWith("drone") ? "medium" : "low",
    confidence, status, sources: [evidence], region: region.name, region_id: region.id,
    region_priority: priority, region_priority_rank: priorityRank[region.id] ?? 99, settlement: region.city,
    lat: region.lat, lon: region.lon, geo_status: latLonValid(region.lat, region.lon) ? (track.length ? "ok" : "approximate") : "invalid",
    geo_confidence: track.length ? 0.9 : 0.6, origin_lat: origin.origin_lat, origin_lon: origin.origin_lon,
    origin_source: origin.origin_source, origin_label: origin.origin_label, track,
    destroyed: Boolean(destroyedHit), destroyed_type: destroyedHit?.destroyed_type ?? null,
    destroyed_at: destroyedHit ? publishedAt : null, destroyed_lat: location?.destroyed_lat ?? null,
    destroyed_lon: location?.destroyed_lon ?? null, destroyed_location_source: location?.destroyed_location_source ?? null,
    destroyed_geo_confidence: location?.destroyed_geo_confidence ?? null,
    destroyed_confidence: destroyedHit ? confidence : null, destroyed_source: destroyedHit ? source : null,
    destroyed_disputed: false, text: body, text_normalized: normalize(body), published_at: publishedAt,
    first_seen_at: received, updated_at: received,
    expires_at: utc(Date.parse(publishedAt) + (destroyedHit ? 7200 : kind === "alert" ? 5400 : kind === "drone" ? 2700 : 1800) * 1000),
    is_active: kind !== "all_clear",
    watchdog: { verified_by_alpha: false, verified_by_beta: false, alpha_beta_agree: false, last_check_at: utc(), anomaly_flags: [] },
    shadow_mode: shadowChannels().has(source) || featureFlags().shadow_mode, degraded: false,
    stale: Date.now() - Date.parse(publishedAt) > 300000, demo: false,
  };
  event.watchdog = verifyEvent(event, validCodes);
  await saveEvent(event);
  return event;
}
function latLonValid(lat: number, lon: number) { return !(lat === 0 && lon === 0) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180; }

async function pollSource(source: string, health: SourceHealth) {
  const start = Date.now();
  if (health.circuit_open && health.retry_at && Date.parse(health.retry_at) > start) return false;
  const telegram = source.startsWith("telegram:");
  const name = source.split(":")[1];
  if (source.startsWith("official:") && !process.env.ALERTS_IN_UA_TOKEN && !process.env.UKRAINEALARM_TOKEN) return false;
  if (telegram && !featureFlags().telegram_enabled) return false;
  try {
    const url = telegram ? `https://t.me/s/${name}` : source === "official:alerts.in.ua" ? "https://api.alerts.in.ua/v1/iot/active_air_raid_alerts_by_oblast.json" : "https://api.ukrainealarm.com/api/v3/alerts";
    const headers: Record<string, string> = { "User-Agent": "AirAlertMap/2.0" };
    if (source === "official:alerts.in.ua") { headers.Authorization = `Bearer ${process.env.ALERTS_IN_UA_TOKEN}`; const cached = lastModified.get(source); if (cached) headers["If-Modified-Since"] = cached; }
    if (source === "official:ukrainealarm.com") headers.authorization = process.env.UKRAINEALARM_TOKEN ?? "";
    const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(7000) });
    if (response.status === 304) { await saveSource({ ...health, status: "online", last_success_at: utc(), failures: 0, circuit_open: false, retry_at: null, error: null }); return true; }
    if (response.status === 429) throw new Error("rate limited");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const modified = response.headers.get("last-modified");
    if (modified) lastModified.set(source, modified);
    const body = await response.text();
    if (telegram) {
      for (const block of body.split(/<div class="tgme_widget_message_wrap/).slice(1).slice(-12)) {
        const post = block.match(/data-post="([^"]+)"/);
        const textMatch = block.match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/);
        if (!post || !textMatch) continue;
        const message = strip(textMatch[1]);
        const timeMatch = block.match(/datetime="([^"]+)"/);
        const published = utc(timeMatch ? timeMatch[1] : Date.now());
        if (Date.now() - Date.parse(published) > 3600000) continue;
        await ingestMessage(source, message, post[1].split("/")[1] ?? post[1], published, Math.max(0, Date.now() - Date.parse(published)), utc(), `https://t.me/${post[1]}`);
      }
    } else {
      const data = JSON.parse(body);
      const items = Array.isArray(data) ? data : Array.isArray(data.alerts) ? data.alerts : [];
      for (const item of items) {
        const title = `${item.regionName || item.region || item.name || item.title || ""}`;
        const target = regionFor(title);
        if (target && (item.activeAlerts?.length || item.alert_type || item.isActive || item.active)) {
          await ingestMessage(source, `Воздушная тревога: ${target.name}`, `alert-${target.id}-${new Date().toISOString().slice(0, 13)}`, utc(item.startedAt || item.createdAt || Date.now()), Date.now() - start, utc(), url);
        }
      }
    }
    const latency = Date.now() - start;
    const samples = [...(health.latency_samples ?? []), latency].slice(-100).sort((a, b) => a - b);
    await saveSource({ ...health, status: "online", quality_score: 1, last_success_at: utc(), latency_ms: latency, latency_samples: samples, latency_median_ms: samples[Math.floor(samples.length / 2)], latency_p95_ms: samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))], failures: 0, circuit_open: false, retry_at: null, error: null });
    return true;
  } catch (error) {
    const failures = health.failures + 1;
    await saveSource({ ...health, status: failures >= 3 ? "offline" : "degraded", failures, quality_score: Math.max(0.1, 1 - failures * 0.1), circuit_open: failures >= 3, retry_at: utc(Date.now() + Math.min(60000, 10000 * 2 ** Math.min(failures, 3))), error: error instanceof Error ? error.message : "Source unavailable" });
    return false;
  }
}

export async function pollSources() {
  // RU scope ingestion runs in the Python worker (backend/) with the Alpha/Beta watchdogs.
  if (SCOPE === "ru" || polling || Date.now() - lastPoll < 10000) return;
  polling = true; lastPoll = Date.now();
  try {
    const health = await getSources();
    const primary = health.find((s) => s.source === "official:alerts.in.ua");
    let primaryOk = false;
    if (primary && process.env.ALERTS_IN_UA_TOKEN) primaryOk = await pollSource(primary.source, primary);
    const backup = health.find((s) => s.source === "official:ukrainealarm.com");
    if (backup && process.env.UKRAINEALARM_TOKEN && !primaryOk) await pollSource(backup.source, backup);
    await Promise.allSettled(health.filter((s) => s.source.startsWith("telegram:")).map((s) => pollSource(s.source, s)));
  } finally { polling = false; }
}
