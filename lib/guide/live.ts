// Free public live data fetched straight from the visitor's browser (no server, no key, no cost to the site):
//  - Open-Meteo forecast API "current" values (non-commercial free tier; CC BY 4.0 data) — https://open-meteo.com/
//  - USGS earthquake GeoJSON summary feed (public domain) — https://earthquake.usgs.gov/earthquakes/feed/
// Rules: show provider, observation time and fetch time; on failure keep showing the LAST GOOD copy with its time and
// a "지연" badge — never present an old value as live. Coordinates sent to Open-Meteo are rounded to 0.01° (≈1 km).
import { roundCoord } from './geo';

export type Weather = {
  temp: number | null; humidity: number | null; windSpeed: number | null; windDir: number | null; precip: number | null; pressure: number | null;
  observedAt: number; fetchedAt: number; lat: number; lon: number; provider: string; providerUrl: string;
};
export type Freshness = 'live' | 'stale';
export const WX_STALE_MIN = 90;   // Open-Meteo "current" is updated every 15 min; older than 90 min → 지연
const WX_KEY = 'nuke-aegis-guide-wx';

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseOpenMeteo(j: unknown, fetchedAt: number): Weather {
  const o = j as { latitude?: number; longitude?: number; utc_offset_seconds?: number; current?: Record<string, unknown> };
  const c = o?.current;
  if (!c || typeof c.time !== 'string') throw new Error('Open-Meteo 응답 형식이 다릅니다');
  const off = Number(o.utc_offset_seconds) || 0;
  const observedAt = Date.parse(`${c.time}:00Z`) - off * 1000;
  if (!Number.isFinite(observedAt)) throw new Error('관측 시각을 읽지 못했습니다');
  return {
    temp: n(c.temperature_2m), humidity: n(c.relative_humidity_2m), windSpeed: n(c.wind_speed_10m), windDir: n(c.wind_direction_10m),
    precip: n(c.precipitation), pressure: n(c.surface_pressure), observedAt, fetchedAt, lat: Number(o.latitude), lon: Number(o.longitude),
    provider: 'Open-Meteo (CC BY 4.0)', providerUrl: 'https://open-meteo.com/',
  };
}

export function freshness(w: Pick<Weather, 'observedAt'>, now = Date.now()): Freshness {
  return now - w.observedAt <= WX_STALE_MIN * 60_000 ? 'live' : 'stale';
}

export function weatherUrl(lat: number, lon: number) {
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.searchParams.set('latitude', String(roundCoord(lat)));
  u.searchParams.set('longitude', String(roundCoord(lon)));
  u.searchParams.set('current', 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation,surface_pressure');
  u.searchParams.set('wind_speed_unit', 'ms');
  u.searchParams.set('timezone', 'auto');
  return u.toString();
}

const lastGood = (): Weather | null => { try { return JSON.parse(localStorage.getItem(WX_KEY) || 'null'); } catch { return null; } };

/** → { data, error }: data is the fresh copy, or the last good copy (check freshness()) when the request failed. */
export async function loadWeather(lat: number, lon: number, signal?: AbortSignal): Promise<{ data: Weather | null; error: string | null; cached: boolean }> {
  try {
    const r = await fetch(weatherUrl(lat, lon), { signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const w = parseOpenMeteo(await r.json(), Date.now());
    try { localStorage.setItem(WX_KEY, JSON.stringify(w)); } catch { /* storage blocked */ }
    return { data: w, error: null, cached: false };
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    const lg = lastGood();
    const near = lg && Math.abs(lg.lat - lat) < 0.5 && Math.abs(lg.lon - lon) < 0.5 ? lg : null;
    return { data: near, error: `기상정보 수신 실패: ${(e as Error).message}`, cached: !!near };
  }
}

export const compass = (deg: number | null) => (deg == null ? '—' : ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][Math.round(deg / 45) % 8]);

// ---------- USGS earthquakes (public disaster information layer) ----------
export const QUAKE_FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson';
export type QuakeFC = { type: 'FeatureCollection'; metadata?: { generated?: number; title?: string }; features: { type: 'Feature'; geometry: { type: 'Point'; coordinates: number[] }; properties: { mag: number; place: string; time: number; url: string } }[] };
export async function loadQuakes(signal?: AbortSignal): Promise<QuakeFC> {
  const r = await fetch(QUAKE_FEED, { signal });
  if (!r.ok) throw new Error(`USGS HTTP ${r.status}`);
  const j = (await r.json()) as QuakeFC;
  if (j?.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error('USGS 응답 형식이 다릅니다');
  // keep only the fields the map uses (smaller, and nothing unexpected reaches the page)
  j.features = j.features.filter((f) => f?.geometry?.type === 'Point').slice(0, 2000).map((f) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: f.geometry.coordinates.slice(0, 2) },
    properties: { mag: Number(f.properties.mag), place: String(f.properties.place ?? '').slice(0, 120), time: Number(f.properties.time), url: String(f.properties.url ?? '') } }));
  return j;
}
