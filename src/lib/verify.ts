import type { AirEvent, DestroyedType, EventStatus, OriginSource, SourceEvidence, WatchdogVerdict } from "./types";
import { azimuthOf, nearestBorderPoint } from "./geo";
import { SCOPE } from "./scope";

// Mirrors backend/app: trust model (1.3), status (2.3), origin (2.7), destruction (2.8), watchdogs (8).
export const S_SPEC = 0.1, S_TRACK = 0.05, S_MULTI = 0.05, S_PRIORITY = 0.05, S_DESTROYED = 0.1, P_CONFLICT = 0.1;
export const CONSISTENCY_HIGH_BONUS = 0.05, CONSISTENCY_UNSTABLE = 0.5, CONSISTENCY_UNRELIABLE = 0.3;
export const THRESHOLD_CONFIRMED: Record<string, number> = { drone: 0.7, missile: 0.75, alert: 0.75, all_clear: 0.75, drone_destroyed: 0.65, unknown: 0.75 };
export const THRESHOLD_PROBABLE = 0.5, MIN_INDEPENDENT_SOURCES = 2, LEVEL_A_SOLO_WEIGHT = 0.85;
export const LEVEL_A = new Set(["telegram:kpszsu", "telegram:BelgorodDRONE", "telegram:regionbez71", "telegram:rchs_belgorod"]);
export const REFERENCE_ONLY = new Set(["telegram:kpszsu"]);
export const TTL: Record<string, number> = { alert: 5400, drone: 2700, missile: 1800, all_clear: 600, unknown: 900 };
export const TTL_DESTROYED = 7200;
const SPECIALIZATION = ["бпла", "дрон", "радар", "drones", "uav"];
const TRACK_WORDS = ["курс на", "летит в сторону", "движется на", "направлени", "в сторону", "heading"];

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
export const normalizeText = (text: string) => text.replace(/[\u200b-\u200f\u2060\ufeff]/g, "").normalize("NFKC");

export function bonusesFor(source: string, text: string, event?: { region_priority?: boolean; multi_report?: boolean; destroyed?: boolean }) {
  const name = source.split(":")[1]?.toLowerCase() ?? "";
  const low = normalizeText(text).toLowerCase();
  return {
    specialization_bonus: SPECIALIZATION.some((w) => name.includes(w) || low.includes(w)) || low.includes("бпла") || low.includes("дрон") || low.includes("радар") ? S_SPEC : 0,
    track_bonus: TRACK_WORDS.some((w) => low.includes(w)) ? S_TRACK : 0,
    multi_bonus: event?.multi_report ? S_MULTI : 0,
    priority_bonus: event?.region_priority ? S_PRIORITY : 0,
    destroyed_bonus: event?.destroyed ? S_DESTROYED : 0,
    conflict_penalty: conflicting.has(source) ? P_CONFLICT : 0,
  };
}
const conflicting = new Set<string>();
export function markConflict(source: string) { conflicting.add(source); }
export function clearConflict(source: string) { conflicting.delete(source); }

export function effectiveWeight(source: string, weightBase: number, quality: number, consistency: number, text = "", event?: { region_priority?: boolean; multi_report?: boolean; destroyed?: boolean }) {
  const b = bonusesFor(source, text, event);
  let value = weightBase * clamp01(quality) * clamp01(consistency);
  value += b.specialization_bonus + b.track_bonus + b.multi_bonus + b.priority_bonus + b.destroyed_bonus - b.conflict_penalty;
  if (consistency >= 0.9) value += CONSISTENCY_HIGH_BONUS;
  return { weight_effective: clamp01(value), ...b };
}
export function combinedConfidence(weights: number[]) {
  return clamp01(1 - weights.reduce((n, w) => n * (1 - clamp01(w)), 1));
}
export function statusFor(kind: string, confidence: number, uniqueSources: number, levelAWeight = 0): EventStatus {
  const threshold = THRESHOLD_CONFIRMED[kind] ?? 0.75;
  if (confidence >= threshold && (uniqueSources >= MIN_INDEPENDENT_SOURCES || levelAWeight >= LEVEL_A_SOLO_WEIGHT)) return "confirmed";
  if (confidence >= THRESHOLD_PROBABLE) return "probable";
  return "unconfirmed";
}
export function levelAWeightOf(sources: SourceEvidence[]) {
  return Math.max(0, ...sources.filter((s) => LEVEL_A.has(s.source)).map((s) => s.weight_effective));
}
export function canClear(sources: SourceEvidence[], weights: Record<string, number>) {
  const unique = new Map(sources.map((s) => [s.source, s]));
  if ([...unique.keys()].some((s) => LEVEL_A.has(s) && (weights[s] ?? 0) >= 0.8)) return true;
  const others = [...unique.values()].filter((s) => !LEVEL_A.has(s.source));
  return others.length >= 2 && others.reduce((n, s) => n + s.weight_effective, 0) >= 1;
}
export function qualityScore(uptime: number, latencyMs: number, errorRate: number, duplicateRate: number) {
  return clamp01(0.4 * clamp01(uptime) + 0.3 * (1 - clamp01(latencyMs / 5000)) + 0.2 * (1 - clamp01(errorRate)) + 0.1 * (1 - clamp01(duplicateRate)));
}
export function consistencyGrade(value: number): "green" | "yellow" | "orange" | "red" {
  return value >= 0.9 ? "green" : value >= 0.7 ? "yellow" : value >= 0.5 ? "orange" : "red";
}
export function consistencyLabel(value: number): "ok" | "unstable" | "unreliable" {
  return value < CONSISTENCY_UNRELIABLE ? "unreliable" : value < CONSISTENCY_UNSTABLE ? "unstable" : "ok";
}

