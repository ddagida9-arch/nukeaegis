// Education content for the 3-step guide (/guide) and the comparison screen. Qualitative, general public safety
// information from the sources named on each card (backend/seed/scenario_reference.json keys). It describes general
// physical phenomena and protective actions in a virtual teaching space — no target, yield-to-damage calculation or
// real-city damage estimate is made here. Real-world places only get shelters, official guidance and actions.
import type { Burst, Topic } from './share';

export type Level = 'safe' | 'caution' | 'warning' | 'danger' | 'info';
/** Colour + icon + word: meaning never depends on colour alone (WCAG 1.4.1). */
export const LEVELS: Record<Level, { color: string; icon: string; label: string }> = {
  safe: { color: '#00DBA5', icon: '✔', label: '안전정보' },
  caution: { color: '#FFD166', icon: '!', label: '주의정보' },
  warning: { color: '#FF9F43', icon: '▲', label: '경계정보' },
  danger: { color: '#FF5B64', icon: '✖', label: '위험정보' },
  info: { color: '#4DA3FF', icon: 'i', label: '일반정보' },
};

export type Card = { title: string; level: Level; body: string[]; refs: string[] };
export type TopicDef = { key: Topic; title: string; short: string; cards: Card[] };

export const TOPIC_DEFS: TopicDef[] = [
  { key: 'history', title: '핵무기 역사 교육', short: '1945년 이후의 역사와 국제 규범', cards: [
    { title: '1945년 — 최초의 핵폭발과 실전 사용', level: 'info', refs: ['glasstone'], body: [
      '1945년 7월 16일 미국 뉴멕시코주에서 최초의 핵실험(트리니티)이 있었습니다.',
      '같은 해 8월 6일 히로시마, 8월 9일 나가사키에 원자폭탄이 사용되어 막대한 민간인 피해가 발생했습니다.',
      '이후 많은 연구가 피해 양상과 생존자의 경험을 기록했으며, 오늘날 민방위 행동요령의 근거가 되었습니다.'] },
    { title: '핵실험 제한과 비확산 조약', level: 'info', refs: ['unoda'], body: [
      '부분적 핵실험금지조약(1963): 대기권·우주·수중 핵실험을 금지했습니다.',
      '핵확산금지조약(NPT, 1968년 서명·1970년 발효): 핵무기 확산 방지, 군축, 원자력의 평화적 이용을 세 축으로 합니다.',
      '포괄적 핵실험금지조약(CTBT, 1996년 채택)은 아직 발효되지 않았고, 핵무기금지조약(TPNW)은 2021년 1월 발효되었습니다.'] },
    { title: '한반도', level: 'caution', refs: ['safekorea'], body: [
      '북한은 2006년부터 2017년까지 여섯 차례 핵실험을 했다고 발표했습니다.',
      '정부는 민방위 훈련과 대피시설 지정, 비상시 국민행동요령을 통해 국민 보호 체계를 운영합니다.',
      '실제 상황의 판단과 지시는 정부·지자체의 공식 안내가 우선합니다.'] },
  ] },
  { key: 'physics', title: '핵폭발의 일반적인 물리적 현상', short: '섬광·열·충격파·방사선이 차례로', cards: [
    { title: '에너지가 나뉘는 방식', level: 'info', refs: ['glasstone'], body: [
      '공기 중 핵폭발의 에너지는 대략 충격파(폭풍) 약 절반, 열복사 약 3분의 1, 핵방사선 약 15%로 나뉩니다(교과서적 대표값).',
      '빛과 열은 거의 즉시 도달하고, 충격파는 소리처럼 거리에 따라 몇 초에서 수십 초 늦게 옵니다.',
      '그 몇 초 동안 엎드리고 몸을 가리는 행동이 부상을 크게 줄입니다.'] },
    { title: '왜 "수 초"가 중요한가', level: 'caution', refs: ['ready', 'mois_video'], body: [
      '섬광을 보았다면 충격파가 오기 전에 바로 엎드리고, 창문에서 떨어지세요.',
      '유리창 파편은 넓은 범위에서 부상의 큰 원인입니다.'] },
  ] },
  { key: 'thermal', title: '열복사 위험 교육', short: '섬광·화상·화재', cards: [
    { title: '섬광과 열', level: 'danger', refs: ['glasstone', 'ready'], body: [
      '강한 섬광은 일시적으로 앞이 보이지 않게 할 수 있습니다. 섬광 쪽을 보지 마세요.',
      '열은 직선으로 전달되므로 벽·건물·지형 등 가려 주는 것이 있으면 노출 피부의 화상이 줄어듭니다.',
      '긴 소매·실내 위치가 보호에 도움이 되며, 이후 화재에 대비해야 합니다.'] },
    { title: '행동', level: 'safe', refs: ['mois_video'], body: ['바로 엎드려 눈과 귀를 막고, 입은 살짝 벌립니다.', '불이 난 곳에서는 낮은 자세로 연기를 피해 이동합니다.'] },
  ] },
  { key: 'blast', title: '폭풍 및 파편 위험 교육', short: '충격파·강풍·유리 파편', cards: [
    { title: '충격파와 강풍', level: 'danger', refs: ['glasstone', 'fema2022'], body: [
      '충격파는 순간적인 압력 변화와 매우 강한 바람을 일으켜 건물 손상, 파편 비산을 일으킵니다.',
      '멀리 떨어진 곳에서도 창문 유리가 깨질 수 있어 창문 근처가 특히 위험합니다.'] },
    { title: '행동', level: 'safe', refs: ['ready'], body: ['창문·외벽에서 떨어진 건물 안쪽으로 이동합니다.', '책상·튼튼한 가구 아래나 벽 모서리에서 머리와 목을 보호합니다.', '충격이 지나간 뒤에도 2차 붕괴·유리에 주의합니다.'] },
  ] },
  { key: 'fallout', title: '방사선 및 방사성 낙진 교육', short: '낙진은 시간이 지날수록 약해집니다', cards: [
    { title: '낙진이란', level: 'warning', refs: ['fema2022', 'cdc2024'], body: [
      '지면 가까이에서 폭발하면 흙과 잔해가 방사성 물질과 섞여 올라갔다가 바람을 따라 떨어집니다. 이것이 낙진입니다.',
      '낙진은 모래나 재처럼 보일 수 있으며, 몸이나 옷에 묻으면 외부 오염이 됩니다.'] },
    { title: '시간이 가장 큰 보호', level: 'safe', refs: ['dhs_cdp_710', 'fema2022'], body: [
      '낙진의 방사선 세기는 처음 몇 시간 동안 가장 강하고 빠르게 줄어듭니다(7:10 경험칙: 시간이 7배 지나면 세기는 약 1/10).',
      '그래서 "들어가서, 머물고, 안내를 듣는" 실내 대피가 가장 중요한 행동입니다.'] },
    { title: '오염 줄이기', level: 'caution', refs: ['ready', 'mois_video'], body: ['밖에 있었다면 겉옷을 벗어 비닐에 넣고 묶습니다.', '비누와 물로 씻고, 머리는 샴푸로 감되 컨디셔너는 쓰지 않습니다.', '밖에 노출된 음식·물은 먹지 않습니다.'] },
  ] },
  { key: 'indoor', title: '건축물 내부 대피 교육', short: '어디에 있느냐가 보호를 바꿉니다', cards: [
    { title: '보호가 커지는 방향', level: 'info', refs: ['fema2022'], body: [
      '건물 벽·바닥 같은 질량이 많을수록, 바깥 지붕·외벽에서 멀수록 방사선 보호가 커지는 경향이 있습니다.',
      '일반적으로 지하층, 큰 건물의 중앙부가 지상 외곽이나 가벼운 구조물보다 유리합니다.',
      '개별 건물의 실제 성능은 구조와 상황에 따라 다르며, 이 화면은 일반적 경향만 보여 줍니다.'] },
    { title: '행동', level: 'safe', refs: ['ready', 'mois_video'], body: ['가까운 튼튼한 건물이나 지하로 즉시 들어갑니다(이동 시간이 길면 지금 있는 건물 안쪽).', '창문과 문을 닫고 환기 장치는 끕니다.', '라디오·재난문자로 공식 안내를 계속 확인합니다.'] },
  ] },
  { key: 'longstay', title: '장기 체류 및 생활지원 교육', short: '첫 72시간과 그 이후', cards: [
    { title: '최소 24시간, 지시가 있을 때까지', level: 'caution', refs: ['ready', 'fema2022'], body: ['정부가 다른 안내를 하기 전까지 최소 24시간은 실내에 머뭅니다.', '대피 장소를 옮기라는 공식 지시가 있으면 그에 따릅니다.'] },
    { title: '생활지원', level: 'info', refs: ['safekorea', 'ready'], body: ['식수는 배낭 휴대용(1일분)과 가정 비축용(1인 1일 약 4 L, 72시간 약 12 L — Ready.gov 1갤런 기준)을 나눠 준비합니다(12 L를 모두 메면 물만 약 12 kg). 단계별 물 기준은 SAFE72에서 확인하세요. 비상식량, 상비약, 위생용품, 라디오, 조명, 보조배터리를 준비합니다.', '어린이·노인·장애인·반려동물에게 필요한 물품을 따로 챙깁니다.', '가족 연락 방법과 집결 장소를 미리 정해 둡니다.'] },
  ] },
];

