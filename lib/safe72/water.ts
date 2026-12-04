// SAFE72 — 식수·비상식량 기준 (one place for every water / food figure shown in SAFE72, /prepare and the guide).
// Figures and their sources (checked 2026-11-30):
//   3 L   Sphere Handbook, water supply standard 1 — survival needs (drinking and food) 2.5–3 L per person per day.
//   4 L   Ready.gov "Build A Kit" — one gallon (≈3.8 L) per person per day; rounded up to 4 L for planning. 72 h → 12 L.
//   15 L  Sphere Handbook — at least 15 L per person per day for drinking, cooking and personal hygiene (household level).
//   25 L  민방위 비상급수시설 확보기준 — 1인 1일 25 L (음용수 9 L + 생활용수 16 L), as published by local governments.
//         This is the civil-defence emergency water-supply standard; no separate official "nuclear shelter design" figure
//         was found, so SAFE72 shows it as a planning reference for shelters and long stays, not as a design code.
// Carry rule: a personal bag holds one day of survival drinking water (3 L = 6 × 500 mL, about 3 kg). The rest of the
// 4 L/day household figure stays at home — 12 L for 72 hours would weigh about 12 kg in the bag on its own.
import { meta } from './sources';

export const WATER = {
  surviveL: 3,      // 기본 생존 수분 (Sphere 2.5–3 L)
  homeL: 4,         // 가정 비축 (Ready.gov 1 gal ≈ 3.8 L → 4 L)
  shelterL: 15,     // 대피생활 기본용수 (Sphere 최소)
  civilL: 25,       // 민방위 비상급수 (음용 9 + 생활 16)
  civilDrinkL: 9,
  civilUseL: 16,
  carryDays: 1,     // 배낭에는 1일분 생존 식수만
  bottleMl: 500,
  stockBottleL: 2,
} as const;

/** 500 mL bottles a person carries: one day of survival drinking water. */
export const CARRY_BOTTLES = (WATER.surviveL * WATER.carryDays * 1000) / WATER.bottleMl;   // 6

/** Household stock in litres (4 L × people × days). */
export const homeLiters = (people: number, days: number) => Math.ceil(people * WATER.homeL * days);
/** 2 L bottles for the household stock. */
export const homeBottles = (people: number, days: number) => Math.ceil(homeLiters(people, days) / WATER.stockBottleL);
/** Water carried in bags, litres. */
export const carryLiters = (people: number) => people * WATER.surviveL * WATER.carryDays;

export type WaterTier = { key: string; litres: number; title: string; use: string; basis: string; source: string };

export const WATER_TIERS: WaterTier[] = [
  { key: 'survive', litres: WATER.surviveL, title: '기본 생존 수분 확보', use: '식수 중심의 비상계획 기준 · 생존배낭 1일분',
    basis: 'Sphere 기준 생존 음용량(마시는 물·음식 수분) 1인 1일 2.5–3 L', source: 'sphere' },
  { key: 'home', litres: WATER.homeL, title: '가정 재난 대비 비축', use: `72시간 대비 1인당 ${WATER.homeL * 3} L 확보`,
    basis: 'Ready.gov 1인 1일 1갤런(약 3.8 L)을 계획용으로 4 L로 올림', source: 'ready_kit' },
  { key: 'shelter', litres: WATER.shelterL, title: '기본 재난 대피생활', use: '마시기·조리·개인위생을 포함한 최소 생활용수',
    basis: 'Sphere 최소 기준 1인 1일 15 L 이상', source: 'sphere' },
  { key: 'civil', litres: WATER.civilL, title: '대피시설·장기 대피 계획 참고', use: `음용수 ${WATER.civilDrinkL} L + 생활용수 ${WATER.civilUseL} L`,
    basis: '대한민국 민방위 비상급수시설 확보기준 1인 1일 25 L 준용', source: 'civil_water' },
];

export const WATER_SPLIT_NOTE =
  `72시간 생존배낭에 ${WATER.homeL * 3} L를 모두 넣으면 물 무게만 약 ${WATER.homeL * 3} kg입니다. 배낭에는 1인 1일분 생존 식수(약 ${WATER.surviveL} L, 500 mL × ${CARRY_BOTTLES}병)만 넣고, 나머지는 가정 비축용수로 따로 준비하세요.`;

export const WATER_META = meta(['sphere', 'ready_kit', 'civil_water'], '개인 휴대 식수와 가정 비축용수 계획',
  '더운 날씨, 임신·수유, 환자·영유아는 더 많은 물이 필요합니다. 15 L·25 L는 대피 생활 전체 용수 기준이며 개인이 모두 휴대하는 양이 아닙니다.');

/** 비상식량 — carry vs home stock. */
export const FOOD = {
  carryDays: 3,   // 배낭 식량은 최대 72시간분
};
export const FOOD_LINES = {
  carry: [
    '배낭: 조리·물 없이 바로 먹는 식품 최대 3일분(에너지바·건빵·레토르트 파우치).',
    '가볍고 포장이 튼튼한 것을 고르고, 짠 음식은 줄입니다(물 소비가 늘어납니다).',
  ],
  home: [
    '가정 비축: 평소 먹는 음식을 조금 더 사서 먹고 채우는 순환 비축으로 7일 이상.',
    '조리에 물·연료가 많이 드는 식품(쌀·면)은 물 비축량과 함께 계획합니다.',
    '영유아(분유·이유식), 어르신(부드러운 음식), 식품 알레르기·질환이 있는 가족 몫을 따로 챙깁니다.',
  ],
};
