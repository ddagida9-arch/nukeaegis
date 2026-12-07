// 지구본·지도(/globe) — 화면 라이브러리와 무관한 공통 규칙.
// 같은 GeoJSON 레이어가 ① MapLibre 3D 지구본 ② MapLibre 2D 지도 ③ CesiumJS 3D ④ 브이월드 3D에서 "똑같이" 보이도록
// 색·크기·테두리를 여기 한 곳에서 정하고, 각 화면은 이 값을 그대로 옮겨 그립니다.
// 외부 파일(GeoJSON·CSV)은 믿지 않는 입력으로 다룹니다: 좌표 범위 검사, 속성은 글자·숫자만, 개수 제한.

/* ------------------------------------------------------------------ 모양 ------------------------------------------------------------------ */
export type LayerKind = 'shelter' | 'radiation' | 'nuclear' | 'ring' | 'custom';
export type LayerStyle = {
  /** 점 채움·선·면 색 (#rrggbb) */ color: string;
  /** 점 테두리 색 */ stroke: string;
  /** 점 반지름(px) — MapLibre circle-radius, Cesium pixelSize = 2 × radius */ radius: number;
  /** 선 두께(px) — 선과 면 테두리 */ lineWidth: number;
  /** 면 채움 불투명도 0–1 */ fillOpacity: number;
};
export const KIND_STYLE: Record<LayerKind, LayerStyle> = {
  shelter: { color: '#22c55e', stroke: '#052e16', radius: 4, lineWidth: 2, fillOpacity: 0.3 },
  radiation: { color: '#facc15', stroke: '#422006', radius: 5, lineWidth: 2, fillOpacity: 0.3 },
  nuclear: { color: '#ef4444', stroke: '#ffffff', radius: 7, lineWidth: 2, fillOpacity: 0.3 },
  ring: { color: '#f97316', stroke: '#431407', radius: 4, lineWidth: 1.5, fillOpacity: 0.08 },
  custom: { color: '#38bdf8', stroke: '#082f49', radius: 5, lineWidth: 2, fillOpacity: 0.3 },
};
export const KIND_KO: Record<LayerKind, string> = { shelter: '대피시설', radiation: '방사선 측정소', nuclear: '원자력시설', ring: '참고 반경', custom: '불러온 자료' };
const HEX = /^#[0-9a-f]{6}$/i;
export function styleFor(kind: LayerKind, color?: unknown): LayerStyle {
  const base = KIND_STYLE[kind] || KIND_STYLE.custom;
  return typeof color === 'string' && HEX.test(color) ? { ...base, color } : base;
}
/** #rrggbb → [r,g,b] 0–255 (Cesium Color.fromBytes 용) */
export function hexRgb(hex: string): [number, number, number] {
  const h = HEX.test(hex) ? hex.slice(1) : '38bdf8';
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/* ------------------------------------------------------------- GeoJSON 검사 ------------------------------------------------------------- */
export type FC = { type: 'FeatureCollection'; features: Feature[] };
export type Feature = { type: 'Feature'; geometry: Geometry; properties: Record<string, string | number | boolean | null> };
export type Geometry =
  | { type: 'Point'; coordinates: number[] } | { type: 'MultiPoint'; coordinates: number[][] }
  | { type: 'LineString'; coordinates: number[][] } | { type: 'MultiLineString'; coordinates: number[][][] }
  | { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };
export type Clean = { fc: FC; dropped: number; bbox: [number, number, number, number] | null; points: number; lines: number; polygons: number; truncated: boolean };
export class GeoError extends Error {}

const okPos = (p: unknown): p is number[] => Array.isArray(p) && p.length >= 2 && typeof p[0] === 'number' && typeof p[1] === 'number' && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const pos2 = (p: number[]) => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7];
function cleanGeom(g: unknown): Geometry | null {
  const o = g as { type?: unknown; coordinates?: unknown } | null;
  if (!o || typeof o !== 'object') return null;
  const c = o.coordinates;
  const ring = (r: unknown) => (Array.isArray(r) && r.length >= 4 && r.every(okPos) ? (r as number[][]).map(pos2) : null);
  const line = (l: unknown) => (Array.isArray(l) && l.length >= 2 && l.every(okPos) ? (l as number[][]).map(pos2) : null);
  const poly = (p: unknown) => { if (!Array.isArray(p) || !p.length) return null; const rs = p.map(ring); return rs.every(Boolean) ? (rs as number[][][]) : null; };
  switch (o.type) {
    case 'Point': return okPos(c) ? { type: 'Point', coordinates: pos2(c) } : null;
    case 'MultiPoint': return Array.isArray(c) && c.length && c.every(okPos) ? { type: 'MultiPoint', coordinates: (c as number[][]).map(pos2) } : null;
    case 'LineString': { const l = line(c); return l ? { type: 'LineString', coordinates: l } : null; }
    case 'MultiLineString': { if (!Array.isArray(c) || !c.length) return null; const ls = c.map(line); return ls.every(Boolean) ? { type: 'MultiLineString', coordinates: ls as number[][][] } : null; }
    case 'Polygon': { const p = poly(c); return p ? { type: 'Polygon', coordinates: p } : null; }
    case 'MultiPolygon': { if (!Array.isArray(c) || !c.length) return null; const ps = c.map(poly); return ps.every(Boolean) ? { type: 'MultiPolygon', coordinates: ps as number[][][][] } : null; }
    default: return null;
  }
}
function cleanProps(p: unknown): Feature['properties'] {
  const out: Feature['properties'] = {};
  if (!p || typeof p !== 'object') return out;
  let n = 0;
  for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
    if (n >= 40) break;
    const key = String(k).slice(0, 60);
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (typeof v === 'string') out[key] = v.slice(0, 300);
    else if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    else if (typeof v === 'boolean' || v === null) out[key] = v;
    else continue;
    n++;
  }
  return out;
}
/** 좌표가 경위도(WGS84)가 아닌 것 같은지 — 투영 좌표(예: EPSG:5186 미터)는 숫자가 커서 바로 드러남 */
function looksProjected(input: unknown): boolean {
  const s = JSON.stringify(input).slice(0, 20000);
  const m = /"coordinates"\s*:\s*\[+\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/.exec(s);
  return !!m && (Math.abs(+m[1]) > 180 || Math.abs(+m[2]) > 90);
}
/** FeatureCollection / Feature / Geometry 어느 것이든 받아 깨끗한 FeatureCollection으로 */
export function sanitizeGeoJSON(input: unknown, maxFeatures = 50000): Clean {
  let list: unknown[];
  const o = input as { type?: unknown; features?: unknown; geometry?: unknown } | null;
  if (!o || typeof o !== 'object') throw new GeoError('GeoJSON 형식이 아닙니다.');
  if (o.type === 'FeatureCollection' && Array.isArray(o.features)) list = o.features;
  else if (o.type === 'Feature') list = [o];
  else if (typeof o.type === 'string' && 'coordinates' in (o as object)) list = [{ type: 'Feature', geometry: o, properties: {} }];
  else throw new GeoError('GeoJSON 형식이 아닙니다 (FeatureCollection·Feature·Geometry만 받습니다).');
  const features: Feature[] = [];
  let dropped = 0, points = 0, lines = 0, polygons = 0, w = 180, s = 90, e = -180, n = -90;
  const grow = (p: number[]) => { w = Math.min(w, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); };
  const walk = (c: unknown): void => { if (okPos(c)) grow(c as number[]); else if (Array.isArray(c)) c.forEach(walk); };
  for (const f of list) {
    if (features.length >= maxFeatures) break;
    const g = cleanGeom((f as { geometry?: unknown })?.geometry);
    if (!g) { dropped++; continue; }
    walk(g.coordinates);
    if (g.type.endsWith('Point')) points++; else if (g.type.endsWith('LineString')) lines++; else polygons++;
    features.push({ type: 'Feature', geometry: g, properties: cleanProps((f as { properties?: unknown })?.properties) });
  }
  if (!features.length) {
    if (looksProjected(input)) throw new GeoError('좌표가 경위도(WGS84, EPSG:4326)가 아닌 것 같습니다. QGIS 등에서 EPSG:4326으로 바꿔 저장해 주세요.');
    throw new GeoError('지도에 그릴 수 있는 도형이 없습니다.');
  }
  return { fc: { type: 'FeatureCollection', features }, dropped, bbox: [w, s, e, n], points, lines, polygons, truncated: list.length > maxFeatures };
}

/* ------------------------------------------------------------------ CSV ------------------------------------------------------------------ */
const LAT = ['lat', 'latitude', '위도', 'y', 'lat_wgs84', '위도(wgs84)', 'ycoord', 'y좌표'];
const LON = ['lon', 'lng', 'long', 'longitude', '경도', 'x', 'lon_wgs84', '경도(wgs84)', 'xcoord', 'x좌표'];
export function splitCsvLine(line: string, sep = ','): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((v) => v.trim());
}
/** 위도·경도 열이 있는 CSV → 점 GeoJSON (열 이름은 한·영 여러 표기를 알아봄) */
export function csvToGeoJSON(text: string, maxFeatures = 50000): Clean {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new GeoError('CSV에 자료 행이 없습니다.');
  const sep = (lines[0].match(/\t/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? '\t' : ',';
  const head = splitCsvLine(lines[0], sep);
  const low = head.map((h) => h.toLowerCase().replace(/\s+/g, ''));
  const iLat = low.findIndex((h) => LAT.includes(h)), iLon = low.findIndex((h) => LON.includes(h));
  if (iLat < 0 || iLon < 0) throw new GeoError(`위도·경도 열을 찾지 못했습니다. 열 이름을 lat/lon 또는 위도/경도로 해 주세요. (현재: ${head.slice(0, 8).join(', ')})`);
  const feats: unknown[] = [];
  for (let k = 1; k < lines.length && feats.length < maxFeatures; k++) {
    const c = splitCsvLine(lines[k], sep);
    const lat = Number(c[iLat]), lon = Number(c[iLon]);
    const props: Record<string, string | number> = {};
    head.forEach((h, i) => { if (i !== iLat && i !== iLon && h) { const v = c[i] ?? ''; props[h] = v !== '' && /^-?\d+(\.\d+)?$/.test(v) && v.length < 16 ? Number(v) : v; } });
    feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: props });
  }
  return sanitizeGeoJSON({ type: 'FeatureCollection', features: feats }, maxFeatures);
}

