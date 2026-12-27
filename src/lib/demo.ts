import type { AirEvent, DashboardData, EventType, SourceEvidence, SourceHealth, Stats, TrackPoint } from "./types";
import { regionCodes, priorityRank, priorityCodes, regions } from "./regions";
import { utc, shadowChannels } from "./config";
import { verifyEvent, detectOrigin, detectDestroyed, locateDestroyed, effectiveWeight, combinedConfidence, statusFor, levelAWeightOf, consistencyGrade, consistencyLabel, destroyedDisputed } from "./verify";
import { SCOPE } from "./scope";

// Demo data is always labelled (text + `demo` flag). It never impersonates a real alert.
type Tpl = {
  region: string; type: EventType; minutes: number; names: string[]; title: string;
  track?: [number, number][]; destroyed?: boolean; consistency?: number; quality?: number;
};

const settlements: Record<string, { lat: number; lon: number }> = Object.fromEntries(regions.map((r) => [r.city.toLowerCase().slice(0, 6), { lat: r.lat, lon: r.lon }]));
const validCodes = new Set(Object.values(regionCodes));

const ruTemplates: Tpl[] = [
  { region: "RU-ROS", type: "drone", minutes: 2, names: ["telegram:radarrossiirf", "telegram:radar_rostov", "aggregator:drone-radar"], title: "БПЛА курс на Ростов-на-Дону со стороны границы", track: [[47.9, 38.6], [47.6, 39.1], [47.24, 39.7]] },
  { region: "RU-BEL", type: "drone_destroyed", minutes: 5, names: ["telegram:BelgorodDRONE", "telegram:rchs_belgorod"], title: "БПЛА сбит ПВО в районе Белгорода, обломки упали на пустыре", destroyed: true, track: [[50.9, 36.2], [50.6, 36.58]] },
  { region: "RU-KDA", type: "drone", minutes: 8, names: ["telegram:radar_krasnodar", "telegram:mymoscow_radar"], title: "Дрон движется на Краснодар", track: [[45.6, 38.3], [45.3, 38.6], [45.04, 38.97]] },
  { region: "RU-KRS", type: "alert", minutes: 11, names: ["telegram:radar_kursk", "telegram:radarrossiirf"], title: "Воздушная тревога в Курской области" },
  { region: "RU-BRY", type: "drone", minutes: 14, names: ["telegram:radar_bryansk"], title: "Сообщение о БПЛА над Брянской областью" },
  { region: "RU-VOR", type: "missile", minutes: 17, names: ["telegram:radarrossiirf", "aggregator:migalka"], title: "Ракетная опасность в Воронежской области" },
  { region: "RU-SMO", type: "drone_destroyed", minutes: 21, names: ["telegram:radarrossiirf", "telegram:Supernova_plus"], title: "БПЛА взорвался в районе Смоленска, место падения уточняется", destroyed: true, track: [[55.1, 31.4], [54.79, 32.03]] },
  { region: "RU-MOS", type: "drone", minutes: 25, names: ["telegram:mymoscow_radar", "telegram:radar_msk", "aggregator:bplarussia"], title: "Группа БПЛА летит в сторону Подмосковья", track: [[55.9, 36.6], [55.7, 37.0], [55.5, 37.5]] },
  { region: "RU-TUL", type: "alert", minutes: 29, names: ["telegram:regionbez71"], title: "Опасность БПЛА в Тульской области" },
  { region: "RU-KDA", type: "drone_destroyed", minutes: 34, names: ["telegram:BelgorodDRONE", "telegram:channel_Belgorodbplaa"], title: "Дрон перехвачен над Краснодарским краем", destroyed: true, track: [[45.4, 38.4], [45.05, 38.95]] },
  { region: "RU-ROS", type: "all_clear", minutes: 40, names: ["telegram:rchs_belgorod", "telegram:radar_rostov"], title: "Отбой опасности в Ростовской области" },
  { region: "RU-SAR", type: "drone", minutes: 46, names: ["telegram:vrv_radar"], title: "Единичное сообщение о БПЛА над Саратовской областью" },
  { region: "RU-TA", type: "alert", minutes: 52, names: ["telegram:LPRalarm"], title: "Сообщение о тревоге в Татарстане требует проверки" },
  { region: "RU-SVE", type: "drone", minutes: 58, names: ["telegram:radar_ural", "telegram:Exilenova_plus"], title: "БПЛА в Свердловской области" },
];

