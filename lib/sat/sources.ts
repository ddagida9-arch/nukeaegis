// 위성 관측 데이터를 받아 정리하는 서버 쪽 함수 — Next API(/api/sat/*)와 정적판 스냅샷 스크립트가 함께 씁니다.
// 브라우저에서 바로 부를 수 없는 두 곳(CORS 미허용, 2026-12-07 확인)만 여기서 받습니다:
//   · Copernicus EMS Rapid Mapping 발동 목록·상세 (rapidmapping.emergency.copernicus.eu)
//   · NASA FIRMS 공개 CSV (firms.modaps.eosdis.nasa.gov, 키 필요 없음)
// 우주기상(NOAA SWPC)·EONET·피해 폴리곤(S3)은 브라우저가 직접 받습니다.
import {
  CEMS_CODE, FIRMS_REGIONS, firmsUrls, normalizeCemsDetail, normalizeCemsList, parseFirmsCsv,
  type CemsActivation, type CemsDetail, type FireSet, type FirmsRegion,
} from './logic';

const UA = 'NUKE-AEGIS-satellite-watch (education; +https://github.com/ddagida9-arch/nukeaegis)';
const CEMS_API = 'https://rapidmapping.emergency.copernicus.eu/backend/dashboard-api';
const MAX_BYTES = 40 * 1024 * 1024;

async function get(url: string, timeoutMs = 30000): Promise<string> {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  if (!r.ok) throw new Error(`${new URL(url).host} HTTP ${r.status}`);
  const t = await r.text();
  if (t.length > MAX_BYTES) throw new Error(`${new URL(url).host} response too large`);
  return t;
}

export type CemsListSet = { v: 1; fetchedAt: number; source: string; items: CemsActivation[] };
export async function fetchCemsList(limit = 40): Promise<CemsListSet> {
  const n = Math.max(1, Math.min(100, Math.round(limit)));
  const items = normalizeCemsList(JSON.parse(await get(`${CEMS_API}/public-activations-info/?limit=${n}&offset=0`)));
  return { v: 1, fetchedAt: Date.now(), source: 'Copernicus EMS Rapid Mapping', items };
}
export async function fetchCemsDetail(code: string): Promise<CemsDetail | null> {
  if (!CEMS_CODE.test(code)) throw new Error('bad activation code');
  return normalizeCemsDetail(JSON.parse(await get(`${CEMS_API}/public-activations/?code=${code}`)));
}

export async function fetchFirms(region: FirmsRegion): Promise<FireSet> {
  const R = FIRMS_REGIONS[region];
  const texts = await Promise.all(firmsUrls(region).map((u) => get(u, 60000)));
  const seen = new Set<string>();
  const rows = texts.flatMap((t) => parseFirmsCsv(t, R.bbox)).filter((r) => {
    // 지역 파일끼리 겹치는 점 제거
    const k = `${r[0]},${r[1]},${r[2]}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  rows.sort((a, b) => a[2] - b[2]);
  return { v: 1, region, days: R.days, source: 'NASA FIRMS NOAA-20 VIIRS 375 m (NRT)', fetchedAt: Date.now(), rows };
}
