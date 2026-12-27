import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { clientMetrics } from "@/db/schema";
import { getDashboard, listEvents, saveSource } from "./store";
import { pollSources } from "./ingest";
import { json, validClient, sourceWeights, clientTooOld, MIN_SUPPORTED_CLIENT_VERSION } from "./config";
import { parseTrustHeader, applyTrustToEvent } from "./trust-server";
import { ruRegions, priorityRegions, REGION_SOURCES } from "./regions";
import { publishRepository } from "./github";
import { heartbeat, isWatchdogName, watchdogStatus } from "./watchdog";

export async function apiGet(request: Request, route: string, id?: string) {
  if (!validClient(request)) return json({ error: "X-Client-Version must be semver (e.g. 1.0.0)" }, 400);
  if (clientTooOld(request)) return json({ error: "Upgrade Required", min_version: MIN_SUPPORTED_CLIENT_VERSION, download_url: "/downloads/airguard.apk" }, 426);
  const url = new URL(request.url);
  if (route === "dashboard") { 
    await pollSources().catch(() => {});
    const dashboard = await getDashboard();
    const selected = parseTrustHeader(request.headers.get("X-User-Trusted-Sources"));
    if (!selected) return json({ ...dashboard, hidden_by_user_trust: 0 });
    const results = dashboard.events.map((event) => applyTrustToEvent(event, selected));
    const keepHidden = request.headers.get("X-Show-Hidden-By-Trust") === "1";
    const events = results.filter((r) => r.visible || keepHidden).map((r) => r.visible ? r.event : { ...r.event, hidden_by_user_trust: true });
    return json({ ...dashboard, events, hidden_by_user_trust: results.filter((r) => !r.visible).length });
  }
  if (route === "watchdog") return json(await watchdogStatus());
  const data = await getDashboard();
  if (route === "regions") return json({ regions: ruRegions, total: ruRegions.length, default_view: { lat: 50, lon: 37.5, zoom: 6 } });
  if (route.startsWith("regions/") && route.endsWith("/sources")) {
    const regionId = route.split("/")[1];
    const known = ruRegions.some((r) => r.id === regionId);
    if (!known) return json({ error: "Region not found" }, 404);
    const coverage = REGION_SOURCES[regionId] ?? [];
    const all = data.sources.map((source) => ({ ...source, covers: coverage.includes(source.source) || source.type === "aggregator" || source.source === "telegram:radarrossiirf" }));
    return json({ region_id: regionId, sources: all, total: all.length });
  }
  if (route === "regions/priority") return json({ regions: priorityRegions, total: priorityRegions.length });
  if (route === "features") return json(data.features);
  if (route === "stats") return json({ ...data.stats, sources: data.sources.map((s) => ({ source: s.source, latency_median_ms: s.latency_median_ms, latency_p95_ms: s.latency_p95_ms })) });
  if (route === "health/sources") return json({ sources: data.sources, last_success_at: data.last_success_at, watchdog: await watchdogStatus() });
  if (route === "events" || route === "events/active" || route === "events/confirmed" || route === "events/destroyed") {
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 200));
    const since = url.searchParams.get("since");
    let all = data.features.demo_mode ? data.events : await listEvents();
    if (since && !isNaN(Date.parse(since))) all = all.filter((e) => e.updated_at > since);
    if (route.endsWith("active")) all = all.filter((e) => e.is_active && e.confidence >= 0.5 && !e.shadow_mode);
    if (route.endsWith("confirmed")) all = all.filter((e) => e.is_active && e.confidence >= 0.75 && e.status === "confirmed" && !e.shadow_mode);
    if (route.endsWith("destroyed")) all = all.filter((e) => e.destroyed && e.is_active && !e.shadow_mode);
    all = [...all].sort((a, b) => b.published_at.localeCompare(a.published_at) || b.id.localeCompare(a.id));
    const cursor = url.searchParams.get("cursor");
    if (cursor) {
      try {
        const c = JSON.parse(Buffer.from(cursor, "base64url").toString());
        if (!c.published_at || !c.id) throw new Error("bad cursor");
        all = all.filter((e) => e.published_at < c.published_at || (e.published_at === c.published_at && e.id < c.id));
      } catch { return json({ error: "Invalid cursor" }, 400); }
    }
    // User trust (spec 4.3.3): the server recomputes confidence over the selected sources only.
    const trusted = parseTrustHeader(request.headers.get("X-User-Trusted-Sources"));
    const showHidden = request.headers.get("X-Show-Hidden-By-Trust") === "1";
    let hiddenByTrust = 0;
    if (trusted) {
      const adjusted: typeof all = [];
      for (const event of all) {
        const result = applyTrustToEvent(event, trusted);
        if (result.visible) adjusted.push(result.event);
        else { hiddenByTrust += 1; if (showHidden) adjusted.push({ ...result.event, hidden_by_user_trust: true }); }
      }
      all.splice(0, all.length, ...adjusted);
    }
    const items = all.slice(0, limit);
    const last = items[items.length - 1];
    return json({ events: items, next_cursor: all.length > limit && last ? Buffer.from(JSON.stringify({ published_at: last.published_at, id: last.id })).toString("base64url") : null, total: all.length, hidden_by_user_trust: hiddenByTrust, user_trusted_sources: trusted ? trusted.size : null });
  }
  if (route === "event") { const event = data.events.find((e) => e.id === id); return event ? json(event) : json({ error: "Event not found" }, 404); }
  return json({ error: "Not found" }, 404);
}

