// 나만의 생존배낭 만들기 (명령서 §8) — rule-based kit generator. Pure functions; the page recomputes on every change.
// Rules:
// - Items are filtered by disaster type, household members and transport (car items only with a car).
// - Quantities scale with the household (Qty.per). Days: 'personDay' items × the evacuation days chosen.
// - Water (lib/safe72/water.ts): the bag carries 1 day of survival drinking water per person (3 L = 6 × 500 mL, Sphere
//   2.5–3 L); home stock is 4 L × people × days (Ready.gov 1 gal ≈ 3.8 L, rounded up). 72 h = 12 L ≈ 12 kg a person,
//   too heavy to carry, so personal carry water and household stock are planned separately.
// - Food: bag food is capped at 3 days (72 h) of no-cook food; longer periods go to home stock.
// - Weight: each person's bag is checked against the carry limit the user enters. Over the limit → a warning and a list of
//   what to move to home stock; the generator never recommends an overweight bag silently.
// - Cost: only registered prices (operator or user) are summed; unpriced items are counted, never guessed.
import { ITEMS, type DisasterKey, type Item, type Per } from './items';
import { CARRY_BOTTLES, FOOD, homeBottles } from './water';

export type Climate = 'spring' | 'summer' | 'autumn' | 'winter';
export type Housing = 'apartment' | 'house' | 'basement' | 'rural';
export type Transport = 'walk' | 'car' | 'public';
export type BuilderInput = {
  adults: number; children: number; seniors: number; infants: number; pets: number;
  meds: boolean; mobility: boolean; disasters: DisasterKey[]; housing: Housing; days: number; season: Climate; transport: Transport;
  carryKg: { adult: number; child: number; senior: number }; budget: number | null; owned: string[];
};

export const DEFAULT_INPUT: BuilderInput = {
  adults: 2, children: 0, seniors: 0, infants: 0, pets: 0, meds: false, mobility: false, disasters: ['nuclear', 'quake'], housing: 'apartment',
  days: 3, season: 'winter', transport: 'walk', carryKg: { adult: 8, child: 3, senior: 5 }, budget: null, owned: [],
};
/** Defaults are planning suggestions the user adjusts to their own body and health, not a medical or official standard. */
export const CARRY_NOTE = '기본 휴대 중량(성인 8 kg · 어린이 3 kg · 고령자 5 kg)은 계획용 출발값입니다. 본인의 체격·건강·이동 거리에 맞게 줄이거나 늘리세요. 메고 30분 걸어 보고 힘들면 줄이세요.';

export type Line = { item: Item; qty: number; unit: string; weightG: number | null; price: number | null; place: 'bag' | 'home' | 'car'; owned: boolean; essential: boolean };
export type Bag = { who: string; kind: 'adult' | 'child' | 'senior'; limitKg: number; kg: number; lines: { id: string; qty: number }[]; over: boolean };
export type Plan = {
  lines: Line[]; bags: Bag[]; bagKg: number; homeKg: number; carKg: number; unknownWeight: number;
  cost: { known: number; unknownCount: number; overBudget: boolean | null }; shortage: Line[]; warnings: string[]; people: number;
};

const people = (i: BuilderInput) => i.adults + i.children + i.seniors + i.infants;

function count(per: Per, n: number, i: BuilderInput): number {
  const p = people(i);
  switch (per) {
    case 'person': return n * p;
    case 'personDay': return n * p * i.days;
    case 'household': return n;
    case 'adult': return n * Math.max(1, i.adults + i.seniors);
    case 'child': return n * i.children;
    case 'senior': return n * i.seniors;
    case 'infant': return n * i.infants;
    case 'pet': return n * i.pets;
  }
}

function applies(it: Item, i: BuilderInput): boolean {
  if (it.where === 'car') return i.transport === 'car';                          // the car kit goes with the car, any disaster
  if (!it.disasters.some((d) => i.disasters.includes(d)) && it.need !== 'must') return false;
  if (it.when === 'child' && i.children + i.infants === 0) return false;
  if (it.when === 'infant' && i.infants === 0) return false;
  if (it.when === 'senior' && i.seniors === 0) return false;
  if (it.when === 'pet' && i.pets === 0) return false;
  if (it.when === 'meds' && !i.meds) return false;
  if (it.when === 'mobility' && !i.mobility) return false;
  if (it.when === 'car' && i.transport !== 'car') return false;
  if (it.id === 'stock-water') return false;                                      // the builder sizes water-stock for the whole period
  if (it.category === 'stock' && i.days < 7) return false;                      // long-term stock only for 7+ days
  if (['hand-warmer', 'hat-gloves'].includes(it.id) && i.season === 'summer' && !i.disasters.includes('weather')) return false;
  if (it.id === 'cooling' && i.season === 'winter') return false;
  return true;
}

