import type { Scope } from "./scope";

export type EventType = "alert" | "drone" | "missile" | "all_clear" | "unknown" | "drone_destroyed";
export type EventStatus = "confirmed" | "probable" | "unconfirmed";
export type SourceType = "telegram" | "official_api" | "aggregator" | "uavradar" | "drone_radar";
export type OriginSource = "text" | "track" | "border" | "border_default" | "unknown";
export type DestroyedType = "shot_down" | "exploded" | "crashed" | "intercepted" | "destroyed";
export type DestroyedLocationSource = "text" | "media_geotag" | "last_track_point" | "settlement_center" | "border_reconstruction" | "unknown";

export interface SourceEvidence {
  source: string; source_type: SourceType; weight_base: number; quality_score: number;
  consistency_score: number; specialization_bonus: number; track_bonus: number; multi_bonus: number;
  priority_bonus: number; destroyed_bonus: number; conflict_penalty: number; weight_effective: number;
  message_id: string; source_url: string; published_at: string; received_at: string; latency_ms: number;
  text_hash: string; simhash: string; user_trusted?: boolean;
}
export interface TrackPoint { lat: number; lon: number; eta_min: number; observed_at: string; confidence: number }
export interface WatchdogVerdict {
  verified_by_alpha: boolean; verified_by_beta: boolean; alpha_beta_agree: boolean;
  last_check_at: string; anomaly_flags: string[];
}
export interface AirEvent {
  schema_version: number; id: string; type: EventType; severity: "low" | "medium" | "high";
  confidence: number; status: EventStatus; sources: SourceEvidence[]; region: string; region_id: string;
  region_priority: boolean; region_priority_rank: number; settlement: string;
  lat: number | null; lon: number | null; geo_status: "ok" | "approximate" | "invalid" | "unknown"; geo_confidence: number;
  origin_lat: number | null; origin_lon: number | null; origin_source: OriginSource; origin_label: string | null;
  track: TrackPoint[];
  destroyed: boolean; destroyed_type: DestroyedType | null; destroyed_at: string | null;
  destroyed_lat: number | null; destroyed_lon: number | null;
  destroyed_location_source: DestroyedLocationSource | null; destroyed_geo_confidence: number | null;
  destroyed_confidence: number | null; destroyed_source: string | null; destroyed_disputed: boolean;
  text: string; text_normalized: string; published_at: string; first_seen_at: string; updated_at: string;
  expires_at: string; is_active: boolean; watchdog: WatchdogVerdict; shadow_mode: boolean; degraded: boolean;
  stale: boolean; demo?: boolean; hidden_by_user_trust?: boolean;
}
export interface SourceHealth {
  source: string; name: string; type: string; weight_base: number; quality_score: number; consistency_score: number;
  consistency_grade: "green" | "yellow" | "orange" | "red"; consistency_label: "ok" | "unstable" | "unreliable";
  status: "online" | "offline" | "degraded" | "not_configured"; last_success_at: string | null;
  latency_ms: number; latency_median_ms: number; latency_p95_ms: number; latency_samples?: number[];
  error: string | null; failures: number; circuit_open: boolean; retry_at: string | null; shadow_mode: boolean; source_url: string;
}
export interface AppSettings {
  sound: boolean; notifications: boolean; region: string; highConfidenceOnly: boolean; tracks: boolean; labels: boolean;
  compact: boolean; provider: "yandex" | "2gis" | "osm"; mapMode: "2d" | "3d"; theme: "dark" | "light"; yandexKey: string;
  animationSpeed: 1 | 10 | 60 | 300; explosionAnimation: "flame" | "circle" | "both" | "off";
  originLine: boolean; distanceCounter: boolean; batterySaver: boolean; destroyedSound: boolean; icon3d: boolean; trail: boolean; showHiddenByTrust: boolean;
}
export interface FeatureFlags {
  scope: Scope; demo_mode: boolean; shadow_mode: boolean; telegram_enabled: boolean; official_primary_enabled: boolean;
  official_backup_enabled: boolean; consensus_enabled: boolean; watchdog_enabled: boolean; websocket_enabled: boolean;
  mtproto_enabled: boolean; tracking_enabled: boolean; new_consensus: boolean; mock_mode: boolean;
}
export interface Region {
  id: string; name: string; federal_district: string; lat: number; lon: number; zoom: number;
  priority: boolean; priority_rank: number; chip_city: string | null;
}
export interface Stats {
  active: number; drones: number; confirmed: number; alerts: number; missiles: number; destroyed: number;
  sources_online: number; sources_total: number; latency_median_ms: number; latency_p95_ms: number;
  client_display_latency_ms: number; uptime_percent: number; priority_events: number;
}
export interface DashboardData {
  events: AirEvent[]; sources: SourceHealth[]; stats: Stats; features: FeatureFlags;
  last_success_at: string | null; watchdog: WatchdogState | null;
}
export interface WatchdogNode {
  status: "ok" | "degraded" | "stale"; last_heartbeat_at: string | null; peer_ok: boolean;
  anomalies: { at: string; task: string; reason: string }[]; restarts: Record<string, number>;
  verdict?: "green" | "yellow" | "red"; checks?: number; consistency?: Record<string, number>;
}
export interface WatchdogState { alpha: WatchdogNode; beta: WatchdogNode; mutual_ok: boolean; conflict: boolean }
