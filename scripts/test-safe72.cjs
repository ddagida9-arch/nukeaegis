// SAFE72 logic tests (명령서 §23: 진단 점수 정확성, 배낭 수량·중량·비용, 데이터 무결성).
const assert = require('node:assert/strict');
const B = '../.test-build/safe72/lib/safe72/';
const D = require(B + 'diagnosis.js');
const K = require(B + 'builder.js');
const I = require(B + 'items.js');
const C = require(B + 'consultant.js');
const L = require(B + 'library.js');
const P = require(B + 'products.js');
const A = require(B + 'academy.js');
const M = require(B + 'magazine.js');
const N = require(B + 'nuclear.js');
const S = require(B + 'sources.js');
const DS = require(B + 'disasters.js');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ✓', name); };

console.log('diagnosis');
t('50 questions, unique ids, 8 areas with the 명령서 points (100 total)', () => {
  assert.equal(D.QUESTIONS.length, 50);
  assert.equal(new Set(D.QUESTIONS.map((q) => q.id)).size, 50);
  const tot = D.areaTotals();
  assert.deepEqual(tot, { water: 20, bag: 15, evac: 15, nuclear: 10, aid: 10, power: 10, family: 10, edu: 10 });
  assert.equal(D.AREAS.reduce((s, a) => s + a.points, 0), 100);
});
t('all yes = 100 / S, all no = 0 / D, empty = 0', () => {
  const yes = Object.fromEntries(D.QUESTIONS.map((q) => [q.id, 'yes']));
  const r = D.evaluate(yes);
  assert.equal(r.score, 100); assert.equal(r.grade, 'S'); assert.equal(r.gaps.length, 0); assert.equal(r.answered, 50);
  const no = Object.fromEntries(D.QUESTIONS.map((q) => [q.id, 'no']));
  assert.equal(D.evaluate(no).score, 0); assert.equal(D.evaluate(no).grade, 'D');
  assert.equal(D.evaluate({}).score, 0);
});
t('partial = half points; area sums exact', () => {
  const half = Object.fromEntries(D.QUESTIONS.map((q) => [q.id, 'partial']));
  const r = D.evaluate(half);
  assert.equal(r.score, 50);
  for (const a of r.areas) assert.equal(a.score, a.max / 2);
});
t('grade boundaries 90/80/60/40', () => {
  assert.equal(D.grade(90), 'S'); assert.equal(D.grade(89.9), 'A'); assert.equal(D.grade(80), 'A'); assert.equal(D.grade(79.5), 'B');
  assert.equal(D.grade(60), 'B'); assert.equal(D.grade(59.9), 'C'); assert.equal(D.grade(40), 'C'); assert.equal(D.grade(39.9), 'D'); assert.equal(D.grade(0), 'D');
});
t('one specific mix scores by hand', () => {
  // w1 yes (2) + b8 partial (0.5) + t1 yes (2.5) + n1 partial (1) = 6
  const r = D.evaluate({ w1: 'yes', b8: 'partial', t1: 'yes', n1: 'partial', zz: 'yes' });
  assert.equal(r.score, 6); assert.equal(r.answered, 4);
});
t('priorities = biggest loss first, max 7; missing items respect the household; cost never guessed', () => {
  const r = D.evaluate({}, { ...D.DEFAULT_HOUSEHOLD, infants: 0, pets: 0 });
  assert.equal(r.priorities.length, 7);
  assert.equal(r.priorities[0].lost, 2.5);
  assert.ok(!r.missingItems.includes('formula') && !r.missingItems.includes('pet-carrier'));
  assert.ok(D.evaluate({}, { ...D.DEFAULT_HOUSEHOLD, infants: 1 }).missingItems.includes('formula'));
  assert.equal(r.cost.known, 0); assert.equal(r.cost.unknownCount, r.missingItems.length);
  const priced = D.evaluate({}, D.DEFAULT_HOUSEHOLD, { 'water-stock': 1000, radio: 20000 });
  assert.equal(priced.cost.known, 21000); assert.equal(priced.cost.unknownCount, priced.missingItems.length - 2);
});
t('every question item id exists; every course key exists', () => {
  for (const q of D.QUESTIONS) { for (const id of q.items ?? []) assert.ok(I.itemById(id), id); if (q.course) assert.ok(A.courseByKey(q.course), q.course); }
});
t('family advice: water litres for the household', () => {
  const r = D.evaluate({}, { adults: 2, children: 2, seniors: 0, infants: 0, pets: 1, meds: true, mobility: false });
  assert.match(r.family[0], /48 L/);   // 4 people × 4 L × 3 days = 48 L home stock
  assert.match(r.family[0], /약 3 L/); // carried water stated separately
  assert.ok(r.family.some((f) => f.includes('반려동물'))); assert.ok(r.family.some((f) => f.includes('복용약')));
});

