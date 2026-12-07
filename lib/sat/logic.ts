// GLOBAL WATCH 위성 관측 — 화면과 무관한 순수 계산 (브라우저·Next 서버·스냅샷 스크립트·단위 시험이 함께 씀).
// 1) 재난 피해 지도: Copernicus EMS Rapid Mapping 발동 목록·상세 → 정리된 형태
// 2) 산불 확산: NASA FIRMS VIIRS 탐지 CSV → 압축 점 목록, 시간 구간, 산불 지역 묶음
// 3) 우주기상: NOAA SWPC Kp·NOAA 등급·X선·경보 JSON → 현재 상태
// 외부 데이터는 모두 "믿지 않는 입력"으로 다룹니다: 숫자는 범위를 검사하고, 주소는 허용한 호스트만 통과시킵니다.

/* ------------------------------------------------------------------ 공통 ------------------------------------------------------------------ */
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown, max = 300): string => (typeof v === 'string' ? v.slice(0, max) : '');
const okLat = (v: number | null): v is number => v !== null && v >= -90 && v <= 90;
const okLon = (v: number | null): v is number => v !== null && v >= -180 && v <= 180;
/** "2026-11-20T14:51:00" (시간대 없음 = UTC로 봄) / "2026-12-06 18:46:42.973" → epoch ms */
export function parseUtc(s: unknown): number | null {
  const t = str(s, 40).trim();
  if (!t) return null;
  const iso = t.replace(' ', 'T');
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z');
  return Number.isFinite(ms) ? ms : null;
}

/* --------------------------------------------------------------- WKT 좌표 ---------------------------------------------------------------- */
/** "POINT (-79.62 -2.11)" → [lon, lat] */
export function parseWktPoint(s: unknown): [number, number] | null {
  const m = /^\s*POINT\s*\(\s*(-?[\d.]+(?:e-?\d+)?)\s+(-?[\d.]+(?:e-?\d+)?)\s*\)\s*$/i.exec(str(s, 200));
  if (!m) return null;
  const lon = num(m[1]), lat = num(m[2]);
  return okLon(lon) && okLat(lat) ? [lon, lat] : null;
}
/** POLYGON / MULTIPOLYGON WKT → [서경, 남위, 동경, 북위] (좌표 하나도 없으면 null) */
export function parseWktBBox(s: unknown): [number, number, number, number] | null {
  const t = str(s, 2_000_000);
  if (!/^\s*(MULTI)?POLYGON\s*\(/i.test(t)) return null;
  let w = 180, so = 90, e = -180, n = -90, any = false;
  const re = /(-?[\d.]+(?:e-?\d+)?)\s+(-?[\d.]+(?:e-?\d+)?)/gi;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const lon = num(m[1]), lat = num(m[2]);
    if (!okLon(lon) || !okLat(lat)) continue;
    any = true; w = Math.min(w, lon); e = Math.max(e, lon); so = Math.min(so, lat); n = Math.max(n, lat);
  }
  return any ? [w, so, e, n] : null;
}

/* ====================================================== 1) Copernicus EMS 재난 피해 지도 ====================================================== */
export type CemsActivation = {
  code: string; name: string; category: string; categoryKo: string; countries: string[];
  lon: number; lat: number; eventTime: number | null; activationTime: number | null; lastUpdate: number | null;
  closed: boolean; nProducts: number; gdacsId: string;
};
export type CemsLayer = { aoi: string; product: string; productKo: string; name: string; kind: LayerKind; geom: 'A' | 'L' | 'P' | '?'; url: string; version: number };
export type CemsDetail = {
  code: string; name: string; category: string; categoryKo: string; countries: string[]; reportLink: string;
  bbox: [number, number, number, number] | null; layers: CemsLayer[]; images: { sensor: string; time: number | null; res: string }[];
};
export type LayerKind = 'observedEvent' | 'builtUp' | 'transportation' | 'facilities' | 'areaOfInterest' | 'other';

