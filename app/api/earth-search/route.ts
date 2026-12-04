import { NextRequest, NextResponse } from 'next/server';
import { DailyBudget, ThrottleFullError, TtlCache, UpstreamThrottle, WindowLimiter } from '@/lib/earth-search/guard';
import type { Place } from '@/components/earth/places';
import { searchUrl, toPlaces } from '@/lib/earth-search/nominatim';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = (process.env.NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
const IS_PUBLIC_OSM = /(^|\.)nominatim\.openstreetmap\.org$/.test(new URL(BASE).hostname);
const intEnv = (k: string, d: number) => {
  const v = Number(process.env[k]);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : d;
};

type Shared = {
  cache: TtlCache<Place[]>;
  limiter: WindowLimiter;
  throttle: UpstreamThrottle;
  budget: DailyBudget;
  inflight: Map<string, Promise<Place[]>>;
};
const g = globalThis as unknown as { __earthSearch?: Shared };
const S: Shared = (g.__earthSearch ??= {
  cache: new TtlCache<Place[]>(intEnv('SEARCH_CACHE_MAX', 2000), 24 * 3600 * 1000),
  limiter: new WindowLimiter(intEnv('SEARCH_PER_IP_PER_MIN', 20), 60 * 1000),
  // public Nominatim: max 1 request/second. Self-hosted instances may go faster.
  throttle: new UpstreamThrottle(intEnv('SEARCH_UPSTREAM_INTERVAL_MS', IS_PUBLIC_OSM ? 1100 : 200), 8),
  budget: new DailyBudget(intEnv('SEARCH_DAILY_LIMIT', 2000)),
  inflight: new Map(),
});

function json(body: unknown, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function clientKey(req: NextRequest) {
  const fwd = req.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0] : req.headers.get('x-real-ip')) || 'local';
}

async function fetchUpstream(q: string, lang: string): Promise<Place[]> {
  const url = searchUrl(BASE, q, lang === 'en' ? 'en' : 'ko');
  const email = process.env.NOMINATIM_CONTACT_EMAIL || '';
  if (email) url.searchParams.set('email', email);
  const res = await fetch(url, {
    headers: {
      'User-Agent': `GlobalEarthExplorer/1.1 (${email || 'no-contact'})`,
      Accept: 'application/json',
      Referer: process.env.SITE_URL || '',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(intEnv('SEARCH_TIMEOUT_MS', 8000)),
  });
  if (res.status === 429) throw new UpstreamError('rate', 503);
  if (!res.ok) throw new UpstreamError(`upstream ${res.status}`, 502);
  const out = toPlaces((await res.json()) as unknown);
  if (!out) throw new UpstreamError('bad payload', 502);
  return out;
}
class UpstreamError extends Error {
  constructor(msg: string, public status: number) {
    super(msg);
  }
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('q') ?? '';
  // strip control characters, collapse spaces
  const q = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().normalize('NFC');
  const lang = req.nextUrl.searchParams.get('lang') === 'en' ? 'en' : 'ko';
  if (q.length < 2 || q.length > 100) return json({ error: 'QUERY_LENGTH', message: '검색어는 2~100자여야 합니다.' }, 400);

  const key = `${lang}:${q.toLowerCase()}`;
  const hit = S.cache.get(key);
  if (hit) return json({ results: hit, cached: true }, 200, { 'Cache-Control': 'public, max-age=3600' });

  const lim = S.limiter.check(clientKey(req));
  if (!lim.ok)
    return json({ error: 'RATE_LIMITED', message: `요청이 너무 많습니다. ${lim.retryAfterSec}초 후 다시 시도하세요.`, retryAfter: lim.retryAfterSec }, 429, {
      'Retry-After': String(lim.retryAfterSec),
    });

  if (IS_PUBLIC_OSM && !(process.env.NOMINATIM_CONTACT_EMAIL || '').includes('@'))
    return json({ error: 'NOT_CONFIGURED', message: '서버에 NOMINATIM_CONTACT_EMAIL 설정이 필요합니다.' }, 503);

  let p = S.inflight.get(key);
  if (!p) {
    if (!S.budget.take())
      return json({ error: 'DAILY_LIMIT', message: '오늘의 검색 한도를 모두 사용했습니다. 내일 다시 시도하세요.' }, 503);
    p = S.throttle.run(() => fetchUpstream(q, lang));
    S.inflight.set(key, p);
    p.finally(() => S.inflight.delete(key)).catch(() => {});
  }
  try {
    const results = await p;
    S.cache.set(key, results, results.length ? 24 * 3600 * 1000 : 3600 * 1000);
    return json({ results, cached: false }, 200, { 'Cache-Control': 'public, max-age=3600' });
  } catch (e) {
    if (e instanceof ThrottleFullError)
      return json({ error: 'BUSY', message: '검색 요청이 몰려 있습니다. 잠시 후 다시 시도하세요.' }, 503, { 'Retry-After': '3' });
    if (e instanceof UpstreamError)
      return json({ error: 'UPSTREAM', message: '검색 제공자가 일시적으로 응답하지 않습니다.' }, e.status);
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'))
      return json({ error: 'TIMEOUT', message: '검색 응답 시간이 초과되었습니다.' }, 504);
    return json({ error: 'FAILED', message: '검색 요청에 실패했습니다.' }, 502);
  }
}
