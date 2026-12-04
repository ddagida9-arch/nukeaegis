// /api/monitor/* — single entry point for the command center.
//  • MONITOR_API_URL set   → reverse proxy to the FastAPI backend (full mode: PostGIS, worker, admin, AI, shelters).
//  • MONITOR_API_URL empty → lite mode: USGS / GDACS / Open-Meteo fetched live here with caching (read-only).
import { NextRequest, NextResponse } from 'next/server';
import { WindowLimiter } from '@/lib/earth-search/guard';
import * as lite from '@/lib/monitor/lite/service';
import scenarioRef from '@/backend/seed/scenario_reference.json';
import scenarioPresets from '@/backend/seed/scenarios.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BACKEND = (process.env.MONITOR_API_URL || '').replace(/\/$/, '');
const limiter = new WindowLimiter(Number(process.env.MONITOR_PER_IP_PER_MIN || 240), 60_000);

function ip(req: NextRequest) {
  const fwd = req.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0] : req.headers.get('x-real-ip') || 'local').trim();
}
const json = (v: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(v, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

async function proxy(req: NextRequest, path: string[]) {
  const sub = path.join('/');
  const target = `${BACKEND}/api/${sub}${req.nextUrl.search}`;
  const headers: Record<string, string> = { 'x-forwarded-for': ip(req) };
  // country headers added by the hosting proxy (Cloudflare / Vercel / CloudFront / nginx GeoIP2) → anonymous visit statistics
  for (const h of ['authorization', 'content-type', 'accept', 'user-agent', 'x-instructor-key', 'cf-ipcountry', 'x-vercel-ip-country', 'cloudfront-viewer-country', 'x-country-code']) {
    const v = req.headers.get(h);
    if (v) headers[h] = v;
  }
  // redirect: 'manual' — the one-click unsubscribe GET answers 303 to the confirm page; following it here would hand mail scanners a 200
  const init: RequestInit & { duplex?: 'half' } = { method: req.method, headers, cache: 'no-store', redirect: 'manual' };
  if (!['GET', 'HEAD'].includes(req.method)) {
    init.body = req.body;
    init.duplex = 'half';
  }
  try {
    const r = await fetch(target, init);
    const body = await r.arrayBuffer();
    let out: ArrayBuffer | string = body;
    if (sub === 'health' && r.ok) out = JSON.stringify({ ...JSON.parse(new TextDecoder().decode(body)), mode: 'full' });
    const headers: Record<string, string> = { 'content-type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' };
    // file downloads (reports): keep the name, report number and checksum; rate-limit hint
    for (const h of ['content-disposition', 'x-report-no', 'x-report-sha256', 'retry-after', 'location']) {
      const v = r.headers.get(h);
      if (v) headers[h] = v;
    }
    // public, short-lived answers (the SNS channel list) may be cached by the browser; everything else stays no-store
    const cc = r.headers.get('cache-control');
    if (cc && /^public, max-age=\d+$/.test(cc)) headers['Cache-Control'] = cc;
    if (typeof out !== 'string') headers['content-length'] = String(out.byteLength);   // lets the browser show download progress
    return new NextResponse(out, { status: r.status, headers });
  } catch (e) {
    return json({ detail: `backend unreachable: ${(e as Error).message}` }, 502);
  }
}

async function liteGet(req: NextRequest, path: string[]) {
  const q = req.nextUrl.searchParams;
  const [a, b, c] = path;
  switch (a) {
    case 'health':
      return json({ mode: 'lite', version: 'lite-1.0', time: new Date().toISOString() });
    case 'meta':
      return json({
        risk_levels: { 1: { ko: '정상', en: 'Normal' }, 2: { ko: '관심', en: 'Watch' }, 3: { ko: '주의', en: 'Caution' }, 4: { ko: '경계', en: 'Alert' }, 5: { ko: '심각', en: 'Severe' } },
        risk_disclaimer: { ko: '플랫폼 내부 분석등급이며 정부 공식 위기경보 단계가 아닙니다.', en: 'Platform-internal analysis grade, not an official government alert level.' },
        ai_disclaimer: 'AI 분석은 정부의 공식 재난경보·발표를 대체하지 않습니다.',
      });
    case 'events': {
      const { events, errors } = await lite.allEvents();
      if (b === 'stats') return json({ ...lite.stats(events, Number(q.get('hours') || 168)), errors });
      if (b) {
        const ev = events.find((e) => String(e.id) === decodeURIComponent(b));
        if (!ev) return json({ detail: 'event not found' }, 404);
        return json({ ...ev, duplicates: events.filter((e) => e.duplicate_of === ev.id).map((e) => ({ id: e.id, source: e.source, title: e.title, url: e.url })) });
      }
      const items = lite.filterEvents(events, q).slice(0, Number(q.get('limit') || 2000));
      return json({ count: items.length, items, generated_at: new Date().toISOString(), errors });
    }
    case 'geo':
      if (b === 'search') return json(lite.search(q.get('q') || '', Number(q.get('limit') || 10)));
      if (b === 'countries' && c) {
        const info = await lite.country(c, Number(q.get('hours') || 168));
        return info ? json(info) : json({ detail: 'country not found' }, 404);
      }
      break;
    case 'weather':
      if (['current', 'forecast', 'wind-field', 'field', 'alerts', 'stations', 'runs', 'status'].includes(b))
        return json({ detail: '기상청·ECMWF 기상 기능은 전체 백엔드(FastAPI·PostGIS·워커)가 필요합니다. MONITOR_API_URL을 설정하세요.', lite: true }, 503);
      if (b === 'grid') return json(await lite.weatherGrid());
      if (b === 'point') {
        const la = Number(q.get('lat')), lo = Number(q.get('lon'));
        if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return json({ detail: 'lat/lon required' }, 422);
        return json(await lite.weatherPoint(la, lo));
      }
      if (b === 'korea') return json({ items: [], note: '전체 백엔드에서 제공됩니다' });
      break;
    // integrated-screen connection status in lite mode: only the live USGS/GDACS feeds exist; everything else is "미연결"
    case 'status': {
      const { errors } = await lite.allEvents();
      const now = new Date().toISOString();
      const mk = (key: string, name: string, module: string, state: string, state_ko: string, extra: Record<string, unknown> = {}) =>
        ({ key, name, provider: '', module, state, state_ko, license: null, last_run_at: null, last_success_at: state === 'connected' ? now : null, last_error: null,
          last_count: null, latency_ms: null, interval_s: null, requires_key: false, key_configured: null, ...extra });
      const sources = [
        mk('usgs_eq', 'USGS 지진 (경량 모드 직접 조회)', 'situation', errors.some((e) => e.toLowerCase().startsWith('usgs')) ? 'error' : 'connected', errors.some((e) => e.toLowerCase().startsWith('usgs')) ? '오류' : '연결됨'),
        mk('gdacs', 'GDACS 재난경보 (경량 모드 직접 조회)', 'situation', errors.some((e) => e.toLowerCase().startsWith('gdacs')) ? 'error' : 'connected', errors.some((e) => e.toLowerCase().startsWith('gdacs')) ? '오류' : '연결됨'),
        ...[['weather', '기상청·ECMWF 기상'], ['radiation', '환경방사선·대기확산'], ['scenario', '승인된 모델 결과'], ['evacuation', '도로망·통제정보'], ['shelters', '대피시설 DB']]
          .map(([m, n]) => mk(`lite_${m}`, n, m, 'no_data', '미연결 — 전체 백엔드 필요')),
      ];
      const modules = ['situation', 'weather', 'scenario', 'radiation', 'evacuation', 'shelters'].map((k) => {
        const mine = sources.filter((x) => x.module === k);
        const ok = mine.filter((x) => x.state === 'connected').length;
        return { key: k, name: k, state: ok ? 'connected' : mine.some((x) => x.state === 'error') ? 'error' : 'no_data', state_ko: ok ? '연결됨' : '미연결', sources: mine.length, connected: ok, last_success_at: ok ? now : null };
      });
      return json({ generated_at: now, mode: 'lite', note: '경량 모드: 전체 백엔드(MONITOR_API_URL)가 없어 대부분의 자료가 미연결입니다.', infra: { api: true, db: false, redis: false, worker: { alive: false } }, modules, sources });
    }
    case 'shelters':
      if (b === 'geojson') return json({ type: 'FeatureCollection', features: [], metadata: { lite: true } });
      if (b === 'regions') return json({ items: [] });
      if (b && b !== 'nearby') return json({ detail: '대피시설 상세·수용인원 정보는 전체 백엔드(PostGIS)가 필요합니다.', lite: true }, 503);
      return json({ count: 0, total: 0, items: [], total_in_db: 0, lite: true, note: '대피시설 DB는 전체 백엔드(PostGIS)가 필요합니다. 관리자가 공공데이터를 동기화하면 표시됩니다.' });
    case 'radiation':
      if (b && b !== 'latest') return json({ detail: '환경방사선 관측·경보 기능은 전체 백엔드(FastAPI·PostGIS·워커)가 필요합니다.', lite: true }, 503);
      return json({
        connected: false, sources: [], items: [],
        note: '공식 환경방사선 감시망 API가 아직 연결되지 않았습니다. 데이터를 생성하지 않습니다. 원자력안전위원회·KINS 공식 발표를 확인하세요.',
        official_links: [
          { name: '원자력안전위원회', url: 'https://www.nssc.go.kr/' },
          { name: '국가환경방사선자동감시망 (KINS IERNet)', url: 'https://iernet.kins.re.kr/' },
          { name: '국민재난안전포털 행동요령', url: 'https://www.safekorea.go.kr/' },
          { name: 'IAEA', url: 'https://www.iaea.org/' },
        ],
      });
    case 'alerts':
      return json({ items: [] });
    case 'analysis':
      if (b === 'reports') return json([]);
      if (b === 'anomalies') return json({ items: [], method: '전체 백엔드(이력 DB)에서 제공됩니다' });
      break;
    case 'watch-areas':
      return json([]);
    // education scenarios: reference content and presets are static files shared with the backend
    case 'scenario':
      if (b === 'reference') return json(scenarioRef, 200, { 'Cache-Control': 'public, max-age=3600' });
      break;
    case 'scenarios': {
      const items = scenarioPresets.map((p, i) => ({ id: i + 1, ...p, is_preset: true, status: 'published' }));
      if (!b) return json({ count: items.length, items, disclaimer: scenarioRef.disclaimer });
      const sc = items.find((x) => String(x.id) === b || x.slug === b);
      if (!sc) return json({ detail: 'scenario not found' }, 404);
      if (c === 'layers') return json({ scenario_id: sc.id, count: 0, items: [], empty_note_ko: '모델 결과 레이어는 전체 백엔드(검토·승인 절차)가 필요합니다. 지도에는 피해·위험 구역을 표시하지 않습니다.' });
      return json(sc);
    }
    case 'model-outputs':
      return json({ count: 0, items: [] });
    case 'evacuation':
      return json({ detail: '대피 경로 계산은 전체 백엔드(PostGIS·pgRouting·도로망)가 필요합니다. 실내 대피 안내는 오프라인에서도 볼 수 있습니다.', lite: true }, 503);
    case 'dispersion':
      if (b === 'runs') return json({ count: 0, items: [] });
      return json({ detail: '대기확산 결과는 전체 백엔드가 필요합니다.', lite: true }, 503);
  }
  return json({ detail: 'not found' }, 404);
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const rl = limiter.check(ip(req));
  if (!rl.ok) return json({ detail: 'rate limit exceeded' }, 429, { 'Retry-After': String(rl.retryAfterSec) });
  if (BACKEND) return proxy(req, path);
  if (req.method !== 'GET') return json({ detail: '이 기능은 전체 백엔드(MONITOR_API_URL)가 필요합니다. docker compose 배포를 사용하세요.' }, 503);
  try {
    return await liteGet(req, path);
  } catch (e) {
    return json({ detail: `upstream unavailable: ${(e as Error).message}` }, 502);
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