export const CEMS_CODE = /^EMSR\d{3,4}$/;
/** 피해 폴리곤 GeoJSON을 받아도 되는 곳 (브라우저가 직접 받음, CORS 허용 확인 2026-12-07) */
export const CEMS_LAYER_HOST = 'https://rapidmapping-viewer.s3.eu-west-1.amazonaws.com/';
export const CEMS_ATTRIB = '© European Union, Copernicus Emergency Management Service';

const CAT_KO: Record<string, string> = {
  flood: '홍수', wildfire: '산불', fire: '산불', earthquake: '지진', storm: '폭풍·태풍', 'mass movement': '산사태',
  'industrial accident': '산업사고', 'humanitarian': '인도적 위기', 'volcanic activity': '화산', volcano: '화산',
  'epidemic': '감염병', other: '기타', 'tropical cyclone': '열대저기압', drought: '가뭄', tsunami: '지진해일',
};
export function categoryKo(cat: string): string {
  const k = cat.trim().toLowerCase();
  if (CAT_KO[k]) return CAT_KO[k];
  for (const [en, ko] of Object.entries(CAT_KO)) if (k.includes(en)) return ko;
  return cat || '기타';
}
const PRODUCT_KO: Record<string, string> = { FEP: '첫 추정 (First Estimate)', DEL: '범위 도출 (Delineation)', GRA: '피해 등급 (Grading)', REF: '재난 전 참고' };
export const productKo = (t: string) => PRODUCT_KO[t] || t;

export function normalizeCemsList(json: unknown): CemsActivation[] {
  const rows = (json as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(rows)) return [];
  const out: CemsActivation[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const code = str(r?.code, 12);
    const pt = parseWktPoint(r?.centroid);
    if (!CEMS_CODE.test(code) || !pt) continue;
    const countries = Array.isArray(r.countries) ? (r.countries as unknown[]).map((c) => str(typeof c === 'string' ? c : (c as { name?: unknown })?.name, 80)).filter(Boolean) : [];
    const category = str(r.category, 60);
    out.push({
      code, name: str(r.name, 200) || code, category, categoryKo: categoryKo(category), countries, lon: pt[0], lat: pt[1],
      eventTime: parseUtc(r.eventTime), activationTime: parseUtc(r.activationTime), lastUpdate: parseUtc(r.lastUpdate),
      closed: r.closed === true, nProducts: Math.max(0, Math.round(num(r.n_products) ?? 0)), gdacsId: str(r.gdacsId, 40),
    });
  }
  return out.sort((a, b) => (b.activationTime ?? 0) - (a.activationTime ?? 0));
}