/* -------------------------------------------------------------- 이름·팝업 -------------------------------------------------------------- */
const NAME_KEYS = ['name', 'NAME', '이름', '명칭', '시설명', '측정소명', '측정소', '지점명', 'title', 'nm', '대피시설명', 'name_ko'];
export function featureTitle(p: Feature['properties']): string {
  for (const k of NAME_KEYS) { const v = p[k]; if (typeof v === 'string' && v.trim()) return v.trim(); if (typeof v === 'number') return String(v); }
  return '';
}
/** 팝업에 보일 속성 (내부용 키 제외, 최대 8줄) */
export function popupRows(p: Feature['properties'], max = 8): [string, string][] {
  const title = featureTitle(p);
  return Object.entries(p).filter(([k, v]) => !k.startsWith('_') && v !== null && v !== '' && String(v) !== title).slice(0, max).map(([k, v]) => [k, String(v)]);
}

/* ------------------------------------------------------------ 데이터 변환 ------------------------------------------------------------ */
// 민방위 대피시설 압축 행 [이름, 주소, 위도, 경도, 유형, 수용인원, 면적, 관리기관, 갱신일, 검증] (lib/guide/shelters.ts)
export function sheltersToFeatures(rows: unknown[]): Feature[] {
  const out: Feature[] = [];
  for (const r of rows) {
    if (!Array.isArray(r) || !okPos([r[3], r[2]])) continue;
    out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: pos2([r[3] as number, r[2] as number]) }, properties: cleanProps({
      name: r[0], 주소: r[1], 유형: r[4] || '민방위 대피시설', 수용인원: r[5], 관리기관: r[7], 갱신일: r[8],
      방호성능: r[9] ? `검증 자료: ${r[9]}` : '핵·방사선 방호 검증 자료 없음',
    }) });
  }
  return out;
}
/** 중심·반지름(km) → 원 모양 다각형 (지구 위 측지 원, 64각형) */
export function circlePolygon(lon: number, lat: number, km: number, steps = 64): number[][] {
  const R = 6371.0088, d = km / R, la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
  const ring: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    const b = (2 * Math.PI * (i % steps)) / steps;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    ring.push(pos2([((lo2 * 180) / Math.PI + 540) % 360 - 180, (la2 * 180) / Math.PI]));
  }
  return ring;
}
/** 점 레이어마다 참고 반경 원 (원전 30 km 등) */
export function ringsAround(fc: FC, km: number): FC {
  return { type: 'FeatureCollection', features: fc.features.filter((f) => f.geometry.type === 'Point').map((f) => ({
    type: 'Feature', geometry: { type: 'Polygon', coordinates: [circlePolygon((f.geometry.coordinates as number[])[0], (f.geometry.coordinates as number[])[1], km)] },
    properties: { name: `${featureTitle(f.properties)} ${km} km`, 설명: `${km} km 참고 반경 — 실제 방사선비상계획구역은 원전별로 지자체가 고시합니다` },
  })) };
}

