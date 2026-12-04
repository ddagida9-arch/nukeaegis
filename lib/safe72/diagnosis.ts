// AI 생존 준비도 진단 (명령서 §7): 50 questions in 8 areas, 100 points. Pure, deterministic scoring (rule-based; "AI" in
// the menu name refers to the automatic analysis of the answers — no AI model is called and none is claimed).
// Answer values: yes = full points, partial = half, no / unknown = 0. Area weights are the 명령서's table.
import { WATER, homeLiters } from './water';
import { ITEMS, itemById } from './items';

export type AreaKey = 'water' | 'bag' | 'evac' | 'nuclear' | 'aid' | 'power' | 'family' | 'edu';
export type Area = { key: AreaKey; name: string; points: number };
export const AREAS: Area[] = [
  { key: 'water', name: '식수 및 비상식량', points: 20 },
  { key: 'bag', name: '생존배낭 준비', points: 15 },
  { key: 'evac', name: '대피계획 및 대피시설', points: 15 },
  { key: 'nuclear', name: '핵·방사능 재난 이해', points: 10 },
  { key: 'aid', name: '응급처치 및 위생', points: 10 },
  { key: 'power', name: '전력·조명·통신', points: 10 },
  { key: 'family', name: '가족 비상계획', points: 10 },
  { key: 'edu', name: '재난 대응 교육', points: 10 },
];

/** items: SAFE72 item ids that close the gap · course: academy course key · when: only asked if the household has … */
export type Question = { id: string; area: AreaKey; text: string; w: number; items?: string[]; course?: string; tip: string };

const Q = (id: string, area: AreaKey, w: number, text: string, tip: string, items?: string[], course?: string): Question => ({ id, area, w, text, tip, items, course });