export function layerKind(name: string): LayerKind {
  const n = name.toLowerCase();
  if (n.includes('observedevent')) return 'observedEvent';
  if (n.includes('builtup')) return 'builtUp';
  if (n.includes('transportation')) return 'transportation';
  if (n.includes('facilities')) return 'facilities';
  if (n.includes('areaofinterest')) return 'areaOfInterest';
  return 'other';
}
/** 화면에 그릴 피해 레이어만, 산출물마다 가장 최신 판만 남깁니다. */
export function normalizeCemsDetail(json: unknown): CemsDetail | null {
  const r = ((json as { results?: unknown[] } | null)?.results?.[0] ?? null) as Record<string, unknown> | null;
  if (!r || !CEMS_CODE.test(str(r.code, 12))) return null;
  const layers: (CemsLayer & { key: string })[] = [];
  const images: CemsDetail['images'] = [];
  const best = new Map<string, number>();   // aoi|product → highest version
  const aois = Array.isArray(r.aois) ? (r.aois as Record<string, unknown>[]) : [];
  for (const a of aois) {
    for (const p of Array.isArray(a?.products) ? (a.products as Record<string, unknown>[]) : []) {
      const product = str(p?.type, 8).toUpperCase();
      const version = num((p?.version as { number?: unknown } | undefined)?.number) ?? 1;
      const aoi = str(a.name, 80) || `AOI${str(String(a.number ?? ''), 4)}`;
      const key = `${aoi}|${product}|${num(p.monitoringNumber) ?? 0}`;
      for (const im of Array.isArray(p.images) ? (p.images as Record<string, unknown>[]) : []) {
        if (images.length < 12) images.push({ sensor: str(im?.sensorName, 60), time: parseUtc(im?.acquisitionTime), res: str(im?.resolutionClass, 20) });
      }
      for (const l of Array.isArray(p.layers) ? (p.layers as Record<string, unknown>[]) : []) {
        const url = str(l?.json, 400);
        if (!url.startsWith(CEMS_LAYER_HOST) || !/\.json$/i.test(url) || url.includes('..')) continue;
        const name = str(l.name, 120) || url.split('/').pop() || '';
        const g = /_(observedEvent|builtUp|transportation|facilities|hydrography|areaOfInterest|[a-z]+)([ALP])_v\d+\.json$/i.exec(url);
        layers.push({ key, aoi, product, productKo: productKo(product), name, kind: layerKind(url), geom: (g?.[2]?.toUpperCase() as 'A' | 'L' | 'P') || '?', url, version });
        best.set(key, Math.max(best.get(key) ?? 0, version));
      }
    }
  }
  // 같은 AOI·산출물·모니터링 차수에서는 가장 높은 판만
  const latest: CemsLayer[] = layers.filter((l) => best.get(l.key) === l.version).map(({ key: _k, ...l }) => l);
  const category = str(r.category, 60);
  const countries = Array.isArray(r.countries) ? (r.countries as unknown[]).map((c) => str(typeof c === 'string' ? c : (c as { name?: unknown })?.name, 80)).filter(Boolean) : [];
  const link = str(r.reportLink, 400);
  return {
    code: str(r.code, 12), name: str(r.name, 200), category, categoryKo: categoryKo(category), countries,
    reportLink: /^https:\/\//.test(link) ? link : '', bbox: parseWktBBox(r.extent), layers: latest, images,
  };
}
/** 화면에 기본으로 켤 레이어: 관측된 재난 범위(면) + 건물·도로 피해 등급 */
export const DEFAULT_KINDS: LayerKind[] = ['observedEvent', 'builtUp', 'transportation', 'areaOfInterest'];

/** 피해 등급(damage_gra) 문자열 → 0(피해 없음)~3(파괴), 모르면 -1 */
export function damageLevel(v: unknown): number {
  const s = str(v, 60).toLowerCase();
  if (!s) return -1;
  if (s.includes('destroy')) return 3;
  if (s.includes('possibly')) return 1;
  if (s.includes('damage')) return s.includes('no ') ? 0 : 2;
  if (s.includes('no visible') || s === 'not affected') return 0;
  return -1;
}
export const DAMAGE_KO = ['피해 없음', '피해 가능', '피해', '파괴'];

/* =========================================================== 2) NASA FIRMS 산불 확산 =========================================================== */
/** 압축 점: [위도, 경도, 탐지 시각(분, epoch), FRP(MW), 신뢰도 0=low 1=nominal 2=high, 주야 0=낮 1=밤] */
export type FireRow = [number, number, number, number, number, number];
export type FireSet = { v: 1; region: string; days: number; source: string; fetchedAt: number; rows: FireRow[]; note?: string };

export const FIRMS_REGIONS = {
  // 지역 이름 → FIRMS 공개 CSV 파일 지역들 + 걸러 낼 범위 [서, 남, 동, 북]
  asia: { label: '동아시아·한반도 (최근 7일)', files: ['Russia_Asia', 'SouthEast_Asia'], bbox: [95, -11, 155, 56], days: 7 },
  global: { label: '전 세계 (최근 24시간)', files: ['Global'], bbox: [-180, -90, 180, 90], days: 1 },
} as const;
export type FirmsRegion = keyof typeof FIRMS_REGIONS;
export const isFirmsRegion = (r: unknown): r is FirmsRegion => typeof r === 'string' && Object.prototype.hasOwnProperty.call(FIRMS_REGIONS, r);
/** NOAA-20 VIIRS 375 m (공개 CSV, 키 필요 없음) */
export function firmsUrls(region: FirmsRegion): string[] {
  const R = FIRMS_REGIONS[region];
  const span = R.days === 1 ? '24h' : '7d';
  return R.files.map((f) => `https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_${f}_${span}.csv`);
}
export const FIRMS_ATTRIB = 'NASA FIRMS (LANCE) · NOAA-20 VIIRS 375 m';

