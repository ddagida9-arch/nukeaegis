// 전국 민방위 대피시설 — static JSON made from the official open dataset (행정안전부 / 공공데이터포털) by
// scripts/data/build-shelters.mjs. Rules (NUKE AEGIS 2.0 §10):
//  - no data → say so and point to the official services; never invent facilities or numbers
//  - capacity / area only when the dataset publishes them; no real-time occupancy is shown (none is published)
//  - a 민방위 대피시설 is NOT certified against nuclear blast or radiation unless an official document says so:
//    `verified` stays null for every row of the general dataset
import { distanceM, type LngLat } from './geo';
import { SIDO } from './regions';
import { epsg5174ToWgs84 } from './crs';

export type Shelter = {
  id: string; name: string; address: string; lat: number; lon: number; type: string;
  capacity: number | null; area: number | null; manager: string; updated: string; sido: string;
  /** official nuclear/radiation protection verification (document reference) — null = 검증 자료 없음 */
  verified: string | null;
};
export type ShelterSource = { org: string; title: string; url: string; license: string; published_at: string | null; fetched_at: string; note?: string };
export type ShelterIndex = { version: 1; source: ShelterSource; count: number; files: Record<string, string> };
// compact row: [name, address, lat, lon, type, capacity, area, manager, updated, verified]
export type ShelterRow = [string, string, number, number, string, number | null, number | null, string, string, string | null];

export const OFFICIAL_LINKS = [
  { name: '국민재난안전포털 — 대피소 찾기', url: 'https://www.safekorea.go.kr/' },
  { name: '안전디딤돌 앱 (행정안전부)', url: 'https://www.safekorea.go.kr/idsiSFK/neo/main/main.html' },
  { name: '공공데이터포털 — 민방위 대피시설', url: 'https://www.data.go.kr/' },
];

export const fromRow = (r: ShelterRow, sido: string, i: number): Shelter => ({
  id: `${sido}-${i}`, name: r[0], address: r[1], lat: r[2], lon: r[3], type: r[4] || '민방위 대피시설',
  capacity: Number.isFinite(r[5] as number) ? (r[5] as number) : null, area: Number.isFinite(r[6] as number) ? (r[6] as number) : null,
  manager: r[7] || '', updated: r[8] || '', sido, verified: r[9] ?? null,
});

export type Near = Shelter & { distance: number };
export function nearest(list: Shelter[], at: LngLat, n = 10, maxM = Infinity): Near[] {
  return list.map((s) => ({ ...s, distance: distanceM(at, s) })).filter((s) => s.distance <= maxM).sort((a, b) => a.distance - b.distance).slice(0, n);
}

/** 시·도 files to load for a point: the two nearest provincial seats (covers border areas). */
export function sidoFor(at: LngLat, k = 2): string[] {
  return SIDO.map((r) => ({ c: r.code, d: distanceM(at, r) })).sort((a, b) => a.d - b.d).slice(0, k).map((x) => x.c);
}

export function protectionLabel(s: Shelter): { level: 'info' | 'caution'; text: string } {
  return s.verified
    ? { level: 'info', text: `공식 방호성능 자료: ${s.verified}` }
    : { level: 'caution', text: '핵폭발·방사선 방호성능 검증 자료 없음 — 일반 민방위 대피시설' };
}

// ---------- CSV (official dataset) → rows. Shared by the build script and the in-browser import. ----------
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim())) out.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) out.push(row);
  return out;
}

/** UTF-8 first (with or without BOM); EUC-KR (공공데이터 CSV의 흔한 인코딩) when UTF-8 is invalid. */
export function decodeKorean(buf: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); } catch { return new TextDecoder('euc-kr').decode(buf); }
}