const uaTemplates: Tpl[] = [
  { region: "odessa", type: "drone", minutes: 1, names: ["telegram:war_monitor", "telegram:monitor_ukr"], title: "БПЛА в направлении Одессы" },
  { region: "kharkiv", type: "alert", minutes: 3, names: ["telegram:kpszsu"], title: "Воздушная тревога в области" },
  { region: "dnipropetrovsk", type: "missile", minutes: 5, names: ["telegram:kpszsu", "telegram:war_monitor"], title: "Ракетная опасность" },
  { region: "mykolaiv", type: "drone", minutes: 7, names: ["telegram:vrv_radar", "telegram:vanek_nikolaev"], title: "Группа БПЛА в акватории" },
  { region: "vinnytsia", type: "all_clear", minutes: 48, names: ["telegram:kpszsu", "telegram:monitor_ukr"], title: "Отбой воздушной тревоги" },
];

export function demoEvents(weights: Record<string, number>): AirEvent[] {
  const now = Date.now();
  const templates = SCOPE === "ru" ? ruTemplates : uaTemplates;
  const events: AirEvent[] = [];
  templates.forEach((t, i) => {
    const region = regions.find((r) => r.id === t.region);
    if (!region) return;
    const published = utc(now - t.minutes * 60000);
    const received = utc(now - t.minutes * 60000 + 850);
    const priority = priorityCodes.has(region.id);
    const track: TrackPoint[] = (t.track ?? []).map(([lat, lon], index) => ({ lat, lon, eta_min: 15 * (index + 1), observed_at: utc(now - (t.minutes + 4 - index) * 60000), confidence: 0.8 }));
    const sources: SourceEvidence[] = t.names.map((name, j) => {
      const weightBase = weights[name] ?? 0.6;
      const quality = t.quality ?? (j === 0 ? 0.98 : 0.93);
      const consistency = t.consistency ?? (i % 5 === 4 ? 0.62 : 0.96);
      const computed = effectiveWeight(name, weightBase, quality, consistency, t.title, { region_priority: priority, multi_report: t.names.length >= 2, destroyed: t.destroyed });
      return {
        source: name, source_type: name.startsWith("aggregator:") ? "aggregator" : name.startsWith("official:") ? "official_api" : "telegram",
        weight_base: weightBase, quality_score: quality, consistency_score: consistency, ...computed,
        message_id: `demo-${i}-${j}`, source_url: name.startsWith("telegram:") ? `https://t.me/${name.slice(9)}` : "",
        published_at: published, received_at: received, latency_ms: 640 + j * 130,
        text_hash: `sha256:${(i + 1).toString(16).padStart(64, "0")}`, simhash: `0x${(i + 1).toString(16).padStart(16, "0")}`,
      };
    });
    const confidence = combinedConfidence(sources.map((s) => s.weight_effective));
    const status = statusFor(t.type, confidence, new Set(sources.map((s) => s.source)).size, levelAWeightOf(sources));
    const destroyedHit = t.destroyed ? detectDestroyed(t.title, t.type) : null;
    const location = t.destroyed ? locateDestroyed(t.title, track, settlements, region.lat, region.lon) : null;
    const origin = detectOrigin(t.title, track, region.lat, region.lon, regions);
    const base: AirEvent = {
      schema_version: 2, id: `00000000-0000-4000-8000-${(i + 1).toString(16).padStart(12, "0")}`, type: t.type,
      severity: t.type === "missile" ? "high" : t.type.startsWith("drone") ? "medium" : "low", confidence, status, sources,
      region: region.name, region_id: region.id, region_priority: priority, region_priority_rank: priorityRank[region.id] ?? 99,
      settlement: region.city, lat: region.lat, lon: region.lon,
      geo_status: track.length ? "ok" : "approximate", geo_confidence: track.length ? 0.92 : 0.6,
      origin_lat: origin.origin_lat, origin_lon: origin.origin_lon, origin_source: origin.origin_source, origin_label: origin.origin_label,
      track: status === "confirmed" ? track : [],
      destroyed: Boolean(destroyedHit), destroyed_type: destroyedHit?.destroyed_type ?? null,
      destroyed_at: destroyedHit ? published : null,
      destroyed_lat: location?.destroyed_lat ?? null, destroyed_lon: location?.destroyed_lon ?? null,
      destroyed_location_source: location?.destroyed_location_source ?? null,
      destroyed_geo_confidence: location?.destroyed_geo_confidence ?? null,
      destroyed_confidence: destroyedHit ? combinedConfidence(sources.map((s) => s.weight_effective)) : null,
      destroyed_source: destroyedHit ? sources[0]?.source ?? null : null,
      destroyed_disputed: destroyedHit ? destroyedDisputed(t.title) : false,
      text: `${t.title}. ${region.name}. [Демонстрационные данные — не используются для оповещения]`,
      text_normalized: t.title.toLowerCase(), published_at: published, first_seen_at: received, updated_at: received,
      expires_at: utc(now + (destroyedHit ? 7200 : t.type === "alert" ? 5400 : 2700) * 1000),
      is_active: t.type !== "all_clear",
      watchdog: { verified_by_alpha: true, verified_by_beta: true, alpha_beta_agree: true, last_check_at: utc(now), anomaly_flags: [] },
      shadow_mode: shadowChannels().has(sources[0]?.source ?? ""), degraded: false, stale: false, demo: true,
    };
    events.push({ ...base, watchdog: verifyEvent(base, validCodes) });
  });
  return events;
}

