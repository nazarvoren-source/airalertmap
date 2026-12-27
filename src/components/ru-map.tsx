"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import type * as MapLibre from "maplibre-gl";

// MapLibre ships a web worker that some bundlers do not emit; load the library from a CDN at runtime instead.
const GL_SOURCES = ["https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js", "https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.js", "https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.js"];
type GlLib = typeof MapLibre;
let glPromise: Promise<GlLib> | null = null;
function loadMapLibre(): Promise<GlLib> {
  const existing = (window as { maplibregl?: GlLib }).maplibregl;
  if (existing) return Promise.resolve(existing);
  if (glPromise) return glPromise;
  glPromise = (async () => {
    for (const src of GL_SOURCES) {
      try {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          script.src = src; script.async = true;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error(`maplibre load failed: ${src}`));
          document.head.appendChild(script);
        });
        const loaded = (window as { maplibregl?: GlLib }).maplibregl;
        if (loaded) return loaded;
      } catch { /* try the next mirror */ }
    }
    throw new Error("MapLibre GL unavailable");
  })();
  return glPromise;
}
import "leaflet/dist/leaflet.css";
import "maplibre-gl/dist/maplibre-gl.css";
import { Layers3, Map as MapIcon, AlertTriangle, X, Flame } from "lucide-react";
import type { AirEvent, AppSettings } from "@/lib/types";
import type { RegionOption } from "@/lib/regions";
import { DEFAULT_VIEW, priorityRegions, regionByCode } from "@/lib/regions";
import { haversineKm, azimuthOf } from "@/lib/geo";
import { NIGHT, tileLayer } from "@/lib/night-tiles";
import { flightPath, strands } from "@/lib/flight";
import { destroyedDisplay, DESTROYED_LABEL } from "@/lib/verify";
import { useI18n } from "./i18n";

// Provider chain (spec 4.1.1, 25): Yandex -> 2GIS -> OSM. A provider is skipped for 5 min after repeated tile errors.
export const PROVIDERS = {
  yandex: { name: "Яндекс Карты", url: "https://core-renderer-tiles.maps.yandex.net/tiles?l=map&v=4.2.1&x={x}&y={y}&z={z}&scale=1&lang=ru_RU&projection=web_mercator", attribution: "© Яндекс", maxZoom: 19, minZoom: 3 },
  gis2: { name: "2ГИС", url: process.env.NEXT_PUBLIC_2GIS_TILES ?? "", attribution: "© 2ГИС", maxZoom: 18, minZoom: 3 },
  osm: { name: "OSM", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: "© OpenStreetMap", maxZoom: 19, minZoom: 3 },
} as const;
export type ProviderKey = keyof typeof PROVIDERS;
export type SettingsProvider = "yandex" | "2gis" | "osm";
const FROM_SETTINGS: Record<SettingsProvider, ProviderKey> = { yandex: "yandex", "2gis": "gis2", osm: "osm" };
const ORDER: ProviderKey[] = ["yandex", "gis2", "osm"];
const TERRAIN_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

export interface Focus { lat: number; lon: number; zoom: number }

type Props = {
  events: AirEvent[];
  onSelect: (event: AirEvent) => void;
  settings: AppSettings;
  focus: Focus | null;
  activeRegion: string | null;
  onClearRegion: () => void;
  onChipClick: (region: RegionOption | null) => void;
  onProviderChange: (provider: SettingsProvider) => void;
  onModeChange: (mode: "2d" | "3d") => void;
};

function droneIcon(priority: boolean, azimuth?: number | null) {
  // Light plane silhouette rotated along the flight azimuth (TikTok-style marker).
  const tilt = typeof azimuth === "number" && Number.isFinite(azimuth) ? ` style="transform: rotate(${Math.round(azimuth)}deg)"` : "";
  return L.divIcon({
    className: "drone-icon-wrap",
    html: `<div class="drone-icon${priority ? " priority" : ""}"><img src="/assets/plane.svg" alt="БПЛА" width="54" height="54"${tilt} /></div>`,
    iconSize: [54, 54], iconAnchor: [27, 27],
  });
}

