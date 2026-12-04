// 72시간 비상용품 체크리스트. Quantities scale with the household; each item names its basis.
// Basis: Ready.gov "Build a Kit" (water: one gallon ≈ 3.8 L per person per day → planned as 4 L; at least several days),
//        Sphere survival drinking water 2.5–3 L per person per day (carried water; see lib/safe72/water.ts),
//        행정안전부 국민재난안전포털 비상대비 국민행동요령 (생활필수품·비상용품). Where no number is published, no number is given.
export type Household = { adults: number; children: number; seniors: number; infants: number; pets: number; medication: boolean; mobility: boolean };
export type KitItem = { id: string; group: string; name: string; qty: (h: Household) => string | null; note?: string; when?: (h: Household) => boolean; src: 'ready' | 'safekorea' };

export const DAYS = 3;
export const people = (h: Household) => h.adults + h.children + h.seniors + h.infants;
const L_PER_DAY = 4;     // household stock: Ready.gov one gallon (≈3.8 L) per person per day, rounded up
const CARRY_L = 3;       // carried: one day of survival drinking water (Sphere 2.5–3 L)

export const KIT: KitItem[] = [
  { id: 'water', group: '물·음식', name: '가정 비축용수', qty: (h) => `${Math.ceil(people(h) * L_PER_DAY * DAYS)} L (${people(h)}명 × ${L_PER_DAY} L × ${DAYS}일)`, note: '집에 두는 마실 물과 간단한 위생용. 72시간분 12 L를 배낭에 모두 넣으면 물만 약 12 kg이라 휴대 식수와 따로 준비합니다. 반려동물 몫은 따로.', src: 'ready' },
  { id: 'water-carry', group: '물·음식', name: '배낭 휴대 식수 (1일분)', qty: (h) => `${people(h) * CARRY_L} L (${people(h)}명 × ${CARRY_L} L, 500 mL × ${people(h) * CARRY_L * 2}병)`, note: '대피할 때 들고 나가는 1일분 생존 식수.', src: 'ready' },
  { id: 'pet-water', group: '물·음식', name: '반려동물 물·사료', qty: (h) => `${h.pets}마리 × ${DAYS}일분`, when: (h) => h.pets > 0, src: 'ready' },
  { id: 'food', group: '물·음식', name: '조리 없이 먹을 수 있는 비상식량', qty: (h) => `${people(h)}명 × ${DAYS}일분`, note: '배낭에는 에너지바·건빵·파우치처럼 가볍고 물 없이 먹는 것, 집에는 통조림·즉석밥. 짠 음식은 갈증을 늘립니다.', src: 'ready' },
  { id: 'opener', group: '물·음식', name: '수동 캔 따개·숟가락·컵', qty: () => null, src: 'ready' },
  { id: 'formula', group: '물·음식', name: '분유·젖병·기저귀', qty: (h) => `영유아 ${h.infants}명 × ${DAYS}일분`, when: (h) => h.infants > 0, src: 'ready' },
  { id: 'radio', group: '정보·조명', name: '휴대용 라디오 (건전지·수동식)', qty: () => '1대', note: '전기·통신이 끊겨도 정부 안내 방송을 듣기 위해', src: 'safekorea' },
  { id: 'flashlight', group: '정보·조명', name: '손전등', qty: (h) => `${Math.max(1, Math.ceil(people(h) / 2))}개`, src: 'ready' },
  { id: 'batteries', group: '정보·조명', name: '예비 건전지', qty: () => '라디오·손전등에 맞는 규격', src: 'ready' },
  { id: 'charger', group: '정보·조명', name: '휴대폰 충전기·보조배터리', qty: () => '1개 이상', src: 'ready' },
  { id: 'whistle', group: '정보·조명', name: '호루라기', qty: (h) => `${people(h)}개`, note: '갇혔을 때 구조 요청용', src: 'ready' },
  { id: 'firstaid', group: '건강·위생', name: '구급상자', qty: () => '1세트', src: 'safekorea' },
  { id: 'meds', group: '건강·위생', name: '복용 중인 약 · 처방전 사본', qty: () => `${DAYS}일분 이상`, when: (h) => h.medication, note: '안경·보청기 배터리 등 보조기구 포함', src: 'ready' },
  { id: 'mobility', group: '건강·위생', name: '보행 보조기구·예비 부품', qty: () => null, when: (h) => h.mobility, src: 'ready' },
  { id: 'masks', group: '건강·위생', name: '마스크 (KF94 등)', qty: (h) => `${people(h) * DAYS}장`, note: '먼지·연기 대비', src: 'ready' },
  { id: 'hygiene', group: '건강·위생', name: '물티슈·비닐봉지·끈', qty: () => null, note: '오염된 겉옷을 담아 묶을 비닐 포함', src: 'ready' },
  { id: 'sheeting', group: '건강·위생', name: '비닐 시트·테이프', qty: () => null, note: '실내 대피 시 틈 막기용', src: 'ready' },
  { id: 'blanket', group: '생활', name: '담요·우의', qty: (h) => `${people(h)}개`, src: 'safekorea' },
  { id: 'clothes', group: '생활', name: '갈아입을 옷·튼튼한 신발', qty: (h) => `${people(h)}벌`, src: 'ready' },
  { id: 'cash', group: '생활', name: '현금 (소액권)', qty: () => null, note: '카드 결제가 안 될 때', src: 'ready' },
  { id: 'docs', group: '생활', name: '신분증·보험 서류 사본 (방수 봉투)', qty: () => null, src: 'ready' },
  { id: 'map', group: '생활', name: '종이 지도 (집결 장소 표시)', qty: () => '1장', src: 'ready' },
  { id: 'gas', group: '생활', name: '휴대용 버너·부탄가스', qty: () => null, note: '실내에서 쓰지 말고 환기되는 곳에서', src: 'safekorea' },
];

export const KIT_SOURCES = {
  ready: { org: 'Ready.gov (미국 국토안보부)', title: 'Build A Kit', url: 'https://www.ready.gov/kit' },
  safekorea: { org: '행정안전부', title: '국민재난안전포털 — 비상대비 국민행동요령', url: 'https://www.safekorea.go.kr/' },
};