/* ------------------------------------------------------------ 설정·키 ------------------------------------------------------------ */
export type LayerConfig = { id: string; name: string; kind: LayerKind; url: string; color?: string; visible?: boolean };
const KINDS: LayerKind[] = ['shelter', 'radiation', 'nuclear', 'ring', 'custom'];
/** aegis-config.js 의 globe.layers — 같은 사이트 경로(/data/...) 또는 https 주소만 */
export function parseLayerConfig(v: unknown): LayerConfig[] {
  if (!Array.isArray(v)) return [];
  const out: LayerConfig[] = [];
  for (const x of v.slice(0, 30) as Record<string, unknown>[]) {
    const url = typeof x?.url === 'string' ? x.url.trim() : '';
    if (!(/^\/(?!\/)[\w\-./]+\.(geo)?json$/i.test(url) || /^https:\/\/[\w\-.]+(:\d+)?\/\S+$/i.test(url)) || url.includes('..')) continue;
    const id = String(x.id ?? '').replace(/[^\w-]/g, '').slice(0, 40) || `cfg${out.length}`;
    out.push({ id: `cfg-${id}`, name: String(x.name ?? id).slice(0, 60), kind: KINDS.includes(x.kind as LayerKind) ? (x.kind as LayerKind) : 'custom', url, color: typeof x.color === 'string' && HEX.test(x.color) ? x.color : undefined, visible: x.visible !== false });
  }
  return out;
}

