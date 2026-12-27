import type { AirEvent, SourceHealth } from "./types";
import { LEVEL_A } from "./verify";

// Client-side mirror of backend/app/user_prefs/trust.py (spec 4.3).
export const TRUST_STORAGE_KEY = "user_trusted_sources";
export const TRUST_PRESET_KEY = "user_trust_preset";
export const TRUST_SHOW_HIDDEN_KEY = "user_trust_show_hidden";
export type TrustPreset = "all" | "official" | "priority" | "strict" | "custom";

export const PRIORITY_REGION_IDS = ["RU-ROS", "RU-KDA", "RU-BEL", "RU-BRY", "RU-KRS", "RU-VOR", "RU-SMO"];
export const REGION_SOURCES: Record<string, string[]> = {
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
};
export const PRIORITY_SOURCES = [...new Set([...PRIORITY_REGION_IDS.flatMap((id) => REGION_SOURCES[id] ?? []), "aggregator:bplarussia", "aggregator:drone-radar", "aggregator:migalka"])];

export function loadTrusted(): string[] | null {
  try {
    const raw = localStorage.getItem(TRUST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed.filter((s) => typeof s === "string") : null;
  } catch { return null; }
}
export function saveTrusted(sources: string[] | null, preset: TrustPreset) {
  if (sources) localStorage.setItem(TRUST_STORAGE_KEY, JSON.stringify(sources));
  else localStorage.removeItem(TRUST_STORAGE_KEY);
  localStorage.setItem(TRUST_PRESET_KEY, preset);
}
export function loadPreset(): TrustPreset {
  const value = localStorage.getItem(TRUST_PRESET_KEY);
  return value === "official" || value === "priority" || value === "strict" || value === "custom" ? value : "all";
}
export function loadShowHidden() { return localStorage.getItem(TRUST_SHOW_HIDDEN_KEY) === "1"; }
export function saveShowHidden(value: boolean) { localStorage.setItem(TRUST_SHOW_HIDDEN_KEY, value ? "1" : "0"); }

export function presetSources(preset: TrustPreset, sources: SourceHealth[]): string[] {
  if (preset === "all") return sources.map((s) => s.source);
  if (preset === "official") return sources.filter((s) => LEVEL_A.has(s.source) || s.type === "official_api").map((s) => s.source);
  if (preset === "priority") return sources.filter((s) => PRIORITY_SOURCES.includes(s.source)).map((s) => s.source);
  if (preset === "strict") return sources.filter((s) => LEVEL_A.has(s.source) || (s.type === "telegram" && s.consistency_score >= 0.9)).map((s) => s.source);
  return loadTrusted() ?? sources.map((s) => s.source);
}

export function trustHeader(selected: string[] | null) {
  return selected && selected.length ? selected.join(",") : "";
}

export function combinedConfidence(weights: number[]) {
  return Math.max(0, Math.min(1, 1 - weights.reduce((n, w) => n * (1 - Math.max(0, Math.min(1, w))), 1)));
}

export interface TrustResult { visible: boolean; confidence: number; status: AirEvent["status"]; trustedCount: number; totalWeight: number }

// Recompute confidence/status over the selected sources only (spec 4.3.2).
export function applyTrust(event: AirEvent, selected: string[] | null): TrustResult {
  if (!selected || !selected.length) {
    return { visible: true, confidence: event.confidence, status: event.status, trustedCount: event.sources.length, totalWeight: event.sources.reduce((n, s) => n + s.weight_effective, 0) };
  }
  const trusted = event.sources.filter((s) => selected.includes(s.source));
  if (!trusted.length) return { visible: false, confidence: 0, status: "unconfirmed", trustedCount: 0, totalWeight: 0 };
  const confidence = combinedConfidence(trusted.map((s) => s.weight_effective));
  const unique = new Set(trusted.map((s) => s.source)).size;
  const levelA = Math.max(0, ...trusted.filter((s) => LEVEL_A.has(s.source)).map((s) => s.weight_effective));
  const threshold = event.type === "drone" ? 0.7 : event.type === "drone_destroyed" ? 0.65 : 0.75;
  const status = confidence >= threshold && (unique >= 2 || levelA >= 0.85) ? "confirmed" : confidence >= 0.5 ? "probable" : "unconfirmed";
  return { visible: true, confidence, status, trustedCount: unique, totalWeight: trusted.reduce((n, s) => n + s.weight_effective, 0) };
}

export function filterByTrust(events: AirEvent[], selected: string[] | null, showHidden: boolean) {
  const visible: AirEvent[] = [];
  let hidden = 0;
  for (const event of events) {
    const result = applyTrust(event, selected);
    if (result.visible) {
      visible.push(selected && selected.length ? { ...event, confidence: result.confidence, status: result.status } : event);
    } else {
      hidden += 1;
      if (showHidden) visible.push({ ...event, hidden_by_user_trust: true });
    }
  }
  return { visible, hidden };
}