/** FIRMS CSV (VIIRS) → 압축 점. bbox 밖, 날짜 형식 오류, 범위 밖 좌표는 버립니다. */
export function parseFirmsCsv(text: string, bbox: readonly [number, number, number, number] = [-180, -90, 180, 90]): FireRow[] {
  const lines = text.split(/\r?\n/);
  const head = (lines[0] || '').split(',').map((h) => h.trim().toLowerCase());
  const ix = (k: string) => head.indexOf(k);
  const iLat = ix('latitude'), iLon = ix('longitude'), iD = ix('acq_date'), iT = ix('acq_time'), iF = ix('frp'), iC = ix('confidence'), iN = ix('daynight');
  if (iLat < 0 || iLon < 0 || iD < 0) return [];
  const out: FireRow[] = [];
  const [w, s, e, n] = bbox;
  for (let k = 1; k < lines.length; k++) {
    const c = lines[k].split(',');
    if (c.length < head.length - 1) continue;
    const lat = num(c[iLat]), lon = num(c[iLon]);
    if (!okLat(lat) || !okLon(lon) || lon < w || lon > e || lat < s || lat > n) continue;
    const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec((c[iD] || '').trim());
    if (!d) continue;
    const hhmm = (c[iT] || '0').trim().padStart(4, '0');
    const ms = Date.UTC(+d[1], +d[2] - 1, +d[3], Math.min(23, +hhmm.slice(0, 2) || 0), Math.min(59, +hhmm.slice(2, 4) || 0));
    const conf = (c[iC] || '').trim().toLowerCase();
    const ci = conf.startsWith('h') ? 2 : conf.startsWith('l') ? 0 : conf.startsWith('n') ? 1 : (num(conf) ?? 50) >= 80 ? 2 : (num(conf) ?? 50) < 30 ? 0 : 1;
    const frp = Math.max(0, Math.min(100000, num(c[iF]) ?? 0));
    out.push([Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, Math.round(ms / 60000), Math.round(frp * 10) / 10, ci, (c[iN] || '').trim().toUpperCase() === 'N' ? 1 : 0]);
  }
  return out;
}
/** 저신뢰 탐지 제외 여부 등 공통 필터 + 시각순 정렬 */
export function prepareFires(rows: FireRow[], o: { minConf?: number } = {}): FireRow[] {
  const minConf = o.minConf ?? 0;
  return rows.filter((r) => Array.isArray(r) && r.length >= 6 && okLat(r[0]) && okLon(r[1]) && Number.isFinite(r[2]) && r[4] >= minConf).sort((a, b) => a[2] - b[2]);
}
export function timeRange(rows: FireRow[]): [number, number] | null {
  if (!rows.length) return null;
  let a = Infinity, b = -Infinity;
  for (const r of rows) { if (r[2] < a) a = r[2]; if (r[2] > b) b = r[2]; }
  return [a * 60000, b * 60000];
}
/** 재생 시각 tMs까지 탐지된 점과 "나이"(시간) — 가장 최근 탐지가 확산 앞선입니다. */
export function firesUntil(rows: FireRow[], tMs: number): { row: FireRow; ageH: number }[] {
  const tm = tMs / 60000;
  const out: { row: FireRow; ageH: number }[] = [];
  for (const r of rows) if (r[2] <= tm) out.push({ row: r, ageH: (tm - r[2]) / 60 });
  return out;
}
/** 나이(시간) → 색 단계: 0 = 6시간 이내(앞선), 1 = 24시간 이내, 2 = 3일 이내, 3 = 그 이전 */
export const ageClass = (h: number) => (h <= 6 ? 0 : h <= 24 ? 1 : h <= 72 ? 2 : 3);
export const AGE_KO = ['6시간 이내 (확산 앞선)', '6–24시간', '1–3일', '3일 이상'];