console.log('builder');
const base = { ...K.DEFAULT_INPUT, disasters: ['quake'], season: 'winter', transport: 'walk' };
t('quantities scale with the household and days', () => {
  const p = K.buildPlan({ ...base, adults: 2, days: 3 });
  const line = (id) => p.lines.find((l) => l.item.id === id);
  assert.equal(line('water-bottle').qty, 12);               // 6 × 500 mL (3 L) × 2 people, capped at 1 day
  assert.equal(line('water-stock').qty, Math.ceil((2 * 4 * 3) / 2));     // 4 L × 2 people × 3 days = 24 L → 12 bottles of 2 L at home
  assert.equal(line('water-stock').place, 'home');
  assert.equal(line('food-bar').qty, 3 * 2 * 3);
  assert.equal(line('whistle').qty, 2);
  assert.equal(line('flashlight').qty, 2);
  const p7 = K.buildPlan({ ...base, adults: 2, days: 7 });
  assert.equal(p7.lines.find((l) => l.item.id === 'water-bottle').qty, 12);
  assert.equal(p7.lines.find((l) => l.item.id === 'water-stock').qty, Math.ceil((2 * 4 * 7) / 2));
  assert.equal(p7.lines.find((l) => l.item.id === 'food-bar').qty, 3 * 2 * 3);   // bag food capped at 72 h even for 7 days
  assert.ok(!p7.lines.some((l) => l.item.id === 'stock-water'), 'no double-counted water');
});
t('members filter items; car items only with a car', () => {
  const p = K.buildPlan({ ...base, infants: 1, pets: 1, transport: 'car' });
  for (const id of ['formula', 'diapers', 'pet-food', 'car-triangle']) assert.ok(p.lines.some((l) => l.item.id === id), id);
  const q = K.buildPlan(base);
  for (const id of ['formula', 'pet-food', 'car-triangle', 'senior-meds']) assert.ok(!q.lines.some((l) => l.item.id === id), id);
});
t('weights: totals = Σ unit weight × qty; owned items excluded from totals and shortage', () => {
  const p = K.buildPlan(base);
  const bagG = p.lines.filter((l) => l.place === 'bag' && !l.owned).reduce((s, l) => s + (l.weightG ?? 0), 0);
  assert.equal(p.bagKg, Math.round(bagG / 100) / 10);
  const o = K.buildPlan({ ...base, owned: ['radio', 'flashlight'] });
  assert.ok(o.lines.find((l) => l.item.id === 'radio').owned);
  assert.ok(!o.shortage.some((l) => l.item.id === 'radio'));
  assert.ok(o.bagKg < p.bagKg);
  // the per-person bags hold exactly the bag lines
  const sumBags = p.bags.reduce((s, b) => s + b.lines.reduce((x, l) => x + l.qty, 0), 0);
  assert.equal(sumBags, p.lines.filter((l) => l.place === 'bag').reduce((s, l) => s + l.qty, 0));
});
t('overweight bags are flagged, never silently accepted', () => {
  const p = K.buildPlan({ ...base, adults: 1, carryKg: { adult: 2, child: 3, senior: 5 } });
  assert.ok(p.bags[0].over); assert.ok(p.warnings.some((w) => w.includes('휴대 한도')));
  const ok = K.buildPlan({ ...base, adults: 1, carryKg: { adult: 40, child: 3, senior: 5 } });
  assert.ok(!ok.bags[0].over);
});
t('children carry only light personal items', () => {
  const p = K.buildPlan({ ...base, adults: 1, children: 1 });
  const kid = p.bags.find((b) => b.kind === 'child');
  for (const l of kid.lines) assert.ok((I.itemById(l.id).weightG ?? 0) <= 200, l.id);
});
t('add / remove items changes qty, weight and cost', () => {
  const p = K.buildPlan(base, { radio: 25000 });
  const q = K.buildPlan(base, { radio: 25000, 'water-filter': 30000 }, { 'water-filter': 2 }, ['whistle']);
  assert.ok(!q.lines.some((l) => l.item.id === 'whistle'));
  assert.equal(q.lines.find((l) => l.item.id === 'water-filter').qty, 2);
  assert.equal(q.cost.known - p.cost.known, 60000);   // p has no filter price; q adds 2 × 30,000
  assert.equal(p.cost.known, 25000);
  assert.equal(K.buildPlan({ ...base, budget: 10000 }, { radio: 25000 }).cost.overBudget, true);
  assert.equal(K.buildPlan({ ...base, budget: 10000 }).cost.overBudget, null);   // unknown prices → not decidable
});
t('nuclear choice adds the shelter-in-place warning and decon items', () => {
  const p = K.buildPlan({ ...base, disasters: ['nuclear'] });
  assert.ok(p.warnings.some((w) => w.includes('건물 안 대피')));
  assert.ok(p.lines.some((l) => l.item.id === 'decon-bag'));
});

