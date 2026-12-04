// Pure helpers for /shelters (unit-tested in scripts/test-shelters.cjs).
import type { Filters, GradeCode, Origin } from './types';

export const GRADE_COLOR: Record<GradeCode, string> = { A: '#22c55e', B: '#2dd4bf', C: '#60a5fa', U: '#94a3b8' };
export const GRADE_SHORT: Record<GradeCode, string> = { A: '검증 자료', B: '일부 자료', C: '일반 민방위', U: '미확인' };
export const ORIGIN_KO: Record<Origin, string> = { public: '공공데이터', admin: '관리자 확인', operator_report: '운영자 보고', unknown: '미확인' };
export const TYPE_GLYPH: Record<string, string> = { subway: 'M', parking: 'P', mall: 'S', tunnel: 'T', apartment: 'A', school: 'E', public: 'G', building: 'B', other: '•' };
export const TYPE_KO: Record<string, string> = { subway: '지하철역', parking: '주차장', mall: '지하상가', tunnel: '지하도·터널', apartment: '공동주택', school: '학교', public: '공공청사', building: '기타 지하', other: '기타' };

/** Filters → query object for /api/shelters*. Arrays become comma lists; empty values are dropped. */
export function toQuery(f: Filters): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = Array.isArray(v) ? v.join(',') : String(v);
  }
  return out;
}

/** Which representation the map should request for a camera height (m). */
export function viewMode(height: number): { cluster: 'sido' | 'grid' | 'none'; cell_deg: number } {
  if (height > 600_000) return { cluster: 'sido', cell_deg: 0 };
  if (height > 25_000) {
    const cell = Math.min(0.5, Math.max(0.005, height / 1_500_000));   // ~ 60 px cells at typical screen sizes
    return { cluster: 'grid', cell_deg: Number(cell.toFixed(3)) };
  }
  return { cluster: 'none', cell_deg: 0 };
}

export function bboxStr(r: { west: number; south: number; east: number; north: number }, pad = 0.15): string {
  const dx = (r.east - r.west) * pad, dy = (r.north - r.south) * pad;
  const w = Math.max(-180, r.west - dx), s = Math.max(-90, r.south - dy), e = Math.min(180, r.east + dx), n = Math.min(90, r.north + dy);
  return [w, s, e, n].map((x) => x.toFixed(4)).join(',');
}

export function clusterRadius(count: number): number {
  return Math.round(14 + Math.min(26, Math.log10(Math.max(1, count)) * 9));
}

export const fmtNum = (n: number | null | undefined, unit = '') => (n === null || n === undefined ? '미확인' : `${Math.round(n).toLocaleString('ko-KR')}${unit}`);
export const fmtDist = (m?: number) => (m === undefined ? '' : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
export const fmtTime = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }).format(new Date(iso)) : '—';

/** Box dimensions for the schematic underground volume (only when floors and area are known). */
export function schematicBox(area_m2: number, floors: number, floorH = 3.5): { side: number; depth: number; centerZ: number } {
  const side = Math.sqrt(area_m2 / Math.max(1, floors));
  const depth = floors * floorH;
  return { side, depth, centerZ: -depth / 2 };
}