export function buildPlan(i: BuilderInput, prices: Record<string, number> = {}, extra: Record<string, number> = {}, removed: string[] = []): Plan {
  const p = people(i);
  const lines: Line[] = [];
  for (const it of ITEMS) {
    if (removed.includes(it.id)) continue;
    const forced = extra[it.id] != null;
    if (!forced && !applies(it, i)) continue;
    let qty = forced ? extra[it.id] : Math.ceil(count(it.qty.per, it.qty.n, i));
    if (it.id === 'water-bottle') qty = Math.min(qty, CARRY_BOTTLES * p);           // carry 1 day of survival water (3 L); rest is home stock
    if (it.id === 'water-stock') qty = Math.max(0, homeBottles(p, i.days));         // 4 L × people × days in 2 L bottles (home stock)
    if (!forced && it.category === 'food' && it.where === 'bag' && it.qty.per === 'personDay' && i.days > FOOD.carryDays)
      qty = Math.ceil(it.qty.n * p * FOOD.carryDays);                               // bag food ≤ 72 h; longer periods → home stock
    if (qty <= 0) continue;
    const place: Line['place'] = it.where === 'car' ? 'car' : it.where === 'home' ? 'home' : 'bag';
    lines.push({ item: it, qty, unit: it.qty.unit, weightG: it.weightG == null ? null : it.weightG * qty, price: prices[it.id] ?? it.price,
      place, owned: i.owned.includes(it.id), essential: it.need === 'must' });
  }
  // split bag lines over people: personal items to each person, shared items to adults (heaviest first)
  const bags: Bag[] = [];
  for (let k = 0; k < i.adults; k++) bags.push({ who: `성인 ${k + 1}`, kind: 'adult', limitKg: i.carryKg.adult, kg: 0, lines: [], over: false });
  for (let k = 0; k < i.seniors; k++) bags.push({ who: `고령자 ${k + 1}`, kind: 'senior', limitKg: i.carryKg.senior, kg: 0, lines: [], over: false });
  for (let k = 0; k < i.children; k++) bags.push({ who: `어린이 ${k + 1}`, kind: 'child', limitKg: i.carryKg.child, kg: 0, lines: [], over: false });
  const carriers = bags.filter((b) => b.kind !== 'child');
  const bagLines = lines.filter((l) => l.place === 'bag' && !l.owned);
  for (const l of [...bagLines].sort((a, b) => (b.weightG ?? 0) - (a.weightG ?? 0))) {
    const unitG = l.item.weightG ?? 0;
    const personal = ['person', 'personDay'].includes(l.item.qty.per);
    if (personal && bags.length) {
      // each member carries their own share; children carry only light personal items (≤ 200 g a unit)
      const per = Math.floor(l.qty / Math.max(1, i.adults + i.seniors + i.children));
      let rest = l.qty;
      for (const b of bags) {
        if (b.kind === 'child' && unitG > 200) continue;
        const n = Math.min(rest, Math.max(per, 1));
        if (n <= 0) break;
        b.lines.push({ id: l.item.id, qty: n }); b.kg += (unitG * n) / 1000; rest -= n;
      }
      for (let k = 0; rest > 0 && carriers.length; k++, rest--) { const b = carriers[k % carriers.length]; const e = b.lines.find((x) => x.id === l.item.id); if (e) e.qty++; else b.lines.push({ id: l.item.id, qty: 1 }); b.kg += unitG / 1000; }
    } else if (carriers.length) {
      const b = [...carriers].sort((x, y) => x.kg / x.limitKg - y.kg / y.limitKg)[0];   // least loaded relative to its limit
      b.lines.push({ id: l.item.id, qty: l.qty }); b.kg += (unitG * l.qty) / 1000;
    }
  }
  for (const b of bags) { b.kg = Math.round(b.kg * 10) / 10; b.over = b.kg > b.limitKg; }
  const sum = (place: Line['place']) => Math.round(lines.filter((l) => l.place === place && !l.owned).reduce((s, l) => s + (l.weightG ?? 0), 0) / 100) / 10;
  const warnings: string[] = [];
  for (const b of bags.filter((x) => x.over)) warnings.push(`${b.who} 배낭이 약 ${b.kg} kg로 휴대 한도 ${b.limitKg} kg를 넘습니다. 무거운 물품(물·식량)을 가정 비축으로 옮기거나 선택 물품을 빼세요.`);
  if (bags.length && carriers.length === 0) warnings.push('어린이만으로는 공용 물품을 나눠 들 수 없습니다. 보호자 배낭을 함께 계획하세요.');
  if (i.infants > 0) warnings.push('영유아 물품은 보호자 배낭에 들어갑니다. 보호자 휴대 중량을 확인하세요.');
  warnings.push(`식수는 배낭에 1인 1일분(약 3 L)만 넣고, 가정 비축용수는 1인 1일 4 L × ${i.days}일로 따로 계산했습니다. 72시간분 12 L를 모두 메면 물 무게만 약 12 kg입니다.`);
  if (i.days > FOOD.carryDays) warnings.push(`비상식량은 배낭에 최대 3일분만 넣고, 나머지 ${i.days - FOOD.carryDays}일분은 가정 비축(즉석밥·통조림 등)으로 계산했습니다.`);
  if (i.disasters.includes('nuclear')) warnings.push('핵·방사능 재난에서는 배낭을 메고 멀리 이동하기보다 가까운 건물 안 대피가 우선입니다. 가정 비축이 특히 중요합니다.');
  const toBuy = lines.filter((l) => !l.owned);
  let known = 0, unknownCount = 0;
  for (const l of toBuy) { if (l.price != null) known += l.price * l.qty; else unknownCount++; }
  return {
    lines, bags, bagKg: sum('bag'), homeKg: sum('home'), carKg: sum('car'), unknownWeight: toBuy.filter((l) => l.weightG == null).length,
    cost: { known, unknownCount, overBudget: i.budget == null ? null : known > i.budget ? true : unknownCount > 0 ? null : false },
    shortage: toBuy.filter((l) => l.essential), warnings, people: p,
  };
}

/** Replacement / expiry reminders for owned items (months between checks) — used by MY SAFE72. */
export const CHECK_MONTHS: Record<string, number> = { batteries: 6, powerbank: 3, flashlight: 6, radio: 6, 'water-stock': 6, 'water-bottle': 6, firstaid: 6, 'meds-common': 6, 'meds-rx': 3, 'food-bar': 6, 'food-ready': 6, 'fire-ext': 12, dosimeter: 12 };
