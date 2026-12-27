import type { AirEvent } from "./types";
import { LEVEL_A, combinedConfidence, statusFor, levelAWeightOf } from "./verify";

// Server-side mirror of backend/app/user_prefs/trust.py (spec 4.3.3).
export function parseTrustHeader(value: string | null): Set<string> | null {
  if (!value) return null;
  const selected = new Set(value.split(",").map((part) => part.trim()).filter(Boolean));
  return selected.size ? selected : null;
}

export interface TrustResult { visible: boolean; event: AirEvent }

export function applyTrustToEvent(event: AirEvent, selected: Set<string>): TrustResult {
  const sources = event.sources.map((s) => ({ ...s, user_trusted: selected.has(s.source) }));
  const trusted = sources.filter((s) => s.user_trusted);
  if (!trusted.length) return { visible: false, event: { ...event, sources } };
  const confidence = combinedConfidence(trusted.map((s) => s.weight_effective));
  const status = statusFor(event.type, confidence, new Set(trusted.map((s) => s.source)).size, levelAWeightOf(trusted));
  return { visible: true, event: { ...event, sources, confidence, status } };
}
