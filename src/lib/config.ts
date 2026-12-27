import fs from "node:fs";
import path from "node:path";
import { SCOPE } from "./scope";
import type { FeatureFlags } from "./types";

// backend/config/weights.py is the single source of truth; the active block is parsed, never duplicated.
let cached: Record<string, number> | undefined;
export function sourceWeights(): Record<string, number> {
  if (cached) return cached;
  const file = fs.readFileSync(path.join(process.cwd(), "backend/config/weights.py"), "utf8");
  const block = SCOPE === "ru" ? "RU_WEIGHTS" : "UA_WEIGHTS";
  const body = file.match(new RegExp(`${block}\\s*=\\s*\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
  cached = Object.fromEntries([...body.matchAll(/"((?:official|telegram|aggregator):[^"]+)":\s*([0-9.]+)/g)].map((m) => [m[1], Number(m[2])]));
  return cached;
}
let shadowCached: Set<string> | undefined;
export function shadowChannels(): Set<string> {
  if (shadowCached) return shadowCached;
  const file = fs.readFileSync(path.join(process.cwd(), "backend/config/weights.py"), "utf8");
  shadowCached = new Set([...file.matchAll(/"(telegram:[^"]+)"/g)].map((m) => m[1]).filter((s) => process.env.SHADOW_MODE_CHANNELS?.split(",").includes(s)));
  return shadowCached;
}
export function featureFlags(): FeatureFlags {
  const flags = process.env.FEATURE_FLAGS ? JSON.parse(process.env.FEATURE_FLAGS) : {};
  const disabled = new Set((process.env.DISABLED_SOURCES || "").split(",").filter(Boolean));
  return {
    scope: SCOPE,
    demo_mode: process.env.DEMO_MODE !== "false",
    shadow_mode: process.env.SHADOW_MODE === "true",
    telegram_enabled: process.env.TELEGRAM_ENABLED !== "false",
    official_primary_enabled: SCOPE === "ua" && Boolean(process.env.ALERTS_IN_UA_TOKEN),
    official_backup_enabled: SCOPE === "ua" && Boolean(process.env.UKRAINEALARM_TOKEN),
    consensus_enabled: !disabled.has("consensus"),
    watchdog_enabled: true,
    websocket_enabled: Boolean(process.env.NEXT_PUBLIC_WS_URL),
    mtproto_enabled: Boolean(flags.mtproto_enabled),
    tracking_enabled: flags.tracking_enabled !== false,
    new_consensus: Boolean(flags.new_consensus),
    mock_mode: process.env.MOCK_MODE === "1",
  };
}
export const APP_VERSION = "2.0.0";
export const API_VERSION = "1";
export const CLIENT_VERSION = "1.0.0";
export const MIN_SUPPORTED_CLIENT_VERSION = "1.0.0";
export function utc(date: Date | string | number = new Date()) { return new Date(date).toISOString().replace(/\.\d{3}Z$/, "Z"); }
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Content-Type": "application/json; charset=utf-8", "X-Api-Version": API_VERSION, "Cache-Control": "no-store" } });
}
export function validClient(request: Request) { const v = request.headers.get("X-Client-Version"); return !v || /^\d+\.\d+\.\d+([+-][\w.-]+)?$/.test(v); }
export function clientTooOld(request: Request) {
  const version = request.headers.get("X-Client-Version");
  if (!version) return false; // links opened directly in a browser cannot send headers
  const parse = (v: string) => v.replace(/^v/, "").split(".").map((n) => Number(n) || 0);
  const [a, b, c] = parse(version), [x, y, z] = parse(MIN_SUPPORTED_CLIENT_VERSION);
  return a < x || (a === x && b < y) || (a === x && b === y && c < z);
}
