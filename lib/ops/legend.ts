// Legend for every independent map layer of the integrated screen: colour key, unit and data source.
// Colours are imported from the scales the layers actually draw with, so the legend cannot drift from the map.
// Each swatch carries a text label — colour is never the only way to read a layer.
import { DOSE_BANDS } from '@/lib/radiation/scale';
import { GRADE_COLOR, GRADE_SHORT } from '@/lib/shelters/logic';
import { WIND, TEMP, css } from '@/components/monitor/weather/colormaps';
import { RISK_COLORS, RISK_NAMES } from '@/components/monitor/i18n';
import { KIND_COLOR as HAZARD_COLOR } from '@/components/scenario/ModelLayers';

export type Swatch = { color: string; label: string; pattern?: 'stripe' | 'dash' };
export type Legend = { swatches: Swatch[]; unit: string; source: string };

const ramp = (scale: typeof WIND, values: number[]): Swatch[] => values.map((v) => ({ color: css(scale, v), label: `${v}` }));

export const LEGEND: Record<string, Legend> = {
  events: {
    swatches: [1, 2, 3, 4, 5].map((r) => ({ color: RISK_COLORS[r], label: `${r} ${RISK_NAMES.ko[r]}` })),
    unit: '플랫폼 내부 분석 등급 1–5 (정부 공식 경보 아님)',
    source: 'USGS · GDACS · NASA FIRMS 등 공개 재난 피드',
  },
  wx_field: { swatches: ramp(WIND, [0, 6, 12, 20, 32]), unit: '풍속 m/s · 화살표 = 풍향', source: 'ECMWF Open Data · 기상청 (예보·분석)' },
  wx_stations: { swatches: ramp(TEMP, [-10, 0, 10, 20, 30]), unit: '기온 °C · 풍속 m/s', source: '기상청 ASOS·AWS 관측' },
  scn_visual: {
    swatches: [{ color: '#ffb15c', label: '화구 빛' }, { color: '#e0f2fe', label: '충격파 고리' }, { color: '#8a6a48', label: '먼지' }],
    unit: '수치 없음 — 크기·시간은 교육용 고정값',
    source: '교육용 시각화 프리셋 (피해 계산 아님)',
  },
  scn_blast: { swatches: [{ color: HAZARD_COLOR.blast, label: '폭압 구역', pattern: 'stripe' }], unit: '모델 결과에 기록된 단위·임계값', source: '검토·승인된 외부 모델 결과' },
  scn_thermal: { swatches: [{ color: HAZARD_COLOR.thermal, label: '열복사 구역', pattern: 'stripe' }], unit: '모델 결과에 기록된 단위·임계값', source: '검토·승인된 외부 모델 결과' },
  scn_fallout: { swatches: [{ color: HAZARD_COLOR.fallout, label: '낙진 구역', pattern: 'stripe' }], unit: '모델 결과에 기록된 단위·임계값', source: '검토·승인된 외부 모델 결과' },
  scn_other: {
    swatches: [
      { color: HAZARD_COLOR.initial_radiation, label: '초기 방사선', pattern: 'stripe' },
      { color: HAZARD_COLOR.building_protection, label: '건축물 방호', pattern: 'stripe' },
      { color: HAZARD_COLOR.shelter_exposure, label: '대피·노출', pattern: 'stripe' },
    ],
    unit: '모델 결과에 기록된 단위·임계값',
    source: '검토·승인된 외부 모델 결과',
  },
  rad_stations: {
    swatches: DOSE_BANDS.map((b) => ({ color: b.color, label: b.label })),
    unit: '공간감마선량률 nSv/h (표시 구간이며 방호조치 기준 아님)',
    source: '기관 공개 자료 · 등록된 관측 파일',
  },
  rad_dispersion: { swatches: [{ color: '#b18cff', label: '농도·선량 (로그 눈금)' }], unit: '실행 결과에 기록된 물리량·단위', source: '운영자가 등록·승인한 확산 모델 실행' },
  evac_routes: {
    swatches: [{ color: '#22d3ee', label: '우선 경로' }, { color: '#e2e8f0', label: '대체 경로', pattern: 'dash' }],
    unit: '거리 km · 도보/차량 소요 분',
    source: 'OpenStreetMap 도로망 + 경로 계산 (pgRouting)',
  },
  evac_overlays: {
    swatches: [{ color: '#dc2626', label: '도로 통제', pattern: 'dash' }, { color: 'rgba(239,68,68,0.6)', label: '위험지역' }],
    unit: '구역 (운영자 입력)',
    source: '운영자가 등록한 통제·위험 정보',
  },
  shelters: {
    swatches: (['A', 'B', 'C', 'U'] as const).map((g) => ({ color: GRADE_COLOR[g], label: `${g} ${GRADE_SHORT[g]}` })),
    unit: '수용 인원 명 · 내부 자료 등급 (핵방호 등급 아님)',
    source: '행정안전부 전국 민방위 대피시설 파일 · 지자체',
  },
};

/** English unit and source lines, used by the integrated screen in every language other than Korean. Swatch labels stay in Korean except the event grades. */
export const LEGEND_EN: Record<string, { unit: string; source: string }> = {
  events: { unit: 'Platform analysis grade 1–5 (not an official government alert level)', source: 'Public disaster feeds: USGS · GDACS · NASA FIRMS etc.' },
  wx_field: { unit: 'Wind speed m/s · arrow = direction', source: 'ECMWF Open Data · KMA (forecast/analysis)' },
  wx_stations: { unit: 'Temperature °C · wind speed m/s', source: 'KMA ASOS/AWS observations' },
  scn_visual: { unit: 'No values — size and timing are fixed training presets', source: 'Training visual preset (not a damage calculation)' },
  scn_blast: { unit: 'Units and thresholds recorded in the model result', source: 'Reviewed and approved external model result' },
  scn_thermal: { unit: 'Units and thresholds recorded in the model result', source: 'Reviewed and approved external model result' },
  scn_fallout: { unit: 'Units and thresholds recorded in the model result', source: 'Reviewed and approved external model result' },
  scn_other: { unit: 'Units and thresholds recorded in the model result', source: 'Reviewed and approved external model result' },
  rad_stations: { unit: 'Ambient gamma dose rate nSv/h (display bands, not protective-action levels)', source: 'Agency open data · registered observation files' },
  rad_dispersion: { unit: 'Quantity and unit recorded in the run', source: 'Dispersion model runs registered and approved by an operator' },
  evac_routes: { unit: 'Distance km · walking/driving minutes', source: 'OpenStreetMap roads + routing (pgRouting)' },
  evac_overlays: { unit: 'Zones (operator input)', source: 'Closures and hazard areas registered by operators' },
  shelters: { unit: 'Capacity persons · internal data grade (not a nuclear protection rating)', source: 'MOIS national civil-defence shelter file · local governments' },
};