// --- Origin (spec 2.7): text -> track -> border along heading -> border default -> unknown
const DIRECTION = /(?:со стороны|из|с территории|курс из)\s+([А-ЯЁA-Z][\wё\-\s]{2,40}?)(?=[,.!\n]|в\s|$)/u;
export function originFromText(text: string, regions: { name: string; lat: number; lon: number }[]): { origin_lat: number | null; origin_lon: number | null; origin_source: OriginSource; origin_label: string } | null {
  const match = DIRECTION.exec(normalizeText(text));
  if (!match) return null;
  const label = match[1].trim();
  const stem = label.toLowerCase().slice(0, 5);
  const hit = regions.find((r) => r.name.toLowerCase().slice(0, 5) === stem || r.name.toLowerCase().includes(label.toLowerCase()));
  return { origin_lat: hit?.lat ?? null, origin_lon: hit?.lon ?? null, origin_source: "text", origin_label: `со стороны ${label}` };
}
export function detectOrigin(text: string, track: { lat: number; lon: number }[], lat: number | null, lon: number | null, regions: { name: string; lat: number; lon: number }[]) {
  const fromText = originFromText(text, regions);
  if (fromText) return fromText;
  if (track.length) return { origin_lat: track[0].lat, origin_lon: track[0].lon, origin_source: "track" as const, origin_label: "первая точка трека" };
  if (lat !== null && lon !== null) {
    const azimuth = azimuthOf(track);
    const found = nearestBorderPoint(lat, lon, azimuth);
    if (found) return { origin_lat: found.point[0], origin_lon: found.point[1], origin_source: found.source, origin_label: "граница РФ (реконструкция)" };
  }
  return { origin_lat: null, origin_lon: null, origin_source: "unknown" as const, origin_label: null };
}

// --- Destruction (spec 2.8)
const DESTROYED_PATTERNS: [DestroyedType, RegExp][] = [
  ["shot_down", /сбит\w*|сбили|shot\s+down|поражён\w*|поражен\w*/iu],
  ["intercepted", /перехвачен\w*|перехватили|intercepted|нейтрализован\w*|подавлен\w*/iu],
  ["exploded", /взорван\w*|взорвался|детонац\w*|подорван\w*|exploded|explosion/iu],
  ["crashed", /упал\w*|падение|обломк\w*|место падения|crashed|fell/iu],
  ["destroyed", /уничтожен\w*|ликвидирован\w*|destroyed|eliminated/iu],
];
const DISPUTE = /не подтвердил\w*|опроверг\w*|не соответствует|refuted|not confirmed/iu;
export function detectDestroyed(text: string, kind: string) {
  if (kind !== "drone" && kind !== "drone_destroyed") return null;
  const normalized = normalizeText(text);
  for (const [type, pattern] of DESTROYED_PATTERNS) {
    const match = pattern.exec(normalized);
    if (match) return { destroyed_type: type, pattern: match[0].toLowerCase() };
  }
  return null;
}
export const destroyedDisputed = (text: string) => DISPUTE.test(normalizeText(text));
export const DESTROYED_LABEL: Record<DestroyedType, string> = { shot_down: "Сбит ПВО", intercepted: "Перехвачен", exploded: "Взрыв БПЛА", crashed: "Упал", destroyed: "Уничтожен" };
const PLACE = /(?:в районе|над|возле|около|рядом с|на территории|вблизи)\s+([А-ЯЁA-Z][\wё\-.]{2,})/u;
const COORDS = /(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})/;
const GEO_CONFIDENCE = { text: 0.85, media_geotag: 0.9, last_track_point: 0.65, settlement_center: 0.55, border_reconstruction: 0.35, unknown: 0 };
export function locateDestroyed(text: string, track: { lat: number; lon: number }[], settlements: Record<string, { lat: number; lon: number }>, lat: number | null, lon: number | null) {
  const normalized = normalizeText(text);
  const coords = COORDS.exec(normalized);
  if (coords) return { destroyed_lat: Number(coords[1]), destroyed_lon: Number(coords[2]), destroyed_location_source: "text" as const, destroyed_geo_confidence: GEO_CONFIDENCE.text };
  const place = PLACE.exec(normalized);
  if (place) {
    const key = place[1].toLowerCase().replace(/[.,;:]$/, "");
    const hit = settlements[key] ?? settlements[key.slice(0, 5)];
    if (hit) return { destroyed_lat: hit.lat, destroyed_lon: hit.lon, destroyed_location_source: "settlement_center" as const, destroyed_geo_confidence: GEO_CONFIDENCE.settlement_center };
  }
  if (track.length) {
    const last = track[track.length - 1];
    return { destroyed_lat: last.lat, destroyed_lon: last.lon, destroyed_location_source: "last_track_point" as const, destroyed_geo_confidence: GEO_CONFIDENCE.last_track_point };
  }
  if (lat !== null && lon !== null) {
    const found = nearestBorderPoint(lat, lon, azimuthOf(track));
    if (found) return { destroyed_lat: found.point[0], destroyed_lon: found.point[1], destroyed_location_source: "border_reconstruction" as const, destroyed_geo_confidence: GEO_CONFIDENCE.border_reconstruction };
  }
  return { destroyed_lat: null, destroyed_lon: null, destroyed_location_source: "unknown" as const, destroyed_geo_confidence: null };
}
export function destroyedDisplay(confidence: number | null) { return confidence === null ? "none" : confidence >= 0.6 ? "exact" : "approximate"; }

