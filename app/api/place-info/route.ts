// Place details: Wikipedia summary + photo, and nearby landmarks with thumbnails.
// Same protection model as /api/earth-search: validation, cache, per-IP limit, throttle, timeout.
import { NextRequest, NextResponse } from 'next/server';
import { TtlCache, UpstreamThrottle, WindowLimiter, ThrottleFullError } from '@/lib/earth-search/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type { Summary, Nearby, PlaceInfo } from '@/lib/earth-search/wiki';
import { loadPlaceInfo, type PlaceInfo } from '@/lib/earth-search/wiki';

const intEnv = (k: string, d: number) => {
  const v = Number(process.env[k]);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : d;
};
// WIKI_BASE_URL is only for tests; production uses https://{lang}.wikipedia.org
const wikiBase = (lang: string) => (process.env.WIKI_BASE_URL ? `${process.env.WIKI_BASE_URL.replace(/\/$/, '')}/${lang}` : `https://${lang}.wikipedia.org`);

type Shared = { cache: TtlCache<PlaceInfo>; limiter: WindowLimiter; throttle: UpstreamThrottle; inflight: Map<string, Promise<PlaceInfo>> };
const g = globalThis as unknown as { __placeInfo?: Shared };
const S: Shared = (g.__placeInfo ??= {
  cache: new TtlCache<PlaceInfo>(intEnv('PLACEINFO_CACHE_MAX', 3000), 7 * 24 * 3600 * 1000),
  limiter: new WindowLimiter(intEnv('PLACEINFO_PER_IP_PER_MIN', 40), 60 * 1000),
  throttle: new UpstreamThrottle(intEnv('PLACEINFO_UPSTREAM_INTERVAL_MS', 120), 20),
  inflight: new Map(),
});

const UA = () => `GlobalEarthExplorer/1.2 (${process.env.NOMINATIM_CONTACT_EMAIL || 'no-contact'})`;
async function wikiJson(url: string): Promise<unknown | null> {
  const r = await fetch(url, {
    headers: { 'User-Agent': UA(), 'Api-User-Agent': UA(), Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(intEnv('PLACEINFO_TIMEOUT_MS', 6000)),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`wiki ${r.status}`);
  return r.json();
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const lat = Number(sp.get('lat'));
  const lon = Number(sp.get('lon'));
  const lang = sp.get('lang') === 'en' ? 'en' : 'ko';
  const title = (sp.get('title') ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
  const radius = Math.max(500, Math.min(10000, Number(sp.get('radius')) || 10000));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return NextResponse.json({ error: 'BAD_COORDS', message: '좌표가 올바르지 않습니다.' }, { status: 400 });

  const key = `${lang}:${lat.toFixed(3)},${lon.toFixed(3)}:${title.toLowerCase()}:${radius}`;
  const hit = S.cache.get(key);
  if (hit) return NextResponse.json({ ...hit, cached: true }, { headers: { 'Cache-Control': 'public, max-age=86400' } });

  const fwd = req.headers.get('x-forwarded-for');
  const lim = S.limiter.check((fwd ? fwd.split(',')[0] : req.headers.get('x-real-ip')) || 'local');
  if (!lim.ok)
    return NextResponse.json({ error: 'RATE_LIMITED', message: '요청이 너무 많습니다.', retryAfter: lim.retryAfterSec }, { status: 429, headers: { 'Retry-After': String(lim.retryAfterSec) } });

  let p = S.inflight.get(key);
  if (!p) {
    p = S.throttle.run(() => loadPlaceInfo(wikiJson, wikiBase, lang, lat, lon, title, radius));
    S.inflight.set(key, p);
    p.finally(() => S.inflight.delete(key)).catch(() => {});
  }
  try {
    const info = await p;
    S.cache.set(key, info, info.summary || info.nearby.length ? undefined : 6 * 3600 * 1000);
    return NextResponse.json({ ...info, cached: false }, { headers: { 'Cache-Control': 'public, max-age=86400' } });
  } catch (e) {
    if (e instanceof ThrottleFullError) return NextResponse.json({ error: 'BUSY', message: '잠시 후 다시 시도하세요.' }, { status: 503, headers: { 'Retry-After': '2' } });
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'))
      return NextResponse.json({ error: 'TIMEOUT', message: '장소 정보 응답 시간이 초과되었습니다.' }, { status: 504 });
    return NextResponse.json({ error: 'UPSTREAM', message: '장소 정보를 불러오지 못했습니다.' }, { status: 502 });
  }
}
