// Open-Meteo access for the dashboards (CC BY 4.0, https://open-meteo.com/).
// Server edition: /api/dash/om/<kind> proxies (adds OPEN_METEO_API_KEY for commercial use, caches).
// Static edition: the browser calls Open-Meteo directly (CORS allowed). Every value returned here is a MODEL value
// (forecast model, ERA5 reanalysis, CAMS, CMIP6) — the UI labels it as such, never as a station measurement.
import { IS_STATIC } from '@/lib/site/config';

export type OmKind = 'forecast' | 'archive' | 'climate' | 'air';
export const OM_HOST: Record<OmKind, string> = {
  forecast: 'https://api.open-meteo.com/v1/forecast',
  archive: 'https://archive-api.open-meteo.com/v1/archive',
  climate: 'https://climate-api.open-meteo.com/v1/climate',
  air: 'https://air-quality-api.open-meteo.com/v1/air-quality',
};
/** CMIP6 HighResMIP models used for local projections (Open-Meteo Climate API, 1950–2050, "as close to RCP8.5 as possible") */
export const CLIMATE_MODELS = ['EC_Earth3P_HR', 'MRI_AGCM3_2_S', 'MPI_ESM1_2_XR'] as const;

export class OmError extends Error {}

const cache = new Map<string, Promise<unknown>>();
export function omUrl(kind: OmKind, params: Record<string, string | number>) {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  return IS_STATIC ? `${OM_HOST[kind]}?${q}` : `/api/dash/om/${kind}?${q}`;
}
export async function omGet<T = Record<string, unknown>>(kind: OmKind, params: Record<string, string | number>, timeoutMs = 20000): Promise<T> {
  const url = omUrl(kind, params);
  let p = cache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = (async () => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const r = await fetch(url, { signal: ctl.signal });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || (j as { error?: boolean }).error) throw new OmError((j as { reason?: string }).reason || `HTTP ${r.status}`);
        return j as T;
      } finally {
        clearTimeout(t);
      }
    })();
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

/* ---------- typed helpers ---------- */
export type PointNow = {
  time: string; temperature_c: number | null; humidity_pct: number | null; wind_speed_ms: number | null; wind_dir_deg: number | null;
  pressure_hpa: number | null; precipitation_mm: number | null; weather_code: number | null;
  wind850: { time: string; speed_ms: number | null; dir_deg: number | null } | null;
};
export function parseForecast(d: Record<string, unknown>): PointNow {
  const c = (d.current ?? {}) as Record<string, number | string | null>;
  const h = (d.hourly ?? {}) as Record<string, (number | null)[] | string[]>;
  const ht = (h.time as string[]) ?? [];
  // the hourly 850 hPa value nearest to the "current" time
  let wind850: PointNow['wind850'] = null;
  if (ht.length && h.wind_speed_850hPa) {
    const now = String(c.time ?? ht[0]);
    let i = ht.findIndex((t) => t >= now.slice(0, 13));
    if (i < 0) i = 0;
    wind850 = { time: ht[i], speed_ms: (h.wind_speed_850hPa as (number | null)[])[i] ?? null, dir_deg: (h.wind_direction_850hPa as (number | null)[])[i] ?? null };
  }
  const n = (k: string) => (typeof c[k] === 'number' ? (c[k] as number) : null);
  return {
    time: String(c.time ?? ''), temperature_c: n('temperature_2m'), humidity_pct: n('relative_humidity_2m'), wind_speed_ms: n('wind_speed_10m'),
    wind_dir_deg: n('wind_direction_10m'), pressure_hpa: n('pressure_msl'), precipitation_mm: n('precipitation'), weather_code: n('weather_code'), wind850,
  };
}
export const forecastParams = (lat: number, lon: number) => ({
  latitude: lat.toFixed(3), longitude: lon.toFixed(3), timezone: 'GMT', wind_speed_unit: 'ms', forecast_days: 2,
  current: 'temperature_2m,relative_humidity_2m,precipitation,pressure_msl,wind_speed_10m,wind_direction_10m,weather_code',
  hourly: 'wind_speed_850hPa,wind_direction_850hPa',
});

/** Split an Open-Meteo daily block into one series per model (keys are suffixed with _<model> when several models are asked). */
export function dailyByModel(d: Record<string, unknown>, vars: string[], models: readonly string[]): Record<string, Record<string, (number | null)[]>> & { _time?: never } {
  const daily = (d.daily ?? {}) as Record<string, (number | null)[]>;
  const out: Record<string, Record<string, (number | null)[]>> = {};
  for (const m of models) {
    const row: Record<string, (number | null)[]> = {};
    for (const v of vars) {
      const a = daily[`${v}_${m}`] ?? (models.length === 1 ? daily[v] : undefined);
      if (a) row[v] = a;
    }
    if (Object.keys(row).length) out[m] = row;
  }
  return out as ReturnType<typeof dailyByModel>;
}
export const dailyTime = (d: Record<string, unknown>) => (((d.daily ?? {}) as { time?: string[] }).time ?? []);
