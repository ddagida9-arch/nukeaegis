// Lite-mode parsers: same normalisation as the Python adapters (USGS GeoJSON summary, GDACS event list, Open-Meteo).
import type { MonitorEvent, WeatherRow } from '../types';
import * as risk from './risk';

const iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString());
/** naive ISO strings from GDACS / Open-Meteo(timezone=GMT) are UTC */
export const utc = (s: string | null | undefined) => {
  if (!s) return null;
  const v = /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const num = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

type Feature = { id?: string; geometry?: { type?: string; coordinates?: number[] } | null; properties?: Record<string, unknown> | null };

export function usgs(geo: { features?: Feature[] } | null, collectedAt: string): { events: MonitorEvent[]; rejected: number } {
  const events: MonitorEvent[] = [];
  let rejected = 0;
  for (const f of geo?.features ?? []) {
    const p = (f.properties ?? {}) as Record<string, any>;
    const c = f.geometry?.coordinates;
    if (!f.id || !c || p.time == null) {
      rejected++;
      continue;
    }
    const mag = num(p.mag);
    const [lvl, why] = risk.earthquake(mag, p.alert, !!p.tsunami);
    events.push({
      id: `usgs_eq:${f.id}`, source: 'usgs_eq', source_name: 'USGS', source_reliability: 0.95, external_id: f.id, domain: 'disaster', category: 'earthquake',
      title: p.title || `M ${mag} - ${p.place ?? ''}`, country_iso2: null, place: p.place ?? null, lat: c[1], lon: c[0],
      location_accuracy_km: p.dmin == null ? null : Math.round(p.dmin * 1112) / 10, occurred_at: iso(p.time)!, published_at: iso(p.time),
      source_updated_at: iso(p.updated), collected_at: collectedAt, severity_value: mag, severity_unit: p.magType || 'M',
      severity_text: `M${mag} ${p.magType ?? ''}`.trim(), risk_level: lvl, risk_basis: why, value_type: 'measured',
      verification: String(p.status).toLowerCase() === 'reviewed' ? 'verified' : 'in_review', duplicate_of: null, url: p.url ?? null,
      license: 'Public domain (U.S. Government work)', alert_level: p.alert ?? null, magnitude: mag, depth_km: num(c[2]), tsunami: !!p.tsunami,
    });
  }
  return { events, rejected };
}

const HAZARD: Record<string, string> = { EQ: 'earthquake', TC: 'tropical_cyclone', FL: 'flood', VO: 'volcano', DR: 'drought', WF: 'wildfire', TS: 'tsunami' };

export function gdacs(geo: { features?: Feature[] } | null, collectedAt: string, iso3to2: Record<string, string>): { events: MonitorEvent[]; rejected: number } {
  const events: MonitorEvent[] = [];
  let rejected = 0;
  for (const f of geo?.features ?? []) {
    if (f.geometry?.type !== 'Point') continue;
    const p = (f.properties ?? {}) as Record<string, any>;
    const c = f.geometry.coordinates;
    const occurred = utc(p.fromdate);
    if (p.eventid == null || !c || !occurred) {
      rejected++;
      continue;
    }
    const et = String(p.eventtype ?? '').toUpperCase();
    const hazard = HAZARD[et] ?? (et.toLowerCase() || 'other');
    const sev = (p.severitydata ?? {}) as Record<string, any>;
    const [lvl, why] = risk.gdacs(p.alertlevel, p.episodealertlevel, et);
    const iso3s: string[] = (p.affectedcountries ?? []).map((a: any) => a?.iso3).filter(Boolean);
    const first = String(p.iso3 || iso3s[0] || '').toUpperCase();
    events.push({
      id: `gdacs:${et}-${p.eventid}`, source: 'gdacs', source_name: 'GDACS', source_reliability: 0.9, external_id: `${et}-${p.eventid}`, domain: 'disaster', category: hazard,
      title: p.name || p.eventname || `${et} ${p.eventid}`, description: p.description ?? '', country_iso2: iso3to2[first] ?? null, place: p.country ?? null,
      lat: c[1], lon: c[0], location_accuracy_km: null, occurred_at: occurred, published_at: occurred, source_updated_at: utc(p.datemodified) ?? utc(p.todate),
      collected_at: collectedAt, severity_value: num(sev.severity), severity_unit: sev.severityunit ?? null, severity_text: sev.severitytext ?? null,
      risk_level: lvl, risk_basis: why, value_type: 'measured', verification: String(p.istemporary).toLowerCase() === 'true' ? 'in_review' : 'verified',
      duplicate_of: null, url: p.url?.report ?? `https://www.gdacs.org/report.aspx?eventtype=${et}&eventid=${p.eventid}`, license: 'GDACS terms of use',
      alert_level: p.episodealertlevel || p.alertlevel || null, magnitude: et === 'EQ' ? num(sev.severity) : null, is_current: String(p.iscurrent).toLowerCase() === 'true',
      affected_countries: iso3s,
    });
  }
  return { events, rejected };
}

/** GDACS earthquake that matches a USGS one (≤100 km, ≤30 min, |ΔM| ≤ 0.6) → mark as duplicate of the USGS event. */
export function linkDuplicates(events: MonitorEvent[]) {
  const usgsEq = events.filter((e) => e.source === 'usgs_eq');
  for (const g of events) {
    if (g.source !== 'gdacs' || g.category !== 'earthquake' || g.lat == null || g.lon == null) continue;
    const m = usgsEq.find(
      (u) => u.lat != null && u.lon != null && Math.abs(Date.parse(u.occurred_at) - Date.parse(g.occurred_at)) <= 1800_000 &&
        haversineKm(u.lat, u.lon, g.lat!, g.lon!) <= 100 && Math.abs((u.magnitude ?? 0) - (g.magnitude ?? 0)) <= 0.6,
    );
    if (m) g.duplicate_of = m.id;
  }
}

export function haversineKm(a: number, b: number, c: number, d: number) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function row(lat: number, lon: number, b: Record<string, any>, kind: WeatherRow['kind'], i?: number): WeatherRow {
  const pick = (k: string) => (i === undefined ? b[k] : (b[k] ?? [])[i]);
  const wd = num(pick('wind_direction_10m'));
  return {
    lat, lon, valid_at: utc(pick('time'))!, kind, model: 'open-meteo best_match', issued_at: null,
    temperature_c: num(pick('temperature_2m')), humidity_pct: num(pick('relative_humidity_2m')), precipitation_mm: num(pick('precipitation')),
    pressure_hpa: num(pick('pressure_msl')), cloud_pct: num(pick('cloud_cover')), wind_speed_ms: num(pick('wind_speed_10m')), wind_dir_deg: wd == null ? null : wd % 360,
  };
}

export function openMeteo(points: [number, number][], data: unknown, hours = 0): WeatherRow[] {
  const items = Array.isArray(data) ? data : data ? [data] : [];
  const out: WeatherRow[] = [];
  points.forEach(([lat, lon], k) => {
    const it = items[k] as Record<string, any> | undefined;
    if (!it) return;
    if (it.current?.time) out.push(row(lat, lon, it.current, 'model_current'));
    const hb = it.hourly ?? {};
    for (let i = 0; i < Math.min(hours, (hb.time ?? []).length); i++) out.push(row(lat, lon, hb, 'forecast', i));
  });
  return out;
}

export function grid(step: number, latMin = -60, latMax = 75): [number, number][] {
  const pts: [number, number][] = [];
  for (let lat = latMin; lat <= latMax + 1e-9; lat += step) for (let lon = -180; lon < 180 - 1e-9; lon += step) pts.push([+lat.toFixed(3), +lon.toFixed(3)]);
  return pts;
}
