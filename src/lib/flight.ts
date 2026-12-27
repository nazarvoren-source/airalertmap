import type { AirEvent } from "./types";
import { haversineKm } from "./geo";

export type LatLon = [number, number];
const valid = (lat: unknown, lon: unknown): lat is number =>
  Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);

/** Real reported points only: origin, track, then the current (or destruction) position. */
export function flightPath(event: AirEvent): LatLon[] {
  const end = event.destroyed && valid(event.destroyed_lat, event.destroyed_lon)
    ? [event.destroyed_lat, event.destroyed_lon] : [event.lat, event.lon];
  const raw = [[event.origin_lat, event.origin_lon], ...event.track.map((p) => [p.lat, p.lon]), end];
  const points: LatLon[] = [];
  for (const [lat, lon] of raw) {
    if (!valid(lat, lon)) continue;
    const next: LatLon = [lat as number, lon as number];
    const last = points[points.length - 1];
    if (!last || haversineKm(last, next) > 0.5) points.push(next);
  }
  return points;
}

export function pathLength(path: LatLon[]) {
  return path.slice(1).reduce((sum, p, i) => sum + haversineKm(path[i], p), 0);
}

export function pointAt(path: LatLon[], progress: number): LatLon {
  let left = pathLength(path) * Math.max(0, Math.min(1, progress));
  for (let i = 1; i < path.length; i++) {
    const segment = haversineKm(path[i - 1], path[i]);
    if (left <= segment) {
      const r = segment ? left / segment : 0;
      return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * r, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * r];
    }
    left -= segment;
  }
  return path[path.length - 1];
}

/** Decorative strands: symmetric, wide at the origin, converging at the drone. Not a drone count. */
export function strands(path: LatLon[], progress: number, count: number, steps = 28): LatLon[][] {
  const length = pathLength(path);
  if (length < 1 || progress <= 0) return [];
  const spread = Math.min(75, length * 0.12);
  const start = path[0], head = pointAt(path, progress);
  const cos = Math.cos((start[0] * Math.PI) / 180);
  const dy = head[0] - start[0], dx = (head[1] - start[1]) * cos;
  const norm = Math.hypot(dx, dy) || 1;
  const center = Array.from({ length: steps + 1 }, (_, i) => pointAt(path, (progress * i) / steps));
  return Array.from({ length: count }, (_, k) => {
    const side = count === 1 ? 0 : (k / (count - 1)) * 2 - 1;
    return center.map(([lat, lon], i) => {
      const s = i / steps;
      const km = spread * Math.pow(1 - s, 1.25) * (side + 0.13 * Math.sin(k * 2.4 + s * 4));
      return [lat + ((dx / norm) * km) / 111, lon - ((dy / norm) * km) / (111 * cos)] as LatLon;
    });
  });
}
