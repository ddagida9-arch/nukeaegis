// Unit checks for the education-scenario visual timeline (lib/scenario/visual.ts).
const assert = require('node:assert/strict');
const v = require('../.test-build/scn/lib/scenario/visual.js');
const ref = require('../backend/seed/scenario_reference.json');
let n = 0;
const t = (name, fn) => { fn(); n++; };

t('flash', () => {
  assert.equal(v.flash(-1), 0);
  assert.equal(v.flash(0.15), 1);
  assert.ok(v.flash(3) < 0.02);
});
t('slider round trip and anchors', () => {
  assert.equal(v.sliderToTime(0), v.T_MIN);
  assert.ok(Math.abs(v.sliderToTime(0.08)) < 1e-9);
  assert.ok(Math.abs(v.sliderToTime(1) - v.T_MAX) < 1e-6);
  for (const x of [-100, -1, 0.5, 10, 600, 3600, 86400, 170000]) assert.ok(Math.abs(v.sliderToTime(v.timeToSlider(x)) - x) / Math.max(1, Math.abs(x)) < 1e-6, String(x));
  for (let i = 1; i < 100; i++) assert.ok(v.sliderToTime(i / 100) > v.sliderToTime((i - 1) / 100));
});
t('cloud rises monotonically, scales only with the visual class', () => {
  let last = 0;
  for (const s of [1, 10, 60, 300, 900]) {
    const c = v.cloud(s, 'M', 'air');
    assert.ok(c.rise >= last);
    last = c.rise;
  }
  const s = v.cloud(600, 'S', 'surface').rise, m = v.cloud(600, 'M', 'surface').rise, l = v.cloud(600, 'L', 'surface').rise;
  assert.ok(Math.abs(s / m - 0.6) < 1e-9 && Math.abs(l / m - 1.6) < 1e-9);
  assert.equal(v.cloud(0, 'M', 'air').show, false);
  assert.ok(v.cloud(7200, 'M', 'air').opacity >= 0.12);
});
t('shock ring is an illustration that ends', () => {
  assert.equal(v.shockRing(-1, 'M').show, false);
  assert.ok(v.shockRing(5, 'M').show);
  assert.equal(v.shockRing(60, 'M').show, false);
});
t('auto rate accelerates', () => {
  assert.ok(v.autoRate(0) === 1 && v.autoRate(1000) > v.autoRate(100) && v.autoRate(90000) >= v.autoRate(5000));
});
t('fmtT', () => {
  assert.equal(v.fmtT(-90), 'T−1분 30초');
  assert.equal(v.fmtT(12), 'T+12초');
  assert.equal(v.fmtT(25200), 'T+7시간 00분');
});
t('tick labels', () => {
  assert.deepEqual([-120, 0, 8, 60, 600, 3600, 176400].map(v.fmtTick), ['−2분', '0', '8초', '1분', '10분', '1시간', '49시간']);
});
t('sun date uses local solar time', () => {
  const d = v.sunDate('2026-10-29', '12:00', 126.585, 'auto');
  assert.equal(d.toISOString(), new Date(Date.UTC(2026, 9, 29, 12, 0) - (126.585 / 15) * 3600000).toISOString());
  assert.equal(v.sunDate('2026-10-29', '05:00', 0, 'night').getUTCHours(), 23);
});
t('virtual city is deterministic and bounded', () => {
  const a = v.virtualCity(), b = v.virtualCity();
  assert.deepEqual(a, b);
  assert.ok(a.length > 300 && a.every((x) => Math.hypot(x.x, x.y) <= 2620 && x.h >= 8));
});
t('cues map to actions and known sources', () => {
  const phases = new Set(ref.actions.map((a) => a.phase));
  assert.ok(ref.timeline.every((c) => phases.has(c.phase) && c.refs.every((r) => ref.sources[r])));
  assert.equal(v.activeCue(-500, ref.timeline).t_s, -120);
  assert.equal(v.activeCue(700, ref.timeline).t_s, 600);
  assert.equal(v.phaseAt(30000, ref.timeline), 'shelter');
});
console.log(`scenario: ${n} passed`);
