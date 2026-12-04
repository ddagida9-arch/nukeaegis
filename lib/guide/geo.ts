// Plain geographic helpers for the 2D safety map. General-purpose geography only: nothing here knows about weapons.
export type LngLat = { lat: number; lon: number };

const R = 6371008.8; // mean Earth radius (m), IUGG
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres (haversine). */
export function distanceM(a: LngLat, b: LngLat): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function fmtDistance(m: number): string {
  if (!Number.isFinite(m)) return '—';
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`;
}

export const validLat = (v: number) => Number.isFinite(v) && v >= -90 && v <= 90;
export const validLon = (v: number) => Number.isFinite(v) && v >= -180 && v <= 180;

/** "37.55, 126.97" → coordinates (accepts comma or space). */
export function parseLatLon(q: string): LngLat | null {
  const m = q.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  return validLat(lat) && validLon(lon) ? { lat, lon } : null;
}

/** Round coordinates (privacy): 2 decimals ≈ 1 km. */
export const roundCoord = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
