// Lite-mode data service (no database): live fetches with in-memory TTL cache, in-flight dedupe,
// per-host pacing, timeouts and retries. Used when MONITOR_API_URL is not configured.
import fs from 'node:fs';
import path from 'node:path';
import type { AIReport, CountryInfo, GridPoint, MonitorEvent, PointWeather, SourceStatus, Stats } from '../types';
import * as P from './parse';

const UA = process.env.MONITOR_USER_AGENT || `NUKE-AEGIS-lite/1.0 (+${process.env.SITE_URL || 'http://localhost'})`;
const OM_KEY = process.env.OPEN_METEO_API_KEY || '';
const cache = new Map<string, { at: number; ttl: number; v: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
const lastHost = new Map<string, number>();
const failedAt = new Map<string, { at: number; err: Error }>(); // negative cache: don't hammer a failing upstream
const FAIL_COOLDOWN_MS = 60_000;

async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>, staleOnError = true): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.v as T;
  const busy = inflight.get(key);
  if (busy) return busy as Promise<T>;
  const f = failedAt.get(key);
  if (f && Date.now() - f.at < FAIL_COOLDOWN_MS) {
    if (staleOnError && hit) return hit.v as T;
    throw f.err;
  }
  const p = (async () => {
    try {
      const v = await fn();
      cache.set(key, { at: Date.now(), ttl: ttlMs, v });
      failedAt.delete(key);
      return v;
    } catch (e) {
      failedAt.set(key, { at: Date.now(), err: e as Error });
      if (staleOnError && hit) return hit.v as T; // serve stale data, marked by status below
      throw e;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

export async function getJson(url: string, opts: { text?: boolean; retries?: number; timeoutMs?: number } = {}): Promise<any> {
  const host = new URL(url).host;
  const retries = opts.retries ?? 2;
  for (let a = 0; ; a++) {
    const wait = 1000 - (Date.now() - (lastHost.get(host) ?? 0));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastHost.set(host, Date.now());
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 15000);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: opts.text ? 'text/plain' : 'application/json' }, signal: ctl.signal, cache: 'no-store' });
      if ((r.status === 429 || r.status >= 500) && a < retries) {
        await new Promise((res) => setTimeout(res, 2 ** a * 1000 + Math.random() * 500));
        continue;
      }
      if (!r.ok) throw new Error(`HTTP ${r.status} ${host}`);
      const t = await r.text();
      return opts.text ? t : t.trim() ? JSON.parse(t) : null;
    } catch (e) {
      if (a < retries && (e as Error).name !== 'SyntaxError') {
        await new Promise((res) => setTimeout(res, 2 ** a * 1000));
        continue;
      }
      throw e;
    } finally {
      clearTimeout(to);
    }
  }
}

/* ---------- reference data ---------- */
type Gaz = { countries: [string, string, string | null, string, string | null, string | null, string | null, string | null, number | null, number, number][]; cities: [string, string | null, string, number, number, number, number][] };
let gaz: Gaz | null = null;
function gazetteer(): Gaz {
  if (!gaz) gaz = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/geo/gazetteer.json'), 'utf8')) as Gaz;
  return gaz;
}
const iso3to2 = () => Object.fromEntries(gazetteer().countries.map((c) => [c[1], c[0]]));

/* ---------- sources ---------- */
const status: Record<string, SourceStatus> = {};
function mark(key: string, name: string, category: string, interval: number, license: string, ok: boolean, count: number, t0: number, err?: string) {
  const prev = status[key];
  status[key] = {
    key, name, category, enabled: true, requires_key: false, interval_s: interval, last_run_at: new Date().toISOString(),
    last_success_at: ok ? new Date().toISOString() : prev?.last_success_at ?? null, last_status: ok ? 'ok' : 'error', last_error: err ?? null,
    last_count: ok ? count : prev?.last_count ?? null, last_latency_ms: Date.now() - t0, reliability: key === 'usgs_eq' ? 0.95 : 0.9, license,
  };
}
async function track<T>(key: string, name: string, cat: string, interval: number, license: string, fn: () => Promise<T>, count: (v: T) => number) {
  const t0 = Date.now();
  try {
    const v = await fn();
    mark(key, name, cat, interval, license, true, count(v), t0);
    return v;
  } catch (e) {
    mark(key, name, cat, interval, license, false, 0, t0, String((e as Error).message).slice(0, 200));
    throw e;
  }
}

