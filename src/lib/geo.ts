import borderData from "@/data/ru_border.json";

// Geometry helpers shared by the map, origin detection and the destroyed locator.
export function haversineKm(a: [number, number], b: [number, number]) {
  const rad = (n: number) => (n * Math.PI) / 180;
  const [lat1, lon1] = a, [lat2, lon2] = b;
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function destination(lat: number, lon: number, azimuthDeg: number, km: number): [number, number] {
  const brng = (azimuthDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180, lon1 = (lon * Math.PI) / 180, angular = km / 6371;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(brng));
  const lon2 = lon1 + Math.atan2(Math.sin(brng) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
  return [(lat2 * 180) / Math.PI, (lon2 * 180) / Math.PI];
}
export function azimuthOf(points: { lat: number; lon: number }[]) {
  if (points.length < 2) return null;
  const rad = (n: number) => (n * Math.PI) / 180;
  const first = points[0], last = points[points.length - 1];
  const lat1 = rad(first.lat), lat2 = rad(last.lat), dLon = rad(last.lon - first.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}
type BorderFile = { features: { geometry: { coordinates: number[][][] } }[] };
export const borderVertices: [number, number][] = (() => {
  // Depending on the bundler a JSON import is either the object itself or `{ default: object }`.
  const data = ((borderData as { default?: BorderFile }).default ?? borderData) as BorderFile;
  const coordinates = data?.features?.[0]?.geometry?.coordinates ?? [];
  return coordinates.flat().map((point) => [point[1], point[0]] as [number, number]);
})();
export const DEFAULT_AZIMUTH = 225;
export function nearestBorderPoint(lat: number, lon: number, azimuth?: number | null) {
  if (!borderVertices.length) return null;
  const fallback = borderVertices.reduce((best, v) => (haversineKm([lat, lon], v) < haversineKm([lat, lon], best) ? v : best), borderVertices[0]);
  if (azimuth === null || azimuth === undefined) {
    const point = destination(lat, lon, DEFAULT_AZIMUTH, 400);
    const hit = borderVertices.reduce((best, v) => (haversineKm(point, v) < haversineKm(point, best) ? v : best), borderVertices[0]);
    return { point: hit, km: haversineKm([lat, lon], hit), source: "border_default" as const };
  }
  const reverse = (azimuth + 180) % 360;
  for (let i = 1; i <= 180; i++) {
    const step = destination(lat, lon, reverse, i * 5);
    const hit = borderVertices.reduce((best, v) => (haversineKm(step, v) < haversineKm(step, best) ? v : best), borderVertices[0]);
    if (haversineKm(step, hit) <= 60) return { point: hit, km: i * 5, source: "border" as const };
  }
  return { point: fallback, km: haversineKm([lat, lon], fallback), source: "border_default" as const };
}
