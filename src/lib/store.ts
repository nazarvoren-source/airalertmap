import { db } from "@/db";
import { events, sourceHealth, clientMetrics } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import type { AirEvent, DashboardData, SourceHealth } from "./types";
import { sourceWeights, featureFlags, utc } from "./config";
import { demoDashboard, demoEvents, getStats } from "./demo";
import { confidence, status, matchEvent, canClear, hamming, distanceKm, ttlFor } from "./consensus";
import { verifyEvent, detectDestroyed, locateDestroyed, detectOrigin, combinedConfidence, levelAWeightOf, statusFor, consistencyGrade, consistencyLabel } from "./verify";
import { regionCodes, priorityCodes } from "./regions";

const validCodes = new Set(Object.values(regionCodes));
let seeded = false;
let seedPromise: Promise<void> | null = null;

export async function seedDemo() {
  if (seeded || !featureFlags().demo_mode) return;
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const rows = demoEvents(sourceWeights());
    await db.insert(events).values(rows.map(toRow)).onConflictDoUpdate({
      target: events.id,
      set: { payload: sql`excluded.payload`, confidence: sql`excluded.confidence`, publishedAt: sql`excluded.published_at`, updatedAt: sql`excluded.updated_at`, expiresAt: sql`excluded.expires_at`, isActive: sql`excluded.is_active` },
    });
    seeded = true;
  })().finally(() => { seedPromise = null; });
  return seedPromise;
}

export function toRow(e: AirEvent) {
  const verified = { ...e, watchdog: verifyEvent(e, validCodes) };
  return { id: e.id, type: e.type, regionId: e.region_id, confidence: e.confidence, isActive: e.is_active, shadowMode: e.shadow_mode, demo: Boolean(e.demo), publishedAt: new Date(e.published_at), updatedAt: new Date(e.updated_at), expiresAt: new Date(e.expires_at), payload: verified };
}

export async function saveEvent(event: AirEvent) {
  const weights = sourceWeights();
  const recent = await db.select().from(events).where(sql`${events.updatedAt} > now() - interval '2 hours'`);
  const existing = recent.filter((r) => r.isActive);
  // Cross-channel dedup: same type within 15 s and SimHash Hamming distance <= 6 merges into one event.
  const match = recent.find((r) => matchEvent(r.payload, event))
    ?? recent.find((r) => r.payload.type === event.type && distanceKm(r.payload, event) <= 50
      && Math.abs(Date.parse(r.payload.published_at) - Date.parse(event.published_at)) <= 15000
      && r.payload.sources[0] && event.sources[0]
      && hamming(r.payload.sources[0].simhash, event.sources[0].simhash) <= 6);
  if (match) {
    const merged: AirEvent = { ...match.payload };
    for (const source of event.sources) {
      if (!merged.sources.some((s) => s.source === source.source && s.message_id === source.message_id)) merged.sources.push(source);
    }
    merged.confidence = confidence(merged.sources);
    merged.status = status(merged.type, merged.confidence, merged.sources);
    merged.updated_at = utc();
    merged.text = event.text;
    merged.text_normalized = event.text_normalized;
    merged.region_priority = priorityCodes.has(merged.region_id);
    if ((merged.type === "drone" || merged.type === "drone_destroyed") && merged.status === "confirmed" && event.lat !== null && event.lon !== null) {
      const last = merged.track[merged.track.length - 1];
      const duplicate = last && distanceKm(last, { lat: event.lat, lon: event.lon }) < 10 && Date.parse(event.published_at) - Date.parse(last.observed_at) < 300000;
      if (!duplicate) merged.track = [...merged.track, { lat: event.lat, lon: event.lon, eta_min: 15, observed_at: event.published_at, confidence: merged.confidence }].slice(-24);
      merged.geo_status = merged.track.length > 1 ? "ok" : "approximate";
      if (merged.track.length > 1 && merged.origin_source === "unknown") {
        const origin = detectOrigin(merged.text, merged.track, merged.lat, merged.lon, [{ name: merged.region, lat: merged.lat ?? 0, lon: merged.lon ?? 0 }]);
        Object.assign(merged, origin);
      }
    }
    const hit = detectDestroyed(event.text, merged.type);
    if (hit && !merged.destroyed) {
      const location = locateDestroyed(event.text, merged.track, {}, merged.lat, merged.lon);
      Object.assign(merged, { destroyed: true, destroyed_type: hit.destroyed_type, destroyed_at: event.published_at, ...location, destroyed_source: event.sources[0]?.source ?? null, destroyed_confidence: combinedConfidence(event.sources.map((s) => s.weight_effective)) });
      merged.expires_at = utc(Date.now() + ttlFor(merged) * 1000);
    } else if (hit && merged.destroyed) {
      merged.destroyed_confidence = combinedConfidence([...merged.sources, ...event.sources].map((s) => s.weight_effective));
      merged.destroyed_disputed = merged.destroyed_disputed || /не подтвердил|опроверг/i.test(event.text);
      if (merged.destroyed_disputed) merged.destroyed_confidence = Math.max(0, (merged.destroyed_confidence ?? 0) - 0.3);
    }
    if (merged.type === "all_clear" && canClear(merged.sources, weights)) {
      for (const row of existing) {
        if (row.payload.region_id === merged.region_id && row.payload.type !== "all_clear") {
          await db.update(events).set({ isActive: false, payload: sql`jsonb_set(${events.payload}, '{is_active}', 'false'::jsonb)` }).where(eq(events.id, row.id));
        }
      }
    }
    await db.update(events).set(toRow(merged)).where(eq(events.id, merged.id));
    return toRow(merged).payload;
  }
  if (event.type === "all_clear" && canClear(event.sources, weights)) {
    for (const row of existing) {
      if (row.payload.region_id === event.region_id && row.payload.type !== "all_clear") {
        await db.update(events).set({ isActive: false, payload: sql`jsonb_set(${events.payload}, '{is_active}', 'false'::jsonb)` }).where(eq(events.id, row.id));
      }
    }
  }
  await db.insert(events).values(toRow(event)).onConflictDoNothing();
  return toRow(event).payload;
}

