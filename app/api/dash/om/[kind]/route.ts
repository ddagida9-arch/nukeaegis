// Server-side proxy to Open-Meteo for the dashboards: fixed hosts only, parameters whitelisted, responses cached in
// memory (forecast 10 min, air 30 min, archive/climate 24 h), optional commercial key from OPEN_METEO_API_KEY.
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
const KEY = process.env.OPEN_METEO_API_KEY || '';
const HOST: Record<string, [string, string, number]> = {
  forecast: ['https://api.open-meteo.com/v1/forecast', 'https://customer-api.open-meteo.com/v1/forecast', 600],
  archive: ['https://archive-api.open-meteo.com/v1/archive', 'https://customer-archive-api.open-meteo.com/v1/archive', 86400],
  climate: ['https://climate-api.open-meteo.com/v1/climate', 'https://customer-climate-api.open-meteo.com/v1/climate', 86400],
  air: ['https://air-quality-api.open-meteo.com/v1/air-quality', 'https://customer-air-quality-api.open-meteo.com/v1/air-quality', 1800],
};
const ALLOWED = new Set(['latitude', 'longitude', 'timezone', 'wind_speed_unit', 'forecast_days', 'current', 'hourly', 'daily', 'start_date', 'end_date', 'models']);
const cache = new Map<string, { at: number; status: number; body: string }>();

export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const { kind } = await ctx.params;
  const h = HOST[kind];
  if (!h) return NextResponse.json({ error: true, reason: 'unknown kind' }, { status: 404 });
  const src = new URL(req.url).searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of src) {
    if (!ALLOWED.has(k) || v.length > 400) return NextResponse.json({ error: true, reason: `parameter not allowed: ${k}` }, { status: 400 });
    q.set(k, v);
  }
  const lat = Number(q.get('latitude') ?? NaN), lon = Number(q.get('longitude') ?? NaN);
  if (!q.get('latitude') || !q.get('longitude') || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return NextResponse.json({ error: true, reason: 'latitude/longitude required' }, { status: 400 });
  if (KEY) q.set('apikey', KEY);
  const url = `${KEY ? h[1] : h[0]}?${q}`;
  const ck = `${kind}?${src}`;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < h[2] * 1000) return new NextResponse(hit.body, { status: hit.status, headers: { 'content-type': 'application/json', 'x-cache': 'hit' } });
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'NUKE-AEGIS-dashboard' }, signal: AbortSignal.timeout(20000), cache: 'no-store' });
    const body = await r.text();
    if (r.ok) {
      if (cache.size > 500) cache.delete(cache.keys().next().value as string);
      cache.set(ck, { at: Date.now(), status: r.status, body });
    }
    return new NextResponse(body, { status: r.status, headers: { 'content-type': 'application/json', 'x-cache': 'miss' } });
  } catch (e) {
    return NextResponse.json({ error: true, reason: `Open-Meteo unreachable: ${(e as Error).message}` }, { status: 502 });
  }
}