export const QUESTIONS: Question[] = [
  // 식수 및 비상식량 — 10 × 2 = 20
  Q('w1', 'water', 2, '가족 모두가 3일 동안 쓸 가정 비축용수(1인 1일 4 L, 1인 12 L)를 집에 준비해 두었나요?', '1인 1일 4 L × 3일(1인 12 L)을 먼저 채우세요. 배낭 휴대 식수(1일분 약 3 L)와는 따로입니다.', ['water-stock'], 'kit'),
  Q('w2', 'water', 2, '7일 이상 버틸 물을 비축했나요?', '3일분을 채운 뒤 7일분으로 늘리세요.', ['stock-water'], 'longterm'),
  Q('w3', 'water', 2, '물 유통기한을 확인하고 바꿔 넣는 날을 정해 두었나요?', '선입선출: 먼저 산 물부터 마시고 새로 채웁니다.', [], 'longterm'),
  Q('w4', 'water', 2, '조리 없이 먹을 수 있는 비상식량이 가족 3일분 있나요?', '배낭에는 에너지바·파우치처럼 가볍고 물 없이 먹는 것, 집에는 즉석밥·통조림으로 3일분.', ['food-ready', 'food-bar'], 'kit'),
  Q('w5', 'water', 2, '7일 이상의 식량을 순환 비축하고 있나요?', '평소 먹는 것을 조금 더 사서 먹고 채우세요.', ['food-can', 'stock-rice'], 'longterm'),
  Q('w6', 'water', 2, '수동 캔 따개·수저 등 먹는 도구를 함께 두었나요?', '통조림 옆에 캔 따개를 두세요.', ['can-opener', 'utensil'], 'kit'),
  Q('w7', 'water', 2, '아기·어르신·알레르기 등 가족 특수 식단을 고려했나요?', '가족마다 먹을 수 있는 음식이 다릅니다.', ['formula', 'kid-snack'], 'family'),
  Q('w8', 'water', 2, '급수차에서 물을 받을 물통이 있나요?', '접이식 물통이면 보관이 쉽습니다.', ['water-jerrycan'], 'longterm'),
  Q('w9', 'water', 2, '물을 소독·정수할 방법(정수 필터·소독제)을 알고 있나요?', '제품 설명서대로 사용법을 익혀 두세요.', ['water-filter', 'water-tablet'], 'longterm'),
  Q('w10', 'water', 2, '식량·물을 바닥에서 띄워 서늘한 곳에 보관하나요?', '직사광선·고온을 피하세요.', [], 'longterm'),
  // 생존배낭 준비 — 15
  Q('b1', 'bag', 2, '집을 떠날 때 바로 들고 나갈 비상배낭이 있나요?', '현관 근처에 두세요.', ['water-bottle', 'food-bar'], 'kit'),
  Q('b2', 'bag', 2, '배낭 무게가 메고 걸을 수 있을 만큼 가벼운가요?', '들 수 없는 배낭은 쓸모가 없습니다. 무거운 물은 가정 비축으로.', [], 'kit'),
  Q('b3', 'bag', 2, '배낭에 구급용품과 복용약이 들어 있나요?', '처방약은 며칠분을 따로 챙기세요.', ['firstaid', 'meds-rx'], 'firstaid'),
  Q('b4', 'bag', 2, '배낭에 손전등·라디오·예비 건전지가 있나요?', '정전·통신 두절에 대비합니다.', ['flashlight', 'radio', 'batteries'], 'kit'),
  Q('b5', 'bag', 2, '배낭에 신분증 사본·현금·비상연락 카드가 있나요?', '방수 봉투에 넣으세요.', ['docs', 'cash', 'contact-card'], 'kit'),
  Q('b6', 'bag', 2, '갈아입을 옷·보온 담요·우의가 있나요?', '젖거나 오염된 옷을 바꿔 입을 수 있게.', ['clothes', 'emergency-blanket', 'poncho'], 'kit'),
  Q('b7', 'bag', 2, '6개월마다 배낭 내용물(유통기한·배터리)을 점검하나요?', 'MY SAFE72의 점검 일정을 쓰세요.', [], 'kit'),
  Q('b8', 'bag', 1, '가족 구성원마다 자기 배낭(또는 역할)이 정해져 있나요?', '어린이는 가벼운 개인 물품만.', [], 'family'),
  // 대피계획 및 대피시설 — 15
  Q('e1', 'evac', 2, '집·직장 근처의 민방위 대피시설 위치를 알고 있나요?', '전국 대피시설 찾기에서 확인하세요.', [], 'shelter'),
  Q('e2', 'evac', 2, '대피시설까지 실제로 걸어가 본 적이 있나요?', '밤·비 오는 날의 경로도 생각해 두세요.', [], 'shelter'),
  Q('e3', 'evac', 2, '민방위 대피시설과 핵방호 성능이 확인된 시설이 다르다는 것을 알고 있나요?', '일반 지하주차장은 핵벙커가 아닙니다.', [], 'shelter'),
  Q('e4', 'evac', 2, '집 안에서 실내 대피할 가장 안전한 장소(창문 없는 중앙·지하)를 정했나요?', '바깥과 나 사이에 벽이 많을수록 좋습니다.', ['plastic-sheet'], 'nuclear'),
  Q('e5', 'evac', 2, '가족이 흩어졌을 때 만날 집결 장소(동네 안·동네 밖)를 정했나요?', '가족 대비 계획에 적어 두세요.', [], 'family'),
  Q('e6', 'evac', 2, '종이 지도에 대피 경로와 집결 장소를 표시해 두었나요?', '휴대폰이 꺼져도 볼 수 있게.', ['map'], 'family'),
  Q('e7', 'evac', 2, '가스·전기·수도 차단 방법과 위치를 알고 있나요?', '렌치를 밸브 근처에 두세요.', ['wrench'], 'natural'),
  Q('e8', 'evac', 1, '반려동물·이동이 불편한 가족의 대피 방법을 정했나요?', '대피소의 반려동물 수용 여부를 미리 확인하세요.', ['pet-carrier', 'mobility-aid'], 'family'),
  // 핵·방사능 — 5 × 2 = 10
  Q('n1', 'nuclear', 2, '핵 경보가 울리면 밖으로 멀리 가기보다 가까운 건물 안으로 들어가야 한다는 것을 알고 있나요?', '들어가고, 머물고, 듣기.', [], 'nuclear'),
  Q('n2', 'nuclear', 2, '실내 대피 시 최소 24시간 머무는 것이 기본이라는 것을 알고 있나요?', '공식 안내가 있으면 그에 따릅니다.', [], 'nuclear'),
  Q('n3', 'nuclear', 2, '실내에 들어온 뒤 겉옷을 벗고 비누와 물로 씻는 방법을 알고 있나요?', '손 소독제로는 지워지지 않습니다.', ['decon-bag', 'soap'], 'nuclear'),
  Q('n4', 'nuclear', 2, '마스크·우의가 방사선을 막지 못한다는 것을 알고 있나요?', '장비보다 건물 안 대피가 우선입니다.', [], 'nuclear'),
  Q('n5', 'nuclear', 2, '배터리·수동 라디오로 정부 안내를 들을 수 있나요?', '정전에도 들을 수 있게.', ['radio'], 'nuclear'),
  // 응급처치 및 위생 — 10
  Q('a1', 'aid', 2, '집에 구급상자가 있고 내용물을 알고 있나요?', '유효기간도 확인하세요.', ['firstaid'], 'firstaid'),
  Q('a2', 'aid', 2, '심폐소생술(CPR)이나 기본 응급처치를 배운 적이 있나요?', '대한적십자사 등에서 교육을 받을 수 있습니다.', [], 'firstaid'),
  Q('a3', 'aid', 2, '물 없이 쓸 위생용품(물티슈·간이 화장실)을 준비했나요?', '단수·실내 대피 중 필요합니다.', ['wipes', 'toilet'], 'longterm'),
  Q('a4', 'aid', 2, '보건용 마스크를 가족 수만큼 여유 있게 두었나요?', '먼지·연기·감염병 대비.', ['mask-kf94'], 'kit'),
  Q('a5', 'aid', 2, '가족의 복용약 목록과 의료정보를 적어 두었나요?', '의료정보 카드를 만드세요.', ['senior-meds', 'meds-rx'], 'family'),
  // 전력·조명·통신 — 10
  Q('p1', 'power', 2, '가족 수만큼 손전등이나 헤드랜턴이 있나요?', '촛불은 화재 위험.', ['flashlight', 'headlamp'], 'longterm'),
  Q('p2', 'power', 2, '보조배터리를 늘 충전해 두나요?', '3개월마다 확인하세요.', ['powerbank', 'cable'], 'longterm'),
  Q('p3', 'power', 2, '휴대폰 없이 정부 방송을 들을 라디오가 있나요?', '건전지·수동식.', ['radio'], 'kit'),
  Q('p4', 'power', 2, '재난문자 수신 설정이 켜져 있나요?', '휴대폰 설정에서 긴급재난문자를 켜 두세요.', [], 'intro'),
  Q('p5', 'power', 2, '호루라기 등 구조 요청 수단이 있나요?', '갇혔을 때 힘을 아낄 수 있습니다.', ['whistle'], 'kit'),
  // 가족 비상계획 — 10
  Q('f1', 'family', 2, '가족 비상연락망(멀리 사는 연락 담당자 포함)을 만들었나요?', '재난 지역 안에서는 통화가 어려울 수 있습니다.', ['contact-card'], 'family'),
  Q('f2', 'family', 2, '가족과 비상계획을 함께 이야기하고 연습했나요?', '1년에 한 번 이상.', [], 'family'),
  Q('f3', 'family', 2, '아이가 보호자 연락처를 외우거나 카드로 갖고 있나요?', '아이 가방에 연락처 카드.', ['kid-id'], 'family'),
  Q('f4', 'family', 2, '어르신·장애가 있는 가족의 대피를 도울 사람을 정했나요?', '이웃·지인과 지원망을 만드세요.', [], 'family'),
  Q('f5', 'family', 2, '중요 서류 사본을 방수 봉투와 휴대폰에 보관했나요?', '개인정보 보관에 주의.', ['docs'], 'family'),
  // 재난 대응 교육 — 4 × 2.5 = 10
  Q('t1', 'edu', 2.5, '정부 비상시 국민행동요령을 읽어 본 적이 있나요?', '국민재난안전포털·NUKE AEGIS 지금 할 일.', [], 'intro'),
  Q('t2', 'edu', 2.5, '민방위·대피 훈련에 참여해 본 적이 있나요?', 'NUKE AEGIS 대피 훈련으로 연습할 수 있습니다.', [], 'shelter'),
  Q('t3', 'edu', 2.5, '지진·화재 시 행동요령을 설명할 수 있나요?', '생존 아카데미 지진·화재·침수 과정.', [], 'natural'),
  Q('t4', 'edu', 2.5, '공식 재난정보 채널(재난문자·국민재난안전포털·라디오)을 알고 있나요?', '소문보다 공식 발표.', [], 'intro'),
];