export function demoSources(weights: Record<string, number>): SourceHealth[] {
  return Object.entries(weights).map(([source, weight], i) => {
    const consistency = i % 6 === 5 ? 0.44 : i % 4 === 3 ? 0.78 : 0.97;
    const shadow = shadowChannels().has(source);
    return {
      source, name: source.split(":")[1], type: source.startsWith("aggregator:") ? "aggregator" : source.startsWith("official:") ? "official_api" : "telegram",
      weight_base: weight, quality_score: i < 10 ? 0.97 : 0.86, consistency_score: consistency,
      consistency_grade: consistencyGrade(consistency), consistency_label: consistencyLabel(consistency),
      status: i < 10 ? "online" : i === 10 ? "degraded" : "offline",
      last_success_at: i < 10 ? utc(Date.now() - i * 1000) : null, latency_ms: 620 + i * 95,
      latency_median_ms: 700 + i * 70, latency_p95_ms: 1150 + i * 120,
      error: i >= 10 ? "Демонстрационный статус источника" : null, failures: i >= 10 ? 1 : 0,
      circuit_open: false, retry_at: null, shadow_mode: shadow, source_url: source.startsWith("telegram:") ? `https://t.me/${source.slice(9)}` : "",
    };
  });
}

export function getStats(events: AirEvent[], sources: SourceHealth[]): Stats {
  const active = events.filter((e) => e.is_active && e.confidence >= 0.5 && !e.shadow_mode);
  return {
    active: active.length, drones: active.filter((e) => e.type === "drone" || e.type === "drone_destroyed").length,
    confirmed: active.filter((e) => e.status === "confirmed").length, alerts: active.filter((e) => e.type === "alert").length,
    missiles: active.filter((e) => e.type === "missile").length, destroyed: events.filter((e) => e.destroyed).length,
    priority_events: active.filter((e) => e.region_priority).length,
    sources_online: sources.filter((s) => s.status === "online").length, sources_total: sources.length,
    latency_median_ms: 0, latency_p95_ms: 0, client_display_latency_ms: 0, uptime_percent: 0,
  };
}

export function demoDashboard(weights: Record<string, number>): DashboardData {
  const events = demoEvents(weights);
  const sources = demoSources(weights);
  return {
    events, sources,
    stats: { ...getStats(events, sources), latency_median_ms: 780, latency_p95_ms: 1320, client_display_latency_ms: 420, uptime_percent: 99.9 },
    features: { scope: SCOPE, demo_mode: true, shadow_mode: false, telegram_enabled: true, official_primary_enabled: false, official_backup_enabled: false, consensus_enabled: true, watchdog_enabled: true, websocket_enabled: false, mtproto_enabled: false, tracking_enabled: true, new_consensus: true, mock_mode: false },
    last_success_at: utc(), watchdog: null,
  };
}
