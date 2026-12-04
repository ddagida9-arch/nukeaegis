// Operations-screen chrome strings (menu, settings, layers, data kinds, connection states) — KO / EN source.
// Translations for the other 12 languages live in ./lang/<code>.ts next to the main dictionary of each language.
import type { ConnState, DataKind } from '@/lib/ops/types';

export const shellKo = {
  m_situation: '3D 지구본', d_situation: '전 세계 재난 상황 · AI 상황 분석',
  m_scenario: '핵폭발 시뮬레이션', d_scenario: '교육용 시나리오 · 승인된 모델 결과',
  m_weather: '실시간 기상', d_weather: '관측 · 초단기 · 예보 · 경보',
  m_radiation: '방사성 낙진', d_radiation: '환경방사선 관측 · 대기확산 모델',
  m_evacuation: '대피경로', d_evacuation: '도로망 경로 계산 · 실내 대피 판단',
  m_shelters: '대피시설', d_shelters: '전국 민방위 대피시설 DB · 3D',
  m_report: '분석 보고서', d_report: 'PDF · Word 보고서 · 인쇄',
  m_settings: '시스템 설정', d_settings: '화면 · 언어 · 계정 · 다른 화면',
  sub: '핵재난 통합관제 · 교육·훈련용 시뮬레이션',
  nowCta: '지금 할 일', panel: '제어 패널', panelClose: '제어 패널 닫기', panelOpen: '제어 패널 열기',
  railCollapse: '사이드바 접기', railExpand: '사이드바 펼치기', menuOpen: '메뉴 열기', menuClose: '메뉴 닫기', menu: '메뉴',
  language: '언어', sidebar: '사이드바', sidebarNames: '메뉴 이름 펼쳐 보기', a11y: '표시 설정 · 접근성', safety: '생활 안전', other: '다른 화면',
  account: '계정', role: '권한', signedIn: '로그인', settingsClose: '설정 닫기',
  ln_now: '지금 내 위치에서 할 일', ln_alerts: '공식 재난문자 알림', ln_prepare: '우리 가족 대비 계획', ln_training: '단계별 대피 훈련',
  ln_explosion: '폭발 시각화', ln_reports: '보고서 자동화',
  unit: '단위', source: '출처', server: '서버', worker: '수집 워커', ok: '정상', down: '끊김', stopped: '중지',
  fine: 'NUKE AEGIS는 교육·훈련용 플랫폼입니다. 실제 비상 시에는 정부·지자체의 공식 재난문자와 안내를 따르세요. 위험 표시는 승인된 자료가 있을 때만 수치로 나오고, 없으면 ‘자료 없음’으로 표시합니다.',
  modOnlyKo: '',
  k_observed: '관측값', k_forecast: '예보값', k_model: '모델 결과(시뮬레이션)', k_visual: '교육용 시각화(계산 아님)', k_official: '공식 발표', k_reference: '기준 자료', k_sample: '샘플(실제 아님)',
  s_connected: '연결됨', s_stale: '갱신 지연', s_error: '오류', s_not_configured: 'API 키 미설정', s_pending: '미구현', s_manual: '수동 등록', s_disabled: '비활성',
  s_no_data: '자료 없음 (미연결)', s_offline: '서버 연결 끊김',
  l_events: '재난 이벤트', l_wx_field: '풍향·풍속 격자 (ECMWF/KMA)', l_wx_stations: '기상 관측소', l_scn_visual: '핵폭발 시각화 효과', l_scn_blast: '폭압 (승인된 모델)',
  l_scn_thermal: '열복사 (승인된 모델)', l_scn_fallout: '방사성 낙진 (승인된 모델)', l_scn_other: '초기 방사선·방호 등 기타 모델', l_rad_stations: '환경방사선 관측소',
  l_rad_dispersion: '대기확산 모델 결과', l_evac_routes: '대피 경로', l_evac_overlays: '도로 통제·위험지역', l_shelters: '대피시설',
};
export type Shell = typeof shellKo;

export const shellEn: Shell = {
  m_situation: '3D globe', d_situation: 'Global disaster situation · AI analysis',
  m_scenario: 'Nuclear blast simulation', d_scenario: 'Training scenarios · approved model results',
  m_weather: 'Live weather', d_weather: 'Observations · nowcast · forecast · warnings',
  m_radiation: 'Radioactive fallout', d_radiation: 'Environmental radiation · dispersion models',
  m_evacuation: 'Evacuation routes', d_evacuation: 'Road-network routing · shelter-in-place decision',
  m_shelters: 'Shelters', d_shelters: 'National civil-defence shelter database · 3D',
  m_report: 'Analysis reports', d_report: 'PDF · Word reports · print',
  m_settings: 'System settings', d_settings: 'Display · language · account · other screens',
  sub: 'Nuclear disaster operations · training simulation',
  nowCta: 'What to do now', panel: 'Control panel', panelClose: 'Close control panel', panelOpen: 'Open control panel',
  railCollapse: 'Collapse sidebar', railExpand: 'Expand sidebar', menuOpen: 'Open menu', menuClose: 'Close menu', menu: 'Menu',
  language: 'Language', sidebar: 'Sidebar', sidebarNames: 'Show menu names', a11y: 'Display & accessibility', safety: 'Personal safety', other: 'Other screens',
  account: 'Account', role: 'Role', signedIn: 'Signed in', settingsClose: 'Close settings',
  ln_now: 'What to do at my location now', ln_alerts: 'Official disaster text alerts', ln_prepare: 'Family emergency plan', ln_training: 'Step-by-step evacuation drill',
  ln_explosion: 'Explosion visualisation', ln_reports: 'Report automation',
  unit: 'Unit', source: 'Source', server: 'Server', worker: 'Collector', ok: 'OK', down: 'down', stopped: 'stopped',
  fine: 'NUKE AEGIS is an education and training platform. In a real emergency follow official government alerts and instructions. Hazard figures appear only when approved data exists; otherwise "no data" is shown.',
  modOnlyKo: 'The panels inside each module are in Korean.',
  k_observed: 'Observed', k_forecast: 'Forecast', k_model: 'Model result (simulation)', k_visual: 'Training visual (not a calculation)', k_official: 'Official', k_reference: 'Reference', k_sample: 'Sample (not real)',
  s_connected: 'Connected', s_stale: 'Delayed', s_error: 'Error', s_not_configured: 'API key not set', s_pending: 'Not implemented', s_manual: 'Manual upload', s_disabled: 'Disabled',
  s_no_data: 'No data (not connected)', s_offline: 'Server unreachable',
  l_events: 'Disaster events', l_wx_field: 'Wind grid (ECMWF/KMA)', l_wx_stations: 'Weather stations', l_scn_visual: 'Blast visual effects', l_scn_blast: 'Blast pressure (approved model)',
  l_scn_thermal: 'Thermal radiation (approved model)', l_scn_fallout: 'Fallout (approved model)', l_scn_other: 'Initial radiation, protection etc. (models)', l_rad_stations: 'Radiation monitoring stations',
  l_rad_dispersion: 'Dispersion model results', l_evac_routes: 'Evacuation routes', l_evac_overlays: 'Road closures · hazard zones', l_shelters: 'Shelters',
};

export const kindLabel = (sh: Shell, k: DataKind) => sh[`k_${k}` as keyof Shell] as string;
export const stateLabel = (sh: Shell, s: ConnState) => sh[`s_${s}` as keyof Shell] as string;
export const layerLabel = (sh: Shell, id: string, fallback: string) => (sh[`l_${id}` as keyof Shell] as string | undefined) ?? fallback;
