// Unit tests for the dashboard calculations (lib/dash/climateCalc.ts, lib/dash/carbonCalc.ts) and the data files.
//   npm run test:dash
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../.test-build/dash/lib/dash/climateCalc.js');
const K = require('../.test-build/dash/lib/dash/carbonCalc.js');
let n = 0;
const t = (name, fn) => { fn(); n++; };

// ---------- climate indicators on a synthetic 2-year daily series ----------
const days = (y0, y1) => { const out = []; for (let d = new Date(Date.UTC(y0, 0, 1)); d.getUTCFullYear() <= y1; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; };
const time = days(2001, 2002);
const tmax = time.map((s) => (s.slice(5, 7) === '08' ? 34 : 20));     // every August day ≥ 33 → 31 heat days/yr
const tmin = time.map((s) => (s.slice(5, 7) === '01' ? -13 : 5));     // every January day ≤ -12 → 31 cold days/yr
const prec = time.map((s) => (s.endsWith('-06-15') ? 120 : s.slice(5, 7) === '03' ? 0 : 2)); // March dry: 31-day run; one heavy day
t('heat / cold / heavy / dry / monthly', () => {
  const I = C.indicators({ time, tmax, tmin, prec });
  assert.equal(I.years, 2);
  assert.equal(I.heat, 31); assert.equal(I.cold, 31); assert.equal(I.heavy, 1); assert.equal(I.dryRun, 31);
  assert.equal(I.heatByMonth[7], 31); assert.equal(I.heatByMonth[6], 0);
  assert.ok(Math.abs(I.precip - (120 + 2 * (365 - 31 - 1))) < 1e-9);
});
t('incomplete years are ignored', () => {
  const tt = days(2001, 2001).concat(['2002-01-01']);
  assert.equal(C.indicators({ time: tt, tmax: tt.map(() => 40) }).years, 1);
});
t('ensemble and per-model delta', () => {
  assert.deepEqual(C.ensemble([1, 3, null]), { mean: 2, min: 1, max: 3, n: 2 });
  const d = C.ensembleDelta([10, 20], [12, 23]);
  assert.equal(d.mean, 2.5); assert.equal(d.min, 2); assert.equal(d.max, 3);
  assert.equal(C.ensembleDelta([100], [90], true).mean, -10);
  assert.equal(C.ensemble([null]), null);
});
t('future window clipped to the API range (≤ 2049)', () => {
  assert.deepEqual(C.futureWindow(2045), { start: 2040, end: 2049 });
  assert.deepEqual(C.futureWindow(2030), { start: 2025, end: 2034 });
  assert.equal(C.futureWindow(2050), null);
});
const climate = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data/climate.json'), 'utf8'));
t('AR6 table: only published periods, values as in the SPM', () => {
  assert.equal(C.ar6Period(2035), null); assert.equal(C.ar6Period(2070), null);
  assert.deepEqual(C.ar6Warming(climate.ar6, 'SSP5-8.5', 2090), { period: '2081-2100', best: 4.4, lo: 3.3, hi: 5.7 });
  assert.deepEqual(C.ar6Warming(climate.ar6, 'SSP2-4.5', 2050), { period: '2041-2060', best: 2.0, lo: null, hi: null });
  assert.deepEqual(climate.ar6.gmsl_2100.ssp['SSP1-1.9'], [0.38, 0.28, 0.55]);
});
t('observed series: complete years only', () => {
  const g = climate.observed.gistemp.data, c = climate.observed.co2_mlo.data;
  assert.ok(g.at(-1)[0] < new Date().getUTCFullYear());
  assert.ok(c.every(([, v]) => v > 300 && v < 500));
});

// ---------- carbon ----------
const cd = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data/carbon.json'), 'utf8'));
t('carbon file: World and the six regions exist, numbers are Mt', () => {
  for (const k of ['World', ...K.REGIONS]) assert.ok(cd.entities[k], k);
  const y = K.latestYear(cd, 'co2');
  const w = K.val(cd, 'World', 'co2', y);
  assert.ok(w > 30000 && w < 50000, String(w));
  const sumR = K.REGIONS.reduce((a, r) => a + (K.val(cd, r, 'co2', y) ?? 0), 0);
  assert.ok(sumR < w * 1.02 && sumR > w * 0.85, `regions ${sumR} vs world ${w}`);   // bunkers etc. are outside regions
});
t('ranking: countries only, sorted, shares of World', () => {
  const y = K.latestYear(cd, 'co2');
  const r = K.ranking(cd, 'co2', y, 5);
  assert.equal(r.length, 5);
  assert.ok(r.every((x) => !cd.entities[x.key].agg));
  assert.ok(r[0].value >= r[1].value);
  assert.ok(Math.abs(r[0].share - (r[0].value / K.val(cd, 'World', 'co2', y)) * 100) < 1e-9);
});
t('reduction scenario arithmetic', () => {
  const s = K.reductionScenario({ coal_co2: 100, oil_co2: 50, gas_co2: null }, { coal_co2: 50, oil_co2: 0 }, 2024, 2034);
  assert.equal(s.baseline, 150); assert.equal(s.after, 100);
  assert.ok(Math.abs(s.reductionPct - 33.333) < 0.01);
  assert.equal(s.years.length, 11); assert.equal(s.path[0], 150); assert.equal(s.path.at(-1), 100);
  assert.ok(Math.abs(s.cumulativeAvoided - 50 * 5.5) < 1e-9);     // linear: average 25 Mt/yr over 11 points
  const z = K.reductionScenario({ coal_co2: 10 }, { coal_co2: 250 }, 2024, 2030);
  assert.equal(z.after, 0, 'cuts are clamped to 100 %');
});
t('change() and missing years', () => {
  assert.equal(K.change(cd, 'World', 'co2', 1990), null);
  assert.equal(K.val(cd, 'NOPE', 'co2', 2000), null);
});
console.log(`dash: ${n} passed`);
