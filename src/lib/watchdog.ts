import { db } from "@/db";
import { settings } from "@/db/schema";
import { sql } from "drizzle-orm";
import type { WatchdogNode, WatchdogState } from "./types";

// Two mutually verifying watchdogs (Alpha and Beta) publish heartbeats here from the Python worker.
const KEYS = { alpha: "watchdog:alpha", beta: "watchdog:beta" } as const;
export type WatchdogName = keyof typeof KEYS;
const STALE_MS = 90000;

export function isWatchdogName(value: unknown): value is WatchdogName {
  return value === "alpha" || value === "beta";
}

export async function heartbeat(name: WatchdogName, body: Record<string, unknown>) {
  const value = {
    status: typeof body.status === "string" ? body.status : "ok",
    peer_ok: Boolean(body.peer_ok),
    verdict: body.verdict === "green" || body.verdict === "yellow" || body.verdict === "red" ? body.verdict : undefined,
    anomalies: Array.isArray(body.anomalies) ? body.anomalies.slice(-20) : [],
    restarts: typeof body.restarts === "object" && body.restarts !== null ? body.restarts : {},
    consistency: typeof body.consistency === "object" && body.consistency !== null ? body.consistency : {},
    ts: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
  await db.insert(settings).values({ key: KEYS[name], value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  const other = name === "alpha" ? "beta" : "alpha";
  const rows = await db.select().from(settings).where(sql`${settings.key} = ${KEYS[other]}`);
  const otherTs = (rows[0]?.value as { ts?: string } | null)?.ts;
  // Mutual check: the peer must have reported within the timeout, otherwise this watchdog flags it.
  return { peer_fresh: Boolean(otherTs && Date.now() - Date.parse(otherTs) < STALE_MS) };
}

function toNode(row: { value: unknown } | undefined, checks: number): WatchdogNode {
  const v = (row?.value ?? {}) as Record<string, unknown>;
  const ts = typeof v.ts === "string" ? v.ts : null;
  const fresh = ts !== null && Date.now() - Date.parse(ts) < STALE_MS;
  return {
    status: fresh ? (v.status === "degraded" ? "degraded" : "ok") : "stale",
    last_heartbeat_at: ts,
    peer_ok: Boolean(v.peer_ok),
    verdict: v.verdict === "green" || v.verdict === "yellow" || v.verdict === "red" ? v.verdict : undefined,
    checks,
    consistency: (typeof v.consistency === "object" && v.consistency !== null ? v.consistency : {}) as Record<string, number>,
    anomalies: (Array.isArray(v.anomalies) ? v.anomalies : []) as WatchdogNode["anomalies"],
    restarts: (typeof v.restarts === "object" && v.restarts !== null ? v.restarts : {}) as Record<string, number>,
  };
}

export async function watchdogStatus(): Promise<WatchdogState> {
  const rows = await db.select().from(settings).where(sql`${settings.key} in ('watchdog:alpha','watchdog:beta')`);
  const alphaRow = rows.find((r) => r.key === KEYS.alpha);
  const betaRow = rows.find((r) => r.key === KEYS.beta);
  const alpha = toNode(alphaRow, (alphaRow?.value as { checks?: number } | undefined)?.checks ?? 0);
  const beta = toNode(betaRow, (betaRow?.value as { checks?: number } | undefined)?.checks ?? 0);
  const bothFresh = alpha.status !== "stale" && beta.status !== "stale";
  const agree = bothFresh && alpha.peer_ok && beta.peer_ok && (alpha.verdict === undefined || beta.verdict === undefined || alpha.verdict === beta.verdict);
  return { alpha, beta, mutual_ok: agree, conflict: bothFresh && !agree };
}