export async function apiPost(request: Request, route: string) {
  if (!validClient(request)) return json({ error: "X-Client-Version must be semver (e.g. 1.0.0)" }, 400);
  const workerKey = request.headers.get("X-Worker-Key");
  if (route === "client-metrics") {
    try {
      const body = await request.json();
      const values = Array.isArray(body.metrics) ? body.metrics : [body];
      const rows = values.slice(0, 100)
        .filter((v: { display_latency_ms: number }) => Number.isInteger(v.display_latency_ms) && v.display_latency_ms >= 0 && v.display_latency_ms <= 600000)
        .map((v: { display_latency_ms: number }) => ({ id: randomUUID(), displayLatencyMs: v.display_latency_ms, clientVersion: request.headers.get("X-Client-Version") ?? "unknown" }));
      if (rows.length) await db.insert(clientMetrics).values(rows);
      return json({ accepted: rows.length });
    } catch { return json({ error: "Invalid metrics" }, 400); }
  }
  if (route === "health/sources") {
    if (process.env.WORKER_KEY && workerKey !== process.env.WORKER_KEY) return json({ error: "Unauthorized" }, 401);
    try {
      const b = await request.json();
      if (typeof b.source !== "string" || !(b.source in sourceWeights())) return json({ error: "Invalid source" }, 400);
      await saveSource(b);
      return json({ accepted: true });
    } catch { return json({ error: "Invalid source health" }, 400); }
  }
  if (route === "watchdog/heartbeat") {
    if (process.env.WORKER_KEY && workerKey !== process.env.WORKER_KEY) return json({ error: "Unauthorized" }, 401);
    try {
      const b = await request.json();
      if (!isWatchdogName(b.name)) return json({ error: "name must be alpha or beta" }, 400);
      await heartbeat(b.name, b);
      return json({ accepted: true, name: b.name });
    } catch { return json({ error: "Invalid heartbeat" }, 400); }
  }
  if (route === "github/publish") {
    try { const body = await request.json(); return json(await publishRepository(body.token, body.name || "airguard-ukraine", body.description)); }
    catch (e) { return json({ error: e instanceof Error ? e.message : "GitHub publication failed" }, 400); }
  }
  return json({ error: "Not found" }, 404);
}
