import { createHash } from "node:crypto";
import type { AirEvent, EventType, SourceEvidence } from "./types";
import { haversineKm } from "./geo";
import { combinedConfidence, statusFor, levelAWeightOf, THRESHOLD_CONFIRMED, TTL, TTL_DESTROYED } from "./verify";

export const windows: Record<EventType, number> = { drone: 600, missile: 300, alert: 900, all_clear: 900, unknown: 900, drone_destroyed: 900 };
export { TTL, TTL_DESTROYED };
export const normalize = (text: string) => text.replace(/[\u200b-\u200f\u2060\ufeff]/g, "").normalize("NFKC").toLowerCase().replace(/https?:\/\/\S+/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export const textHash = (text: string) => `sha256:${createHash("sha256").update(text).digest("hex")}`;

export function simhash(text: string) {
  const vector = new Array<number>(64).fill(0);
  for (const word of normalize(text).split(" ")) {
    if (!word) continue;
    const hash = createHash("sha256").update(word).digest();
    for (let i = 0; i < 64; i++) vector[i] += hash[Math.floor(i / 8)] & (1 << (i % 8)) ? 1 : -1;
  }
  return `0x${Array.from({ length: 8 }, (_, i) => vector.slice(i * 8, i * 8 + 8).reduce((n, v, j) => n | ((v > 0 ? 1 : 0) << j), 0).toString(16).padStart(2, "0")).join("")}`;
}
export function hamming(a: string, b: string) {
  let n = BigInt(a) ^ BigInt(b), count = 0;
  while (n) { count += Number(n & BigInt(1)); n >>= BigInt(1); }
  return count;
}
export function distanceKm(a: { lat: number | null; lon: number | null }, b: { lat: number | null; lon: number | null }) {
  if (a.lat === null || a.lon === null || b.lat === null || b.lon === null) return Number.POSITIVE_INFINITY;
  return haversineKm([a.lat, a.lon], [b.lat, b.lon]);
}
export function confidence(sources: SourceEvidence[]) {
  const unique = new Map(sources.map((s) => [s.source, s]));
  return combinedConfidence([...unique.values()].map((s) => s.weight_effective));
}
// confirmed needs >= 2 independent sources, or one level-A source at >= 0.85 effective weight (spec 2.3, 1.3).
export function status(kind: string, value: number, sources: SourceEvidence[]) {
  return statusFor(kind, value, new Set(sources.map((s) => s.source)).size, levelAWeightOf(sources));
}
export { THRESHOLD_CONFIRMED };
const TRUSTED_CHANNELS = new Set(["telegram:kpszsu", "telegram:BelgorodDRONE", "telegram:regionbez71", "telegram:rchs_belgorod"]);
export function official(source: string) { return source.startsWith("official:") || TRUSTED_CHANNELS.has(source); }
export function canClear(sources: SourceEvidence[], weights: Record<string, number>) {
  const unique = new Map(sources.map((s) => [s.source, s]));
  if ([...unique.keys()].some((s) => TRUSTED_CHANNELS.has(s) && (weights[s] ?? 0) >= 0.8)) return true;
  const others = [...unique.values()].filter((s) => !TRUSTED_CHANNELS.has(s.source));
  return others.length >= 2 && others.reduce((n, s) => n + s.weight_effective, 0) >= 1;
}
export function classify(text: string): EventType {
  const low = normalize(text);
  if (/отбой|снята|завершена|all clear/.test(low)) return "all_clear";
  if (/сбит|уничтожен|ликвидирован|взорван|детонац|обломк|перехвачен|нейтрализован|подавлен|упал|падение|shot down|destroyed|intercepted|crashed/.test(low)) {
    if (/бпла|дрон|беспилот|uav|геран/.test(low)) return "drone_destroyed";
  }
  if (/бпла|дрон|беспилот|шахед|shahed|uav|геран/.test(low)) return "drone";
  if (/ракет|missile|баллист/.test(low)) return "missile";
  if (/тревог|опасност|угроз|alert|внимани/.test(low)) return "alert";
  return "unknown";
}
export function ttlFor(event: { type: EventType; destroyed: boolean }) {
  return event.destroyed ? TTL_DESTROYED : TTL[event.type] ?? 900;
}
export function matchEvent(a: AirEvent, b: AirEvent) {
  if (a.type !== b.type || a.region_id !== b.region_id) return false;
  const window = (windows[b.type] ?? 900) * 1000;
  if (Math.abs(Date.parse(a.published_at) - Date.parse(b.published_at)) > window) return false;
  return distanceKm(a, b) <= 50;
}
export function quality(uptime: number, latencyMs: number, errorRate: number, duplicateRate: number) {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  return clamp(0.4 * clamp(uptime) + 0.3 * (1 - clamp(latencyMs / 5000)) + 0.2 * (1 - clamp(errorRate)) + 0.1 * (1 - clamp(duplicateRate)));
}