// Bundle of red streaks that fan out at the origin and converge at the drone (spec 4.2.1 + TikTok style).
function streakBundle(origin: [number, number], current: [number, number], count: number, spreadKm: number) {
  const dLat = current[0] - origin[0];
  const dLon = current[1] - origin[1];
  const length = Math.hypot(dLat, dLon) || 1e-9;
  const perpLat = -dLon / length;
  const perpLon = dLat / length;
  const kmPerDegLat = 111;
  const kmPerDegLon = Math.max(1, 111 * Math.cos((origin[0] * Math.PI) / 180));
  const lines: [number, number][][] = [];
  for (let i = 0; i < count; i++) {
    const ratio = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;      // -1 .. 1 across the bundle
    const ease = ratio * ratio * (3 - 2 * ratio);                   // smoothstep for a natural fan
    const offsetLat = (perpLat * ease * spreadKm) / kmPerDegLat;
    const offsetLon = (perpLon * ease * spreadKm) / kmPerDegLon;
    lines.push([
      [origin[0] + offsetLat, origin[1] + offsetLon],
      [origin[0] + offsetLat * 0.55, origin[1] + offsetLon * 0.55],
      [current[0], current[1]],
    ]);
  }
  return lines;
}
function flameIcon(approximate: boolean) {
  return L.divIcon({
    className: "flame-icon-wrap",
    html: `<div class="flame-icon${approximate ? " approximate" : ""}"><img src="/assets/explosion.svg" alt="Взрыв БПЛА" width="56" height="56" /></div>`,
    iconSize: [56, 56], iconAnchor: [28, 28],
  });
}
const finitePoint = (lat: unknown, lon: unknown): [number, number] | null =>
  typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;

function trackDistance(track: { lat: number; lon: number }[], origin?: [number, number] | null) {
  const points = origin ? [[origin[0], origin[1]] as [number, number], ...track.map((p) => [p.lat, p.lon] as [number, number])] : track.map((p) => [p.lat, p.lon] as [number, number]);
  return points.slice(1).reduce((total, point, i) => total + haversineKm(points[i], point), 0);
}