/* ------------------------------------------------------------ 브이월드 ------------------------------------------------------------ */
// WMTS: https://api.vworld.kr/req/wmts/1.0.0/{key}/{layer}/{z}/{y}/{x}.{ext}  (브이월드 WMTS API 레퍼런스, 2026-12-07 확인)
//   layer: Base·white·midnight·Hybrid·Satellite, 줌 6–19 (white·midnight 6–18), Satellite만 jpeg
// 3D: https://map.vworld.kr/js/webglMapInit.js.do?version=3.0&apiKey={key} (WebGL 3D 지도 API 3.0, Cesium 기반)
export type VwLayer = 'Base' | 'white' | 'midnight' | 'Hybrid' | 'Satellite';
export const VWORLD_ATTRIB = '© 국토교통부 브이월드 (VWorld)';
/** 브이월드 키는 영문·숫자·하이픈 (예: XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX) */
export const isVworldKey = (k: unknown): k is string => typeof k === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(k.trim());
/** MapLibre·Cesium 모두 {z}/{y}/{x} 자리표시를 그대로 씁니다 */
export function vworldTileUrl(key: string, layer: VwLayer): string {
  if (!isVworldKey(key)) throw new Error('브이월드 인증키 형식이 아닙니다');
  const ext = layer === 'Satellite' ? 'jpeg' : 'png';
  return `https://api.vworld.kr/req/wmts/1.0.0/${encodeURIComponent(key.trim())}/${layer}/{z}/{y}/{x}.${ext}`;
}
export const vworldMaxZoom = (layer: VwLayer) => (layer === 'white' || layer === 'midnight' ? 18 : 19);
export const VWORLD_MIN_ZOOM = 6;
/** 브이월드 타일이 있는 범위 (대한민국 주변) [서, 남, 동, 북] */
export const VWORLD_BOUNDS: [number, number, number, number] = [123.5, 32.5, 132.5, 39.0];
export function vworld3dScript(key: string): string {
  if (!isVworldKey(key)) throw new Error('브이월드 인증키 형식이 아닙니다');
  return `https://map.vworld.kr/js/webglMapInit.js.do?version=3.0&apiKey=${encodeURIComponent(key.trim())}`;
}

/* ------------------------------------------------------------ 카메라 ------------------------------------------------------------ */
/** MapLibre 줌 ↔ 카메라 높이(m) 근사 (위도 보정, 화면 세로 ~900px 기준) — 화면을 바꿀 때 비슷한 범위를 보여 주려고 */
export function zoomToHeight(zoom: number, lat: number): number {
  const mpp = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  return Math.max(150, Math.min(25_000_000, mpp * 900 * 0.9));
}
export function heightToZoom(h: number, lat: number): number {
  const mpp = h / (900 * 0.9);
  return Math.max(0, Math.min(20, Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180)) / mpp)));
}