export async function listEvents() {
  await db.update(events).set({ isActive: false, payload: sql`jsonb_set(${events.payload}, '{is_active}', 'false'::jsonb)` })
    .where(sql`${events.isActive} = true and ${events.expiresAt} < now() and ${events.demo} = false`);
  const rows = await db.select().from(events).orderBy(desc(events.publishedAt)).limit(500);
  return rows.map((r) => r.payload.is_active && !r.demo && r.expiresAt.getTime() < Date.now() ? { ...r.payload, is_active: false } : r.payload);
}

export async function saveSource(source: SourceHealth) {
  const payload: SourceHealth = { ...source, consistency_grade: source.consistency_grade ?? consistencyGrade(source.consistency_score ?? 1), consistency_label: source.consistency_label ?? consistencyLabel(source.consistency_score ?? 1) };
  await db.insert(sourceHealth).values({ source: payload.source, status: payload.status, qualityScore: payload.quality_score, failures: payload.failures, lastSuccessAt: payload.last_success_at ? new Date(payload.last_success_at) : null, updatedAt: new Date(), payload })
    .onConflictDoUpdate({ target: sourceHealth.source, set: { status: payload.status, qualityScore: payload.quality_score, failures: payload.failures, lastSuccessAt: payload.last_success_at ? new Date(payload.last_success_at) : null, updatedAt: new Date(), payload } });
}

export async function getSources(): Promise<SourceHealth[]> {
  const weights = sourceWeights();
  const rows = await db.select().from(sourceHealth);
  return Object.entries(weights).map(([source, weight]) => {
    const saved = rows.find((r) => r.source === source)?.payload as SourceHealth | undefined;
    return saved ?? {
      source, name: source.split(":")[1], type: source.startsWith("aggregator:") ? "aggregator" : source.startsWith("official:") ? "official_api" : "telegram",
      weight_base: weight, quality_score: 1, consistency_score: 1, consistency_grade: "green", consistency_label: "ok",
      status: source.startsWith("official:") ? "not_configured" : "offline", last_success_at: null, latency_ms: 0,
      latency_median_ms: 0, latency_p95_ms: 0, error: source.startsWith("official:") ? "Требуется API-ключ" : "Ожидание первого опроса",
      failures: 0, circuit_open: false, retry_at: null, shadow_mode: false, source_url: source.startsWith("telegram:") ? `https://t.me/${source.slice(9)}` : "",
    };
  });
}

export async function getDashboard(): Promise<DashboardData> {
  const flags = featureFlags();
  const demo = demoDashboard(sourceWeights());
  if (flags.demo_mode) {
    try {
      await seedDemo();
      const saved = (await listEvents()).filter((e) => e.demo);
      if (saved.length) return { ...demo, events: saved, stats: { ...getStats(saved, demo.sources), latency_median_ms: demo.stats.latency_median_ms, latency_p95_ms: demo.stats.latency_p95_ms, client_display_latency_ms: demo.stats.client_display_latency_ms, uptime_percent: demo.stats.uptime_percent } };
    } catch { /* the UI stays usable before the schema is applied */ }
    return demo;
  }
  try {
    const [all, sources, metrics] = await Promise.all([
      listEvents(), getSources(), db.select().from(clientMetrics).orderBy(desc(clientMetrics.createdAt)).limit(100),
    ]);
    const stats = getStats(all, sources);
    const latencies = sources.filter((s) => s.latency_median_ms).map((s) => s.latency_median_ms).sort((a, b) => a - b);
    stats.latency_median_ms = latencies[Math.floor(latencies.length / 2)] ?? 0;
    stats.latency_p95_ms = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
    const clientLatencies = metrics.map((m) => m.displayLatencyMs).sort((a, b) => a - b);
    stats.client_display_latency_ms = clientLatencies[Math.floor(clientLatencies.length / 2)] ?? 0;
    stats.uptime_percent = sources.length ? Math.round(sources.filter((s) => s.status === "online").length / sources.length * 10000) / 100 : 0;
    return { events: all, sources, stats, features: flags, watchdog: null, last_success_at: sources.map((s) => s.last_success_at).filter(Boolean).sort((a, b) => (b ?? "").localeCompare(a ?? ""))[0] ?? null };
  } catch {
    return { ...demo, events: [], features: flags, watchdog: null, stats: { ...demo.stats, active: 0, drones: 0, confirmed: 0, alerts: 0, missiles: 0, destroyed: 0, priority_events: 0, sources_online: 0, latency_median_ms: 0, latency_p95_ms: 0, client_display_latency_ms: 0, uptime_percent: 0 } };
  }
}
export { statusFor, levelAWeightOf };