export type BurstDef = { key: Burst; title: string; en: string; points: { level: Level; text: string }[]; respond: string[]; refs: string[] };
export const BURST_DEFS: BurstDef[] = [
  { key: 'surface', title: '지상 폭발', en: 'Surface Burst', refs: ['glasstone', 'fema2022'], points: [
    { level: 'danger', text: '화구가 지면에 닿아 흙과 잔해를 대량으로 끌어올립니다.' },
    { level: 'warning', text: '바람이 부는 쪽(풍하 방향)으로 많은 양의 방사성 낙진이 수 시간에 걸쳐 떨어질 수 있습니다.' },
    { level: 'caution', text: '같은 조건의 공중 폭발보다 넓은 범위의 폭풍 피해는 상대적으로 작은 경향이 있습니다.' },
  ], respond: ['즉시 실내·지하로 들어가 낙진을 피합니다.', '최소 24시간 머물며 공식 안내를 기다립니다.', '바깥에 있었다면 겉옷을 벗고 씻습니다.'] },
  { key: 'air', title: '공중 폭발', en: 'Air Burst', refs: ['glasstone', 'fema2022'], points: [
    { level: 'danger', text: '화구가 지면에 닿지 않아, 충격파와 열이 더 넓은 지역에 퍼지는 경향이 있습니다.' },
    { level: 'warning', text: '유리 파편·건물 손상 위험 범위가 넓습니다.' },
    { level: 'info', text: '국지 낙진은 적은 편이지만 초기 방사선과 화재 위험이 있습니다.' },
  ], respond: ['섬광을 보면 바로 엎드려 몸을 보호합니다.', '창문·외벽에서 떨어진 건물 안쪽으로 이동합니다.', '공식 안내에 따라 낙진 여부를 확인할 때까지 실내에 머뭅니다.'] },
];