console.log('data');
t('item DB: unique ids, known categories, ≤ 300, no invented prices, sources on every item', () => {
  assert.equal(new Set(I.ITEMS.map((i) => i.id)).size, I.ITEMS.length);
  assert.ok(I.ITEMS.length >= 80 && I.ITEMS.length <= I.ITEM_CAPACITY);
  const cats = new Set(I.CATEGORIES.map((c) => c.key));
  assert.equal(cats.size, 18);
  for (const it of I.ITEMS) {
    assert.ok(cats.has(it.category), it.id); assert.equal(it.price, null); assert.equal(it.buyUrl, null);
    assert.ok(it.meta.sources.length > 0 && it.meta.sources.every((s) => S.SRC[s]), it.id);
  }
  for (const c of cats) assert.ok(I.ITEMS.some((i) => i.category === c), `category ${c} empty`);
});
t('no protective-equipment overclaim in item or product text', () => {
  const text = JSON.stringify(I.ITEMS) + JSON.stringify(P.PRODUCTS);
  assert.ok(!/완전(히)? (보호|차단)|방사선을 (막아 줍니다|차단합니다)|핵폭발로부터 보호합니다/.test(text));
  const nuc = P.PRODUCTS.find((p) => p.id === 'nuclear');
  assert.match(nuc.note, /보호하지 못합니다/);
});
t('products: 9 planned, no price/spec invented; on-sale needs an official URL', () => {
  assert.equal(P.PRODUCTS.length, 9);
  for (const p of P.PRODUCTS) { assert.equal(p.status, 'planned'); assert.equal(p.price, null); assert.equal(p.weightKg, null); assert.equal(p.contents, null); for (const i of p.recommendedItems) assert.ok(I.itemById(i), i); }
  const m = P.mergeProducts(P.PRODUCTS, [{ id: 'basic', status: 'on-sale', price: 1 }, { id: 'kids', status: 'on-sale', officialUrl: 'https://shop.example/kids', evil: 'x' }]);
  assert.equal(m.find((p) => p.id === 'basic').status, 'planned');
  assert.equal(m.find((p) => p.id === 'kids').status, 'on-sale');
  assert.ok(!('evil' in m.find((p) => p.id === 'kids')));
});
t('academy: 10 courses × 5 lectures = 50; videos not faked; quizzes valid', () => {
  assert.equal(A.COURSES.length, 10); assert.equal(A.LECTURE_COUNT, 50);
  for (const c of A.COURSES) { for (const l of c.lectures) assert.equal(l.video, null); for (const q of c.quiz) assert.ok(q.answer >= 0 && q.answer < q.options.length); }
  assert.equal(A.progress(A.COURSES[0], ['intro-1', 'intro-2'], true), 50);
});
t('library: 20 documents numbered 1..20', () => {
  assert.equal(L.DOCS.length, 20); assert.deepEqual(L.DOCS.map((d) => d.no), Array.from({ length: 20 }, (_, i) => i + 1));
  for (const d of L.DOCS) assert.ok(d.sections.length > 0, d.id);
});
t('nuclear: 13 topics with meta; never advises moving outside by default', () => {
  assert.equal(N.NUCLEAR_TOPICS.length, 13);
  for (const tp of N.NUCLEAR_TOPICS) { assert.ok(tp.meta.written && tp.meta.reviewed && tp.meta.scope !== undefined); for (const s of tp.meta.sources) assert.ok(S.SRC[s], s); }
  assert.ok(N.NUCLEAR_TOPICS.find((x) => x.id === 'first').body.some((l) => l.includes('건물')));
});
t('magazine: 10 categories; disasters: 10 types; sources resolve', () => {
  assert.equal(M.MAG_CATS.length, 10); assert.equal(DS.DISASTERS.length, 10); assert.equal(DS.PERIODS.length, 6);
  for (const a of M.ARTICLES) for (const s of a.meta.sources) assert.ok(S.SRC[s], s);
  for (const d of DS.DISASTERS) for (const id of d.kit) assert.ok(I.itemById(id), id);
});

console.log('consultant (rule-based)');
t('water calculation from the question', () => {
  const r = C.consult('4명 가족 7일 물은 얼마나 필요해요?');
  assert.ok(r.lines[0].includes('112 L'));   // 4 people × 4 L × 7 days
});
t('emergency words → urgent first', () => {
  const r = C.consult('지금 사이렌이 울려요 어떻게 해요');
  assert.equal(r.urgent, true); assert.equal(r.lines[0], C.URGENT_LINES[0]);
});
t('nuclear questions → shelter in a building, KI only on official instruction', () => {
  const r = C.consult('요오드 먹어야 해요? 방사능');
  assert.ok(r.lines.some((l) => l.includes('보건 당국')));
  assert.ok(r.lines.some((l) => l.includes('건물 안')));
});
t('unknown question → honest fallback, no invention', () => {
  const r = C.consult('오늘 주식 뭐 사요');
  assert.equal(r.title, '질문을 이해하지 못했어요');
  assert.ok(!C.consult('이동이 불편한 어르신').title.includes('화재'));
});

console.log(`\n${n} SAFE72 tests passed`);