/** 하루 단위 탐지 수 (UTC 날짜) */
export function dailyCounts(rows: FireRow[]): { day: string; n: number; frp: number }[] {
  const m = new Map<string, { n: number; frp: number }>();
  for (const r of rows) {
    const day = new Date(r[2] * 60000).toISOString().slice(0, 10);
    const v = m.get(day) || { n: 0, frp: 0 };
    v.n++; v.frp += r[3]; m.set(day, v);
  }
  return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, v]) => ({ day, n: v.n, frp: Math.round(v.frp) }));
}

export type FireCluster = {
  id: string; lat: number; lon: number; n: number; frpSum: number; frpMax: number; first: number; last: number;
  bbox: [number, number, number, number]; spanKm: number; growthKm: number; days: number;
};
const KM_PER_DEG = 111.32;
export function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371, r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
/**
 * 가까운 탐지점을 산불 지역으로 묶습니다 (격자 cellDeg° 칸 + 이웃 칸을 잇는 연결 요소).
 * growthKm = 첫날 탐지 범위 중심에서 가장 늦게 탐지된 점까지 거리 → 화면에서 "확산 거리(추정)"로 표시.
 * 위성 통과 시각에만 보이는 열점이므로 실제 화선(火線)이 아니라 근사입니다.
 */
export function clusterFires(rows: FireRow[], cellDeg = 0.1, minPoints = 3): FireCluster[] {
  const cells = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const k = `${Math.floor(r[0] / cellDeg)}:${Math.floor(r[1] / cellDeg)}`;
    const a = cells.get(k); if (a) a.push(i); else cells.set(k, [i]);
  });
  const seen = new Set<string>();
  const out: FireCluster[] = [];
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    const stack = [start]; seen.add(start);
    const idx: number[] = [];
    while (stack.length) {
      const k = stack.pop() as string;
      idx.push(...(cells.get(k) || []));
      const [y, x] = k.split(':').map(Number);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nk = `${y + dy}:${x + dx}`;
        if (!seen.has(nk) && cells.has(nk)) { seen.add(nk); stack.push(nk); }
      }
    }
    if (idx.length < minPoints) continue;
    let w = 180, s = 90, e = -180, n = -90, frpSum = 0, frpMax = 0, first = Infinity, last = -Infinity, la = 0, lo = 0;
    for (const i of idx) {
      const r = rows[i];
      w = Math.min(w, r[1]); e = Math.max(e, r[1]); s = Math.min(s, r[0]); n = Math.max(n, r[0]);
      frpSum += r[3]; frpMax = Math.max(frpMax, r[3]); first = Math.min(first, r[2]); last = Math.max(last, r[2]); la += r[0]; lo += r[1];
    }
    // 첫 24시간 탐지의 중심 → 마지막 24시간 탐지 중 가장 먼 점
    const f0 = idx.filter((i) => rows[i][2] <= first + 1440), fl = idx.filter((i) => rows[i][2] >= last - 1440);
    const cy = f0.reduce((t, i) => t + rows[i][0], 0) / f0.length, cx = f0.reduce((t, i) => t + rows[i][1], 0) / f0.length;
    const growthKm = last - first >= 1440 ? Math.max(0, ...fl.map((i) => kmBetween(cy, cx, rows[i][0], rows[i][1]))) : 0;
    const mid = (s + n) / 2;
    const spanKm = Math.hypot((e - w) * KM_PER_DEG * Math.cos((mid * Math.PI) / 180), (n - s) * KM_PER_DEG);
    out.push({
      id: `${Math.round((la / idx.length) * 100)}_${Math.round((lo / idx.length) * 100)}`, lat: la / idx.length, lon: lo / idx.length, n: idx.length,
      frpSum: Math.round(frpSum), frpMax: Math.round(frpMax), first: first * 60000, last: last * 60000, bbox: [w, s, e, n],
      spanKm: Math.round(spanKm * 10) / 10, growthKm: Math.round(growthKm * 10) / 10, days: Math.max(1, Math.ceil((last - first + 1) / 1440)),
    });
  }
  return out.sort((a, b) => b.frpSum - a.frpSum);
}

