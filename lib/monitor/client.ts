// Browser client for /api/monitor/* (same paths in full and lite mode) + push channel.
import type { Alerts, Current, Forecast, Runs, ScalarField, Stations, WindField, WxStatus } from './weatherTypes';
import type { AIReport, Anomaly, CountryInfo, GridPoint, Health, MonitorEvent, PointWeather, Shelter, Stats } from './types';

const BASE = '/api/monitor';
let token: string | null = null;
try {
  token = typeof window !== 'undefined' ? sessionStorage.getItem('kgdi-token') : null;
} catch {
  token = null;
}

export function setToken(t: string | null) {
  token = t;
  try {
    if (t) sessionStorage.setItem('kgdi-token', t);
    else sessionStorage.removeItem('kgdi-token');
  } catch {
    /* private mode */
  }
}
export const getToken = () => token;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(init.headers as Record<string, string>) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body && !(init.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { ...init, headers, cache: 'no-store' });
  const t = await r.text();
  const body = t ? JSON.parse(t) : null;
  if (!r.ok) throw new ApiError(r.status, (body && (typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail))) || `HTTP ${r.status}`);
  return body as T;
}

export const qs = (o: Record<string, string | number | boolean | undefined | null | string[]>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
    else p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  health: () => req<Health>('/health'),
  events: (o: { hours: number; min_risk?: number; category?: string[]; bbox?: string; include_duplicates?: boolean }) =>
    req<{ count: number; items: MonitorEvent[]; generated_at: string; errors?: string[] }>('/events' + qs(o)),
  event: (id: string | number) => req<MonitorEvent & { duplicates: { id: number | string; source: string; title: string; url: string | null }[] }>(`/events/${encodeURIComponent(String(id))}`),
  stats: (hours: number) => req<Stats & { errors?: string[] }>('/events/stats' + qs({ hours })),
  search: (q: string) =>
    req<{ countries: { kind: 'country'; iso2: string; name_en: string; name_ko: string | null; capital: string | null; lat: number; lon: number; area_km2: number | null }[];
      cities: { kind: 'city'; name_en: string; name_ko: string | null; iso2: string; lat: number; lon: number; population: number; is_capital: boolean; country_ko?: string; country_en?: string }[] }>(
      '/geo/search' + qs({ q, limit: 8 })),
  country: (iso2: string, hours: number) => req<CountryInfo>(`/geo/countries/${iso2}` + qs({ hours })),
  grid: () => req<{ kind: string; kind_ko: string; source: string; count: number; items: GridPoint[] }>('/weather/grid'),
  point: (lat: number, lon: number) => req<PointWeather>('/weather/point' + qs({ lat: lat.toFixed(3), lon: lon.toFixed(3) })),
  sheltersNearby: (lat: number, lon: number, radius_km = 2) => req<{ count: number; items: Shelter[]; note?: string }>('/shelters/nearby' + qs({ lat, lon, radius_km })),
  sheltersBox: (bbox: string) => req<{ count: number; total_in_db: number; items: Pick<Shelter, 'id' | 'name' | 'lat' | 'lon' | 'capacity' | 'protection_class' | 'protection_verified' | 'is_underground'>[]; note?: string }>('/shelters' + qs({ bbox })),
  radiation: () => req<{ connected: boolean; items: unknown[]; note: string | null; official_links: { name: string; url: string }[] }>('/radiation/latest'),
  anomalies: () => req<{ items: Anomaly[]; method: string }>('/analysis/anomalies'),
  reports: () => req<AIReport[]>('/analysis/reports' + qs({ limit: 1 })),
  createReport: (hours = 48) => req<AIReport>('/analysis/reports' + qs({ hours }), { method: 'POST' }),
  login: (email: string, password: string, otp?: string) => req<{ token: string; user: { id: number; email: string; role: string; mfa?: boolean } }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, ...(otp ? { otp } : {}) }) }),
  me: () => req<{ id?: number; email?: string; role: string }>('/auth/me'),
  watchAreas: () => req<{ id: number; name: string; lat: number; lon: number; radius_km: number; events_7d: number; max_risk_7d: number }[]>('/watch-areas'),
  addWatch: (b: { name: string; lat: number; lon: number; radius_km: number }) => req<{ id: number }>('/watch-areas', { method: 'POST', body: JSON.stringify(b) }),
  delWatch: (id: number) => req<{ ok: boolean }>(`/watch-areas/${id}`, { method: 'DELETE' }),
  // weather (full backend)
  wx: {
    runs: () => req<Runs>('/weather/runs'),
    wind: (o: { level: string; step?: number; bbox?: string; stride: number }) => req<WindField>('/weather/wind-field' + qs(o)),
    field: (o: { var: string; step?: number; bbox?: string; stride: number }) => req<ScalarField>('/weather/field' + qs(o)),
    current: (lat: number, lon: number) => req<Current>('/weather/current' + qs({ lat: lat.toFixed(4), lon: lon.toFixed(4) })),
    forecast: (lat: number, lon: number, hours = 48) => req<Forecast>('/weather/forecast' + qs({ lat: lat.toFixed(4), lon: lon.toFixed(4), hours })),
    alerts: () => req<Alerts>('/weather/alerts'),
    stations: (bbox?: string) => req<Stations>('/weather/stations' + qs({ bbox })),
    status: () => req<WxStatus>('/weather/status'),
  },
  // admin
  sources: () => req<(Stats['sources'][number] & { id: number; provider: string; url: string; terms_url: string; retention_days: number; config: Record<string, unknown> })[]>('/admin/sources'),
  patchSource: (key: string, b: Record<string, unknown>) => req<{ ok: boolean }>(`/admin/sources/${key}`, { method: 'PATCH', body: JSON.stringify(b) }),
  setKey: (key: string, api_key: string) => req<{ ok: boolean }>(`/admin/sources/${key}/api-key`, { method: 'PUT', body: JSON.stringify({ api_key }) }),
  delKey: (key: string) => req<{ ok: boolean }>(`/admin/sources/${key}/api-key`, { method: 'DELETE' }),
  runSource: (key: string) => req<Record<string, unknown>>(`/admin/sources/${key}/run`, { method: 'POST' }),
  audit: () => req<{ id: number; at: string; actor: string | null; action: string; target: string | null; detail: Record<string, unknown>; ip: string | null }[]>('/admin/audit'),
  users: () => req<{ id: number; email: string; display_name: string; role: string; is_active: boolean; last_login_at: string | null }[]>('/admin/users'),
  createUser: (b: { email: string; password: string; role: string; display_name?: string }) => req<{ id: number }>('/admin/users', { method: 'POST', body: JSON.stringify(b) }),
  patchUser: (id: number, b: Record<string, unknown>) => req<{ ok: boolean }>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  importShelters: (f: File) => {
    const fd = new FormData();
    fd.append('file', f);
    return req<{ imported: number; rejected: number; notes: string[] }>('/admin/shelters/import', { method: 'POST', body: fd });
  },
  setProtection: (id: number, protection_class: 'A' | 'B' | 'C', evidence?: string) =>
    req<{ ok: boolean }>(`/shelters/${id}/protection`, { method: 'PATCH', body: JSON.stringify({ protection_class, evidence }) }),
};

/** Push updates from the backend (full mode). Reconnects with backoff; returns a stop function. */
export function subscribe(onMsg: (m: { kind: string; [k: string]: unknown }) => void, onState: (live: boolean) => void): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let delay = 2000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const open = () => {
    if (stopped) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/events`;
    try {
      ws = new WebSocket(url);
    } catch {
      return schedule();
    }
    ws.onopen = () => {
      delay = 2000;
      onState(true);
    };
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        if (m.kind !== 'ping') onMsg(m);
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => {
      onState(false);
      schedule();
    };
  };
  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(open, delay);
    delay = Math.min(60_000, delay * 2);
  };
  open();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    ws?.close();
  };
}