const COLS: [string, RegExp][] = [
  ['name', /시설명|대피소명|대피시설명|사업장명|명칭|^name$/i],
  ['road', /도로명.*주소|^address$/i],
  ['addr', /소재지.*주소|지번.*주소|^주소$/i],
  ['lat', /위도|^lat(itude)?$/i],
  ['lon', /경도|^(lon|lng|longitude)$/i],
  ['x', /좌표.*x|x.*좌표|epsg.?5174.*x|^x$/i],
  ['y', /좌표.*y|y.*좌표|epsg.?5174.*y|^y$/i],
  ['type', /시설구분|시설유형|대피소구분|^구분$|^type$/i],
  ['place', /시설위치|지상.?지하|위치구분/],
  ['capacity', /최대.*수용|수용.*인원|대피가능인원|^capacity$/i],
  ['facarea', /시설면적|대피시설면적/],
  ['area', /면적|^area$/i],
  ['manager', /관리.*기관|관리.*부서|관리.*청|^manager$/i],
  ['status', /영업상태명|운영상태|상태명/],
  ['updated', /데이터기준일|기준일자|데이터갱신일자|갱신일|수정일|^updated$/i],
];
// Korea incl. islands (Dokdo, Marado) — rows outside are rejected (wrong CRS, typos)
const inKorea = (lat: number, lon: number) => lat >= 33 && lat <= 38.7 && lon >= 124.5 && lon <= 132;
const num = (v: string | undefined) => { const n = Number(String(v ?? '').replace(/[, ㎡명]/g, '')); return v != null && String(v).trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
/** 폐업·해제·폐쇄 등 더 이상 지정되지 않은 시설 (localdata 영업상태명 기준) */
export const CLOSED = /폐업|폐쇄|해제|취소|말소|휴업|지정해제/;

export type CsvResult = { rows: ShelterRow[]; skipped: number; excluded: number; columns: Record<string, string>; crs: 'WGS84' | 'EPSG:5174' };

/** Official CSV → rows. WGS84 위도·경도 열이 있으면 그대로, 없으면 EPSG:5174 좌표(행정안전부 전국 파일)를 변환합니다.
 *  skipped = 이름·좌표가 없거나 국내 범위를 벗어난 행, excluded = 폐업·해제 등 운영 중이 아닌 시설. */
export function rowsFromCsv(text: string): CsvResult {
  const t = parseCsv(text);
  if (t.length < 2) return { rows: [], skipped: 0, excluded: 0, columns: {}, crs: 'WGS84' };
  const head = t[0].map((h) => h.trim());
  const idx: Partial<Record<string, number>> = {};
  const columns: Record<string, string> = {};
  const used = new Set<number>();
  for (const [k, re] of COLS) {
    const i = head.findIndex((h, j) => !used.has(j) && re.test(h) && !(k === 'area' && /소재지면적/.test(h)));
    if (i >= 0) { idx[k] = i; columns[k] = head[i]; used.add(i); }
  }
  const wgs = idx.lat != null && idx.lon != null;
  const tm = idx.x != null && idx.y != null;
  if (idx.name == null || (!wgs && !tm)) throw new Error('시설명과 좌표 열(위도·경도 또는 좌표정보 X·Y EPSG:5174)을 찾지 못했습니다');
  const rows: ShelterRow[] = [];
  let skipped = 0, excluded = 0;
  const get = (r: string[], k: string) => (idx[k] != null ? (r[idx[k] as number] ?? '').trim() : '');
  for (const r of t.slice(1)) {
    if (CLOSED.test(get(r, 'status'))) { excluded++; continue; }
    let lat = NaN, lon = NaN;
    if (wgs) { lat = Number(get(r, 'lat')); lon = Number(get(r, 'lon')); }
    if (!inKorea(lat, lon) && tm && get(r, 'x') && get(r, 'y')) {
      const g = epsg5174ToWgs84(Number(get(r, 'x')), Number(get(r, 'y')));
      if (g) { lat = g.lat; lon = g.lon; }
    }
    const name = get(r, 'name');
    if (!name || !inKorea(lat, lon)) { skipped++; continue; }
    const type = [get(r, 'type'), get(r, 'place')].filter(Boolean).join(' · ');
    rows.push([name.slice(0, 120), (get(r, 'road') || get(r, 'addr')).slice(0, 200), Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6, type.slice(0, 40),
      num(get(r, 'capacity')), num(get(r, 'facarea')) ?? num(get(r, 'area')), get(r, 'manager').slice(0, 80), get(r, 'updated').slice(0, 20), null]);
  }
  return { rows, skipped, excluded, columns, crs: wgs ? 'WGS84' : 'EPSG:5174' };
}