export default function RuMap({ events, onSelect, settings, focus, activeRegion, onClearRegion, onChipClick, onProviderChange, onModeChange }: Props) {
  const { t } = useI18n();
  const leafletEl = useRef<HTMLDivElement | null>(null);
  const glEl = useRef<HTMLDivElement | null>(null);
  const leafletMap = useRef<L.Map | null>(null);
  const glMap = useRef<MapLibre.Map | null>(null);
  const layers = useRef<L.LayerGroup | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const animating = useRef(new Map<string, number>());
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const [mode, setMode] = useState<"2d" | "3d">(settings.mapMode);
  const [provider, setProvider] = useState<ProviderKey>(FROM_SETTINGS[settings.provider]);
  const [closeUp, setCloseUp] = useState(false);
  const [glError, setGlError] = useState(false);
  const [tileWarning, setTileWarning] = useState(false);
  const [modeNotice, setModeNotice] = useState("");
  const [distanceLabel, setDistanceLabel] = useState<{ id: string; km: number } | null>(null);

  const providerConfig = useMemo(() => {
    const wanted = ORDER.indexOf(provider);
    for (let i = wanted; i < ORDER.length; i++) {
      const key = ORDER[i];
      if (PROVIDERS[key].url) return { key, ...PROVIDERS[key] };
    }
    return { key: "osm" as ProviderKey, ...PROVIDERS.osm };
  }, [provider]);

  // Polling returns new objects every time; keep the old array unless something drawn has changed.
  const shown = useRef<{ key: string; events: AirEvent[] }>({ key: "", events: [] });
  const visible = useMemo(() => {
    const next = events.filter((e) => e.is_active && e.confidence >= 0.5 && !e.shadow_mode);
    const key = JSON.stringify(next.map((e) => [e.id, e.type, e.status, Math.round(e.confidence * 100), e.lat, e.lon, e.track.map((p) => [p.lat, p.lon]), e.origin_lat, e.origin_lon, e.origin_source, e.destroyed, e.destroyed_type, e.destroyed_lat, e.destroyed_lon]));
    if (key !== shown.current.key) shown.current = { key, events: next };
    return shown.current.events;
  }, [events]);
  const providerChangeRef = useRef(onProviderChange);
  providerChangeRef.current = onProviderChange;
  const flown = useRef(new Set<string>());
  const activeRegionName = activeRegion ? regionByCode(activeRegion)?.name : null;

  // --- Leaflet 2D -----------------------------------------------------------
  useEffect(() => {
    if (mode !== "2d" || !leafletEl.current || leafletMap.current) return;
    const instance = L.map(leafletEl.current, { zoomControl: true, attributionControl: true, preferCanvas: false, fadeAnimation: false })
      .setView([DEFAULT_VIEW.lat, DEFAULT_VIEW.lon], DEFAULT_VIEW.zoom);
    leafletMap.current = instance;
    layers.current = L.layerGroup().addTo(instance);
    const onZoom = () => setCloseUp(instance.getZoom() >= 7);
    instance.on("zoomend", onZoom);
    onZoom();
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(leafletEl.current);
    return () => {
      observer.disconnect();
      instance.remove();
      leafletMap.current = null;
      layers.current = null;
      tiles.current = null;
    };
  }, [mode]);

  // Tiles with the documented fallback chain.
  useEffect(() => {
    const instance = leafletMap.current;
    if (mode !== "2d" || !instance) return;
    tiles.current?.remove();
    let errors = 0;
    const layer = tileLayer(providerConfig.url, { attribution: providerConfig.attribution, maxZoom: providerConfig.maxZoom, minZoom: providerConfig.minZoom }, settings.theme === "light" ? null : NIGHT);
    layer.on("tileerror", () => {
      errors += 1;
      if (errors < 3) return;
      const next = ORDER[ORDER.indexOf(providerConfig.key) + 1];
      if (next) {
        setTileWarning(true);
        setProvider(next);
        providerChangeRef.current(next === "gis2" ? "2gis" : next);
        setTimeout(() => setTileWarning(false), 5000);
      } else setTileWarning(true);
    });
    layer.addTo(instance);
    tiles.current = layer;
  }, [providerConfig, mode, settings.theme]);

  // --- Markers, origin lines, drone animation and explosions ----------------
  useEffect(() => {
    const instance = leafletMap.current;
    const group = layers.current;
    if (mode !== "2d" || !instance || !group) return;
    group.clearLayers();
    const frames = animating.current;
    frames.forEach((id) => cancelAnimationFrame(id));
    frames.clear();
    let hudOwner: string | null = null;

    for (const event of visible) {
      const region = regionByCode(event.region_id);
      const position = finitePoint(event.lat ?? region?.lat, event.lon ?? region?.lon);
      if (!position || (position[0] === 0 && position[1] === 0)) continue;
      const [lat, lon] = position;
      const priority = event.region_priority;

      // Origin -> current position line (spec 4.2.1): solid for text/track, dashed for border reconstruction.
      const originPoint = finitePoint(event.origin_lat, event.origin_lon);
      const trackPoints = event.track.map((point) => finitePoint(point.lat, point.lon)).filter((point): point is [number, number] => point !== null);
      if (settings.originLine && originPoint && (event.type === "drone" || event.type === "drone_destroyed")) {
        const reconstructed = event.origin_source === "border" || event.origin_source === "border_default";
        const color = event.destroyed ? "#8B0000" : "#FF3B30";
        const solid = !reconstructed && !event.destroyed;
        const span = haversineKm(originPoint, [lat, lon]);
        const count = span < 40 ? 6 : span < 220 ? 10 : 14;
        const bundle = strands(flightPath(event), 1, count);
        // On the country overview (zoom < 6) bundles overlap: keep only the soft glow path.
        const showBundle = closeUp;

        // Soft red glow under the bundle so it reads as light, not as thin vector lines.
        L.polyline([originPoint, ...trackPoints, [lat, lon]], { color, weight: 14, opacity: solid ? 0.16 : 0.1, lineCap: "round", className: "origin-glow" }).addTo(group);

        if (showBundle) {
          bundle.forEach((points, index) => {
            const center = Math.abs(index - (count - 1) / 2) / Math.max(1, (count - 1) / 2); // 0 center .. 1 edge
            L.polyline(points, {
              color, weight: center > 0.85 ? 1.2 : 1.9,
              opacity: solid ? 0.9 - center * 0.45 : 0.5 - center * 0.2,
              dashArray: solid ? undefined : "8, 8",
              lineCap: "round", className: "origin-line",
            }).addTo(group);
          });

          // Flight path through the track points on top of the bundle.
          if (trackPoints.length) {
            L.polyline([originPoint, ...trackPoints, [lat, lon]], { color, weight: 2.4, opacity: solid ? 0.85 : 0.55, dashArray: solid ? undefined : "8, 8", className: "origin-core" }).addTo(group);
          }

          L.marker(originPoint, {
            icon: L.divIcon({ className: "origin-label", html: `<span>${event.origin_label ?? "граница РФ (реконструкция)"}</span>`, iconSize: [150, 18] }),
            interactive: false,
          }).addTo(group);
        }
      }

      const destroyedPoint = finitePoint(event.destroyed_lat, event.destroyed_lon);
      if (event.destroyed && destroyedPoint && settings.explosionAnimation !== "off") {
        const approximate = destroyedDisplay(event.destroyed_geo_confidence) === "approximate";
        const at: [number, number] = destroyedPoint;
        if (settings.explosionAnimation === "circle" || settings.explosionAnimation === "both") {
          const circle = L.circle(at, { radius: 350, color: "#FF0000", weight: 2, fillColor: "#FF0000", fillOpacity: 0.2, dashArray: approximate ? "6 6" : undefined, className: "explosion-pulse" });
          circle.addTo(group);
        }
        if (settings.explosionAnimation === "flame" || settings.explosionAnimation === "both") {
          L.marker(at, { icon: flameIcon(approximate), zIndexOffset: 900 }).addTo(group);
        }
        L.marker(at, {
          icon: L.divIcon({ className: "explosion-caption", html: `<span>${event.destroyed_type ? DESTROYED_LABEL[event.destroyed_type] : "Взрыв БПЛА"}${approximate ? " · локация приблизительна" : ""}</span>`, iconSize: [190, 18], iconAnchor: [-14, 30] }),
          interactive: false, zIndexOffset: 800,
        }).addTo(group);
      }

      if (event.type === "drone" || event.type === "drone_destroyed") {
        const azimuth = azimuthOf(event.track);
        const marker = L.marker([lat, lon], { icon: droneIcon(priority, azimuth), zIndexOffset: 1000 });
        marker.on("click", () => selectRef.current(event));
        marker.addTo(group);
        if (!event.destroyed && settings.tracks && event.status === "confirmed" && trackPoints.length >= 2 && settings.animationSpeed > 0 && !flown.current.has(event.id)) {
          const points = [originPoint ?? trackPoints[0], ...trackPoints];
          const ghost = marker; // one drone = one icon
          hudOwner ??= event.id;
          // Fading trail of the last 5-10 positions behind the drone (spec 4.2.4).
          if (settings.trail !== false) {
            const tail = points.slice(-10);
            for (let i = 0; i < tail.length; i++) {
              L.circleMarker(tail[i], { radius: 2 + (i / tail.length) * 3, color: "#FF3B30", weight: 0, fillColor: "#FF3B30", fillOpacity: 0.12 + (i / tail.length) * 0.3, interactive: false }).addTo(group);
            }
          }
          const total = points.slice(1).reduce((sum, point, i) => sum + haversineKm(points[i], point), 0);
          const started = performance.now();
          const duration = Math.max(2000, (total / 120) * 60000 / settings.animationSpeed);
          const step = (now: number) => {
            if (!leafletMap.current) return;
            const progress = Math.min(1, (now - started) / duration);
            let remaining = progress * total;
            for (let i = 1; i < points.length; i++) {
              const segment = haversineKm(points[i - 1], points[i]);
              if (remaining <= segment || i === points.length - 1) {
                const ratio = segment === 0 ? 0 : Math.min(1, remaining / segment);
                ghost.setLatLng([points[i - 1][0] + (points[i][0] - points[i - 1][0]) * ratio, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * ratio]);
                break;
              }
              remaining -= segment;
            }
            if (hudOwner === event.id) { const km = Math.round(progress * total); setDistanceLabel((old) => old?.id === event.id && old.km === km ? old : { id: event.id, km }); }
            // Fly once, then stay at the real reported position.
            if (progress < 1) frames.set(event.id, requestAnimationFrame(step));
            else { marker.setLatLng([lat, lon]); flown.current.add(event.id); frames.delete(event.id); }
          };
          frames.set(event.id, requestAnimationFrame(step));
        }
        if (settings.distanceCounter) {
          const km = trackDistance(event.track, originPoint);
          L.marker([lat, lon], { icon: L.divIcon({ className: "distance-counter", html: `<span>Пройдено: ${Math.round(km)} км</span>`, iconSize: [130, 16], iconAnchor: [-16, -6] }), interactive: false }).addTo(group);
        }
      } else {
        const color = event.type === "missile" ? "#b592ff" : event.type === "all_clear" ? "#43d7a0" : "#f06a77";
        const asset = event.type === "missile" ? "/assets/missile.svg" : event.type === "all_clear" ? "/assets/all-clear.svg" : "/assets/alert.svg";
        const size = Math.round((priority ? 46 : 38) * (event.status === "confirmed" ? 1.2 : 1));
        const marker = L.marker([lat, lon], {
          icon: L.divIcon({ className: "event-icon-wrap", html: `<div class="event-map-icon${event.status === "probable" ? " probable" : ""}" style="width:${size}px;height:${size}px"><img src="${asset}" width="${size}" height="${size}" alt="" /></div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
          zIndexOffset: 800,
        });
        marker.bindTooltip(`${event.settlement} · ${Math.round(event.confidence * 100)}%`);
        marker.on("click", () => selectRef.current(event));
        marker.addTo(group);
        if (event.status === "confirmed") {
          L.circleMarker([lat, lon], { radius: 12, color, weight: 1.6, fillOpacity: 0, opacity: 0.65, interactive: false }).addTo(group);
        }
      }
    }
    return () => { frames.forEach((id) => cancelAnimationFrame(id)); frames.clear(); };
  }, [visible, mode, closeUp, settings.trail, settings.originLine, settings.explosionAnimation, settings.tracks, settings.animationSpeed, settings.distanceCounter]);

  // --- flyTo on chip / region selection -------------------------------------
  useEffect(() => {
    if (!focus) return;
    if (mode === "2d" && leafletMap.current) leafletMap.current.flyTo([focus.lat, focus.lon], focus.zoom, { duration: 1.2 });
    if (mode === "3d" && glMap.current) glMap.current.flyTo({ center: [focus.lon, focus.lat], zoom: focus.zoom, duration: 1200 });
  }, [focus, mode]);

  // --- MapLibre 3D ----------------------------------------------------------
  useEffect(() => {
    if (mode !== "3d" || glError || !glEl.current || glMap.current) return;
    let cancelled = false;
    const container = glEl.current;
    const startCenter: [number, number] = [focus?.lon ?? DEFAULT_VIEW.lon, focus?.lat ?? DEFAULT_VIEW.lat];
    const startZoom = focus?.zoom ?? DEFAULT_VIEW.zoom;
    loadMapLibre().then((gl) => {
      if (cancelled || !container) return;
      let map: MapLibre.Map;
      try {
          map = new gl.Map({
            container, center: startCenter, zoom: startZoom, pitch: 58, bearing: -12,
          style: {
            version: 8,
            sources: {
              tiles: { type: "raster", tiles: [providerConfig.url.replace("{z}", "{z}").replace("{x}", "{x}").replace("{y}", "{y}")], tileSize: 256, attribution: providerConfig.attribution },
              terrain: { type: "raster-dem", tiles: [TERRAIN_DEM], tileSize: 256, maxzoom: 12 },
              openfreemap: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
              volumes: {
                type: "geojson",
                data: { type: "FeatureCollection", features: priorityRegions.map((r) => ({ type: "Feature", properties: { height: 900, name: r.city }, geometry: { type: "Point", coordinates: [r.lon, r.lat] } })) },
              },
            },
            layers: [
              { id: "base", type: "raster", source: "tiles", paint: settings.theme === "light" ? {} : { "raster-brightness-min": 0.8, "raster-brightness-max": 0.06, "raster-saturation": -0.6 } },
              { id: "volumes", type: "circle", source: "volumes", paint: { "circle-radius": 9, "circle-color": "#FF3B30", "circle-opacity": 0.25, "circle-stroke-color": "#FF3B30", "circle-stroke-width": 1.5 } },
            ],
          },
        });
          map.addControl(new gl.NavigationControl({ visualizePitch: true }), "top-right");
        map.on("error", () => setModeNotice("Часть 3D-тайлов не загрузилась — показаны доступные слои."));
        map.on("load", () => {
          try { map.setTerrain({ source: "terrain", exaggeration: 1.5 }); } catch { /* terrain is optional */ }
          for (const event of visible) {
            const position = finitePoint(event.lat ?? regionByCode(event.region_id)?.lat, event.lon ?? regionByCode(event.region_id)?.lon);
            if (!position) continue;
            const [lat, lon] = position;
            const element = document.createElement("div");
            element.className = event.destroyed ? "flame-icon" : "drone-icon gl-3d";
            element.innerHTML = `<img src="${event.destroyed ? "/assets/explosion.svg" : "/assets/plane.svg"}" width="46" height="46" alt="" />`;
            element.addEventListener("click", () => selectRef.current(event));
            const elevation = map.queryTerrainElevation(new gl.LngLat(lon, lat)) ?? 0;
          const drone = new gl.Marker({ element, pitchAlignment: "map" });
          drone.setLngLat([lon, lat]);
          drone.getElement().style.transform += ` translateZ(${Math.min(100, Math.max(50, elevation * 0.1))}px)`;
          drone.addTo(map);
          }
          for (const event of visible.filter((e) => finitePoint(e.origin_lat, e.origin_lon) && finitePoint(e.lat, e.lon))) {
            const origin = finitePoint(event.origin_lat, event.origin_lon) as [number, number];
            const current = finitePoint(event.lat, event.lon) as [number, number];
            const lift = (point: [number, number]) => (map.queryTerrainElevation(new gl.LngLat(point[1], point[0])) ?? 0) + 20;
          const coordinates: [number, number, number][] = [[origin[1], origin[0], lift(origin)], ...event.track.map((p) => finitePoint(p.lat, p.lon)).filter((x): x is [number, number] => x !== null).map((x) => [x[1], x[0], lift(x)] as [number, number, number]), [current[1], current[0], lift(current)] as [number, number, number]];
            map.addSource(`track-${event.id}`, { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } } });
            map.addLayer({
              id: `track-${event.id}`, type: "line", source: `track-${event.id}`,
              layout: { "line-cap": "round" },
              paint: { "line-color": event.destroyed ? "#8B0000" : "#FF3B30", "line-width": 3, "line-opacity": event.origin_source === "text" || event.origin_source === "track" ? 0.95 : 0.6, "line-dasharray": event.origin_source === "text" || event.origin_source === "track" ? undefined : [2, 2], "line-offset": 3 },
            });
          }
        });
        glMap.current = map;
        if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) setModeNotice("Слабое устройство: 3D может тормозить. Можно вернуться в 2D в настройках.");
        } catch {
          setGlError(true);
        }
    }).catch(() => { if (!cancelled) setGlError(true); });
    return () => { cancelled = true; glMap.current?.remove(); glMap.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, glError, providerConfig.url]);

  // 2D/3D switch keeps the centre and zoom (spec 87).
  useEffect(() => {
    if (mode === "3d" && glError) { setMode("2d"); onModeChange("2d"); setModeNotice("3D-движок недоступен — включён режим 2D."); }
  }, [mode, glError, onModeChange]);

  function switchMode(next: "2d" | "3d") {
    if (next === mode) return;
    const source = mode === "2d" ? leafletMap.current : glMap.current;
    if (source) {
      const center = mode === "2d" ? (source as L.Map).getCenter() : (source as MapLibre.Map).getCenter();
      const zoom = mode === "2d" ? (source as L.Map).getZoom() : (source as MapLibre.Map).getZoom();
      onChipFocusRestore({ lat: center.lat, lon: mode === "2d" ? center.lng : (center as MapLibre.LngLat).lng, zoom });
    }
    setMode(next);
    onModeChange(next);
  }
  const restoreRef = useRef<Focus | null>(null);
  function onChipFocusRestore(next: Focus) { restoreRef.current = next; }
  useEffect(() => { if (restoreRef.current) { const value = restoreRef.current; restoreRef.current = null; setTimeout(() => { if (mode === "2d" && leafletMap.current) leafletMap.current.setView([value.lat, value.lon], value.zoom); if (mode === "3d" && glMap.current) glMap.current.jumpTo({ center: [value.lon, value.lat], zoom: value.zoom }); }, 60); } }, [mode]);

  return (
    <section className="map-panel panel">
      <div className="priority-chips" role="tablist" aria-label="Приоритетные приграничные регионы">
        {priorityRegions.map((region) => {
          const data = regionByCode(region.id);
          if (!data) return null;
          const active = activeRegion === region.id;
          return <button key={region.id} role="tab" aria-selected={active} className={`chip ${active ? "chip-active" : ""}`} onClick={() => onChipClick(active ? null : data)}><span className="chip-rank">{region.priority_rank}</span>{region.city}</button>;
        })}
        <button className={`chip chip-all ${activeRegion === null ? "chip-active" : ""}`} onClick={() => onChipClick(null)}>{t("region_all")}</button>
      </div>
      <div className="map-toolbar">
        <div className="map-tabs">
          <span className="provider-name">{providerConfig.name}</span>
          <span className="muted">·</span>
          <span className="muted">{visible.length} событий</span>
          {visible.filter((e) => e.destroyed).length > 0 && <span className="destroyed-count"><Flame size={12} />{visible.filter((e) => e.destroyed).length} взрывов</span>}
        </div>
        <div className="map-controls">
          <select className="lang-select" value={provider} aria-label="Провайдер карты" onChange={(e) => { const next = e.target.value as ProviderKey; setProvider(next); onProviderChange(next === "gis2" ? "2gis" : next); }}>
            <option value="yandex">Яндекс</option>
            <option value="gis2" disabled={!PROVIDERS.gis2.url}>2ГИС</option>
            <option value="osm">OSM</option>
          </select>
          <button className={`mode-toggle ${mode === "3d" ? "mode-3d" : ""}`} onClick={() => switchMode(mode === "2d" ? "3d" : "2d")} aria-label="Переключить 2D/3D">
            {mode === "2d" ? <Layers3 size={15} /> : <MapIcon size={15} />}{mode === "2d" ? "3D" : "2D"}
          </button>
        </div>
      </div>
      <div className="map-canvas ru-canvas">
        {mode === "2d" ? <div ref={leafletEl} className="ru-map" role="application" aria-label={t("title_map")} /> : <div ref={glEl} className="ru-map gl-map" role="application" aria-label="Карта в 3D-режиме" />}
        {tileWarning && <div className="map-warning"><AlertTriangle size={14} />{t("map_tile_warning")}</div>}
        {modeNotice && <div className="map-notice">{modeNotice}<button onClick={() => setModeNotice("")} aria-label="Закрыть"><X size={12} /></button></div>}
        {activeRegionName && <div className="region-plate">Регион: {activeRegionName}<button onClick={onClearRegion} aria-label="Сбросить регион"><X size={13} /></button></div>}
        {distanceLabel && settings.distanceCounter && mode === "2d" && <div className="distance-hud">Пройдено: {distanceLabel.km} км</div>}
        <div className="map-legend ru-legend">
          <span><i className="legend-square red" />{t("map_legend_alert")}</span>
          <span><i className="legend-drone" />{t("map_legend_drone")}</span>
          <span><i className="legend-dot amber dashed" />{t("map_legend_drone_prob")}</span>
          <span><i className="legend-flame" />Взрыв БПЛА</span>
          <span><i className="legend-dot purple" />{t("map_legend_missile")}</span>
        </div>
        <div className="map-attribution">{providerConfig.attribution}</div>
      </div>
      <div className="map-bottom">
        <span><span className="status-dot green" />{t("map_update")}</span>
        <span className="muted">{t("map_threshold")}</span>
      </div>
    </section>
  );
}