// --- Watchdogs: Alpha (structure/geo), Beta (independent recomputation)
const BBOX = SCOPE === "ru" ? { latMin: 41, latMax: 82, lonMin: 19, lonMax: 180 } : { latMin: 44, latMax: 53, lonMin: 22, lonMax: 41 };
const TYPES = ["alert", "drone", "missile", "all_clear", "unknown", "drone_destroyed"];
export function alphaCheck(e: AirEvent, validCodes: Set<string>) {
  const flags: string[] = [];
  if (!TYPES.includes(e.type)) flags.push("unknown_type");
  if (!validCodes.has(e.region_id)) flags.push("unknown_region");
  const published = Date.parse(e.published_at);
  if (Number.isNaN(published) || published > Date.now() + 300000) flags.push("timestamp_invalid");
  if (e.lat === null || e.lon === null) flags.push("geo_missing");
  else if (e.lat === 0 && e.lon === 0) flags.push("null_island");
  else if (e.lat < BBOX.latMin || e.lat > BBOX.latMax || e.lon < BBOX.lonMin || e.lon > BBOX.lonMax) flags.push("geo_out_of_scope");
  if (e.text.length > 4096) flags.push("text_too_long");
  if (e.destroyed && !e.destroyed_type) flags.push("destroyed_without_type");
  if (e.destroyed && e.destroyed_geo_confidence !== null && e.destroyed_geo_confidence > 0.9) flags.push("destroyed_geo_suspicious");
  return { ok: flags.length === 0, flags };
}
export function betaCheck(e: AirEvent) {
  if (!e.sources.length) return { ok: false, flags: ["no_sources"] };
  const flags: string[] = [];
  const bySource = new Map<string, number>();
  const seen = new Set<string>();
  for (const s of e.sources) {
    const key = `${s.source}:${s.message_id}`;
    if (seen.has(key)) flags.push("duplicate_message");
    seen.add(key);
    const recomputed = s.weight_base * clamp01(s.quality_score) * clamp01(s.consistency_score)
      + s.specialization_bonus + s.track_bonus + s.multi_bonus + s.priority_bonus + s.destroyed_bonus
      - s.conflict_penalty + (s.consistency_score >= 0.9 ? CONSISTENCY_HIGH_BONUS : 0);
    if (Math.abs(clamp01(recomputed) - s.weight_effective) > 0.02) flags.push("weight_mismatch");
    if (s.consistency_score < CONSISTENCY_UNSTABLE) flags.push("unstable_source_in_consensus");
    bySource.set(s.source, s.weight_effective);
  }
  const confidence = combinedConfidence([...bySource.values()]);
  if (Math.abs(confidence - e.confidence) > 0.02) flags.push("confidence_mismatch");
  const levelA = levelAWeightOf(e.sources);
  if (statusFor(e.type, e.confidence, bySource.size, levelA) !== e.status) flags.push("status_mismatch");
  if (e.destroyed && e.destroyed_confidence !== null && e.destroyed_confidence > e.confidence + 0.02) flags.push("destroyed_confidence_mismatch");
  return { ok: flags.length === 0, flags: [...new Set(flags)] };
}
export function verifyEvent(e: AirEvent, validCodes: Set<string>): WatchdogVerdict {
  const a = alphaCheck(e, validCodes);
  const b = betaCheck(e);
  return {
    verified_by_alpha: a.ok, verified_by_beta: b.ok, alpha_beta_agree: a.ok === b.ok,
    last_check_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    anomaly_flags: [...new Set([...a.flags, ...b.flags])],
  };
}