export type EonetFire = { id: string; title: string; lon: number; lat: number; date: number | null; size: string; link: string; source: string; prescribed: boolean };
/** NASA EONET 진행 중 산불 사건 (브라우저 직접 호출, CORS 허용 확인 2026-12-07) */
export const EONET_URL = 'https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&days=30';
export function parseEonet(json: unknown): EonetFire[] {
  const ev = (json as { events?: unknown[] } | null)?.events;
  if (!Array.isArray(ev)) return [];
  const out: EonetFire[] = [];
  for (const e of ev as Record<string, unknown>[]) {
    const geo = Array.isArray(e?.geometry) ? (e.geometry as Record<string, unknown>[]) : [];
    const g = geo[geo.length - 1];
    const c = g && g.type === 'Point' && Array.isArray(g.coordinates) ? (g.coordinates as unknown[]) : null;
    const lon = num(c?.[0]), lat = num(c?.[1]);
    if (!okLon(lon) || !okLat(lat)) continue;
    const mv = num(g.magnitudeValue), mu = str(g.magnitudeUnit, 20);
    const link = str(e.link, 300);
    const src = Array.isArray(e.sources) ? str((e.sources as { id?: unknown }[])[0]?.id, 30) : '';
    out.push({ id: str(e.id, 40), title: str(e.title, 200), lon, lat, date: parseUtc(g.date), size: mv !== null ? `${mv.toLocaleString('en-US')} ${mu}`.trim() : '', link: /^https:\/\//.test(link) ? link : '', source: src, prescribed: /prescribed|\bRX\b/i.test(str(e.title, 200)) });
  }
  return out.sort((a, b) => (b.date ?? 0) - (a.date ?? 0));
}

/* ============================================================ 3) NOAA SWPC 우주기상 ============================================================ */
export const SWPC = {
  kp: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
  kpForecast: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json',
  scales: 'https://services.swpc.noaa.gov/products/noaa-scales.json',
  xray: 'https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json',
  alerts: 'https://services.swpc.noaa.gov/products/alerts.json',
} as const;
export type SwpcKey = keyof typeof SWPC;
export const SWPC_ATTRIB = 'NOAA Space Weather Prediction Center (SWPC)';

/** Kp → NOAA 지자기 폭풍 등급 G0–G5 (Kp 5-=4.67 이상 G1 … 9o=9 G5, SWPC 표기와 같음) */
export function kpToG(kp: number): number {
  if (!Number.isFinite(kp)) return 0;
  if (kp >= 9 - 1e-6) return 5;
  if (kp >= 7.67 - 1e-6) return 4;
  if (kp >= 6.67 - 1e-6) return 3;
  if (kp >= 5.67 - 1e-6) return 2;
  if (kp >= 4.67 - 1e-6) return 1;
  return 0;
}
export type KpPoint = { t: number; kp: number; kind: 'observed' | 'estimated' | 'predicted'; g: number };
/** 두 형식을 모두 받습니다: 객체 배열(2026 형식) / 첫 줄이 머리글인 배열의 배열(이전 형식) */
function rowsOf(json: unknown): Record<string, unknown>[] {
  if (!Array.isArray(json) || !json.length) return [];
  if (Array.isArray(json[0])) {
    const head = (json[0] as unknown[]).map((h) => String(h).toLowerCase());
    return (json.slice(1) as unknown[][]).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  }
  return (json as unknown[]).filter((r) => r && typeof r === 'object').map((r) => Object.fromEntries(Object.entries(r as object).map(([k, v]) => [k.toLowerCase(), v])));
}
export function parseKp(json: unknown): KpPoint[] {
  const out: KpPoint[] = [];
  for (const r of rowsOf(json)) {
    const t = parseUtc(r.time_tag), kp = num(r.kp ?? r.kp_index);
    if (t === null || kp === null || kp < 0 || kp > 9) continue;
    const o = str(r.observed, 20).toLowerCase();
    const kind = o.startsWith('pred') ? 'predicted' : o.startsWith('est') ? 'estimated' : 'observed';
    out.push({ t, kp, kind, g: kpToG(kp) });
  }
  return out.sort((a, b) => a.t - b.t);
}
export type ScaleNow = { r: number; s: number; g: number; at: number | null; days: { date: string; r12: number | null; r35: number | null; s1: number | null; g: number | null }[] };
export function parseScales(json: unknown): ScaleNow | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, Record<string, unknown>>;
  const lv = (v: unknown) => { const n = num((v as { Scale?: unknown } | undefined)?.Scale); return n === null ? 0 : Math.max(0, Math.min(5, Math.round(n))); };
  const cur = o['0'];
  if (!cur) return null;
  const days: ScaleNow['days'] = [];
  for (const k of ['1', '2', '3']) {
    const d = o[k]; if (!d) continue;
    const R = d.R as Record<string, unknown> | undefined, S = d.S as Record<string, unknown> | undefined, G = d.G as Record<string, unknown> | undefined;
    days.push({ date: str(d.DateStamp, 12), r12: num(R?.MinorProb), r35: num(R?.MajorProb), s1: num(S?.Prob), g: num(G?.Scale) });
  }
  return { r: lv(cur.R), s: lv(cur.S), g: lv(cur.G), at: parseUtc(`${str(cur.DateStamp, 12)}T${str(cur.TimeStamp, 10) || '00:00:00'}`), days };
}
/** GOES X선 플럭스(W/m², 0.1–0.8 nm) → 플레어 등급 "M2.3" */
export function flareClass(flux: number): string {
  if (!Number.isFinite(flux) || flux <= 0) return '—';
  const L: [string, number][] = [['X', 1e-4], ['M', 1e-5], ['C', 1e-6], ['B', 1e-7], ['A', 1e-8]];
  for (const [c, base] of L) if (flux >= base) return `${c}${(flux / base).toFixed(1)}`;
  return `A${(flux / 1e-8).toFixed(1)}`;
}
/** X선 플럭스 → NOAA 전파 두절 등급 R0–R5 (M1=R1, M5=R2, X1=R3, X10=R4, X20=R5) */
export function fluxToR(flux: number): number {
  if (!(flux > 0)) return 0;
  return flux >= 2e-3 ? 5 : flux >= 1e-3 ? 4 : flux >= 1e-4 ? 3 : flux >= 5e-5 ? 2 : flux >= 1e-5 ? 1 : 0;
}
export type XrayNow = { t: number; flux: number; cls: string; r: number; peak6h: { t: number; flux: number; cls: string } | null; series: { t: number; flux: number }[] };
export function parseXray(json: unknown): XrayNow | null {
  if (!Array.isArray(json)) return null;
  const series: { t: number; flux: number }[] = [];
  for (const r of json as Record<string, unknown>[]) {
    if (str(r?.energy, 20) !== '0.1-0.8nm') continue;
    const t = parseUtc(r.time_tag), f = num(r.flux);
    if (t !== null && f !== null && f > 0 && f < 1) series.push({ t, flux: f });
  }
  if (!series.length) return null;
  series.sort((a, b) => a.t - b.t);
  const last = series[series.length - 1];
  const peak = series.reduce((m, p) => (p.flux > m.flux ? p : m), series[0]);
  return { t: last.t, flux: last.flux, cls: flareClass(last.flux), r: fluxToR(last.flux), peak6h: { t: peak.t, flux: peak.flux, cls: flareClass(peak.flux) }, series };
}
export type SwAlert = { id: string; t: number | null; kind: 'ALERT' | 'WARNING' | 'WATCH' | 'SUMMARY' | 'OTHER'; title: string; body: string };
export function parseAlerts(json: unknown, limit = 8): SwAlert[] {
  if (!Array.isArray(json)) return [];
  const out: SwAlert[] = [];
  for (const a of json as Record<string, unknown>[]) {
    const msg = str(a?.message, 4000).replace(/\r/g, '');
    const m = /^(ALERT|WARNING|WATCH|SUMMARY|EXTENDED WARNING|CANCEL WARNING|CONTINUED ALERT):\s*(.+)$/m.exec(msg);
    const kw = (m?.[1] || 'OTHER').split(' ').pop() as string;
    const kind = (['ALERT', 'WARNING', 'WATCH', 'SUMMARY'].includes(kw) ? kw : 'OTHER') as SwAlert['kind'];
    out.push({ id: `${str(a.product_id, 12)}-${str(a.issue_datetime, 30)}`, t: parseUtc(a.issue_datetime), kind, title: (m?.[2] || msg.split('\n').find((l) => l.trim()) || '').trim().slice(0, 160), body: msg.slice(0, 1500) });
  }
  return out.sort((a, b) => (b.t ?? 0) - (a.t ?? 0)).slice(0, limit);
}

/** 등급별 영향 (NOAA Space Weather Scales 설명을 요약·번역, 교육용) */
export const G_IMPACT = [
  '지자기 폭풍 없음 — 전력망·위성·GPS 영향 없음.',
  'G1 약함: 전력망 약한 변동, 위성 운용에 경미한 영향. 고위도에서 오로라.',
  'G2 보통: 고위도 전력망 전압 경보 가능, 위성 궤도 예측 보정 필요, 고위도 단파통신 약화.',
  'G3 강함: 전력망 보호장치 오작동 가능, 위성 표면 대전·저궤도 위성 항력 증가, 위성항법(GPS) 간헐 오류.',
  'G4 심함: 광범위한 전압 제어 문제, 일부 보호장치가 전력망 요소를 차단할 수 있음. 위성항법·단파통신 수 시간 장애.',
  'G5 극심: 일부 전력망 붕괴·정전 가능, 변압기 손상 가능. 위성항법·단파통신 1–2일 장애 가능.',
];
export const R_IMPACT = [
  '전파 두절 없음.',
  'R1 약함: 낮 지역 단파(HF)통신 짧게 약화, 저주파 항법 신호 잠시 저하.',
  'R2 보통: 낮 지역 단파통신 수십 분 두절.',
  'R3 강함: 낮 지역 넓게 단파통신 약 1시간 두절, 저주파 항법 신호 저하.',
  'R4 심함: 낮 지역 대부분 단파통신 1–2시간 두절.',
  'R5 극심: 낮 지역 전체 단파통신 수 시간 완전 두절.',
];
export const S_IMPACT = [
  '태양 방사선 폭풍 없음.',
  'S1 약함: 생물학적 영향 없음, 극지 단파통신 경미한 영향.',
  'S2 보통: 고위도 비행 승객·승무원 피폭 소폭 증가, 위성 단일 이벤트 오류 가능.',
  'S3 강함: 우주인 피폭 주의, 고위도 비행 승객 피폭 증가, 위성 영상 잡음.',
  'S4 심함: 우주인 피폭 위험, 위성 메모리 오류·태양전지 열화, 극지 통신 두절.',
  'S5 극심: 우주인 고선량 피폭 위험, 위성 영구 손상 가능, 극지 단파통신 완전 두절.',
];
/** 현재 상태 한 줄 요약 (가장 높은 등급 기준) */
export function swSummary(g: number, r: number, s: number): { level: 0 | 1 | 2 | 3; text: string } {
  const m = Math.max(g, r, s);
  const level = (m >= 4 ? 3 : m >= 3 ? 2 : m >= 1 ? 1 : 0) as 0 | 1 | 2 | 3;
  const parts = [g ? `지자기 폭풍 G${g}` : '', r ? `전파 두절 R${r}` : '', s ? `방사선 폭풍 S${s}` : ''].filter(Boolean);
  return { level, text: parts.length ? parts.join(' · ') : '평온 (G0 · R0 · S0)' };
}
