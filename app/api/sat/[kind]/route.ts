// 위성 관측 서버 경유 API (서버판 전용 — 정적판은 빌드 때 만든 /data/sat/*.json 스냅샷을 씁니다).
//   GET /api/sat/cems              Copernicus EMS Rapid Mapping 최근 발동 40건
//   GET /api/sat/cems?code=EMSR936 발동 상세 (피해 레이어 주소 목록)
//   GET /api/sat/firms?region=asia NASA FIRMS 탐지점 (asia = 동아시아 7일, global = 전 세계 24시간)
// 허용한 값만 받고, 결과는 메모리에 잠시 보관해 원 서버 부담을 줄입니다 (같은 요청이 겹치면 한 번만 받음).
import { NextResponse } from 'next/server';
import { fetchCemsDetail, fetchCemsList, fetchFirms } from '@/lib/sat/sources';
import { CEMS_CODE, isFirmsRegion } from '@/lib/sat/logic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TTL = { cems: 15 * 60_000, cemsDetail: 60 * 60_000, firms: 30 * 60_000 };
const cache = new Map<string, { at: number; body: string }>();
const inflight = new Map<string, Promise<string>>();

async function cached(key: string, ttl: number, load: () => Promise<unknown>): Promise<{ body: string; hit: boolean }> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < ttl) return { body: c.body, hit: true };
  let p = inflight.get(key);
  if (!p) {
    p = load().then((v) => JSON.stringify(v)).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  try {
    const body = await p;
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), body });
    return { body, hit: false };
  } catch (e) {
    if (c) return { body: c.body, hit: true };   // 원 서버가 안 되면 지난 값이라도
    throw e;
  }
}

export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const { kind } = await ctx.params;
  const q = new URL(req.url).searchParams;
  try {
    let r: { body: string; hit: boolean };
    if (kind === 'cems') {
      const code = q.get('code');
      if (code !== null) {
        if (!CEMS_CODE.test(code)) return NextResponse.json({ error: true, reason: 'bad code' }, { status: 400 });
        r = await cached(`cems:${code}`, TTL.cemsDetail, () => fetchCemsDetail(code));
      } else r = await cached('cems', TTL.cems, () => fetchCemsList(40));
    } else if (kind === 'firms') {
      const region = q.get('region') || 'asia';
      if (!isFirmsRegion(region)) return NextResponse.json({ error: true, reason: 'bad region' }, { status: 400 });
      r = await cached(`firms:${region}`, TTL.firms, () => fetchFirms(region));
    } else return NextResponse.json({ error: true, reason: 'unknown kind' }, { status: 404 });
    return new NextResponse(r.body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-cache': r.hit ? 'hit' : 'miss' } });
  } catch (e) {
    return NextResponse.json({ error: true, reason: String((e as Error).message || e).slice(0, 200) }, { status: 502 });
  }
}
