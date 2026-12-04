// Unit checks for the weather colour scales used by the map rasters, arrows and legends.
const assert = require('node:assert/strict');
const cm = require('../.test-build/wx/components/monitor/weather/colormaps.js');
assert.deepEqual(cm.color(cm.WIND, -5).slice(0, 3), [98, 113, 183]);          // clamps below the first stop
assert.deepEqual(cm.color(cm.WIND, 99).slice(0, 3), [120, 40, 160]);          // clamps above the last stop
const mid = cm.color(cm.WIND, 1.5);                                           // halfway between 0 and 3 m/s
assert.deepEqual(mid.slice(0, 3).map(Math.round), [78, 137, 193]);
assert.equal(cm.color(cm.PRECIP, 0)[3], 0);                                   // no precipitation → transparent
assert.equal(cm.color(cm.PRECIP, 5)[3], 1);
assert.equal(cm.css(cm.TEMP, 0), 'rgb(120,210,230)');
for (const k of ['speed10', 't2m_c', 'msl_hpa', 'tp_mm', 'gust_ms']) {
  const s = cm.SCALES[k];
  assert.ok(s, k);
  const t = cm.ticks(s);
  assert.ok(t.every((v, i) => i === 0 || v > t[i - 1]), `${k} stops ascending`);
}
console.log('weather ui: ok');