/** 재난 발생 이후 행동 순서 (visual timeline). */
export const SEQUENCE: { at: string; level: Level; text: string }[] = [
  { at: '경보', level: 'warning', text: '경보·재난문자 → 가까운 지하·튼튼한 건물로' },
  { at: '섬광', level: 'danger', text: '바로 엎드려 눈·귀 보호, 창문에서 멀리' },
  { at: '충격 후', level: 'caution', text: '건물 안쪽·지하로 이동, 문·창 닫기' },
  { at: '10분 안', level: 'caution', text: '낙진 도달 전 실내 대피 완료' },
  { at: '24시간', level: 'safe', text: '실내 대기 · 라디오로 공식 안내 청취' },
  { at: '72시간', level: 'info', text: '비축 물자로 생활 · 이동은 공식 지시에 따라' },
];

export type CompareRow = { label: string; a: { level: Level; text: string }; b: { level: Level; text: string } };
export type Comparison = { key: string; title: string; a: string; b: string; rows: CompareRow[]; note: string; refs: string[] };
export const COMPARISONS: Comparison[] = [
  { key: 'burst', title: '공중 폭발 vs 지상 폭발', a: '공중 폭발', b: '지상 폭발', refs: ['glasstone', 'fema2022'], note: '일반적인 경향의 비교이며 특정 장소·상황의 예측이 아닙니다.', rows: [
    { label: '화구와 지면', a: { level: 'info', text: '닿지 않음' }, b: { level: 'warning', text: '닿음 — 크레이터·잔해' } },
    { label: '국지 낙진', a: { level: 'safe', text: '적음' }, b: { level: 'danger', text: '많음 (풍하 방향)' } },
    { label: '넓은 범위 폭풍·유리 파편', a: { level: 'danger', text: '넓은 경향' }, b: { level: 'warning', text: '상대적으로 좁은 경향' } },
    { label: '대응 핵심', a: { level: 'caution', text: '엎드리기·창문 피하기' }, b: { level: 'caution', text: '실내 대피·24시간 머물기' } },
  ] },
  { key: 'indoor', title: '실내 대피 vs 실외 노출', a: '실내(건물 안쪽·지하)', b: '실외', refs: ['ready', 'fema2022'], note: '실내라도 창문 근처는 위험합니다.', rows: [
    { label: '열복사', a: { level: 'safe', text: '벽이 가려 줌' }, b: { level: 'danger', text: '노출 피부 화상 위험' } },
    { label: '유리·파편', a: { level: 'caution', text: '창문에서 멀면 감소' }, b: { level: 'danger', text: '비산 파편 직접 노출' } },
    { label: '낙진 노출', a: { level: 'safe', text: '크게 감소' }, b: { level: 'danger', text: '직접 노출·몸 오염' } },
    { label: '정보 확인', a: { level: 'info', text: '라디오·재난문자' }, b: { level: 'warning', text: '안내를 놓치기 쉬움' } },
  ] },
  { key: 'shelter', title: '대피 장소 유형 비교', a: '지하 공간 (지하철역·지하주차장·지하 대피시설)', b: '지상 공간 (일반 건물·주택)', refs: ['fema2022'], note: '방사선 보호의 일반적 경향입니다. 개별 시설의 방호성능은 공식 검증 자료로만 판단할 수 있습니다.', rows: [
    { label: '낙진 방사선 보호', a: { level: 'safe', text: '높은 경향' }, b: { level: 'caution', text: '건물 중앙부·질량에 따라 다름' } },
    { label: '접근 시간', a: { level: 'caution', text: '거리가 멀 수 있음' }, b: { level: 'safe', text: '가까움' } },
    { label: '장시간 체류', a: { level: 'warning', text: '물·환기·위생 확인 필요' }, b: { level: 'info', text: '생활 물자 사용 가능' } },
    { label: '원칙', a: { level: 'info', text: '가까우면 지하로' }, b: { level: 'info', text: '멀면 지금 건물 안쪽' } },
  ] },
  { key: 'map', title: '2D 지도 vs 3D 지구본', a: '2D 지도 (MapLibre)', b: '3D 지구본 (CesiumJS)', refs: [], note: 'NUKE AEGIS 2.0은 2D를 기본으로 하고, 3D는 버튼을 누를 때만 불러옵니다.', rows: [
    { label: '불러오는 양', a: { level: 'safe', text: '가벼움 (약 1~2 MB)' }, b: { level: 'warning', text: '무거움 (수십 MB)' } },
    { label: '휴대폰·저사양', a: { level: 'safe', text: '원활' }, b: { level: 'caution', text: '느릴 수 있음' } },
    { label: '운영비', a: { level: 'safe', text: '무료 (OpenFreeMap)' }, b: { level: 'caution', text: '무료 한도 관리 필요 (Cesium ion)' } },
    { label: '용도', a: { level: 'info', text: '대피시설 찾기·행동' }, b: { level: 'info', text: '입체 교육·탐색' } },
  ] },
  { key: 'ready', title: '평상시 vs 재난 대비 상태', a: '평상시', b: '대비 완료', refs: ['safekorea', 'ready'], note: '대비는 지금 할 수 있습니다 — SAFE 72 체크리스트를 이용하세요.', rows: [
    { label: '가까운 대피시설', a: { level: 'warning', text: '모름' }, b: { level: 'safe', text: '도보 경로까지 확인' } },
    { label: '72시간 물자', a: { level: 'warning', text: '없음' }, b: { level: 'safe', text: '물·식량·약·라디오' } },
    { label: '가족 연락', a: { level: 'caution', text: '휴대폰에만 의존' }, b: { level: 'safe', text: '집결 장소·연락 카드' } },
    { label: '정보 수신', a: { level: 'caution', text: '알림 설정 안 함' }, b: { level: 'safe', text: '재난문자·라디오 준비' } },
  ] },
];

/** Sources not in scenario_reference.json. */
export const EXTRA_SOURCES: Record<string, { title: string; org: string; year?: number; url: string }> = {
  unoda: { title: 'Treaties Database (NPT, CTBT, TPNW, PTBT)', org: 'UN Office for Disarmament Affairs', url: 'https://treaties.unoda.org/' },
};
