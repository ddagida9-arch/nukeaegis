// Site API access for the place search and place cards.
// Server edition: the Next.js routes (/api/earth-search, /api/place-info) — cached, rate-limited, keys on the server.
// Static edition (plain web hosting): the same public services are called from the browser, with the same parsing,
// a 1-request-per-second limit for Nominatim and an in-memory cache. Returns a Response with the route's JSON shape.
import { IS_STATIC } from './config';
import { searchUrl, toPlaces } from '@/lib/earth-search/nominatim';
import { loadPlaceInfo, type GetJson } from '@/lib/earth-search/wiki';
import type { Place } from '@/components/earth/places';

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const wikiBase = (lang: string) => `https://${lang}.wikipedia.org`;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const searchCache = new Map<string, Place[]>();
let lastSearch = 0;
async function browserSearch(q: string, lang: 'ko' | 'en'): Promise<Response> {
  q = q.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().normalize('NFC');
  if (q.length < 2 || q.length > 100) return json({ error: 'QUERY_LENGTH', message: '검색어는 2~100자여야 합니다.' }, 400);
  const key = `${lang}:${q.toLowerCase()}`;
  const hit = searchCache.get(key);
  if (hit) return json({ results: hit, cached: true });
  const wait = lastSearch + 1100 - Date.now();   // public Nominatim usage policy: at most 1 request per second
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastSearch = Date.now();
  try {
    const r = await fetch(searchUrl(NOMINATIM, q, lang), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (r.status === 429) return json({ error: 'BUSY', message: '검색 요청이 몰려 있습니다. 잠시 후 다시 시도하세요.' }, 503);
    if (!r.ok) return json({ error: 'UPSTREAM', message: '검색 제공자가 일시적으로 응답하지 않습니다.' }, 502);
    const results = toPlaces(await r.json());
    if (!results) return json({ error: 'UPSTREAM', message: '검색 결과 형식이 올바르지 않습니다.' }, 502);
    searchCache.set(key, results);
    return json({ results, cached: false });
  } catch {
    return json({ error: 'FAILED', message: '검색 요청에 실패했습니다. 인터넷 연결을 확인하세요.' }, 502);
  }
}

const browserJson: GetJson = async (url) => {
  const u = new URL(url);
  if (u.pathname.endsWith('/api.php')) u.searchParams.set('origin', '*');   // MediaWiki CORS for anonymous requests
  const r = await fetch(u.toString(), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`wiki ${r.status}`);
  return r.json();
};
async function browserPlaceInfo(sp: URLSearchParams): Promise<Response> {
  const lat = Number(sp.get('lat')), lon = Number(sp.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ error: 'BAD_COORDS', message: '좌표가 올바르지 않습니다.' }, 400);
  const lang = sp.get('lang') === 'en' ? 'en' : 'ko';
  const title = (sp.get('title') ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
  const radius = Math.max(500, Math.min(10000, Number(sp.get('radius')) || 10000));
  try {
    return json({ ...(await loadPlaceInfo(browserJson, wikiBase, lang, lat, lon, title, radius)), cached: false });
  } catch {
    return json({ error: 'UPSTREAM', message: '장소 정보를 불러오지 못했습니다.' }, 502);
  }
}

/** fetch() for /api/earth-search and /api/place-info that also works on static hosting. */
export function siteFetch(path: string): Promise<Response> {
  if (!IS_STATIC) return fetch(path);
  const u = new URL(path, 'http://x');
  if (u.pathname === '/api/earth-search') return browserSearch(u.searchParams.get('q') ?? '', u.searchParams.get('lang') === 'en' ? 'en' : 'ko');
  if (u.pathname === '/api/place-info') return browserPlaceInfo(u.searchParams);
  return Promise.resolve(json({ error: 'STATIC_EDITION', message: '이 기능은 서버 버전에서만 동작합니다.' }, 501));
}