export type Answer = 'yes' | 'partial' | 'no' | 'unknown';
export const ANSWER_LABEL: Record<Answer, string> = { yes: '예', partial: '일부', no: '아니오', unknown: '모름' };
const VALUE: Record<Answer, number> = { yes: 1, partial: 0.5, no: 0, unknown: 0 };

export type Household = { adults: number; children: number; seniors: number; infants: number; pets: number; meds: boolean; mobility: boolean };
export const DEFAULT_HOUSEHOLD: Household = { adults: 2, children: 0, seniors: 0, infants: 0, pets: 0, meds: false, mobility: false };

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';
export function grade(score: number): Grade {
  if (score >= 90) return 'S';
  if (score >= 80) return 'A';
  if (score >= 60) return 'B';
  if (score >= 40) return 'C';
  return 'D';
}
export const GRADE_TEXT: Record<Grade, string> = {
  S: '준비가 매우 잘 되어 있습니다. 정기 점검으로 유지하세요.',
  A: '준비가 잘 되어 있습니다. 남은 빈칸을 채우세요.',
  B: '기본은 갖췄습니다. 우선순위 항목부터 보완하세요.',
  C: '준비가 부족합니다. 물·식량·배낭부터 시작하세요.',
  D: '준비를 시작할 단계입니다. 오늘 3가지만 먼저 해 보세요.',
};

