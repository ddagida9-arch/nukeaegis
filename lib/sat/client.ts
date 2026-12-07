// 위성 관측 데이터 — 브라우저 쪽 받기. 출처마다 "어디서 받았는지"(via)를 함께 돌려 화면에 표시합니다.
//   live     = 브라우저가 원 기관에서 직접 (SWPC·EONET·CEMS 피해 폴리곤)
//   server   = 이 사이트 서버 경유 /api/sat/* (서버판)
//   snapshot = 빌드 때 받아 둔 /data/sat/*.json (정적판, 또는 직접·서버가 모두 안 될 때)
import { IS_STATIC } from '@/lib/site/config';
import {
  CEMS_CODE, CEMS_LAYER_HOST, EONET_URL, SWPC, isFirmsRegion, parseEonet,
  type CemsActivation, type CemsDetail, type EonetFire, type FireRow, type FireSet, type FirmsRegion, type SwpcKey,
} from './logic';

export type Via = 'live' | 'server' | 'snapshot';
export type Got<T> = { data: T; via: Via; fetchedAt: number };
export const VIA_KO: Record<Via, string> = { live: '실시간 (원 기관 직접)', server: '이 사이트 서버 경유', snapshot: '빌드 때 저장한 스냅샷' };

async function json<T = unknown>(url: string, timeoutMs = 25000): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<T>;
}
async function firstOk<T>(tries: [Via, () => Promise<{ data: T; fetchedAt?: number }>][]): Promise<Got<T>> {
  let last: unknown = null;
  for (const [via, f] of tries) {
    try { const r = await f(); return { data: r.data, via, fetchedAt: r.fetchedAt ?? Date.now() }; }
    catch (e) { last = e; }
  }
  throw last instanceof Error ? last : new Error('자료를 받지 못했습니다');
}
const server = <T>(f: () => Promise<{ data: T; fetchedAt?: number }>): [Via, () => Promise<{ data: T; fetchedAt?: number }>][] => (IS_STATIC ? [] : [['server', f]]);

/* ---------- 1) 재난 피해 지도 ---------- */
type ListSet = { fetchedAt: number; items: CemsActivation[] };
export function getCemsList(): Promise<Got<CemsActivation[]>> {
  const unpack = (s: ListSet) => ({ data: normalizeCemsListSafe(s), fetchedAt: s.fetchedAt });
  return firstOk([
    ...server(async () => unpack(await json<ListSet>('/api/sat/cems'))),
    ['snapshot', async () => unpack(await json<ListSet>('/data/sat/cems.json'))],
  ]);
}
/** 서버·스냅샷이 준 목록도 한 번 더 검사 (형식이 바뀌었어도 화면이 깨지지 않게) */
function normalizeCemsListSafe(s: ListSet): CemsActivation[] {
  const items = Array.isArray(s?.items) ? s.items : [];
  return items.filter((a) => a && CEMS_CODE.test(a.code) && Number.isFinite(a.lat) && Number.isFinite(a.lon));
}

export function getCemsDetail(code: string): Promise<Got<CemsDetail>> {
  if (!CEMS_CODE.test(code)) return Promise.reject(new Error('잘못된 발동 코드'));
  const check = (d: CemsDetail | null) => { if (!d || d.code !== code) throw new Error('상세 없음'); return { ...d, layers: d.layers.filter((l) => l.url.startsWith(CEMS_LAYER_HOST)) }; };
  return firstOk([
    ...server(async () => ({ data: check(await json<CemsDetail>(`/api/sat/cems?code=${code}`)) })),
    ['snapshot', async () => { const s = await json<{ fetchedAt: number; detail: CemsDetail }>(`/data/sat/cems/${code}.json`); return { data: check(s.detail), fetchedAt: s.fetchedAt }; }],
  ]);
}
/** 피해 폴리곤 GeoJSON — Copernicus S3에서 브라우저가 직접 (허용 호스트만) */
export async function getCemsLayer(url: string): Promise<GeoJSON.FeatureCollection> {
  if (!url.startsWith(CEMS_LAYER_HOST) || url.includes('..')) throw new Error('허용하지 않은 주소');
  const fc = await json<GeoJSON.FeatureCollection>(url, 40000);
  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) throw new Error('GeoJSON 형식 아님');
  return { type: 'FeatureCollection', features: fc.features.filter((f) => f && f.geometry) };
}

/* ---------- 2) 산불 ---------- */
export function getFirms(region: FirmsRegion): Promise<Got<FireSet>> {
  if (!isFirmsRegion(region)) return Promise.reject(new Error('잘못된 지역'));
  const check = (s: FireSet) => {
    if (!s || !Array.isArray(s.rows)) throw new Error('형식 오류');
    return { data: { ...s, rows: s.rows.filter((r): r is FireRow => Array.isArray(r) && r.length >= 6 && r.every((v) => typeof v === 'number' && Number.isFinite(v))) }, fetchedAt: s.fetchedAt };
  };
  return firstOk([
    ...server(async () => check(await json<FireSet>(`/api/sat/firms?region=${region}`, 90000))),
    ['snapshot', async () => check(await json<FireSet>(`/data/sat/firms-${region}.json`, 60000))],
  ]);
}
export function getEonet(): Promise<Got<EonetFire[]>> {
  return firstOk([
    ['live', async () => ({ data: parseEonet(await json(EONET_URL)) })],
    ['snapshot', async () => { const s = await json<{ fetchedAt: number; raw: unknown }>('/data/sat/eonet.json'); return { data: parseEonet(s.raw), fetchedAt: s.fetchedAt }; }],
  ]);
}

/* ---------- 3) 우주기상 ---------- */
export type SwpcRaw = Partial<Record<SwpcKey, unknown>>;
/** 다섯 자료를 직접 받고, 하나도 안 되면 스냅샷 (부분 실패는 받은 것만 씀) */
export async function getSwpc(): Promise<Got<SwpcRaw>> {
  const keys = Object.keys(SWPC) as SwpcKey[];
  const got = await Promise.allSettled(keys.map((k) => json(SWPC[k])));
  const raw: SwpcRaw = {};
  got.forEach((g, i) => { if (g.status === 'fulfilled') raw[keys[i]] = g.value; });
  if (Object.keys(raw).length) return { data: raw, via: 'live', fetchedAt: Date.now() };
  const s = await json<{ fetchedAt: number; raw: SwpcRaw }>('/data/sat/swpc.json');
  return { data: s.raw || {}, via: 'snapshot', fetchedAt: s.fetchedAt };
}

/* ---------- 표시 ---------- */
export function fmtKst(ms: number | null | undefined, withYear = false): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const d = new Date(ms + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${withYear ? `${d.getUTCFullYear()}-` : ''}${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} KST`;
}
export function ago(ms: number, now = Date.now()): string {
  const m = Math.round((now - ms) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}시간 전`;
  return `${Math.round(h / 24)}일 전`;
}
