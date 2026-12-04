// Pure helpers shared by every module of the integrated screen (unit-tested in scripts/test-ops.cjs).
import type { ConnState, DataKind, LayerDef, ModuleKey } from './types';

/** Feature modules in menu order. Labels follow the NUKE AEGIS menu; the description says what the data really is. */
export const MODULES: { key: ModuleKey; label: string; icon: string; desc: string }[] = [
  { key: 'situation', label: '3D 지구본', icon: 'warn', desc: '전 세계 재난 상황 · AI 상황 분석' },
  { key: 'scenario', label: '핵폭발 시뮬레이션', icon: 'blast', desc: '교육용 시나리오 · 승인된 모델 결과' },
  { key: 'weather', label: '실시간 기상', icon: 'wind', desc: '관측 · 초단기 · 예보 · 경보' },
  { key: 'radiation', label: '방사성 낙진', icon: 'target', desc: '환경방사선 관측 · 대기확산 모델' },
  { key: 'evacuation', label: '대피경로', icon: 'pin', desc: '도로망 경로 계산 · 실내 대피 판단' },
  { key: 'shelters', label: '대피시설', icon: 'shield', desc: '전국 민방위 대피시설 DB · 3D' },
];
export const isModule = (s: string | null | undefined): s is ModuleKey => !!s && MODULES.some((m) => m.key === s);

export const KIND_KO: Record<DataKind, string> = {
  observed: '관측값', forecast: '예보값', model: '모델 결과(시뮬레이션)', visual: '교육용 시각화(계산 아님)', official: '공식 발표', reference: '기준 자료', sample: '샘플(실제 아님)',
};
/** Badge text colours — all ≥ 4.5:1 on the glass panels (text label always accompanies the colour). */
export const KIND_COLOR: Record<DataKind, string> = {
  observed: '#00d6a0', forecast: '#64c7ff', model: '#ffb547', visual: '#e1b86d', official: '#ff8b9a', reference: '#9dafc7', sample: '#c9b0ff',
};

/** Every map layer of every module, with what kind of data it shows. */
export const LAYERS: LayerDef[] = [
  { id: 'events', module: 'situation', label: '재난 이벤트', kind: 'official', defaultOn: true },
  { id: 'wx_field', module: 'weather', label: '풍향·풍속 격자 (ECMWF/KMA)', kind: 'forecast', defaultOn: true },
  { id: 'wx_stations', module: 'weather', label: '기상 관측소', kind: 'observed', defaultOn: true },
  { id: 'scn_visual', module: 'scenario', label: '핵폭발 시각화 효과', kind: 'visual', defaultOn: true },
  { id: 'scn_blast', module: 'scenario', label: '폭압 (승인된 모델)', kind: 'model', defaultOn: true },
  { id: 'scn_thermal', module: 'scenario', label: '열복사 (승인된 모델)', kind: 'model', defaultOn: true },
  { id: 'scn_fallout', module: 'scenario', label: '방사성 낙진 (승인된 모델)', kind: 'model', defaultOn: true },
  { id: 'scn_other', module: 'scenario', label: '초기 방사선·방호 등 기타 모델', kind: 'model', defaultOn: true },
  { id: 'rad_stations', module: 'radiation', label: '환경방사선 관측소', kind: 'observed', defaultOn: true },
  { id: 'rad_dispersion', module: 'radiation', label: '대기확산 모델 결과', kind: 'model', defaultOn: true },
  { id: 'evac_routes', module: 'evacuation', label: '대피 경로', kind: 'model', defaultOn: true },
  { id: 'evac_overlays', module: 'evacuation', label: '도로 통제·위험지역', kind: 'official', defaultOn: true },
  { id: 'shelters', module: 'shelters', label: '대피시설', kind: 'reference', defaultOn: true },
];
export const defaultLayers = (): Record<string, boolean> => Object.fromEntries(LAYERS.map((l) => [l.id, l.defaultOn]));

export const STATE_KO: Record<ConnState, string> = {
  connected: '연결됨', stale: '갱신 지연', error: '오류', not_configured: 'API 키 미설정', pending: '미구현', manual: '수동 등록', disabled: '비활성',
  no_data: '자료 없음 (미연결)', offline: '서버 연결 끊김',
};
export const STATE_COLOR: Record<ConnState, string> = {
  connected: '#00d6a0', stale: '#ffb547', error: '#ff5268', not_configured: '#ff9f5a', pending: '#7d8ea8', manual: '#64c7ff', disabled: '#5b6b82',
  no_data: '#94a8c5', offline: '#ff5268',
};
/** true when the module has no usable live data — the UI must say "미연결" instead of showing empty layers as if all were fine. */
export const isDisconnected = (s: ConnState) => !['connected', 'stale', 'manual'].includes(s);

/** Coordinates: "37.5665, 126.978", "37.5665 126.978", "37°33'59"N 126°58'41"E", "N37.56 E126.97". */
export function parseCoord(q: string): { lat: number; lon: number } | null {
  const s = q.trim().toUpperCase();
  const dec = s.match(/^([NS])?\s*(-?\d+(?:\.\d+)?)\s*([NS])?\s*[,\s]\s*([EW])?\s*(-?\d+(?:\.\d+)?)\s*([EW])?$/);
  if (dec) {
    let lat = +dec[2], lon = +dec[5];
    if ((dec[1] || dec[3]) === 'S') lat = -Math.abs(lat);
    if ((dec[4] || dec[6]) === 'W') lon = -Math.abs(lon);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  }
  const dms = s.match(/^(\d+)[°\s]+(\d+)['′\s]+(\d+(?:\.\d+)?)["″]?\s*([NS])[,\s]+(\d+)[°\s]+(\d+)['′\s]+(\d+(?:\.\d+)?)["″]?\s*([EW])$/);
  if (dms) {
    const lat = (+dms[1] + +dms[2] / 60 + +dms[3] / 3600) * (dms[4] === 'S' ? -1 : 1);
    const lon = (+dms[5] + +dms[6] / 60 + +dms[7] / 3600) * (dms[8] === 'W' ? -1 : 1);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  }
  return null;
}

/** Age label and whether data is older than `staleMin`. */
export function freshness(iso: string | null | undefined, now = Date.now(), staleMin = 60): { label: string; stale: boolean } {
  if (!iso) return { label: '자료 없음', stale: true };
  const m = Math.max(0, (now - Date.parse(iso)) / 60000);
  const label = m < 1 ? '방금' : m < 60 ? `${Math.round(m)}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`;
  return { label, stale: m > staleMin };
}

/** Exponential backoff for retries after a server failure (capped). */
export const backoffMs = (attempt: number, base = 5000, cap = 300_000) => Math.min(cap, base * 2 ** Math.max(0, attempt));
