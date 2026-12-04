// Pure helpers for /evacuation (unit-tested in Node).
const R = 6371008.8;
export function haversine(lon1: number, lat1: number, lon2: number, lat2: number) {
  const p1 = (lat1 * Math.PI) / 180, p2 = (lat2 * Math.PI) / 180, dp = p2 - p1, dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
/** Point at fraction f (0..1) of a polyline's length — used by the guidance animation. */
export function along(coords: [number, number][], f: number): [number, number] {
  if (coords.length === 0) return [0, 0];
  if (coords.length === 1 || f <= 0) return coords[0];
  const seg = coords.slice(1).map((c, i) => haversine(coords[i][0], coords[i][1], c[0], c[1]));
  const total = seg.reduce((a, b) => a + b, 0);
  let left = Math.min(1, f) * total;
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(1, left / seg[i]) : 0;
      return [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t];
    }
    left -= seg[i];
  }
  return coords[coords.length - 1];
}
/** Recalculate when the user moved more than `metres` since the last plan. */
export const movedEnough = (a: { lat: number; lon: number } | null, b: { lat: number; lon: number }, metres = 50) => !a || haversine(a.lon, a.lat, b.lon, b.lat) >= metres;
export const fmtDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
export const fmtMin = (s: number) => (s < 60 ? '1분 미만' : `${Math.ceil(s / 60)}분`);
/** Parse "37.56, 126.97" (lat, lon). */
export function parseLatLon(s: string): { lat: number; lon: number } | null {
  const m = s.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** Last confirmed information kept ON THIS DEVICE ONLY for offline use (never sent anywhere). */
export const LAST_KEY = 'nuke-aegis-evac-last';
export type Saved<T> = { savedAt: string; data: T };
export function saveLast<T>(data: T, store: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    store?.setItem(LAST_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data } satisfies Saved<T>));
  } catch {
    /* storage full or blocked */
  }
}
export function loadLast<T>(store: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): Saved<T> | null {
  try {
    const v = store?.getItem(LAST_KEY);
    return v ? (JSON.parse(v) as Saved<T>) : null;
  } catch {
    return null;
  }
}
export function clearLast(store: Pick<Storage, 'removeItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    store?.removeItem(LAST_KEY);
  } catch {
    /* ignore */
  }
}