async function usgsEvents(): Promise<MonitorEvent[]> {
  return cached('usgs', 300_000, () =>
    track('usgs_eq', 'USGS 실시간 지진', 'disaster', 300, 'Public domain', async () => {
      const now = new Date().toISOString();
      const week = await getJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson');
      const start = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 19);
      const kr = await getJson(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${start}&minlatitude=32&minlongitude=123&maxlatitude=44&maxlongitude=132&minmagnitude=2&orderby=time`).catch(() => null);
      const a = P.usgs(week, now).events;
      const seen = new Set(a.map((e) => e.external_id));
      return a.concat(P.usgs(kr, now).events.filter((e) => !seen.has(e.external_id)));
    }, (v) => v.length),
  );
}

async function gdacsEvents(): Promise<MonitorEvent[]> {
  return cached('gdacs', 900_000, () =>
    track('gdacs', 'GDACS 글로벌 재난경보', 'disaster', 900, 'GDACS terms of use', async () => {
      const now = new Date().toISOString();
      const today = new Date();
      const from = new Date(today.getTime() - 21 * 86400_000).toISOString().slice(0, 10);
      const to = new Date(today.getTime() + 86400_000).toISOString().slice(0, 10);
      const out: MonitorEvent[] = [];
      const seen = new Set<string>();
      for (const level of ['Green', 'Orange', 'Red']) {
        const d = await getJson(`https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&fromDate=${from}&toDate=${to}&alertlevel=${level}&pageSize=100&pageNumber=1`);
        for (const e of P.gdacs(d, now, iso3to2()).events) if (!seen.has(e.external_id)) {
          seen.add(e.external_id);
          out.push(e);
        }
      }
      return out;
    }, (v) => v.length),
  );
}

export async function allEvents(): Promise<{ events: MonitorEvent[]; errors: string[] }> {
  const errors: string[] = [];
  const [u, g] = await Promise.all([usgsEvents().catch((e) => (errors.push(`USGS: ${e.message}`), [])), gdacsEvents().catch((e) => (errors.push(`GDACS: ${e.message}`), []))]);
  const all = [...u, ...g].map((e) => ({ ...e }));
  P.linkDuplicates(all);
  return { events: all.sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at)), errors };
}

export function filterEvents(events: MonitorEvent[], q: URLSearchParams) {
  const hours = Number(q.get('hours') || 168);
  const since = q.get('since') ? Date.parse(q.get('since')!) : Date.now() - hours * 3600_000;
  const until = q.get('until') ? Date.parse(q.get('until')!) : Infinity;
  const minRisk = Number(q.get('min_risk') || 1);
  const cats = q.getAll('category');
  const dup = q.get('include_duplicates') === 'true';
  const bbox = q.get('bbox')?.split(',').map(Number);
  const country = q.get('country')?.toUpperCase();
  return events.filter((e) => {
    const t = Date.parse(e.occurred_at);
    if (t < since || t > until || e.risk_level < minRisk) return false;
    if (!dup && e.duplicate_of) return false;
    if (cats.length && !cats.includes(e.category)) return false;
    if (country && e.country_iso2 !== country) return false;
    if (bbox && bbox.length === 4 && (e.lat == null || e.lon == null || e.lon < bbox[0] || e.lat < bbox[1] || e.lon > bbox[2] || e.lat > bbox[3])) return false;
    return true;
  });
}

export function stats(events: MonitorEvent[], hours: number): Stats {
  const since = Date.now() - hours * 3600_000;
  const ev = events.filter((e) => !e.duplicate_of && Date.parse(e.occurred_at) >= since);
  const group = <K extends string>(f: (e: MonitorEvent) => K | null) => {
    const m = new Map<K, MonitorEvent[]>();
    ev.forEach((e) => {
      const k = f(e);
      if (k) m.set(k, [...(m.get(k) ?? []), e]);
    });
    return m;
  };
  const names = Object.fromEntries(gazetteer().countries.map((c) => [c[0], c[4] || c[3]]));
  const bucket = hours <= 72 ? 'hour' : 'day';
  const trunc = (iso: string) => (bucket === 'hour' ? iso.slice(0, 13) + ':00:00Z' : iso.slice(0, 10) + 'T00:00:00Z');
  const series = [...group((e) => trunc(e.occurred_at)).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([t, l]) => ({
    t, n: l.length, max_risk: Math.max(...l.map((e) => e.risk_level)), avg_risk: +(l.reduce((s, e) => s + e.risk_level, 0) / l.length).toFixed(2), n_caution: l.filter((e) => e.risk_level >= 3).length,
  }));
  const byLevel: Record<string, number> = {};
  ev.forEach((e) => (byLevel[e.risk_level] = (byLevel[e.risk_level] ?? 0) + 1));
  return {
    since: new Date(since).toISOString(), bucket,
    by_category: [...group((e) => e.category).entries()].map(([category, l]) => ({ category, n: l.length, max_risk: Math.max(...l.map((e) => e.risk_level)) })).sort((a, b) => b.n - a.n),
    by_country: [...group((e) => e.country_iso2).entries()].map(([iso2, l]) => ({ iso2, name: names[iso2] ?? iso2, n: l.length, max_risk: Math.max(...l.map((e) => e.risk_level)) }))
      .sort((a, b) => b.max_risk - a.max_risk || b.n - a.n).slice(0, 12),
    series, by_level: byLevel, sources: Object.values(status), generated_at: new Date().toISOString(),
  };
}

export function sourcesStatus(): SourceStatus[] {
  return Object.values(status);
}

export function search(q: string, limit = 10) {
  const v = q.trim().toLowerCase();
  const g = gazetteer();
  const countries = g.countries
    .filter((c) => c[3].toLowerCase().includes(v) || (c[4] ?? '').toLowerCase().includes(v) || c[0].toLowerCase() === v || c[1].toLowerCase() === v)
    .sort((a, b) => Number(b[3].toLowerCase() === v || b[4] === q.trim()) - Number(a[3].toLowerCase() === v || a[4] === q.trim()) || Number(b[3].toLowerCase().startsWith(v)) - Number(a[3].toLowerCase().startsWith(v)))
    .slice(0, limit)
    .map((c) => ({ kind: 'country', iso2: c[0], name_en: c[3], name_ko: c[4], capital: c[5], lat: c[9], lon: c[10], area_km2: c[8] }));
  const cn = Object.fromEntries(g.countries.map((c) => [c[0], [c[4], c[3]]]));
  const cities = g.cities
    .filter((c) => c[0].toLowerCase().startsWith(v) || (c[1] ?? '').toLowerCase().startsWith(v) || (v.length >= 3 && c[0].toLowerCase().includes(v)))
    .sort((a, b) => Number(b[0].toLowerCase() === v || b[1] === q.trim()) - Number(a[0].toLowerCase() === v || a[1] === q.trim()) || b[5] - a[5])
    .slice(0, limit)
    .map((c) => ({ kind: 'city', name_en: c[0], name_ko: c[1], iso2: c[2], lat: c[3], lon: c[4], population: c[5], is_capital: !!c[6], country_ko: cn[c[2]]?.[0], country_en: cn[c[2]]?.[1] }));
  return { countries, cities };
}

export async function country(iso2: string, hours: number): Promise<CountryInfo | null> {
  const c = gazetteer().countries.find((x) => x[0] === iso2.toUpperCase());
  if (!c) return null;
  const { events } = await allEvents();
  const since = Date.now() - hours * 3600_000;
  const ev = events
    .filter((e) => !e.duplicate_of && Date.parse(e.occurred_at) >= since && (e.country_iso2 === c[0] || (e.affected_countries ?? []).includes(c[1])))
    .sort((a, b) => b.risk_level - a.risk_level || Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .slice(0, 20)
    .map((e) => ({ id: e.id, category: e.category, title: e.title, risk_level: e.risk_level, occurred_at: e.occurred_at, verification: e.verification, source: e.source }));
  return {
    iso2: c[0], iso3: c[1], name_en: c[3], name_ko: c[4], official_en: null, capital: c[5], region: c[6], subregion: c[7], area_km2: c[8], lat: c[9], lon: c[10],
    source: 'world-countries (mledoze)', license: 'ODbL 1.0', max_risk: Math.max(1, ...ev.map((e) => e.risk_level)), events: ev,
  };
}

const omHosts = () =>
  OM_KEY
    ? { fc: 'https://customer-api.open-meteo.com/v1/forecast', aq: 'https://customer-air-quality-api.open-meteo.com/v1/air-quality', key: `&apikey=${encodeURIComponent(OM_KEY)}` }
    : { fc: 'https://api.open-meteo.com/v1/forecast', aq: 'https://air-quality-api.open-meteo.com/v1/air-quality', key: '' };
const CUR = 'temperature_2m,relative_humidity_2m,precipitation,pressure_msl,cloud_cover,wind_speed_10m,wind_direction_10m';

export async function weatherGrid(): Promise<{ kind: string; kind_ko: string; source: string; count: number; items: GridPoint[] }> {
  const items = await cached('om-grid', 1800_000, () =>
    track('open_meteo_grid', 'Open-Meteo 전지구 기상 격자', 'weather', 1800, 'CC BY 4.0', async () => {
      const pts = P.grid(15);
      const h = omHosts();
      const rows: GridPoint[] = [];
      for (let i = 0; i < pts.length; i += 100) {
        const ch = pts.slice(i, i + 100);
        const d = await getJson(`${h.fc}?latitude=${ch.map((p) => p[0]).join(',')}&longitude=${ch.map((p) => p[1]).join(',')}&current=${CUR}&wind_speed_unit=ms&timezone=GMT${h.key}`);
        rows.push(...P.openMeteo(ch, d).map((w) => ({ lat: w.lat, lon: w.lon, valid_at: w.valid_at, temperature_c: w.temperature_c, wind_speed_ms: w.wind_speed_ms, wind_dir_deg: w.wind_dir_deg, pressure_hpa: w.pressure_hpa, cloud_pct: w.cloud_pct, precipitation_mm: w.precipitation_mm })));
      }
      return rows;
    }, (v) => v.length),
  );
  return { kind: 'model_current', kind_ko: '모델 현재값 (관측 아님)', source: 'Open-Meteo (CC BY 4.0)', count: items.length, items };
}

export async function weatherPoint(lat: number, lon: number): Promise<PointWeather> {
  const la = +lat.toFixed(3), lo = +lon.toFixed(3);
  return cached(`om-pt:${la.toFixed(2)}:${lo.toFixed(2)}`, 600_000, async () => {
    const h = omHosts();
    const d = await getJson(`${h.fc}?latitude=${la}&longitude=${lo}&current=${CUR}&hourly=${CUR}&forecast_days=2&wind_speed_unit=ms&timezone=GMT${h.key}`);
    const rows = P.openMeteo([[la, lo]], d, 24);
    const a = await getJson(`${h.aq}?latitude=${la}&longitude=${lo}&current=pm10,pm2_5,us_aqi&timezone=GMT${h.key}`).catch(() => null);
    const air = a?.current ?? {};
    return {
      lat: la, lon: lo, elevation_m: d?.elevation ?? null, current: rows.find((r) => r.kind === 'model_current') ?? null, current_kind: '모델 현재값 (관측소 실측 아님)',
      forecast: rows.filter((r) => r.kind === 'forecast'), forecast_note: 'Open-Meteo 예보모델 값. 모델 발표시각은 API 응답에 포함되지 않아 수집시각을 함께 표시합니다.',
      air: { pm10: air.pm10 ?? null, pm2_5: air.pm2_5 ?? null, us_aqi: air.us_aqi ?? null, time: air.time ?? null }, source: 'Open-Meteo (CC BY 4.0)', source_url: 'https://open-meteo.com/',
      collected_at: new Date().toISOString(),
    };
  });
}

export const noReports: AIReport[] = [];