export type AreaScore = { key: AreaKey; name: string; score: number; max: number; pct: number };
export type Gap = { q: Question; lost: number };
export type Result = {
  score: number; grade: Grade; areas: AreaScore[]; answered: number; total: number;
  gaps: Gap[]; priorities: Gap[]; missingItems: string[]; courses: string[]; family: string[];
  cost: { known: number; unknownCount: number };
};

const round1 = (v: number) => Math.round(v * 10) / 10;

/** prices: user/operator registered prices by item id (KRW). Items without a price are counted, never guessed. */
export function evaluate(answers: Record<string, Answer>, hh: Household = DEFAULT_HOUSEHOLD, prices: Record<string, number> = {}): Result {
  const areas: AreaScore[] = AREAS.map((a) => {
    const qs = QUESTIONS.filter((q) => q.area === a.key);
    const got = qs.reduce((s, q) => s + q.w * VALUE[answers[q.id] ?? 'unknown'], 0);
    return { key: a.key, name: a.name, score: round1(got), max: a.points, pct: Math.round((got / a.points) * 100) };
  });
  const score = round1(areas.reduce((s, a) => s + a.score, 0));
  const gaps: Gap[] = QUESTIONS.map((q) => ({ q, lost: q.w * (1 - VALUE[answers[q.id] ?? 'unknown']) })).filter((g) => g.lost > 0);
  // priority: biggest point loss first; ties → the weaker area first, then the question order
  const areaPct = Object.fromEntries(areas.map((a) => [a.key, a.pct]));
  const priorities = [...gaps].sort((a, b) => b.lost - a.lost || areaPct[a.q.area] - areaPct[b.q.area] || QUESTIONS.indexOf(a.q) - QUESTIONS.indexOf(b.q)).slice(0, 7);
  const applies = (id: string) => {
    const it = itemById(id);
    if (!it?.when) return !!it;
    return ({ child: hh.children > 0, infant: hh.infants > 0, senior: hh.seniors > 0, pet: hh.pets > 0, meds: hh.meds, mobility: hh.mobility, car: true } as const)[it.when];
  };
  const missingItems = [...new Set(gaps.flatMap((g) => g.q.items ?? []))].filter(applies);
  const courses = [...new Set(priorities.map((g) => g.q.course).filter((c): c is string => !!c))];
  const family: string[] = [];
  const people = hh.adults + hh.children + hh.seniors + hh.infants;
  family.push(`가족 ${people}명 기준 가정 비축 식수는 3일 ${homeLiters(people, 3)} L, 7일 ${homeLiters(people, 7)} L입니다(1인 1일 ${WATER.homeL} L). 배낭 휴대 식수는 1인 1일분 약 ${WATER.surviveL} L로 따로 준비하세요.`);
  if (hh.infants > 0) family.push('영유아가 있습니다: 분유·젖병·기저귀를 배낭과 가정 비축에 모두 넣으세요.');
  if (hh.children > 0) family.push('어린이가 있습니다: 아이 가방에 보호자 연락처 카드를 넣고, 집결 장소를 함께 연습하세요.');
  if (hh.seniors > 0) family.push('어르신이 있습니다: 복용약 목록·의료정보 카드를 만들고, 대피를 도울 사람을 정하세요.');
  if (hh.meds) family.push('복용약이 있는 가족이 있습니다: 며칠분 여유 약과 처방전 사본을 배낭에 넣으세요(의사와 상의).');
  if (hh.mobility) family.push('이동이 불편한 가족이 있습니다: 보조기구 예비 부품과 대피 지원자를 정하세요.');
  if (hh.pets > 0) family.push('반려동물이 있습니다: 사료·물·이동장을 준비하고, 반려동물 동반 가능한 대피 장소를 확인하세요.');
  let known = 0, unknownCount = 0;
  for (const id of missingItems) { if (prices[id] != null && Number.isFinite(prices[id])) known += prices[id]; else unknownCount++; }
  return { score, grade: grade(score), areas, answered: Object.keys(answers).filter((k) => QUESTIONS.some((q) => q.id === k)).length, total: QUESTIONS.length,
    gaps, priorities, missingItems, courses, family, cost: { known, unknownCount } };
}

/** Sanity: area totals equal the 명령서 table (checked by the unit test). */
export const areaTotals = () => Object.fromEntries(AREAS.map((a) => [a.key, QUESTIONS.filter((q) => q.area === a.key).reduce((s, q) => s + q.w, 0)]));
export const ALL_ITEM_IDS = new Set(ITEMS.map((i) => i.id));
