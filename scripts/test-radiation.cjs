// Unit checks for /radiation colour scales (lib/radiation/scale.ts).
const assert = require('node:assert/strict');
const s = require('../.test-build/rad/lib/radiation/scale.js');
assert.equal(s.doseColor(null), '#64748b');
assert.equal(s.doseColor(80), '#22c55e');
assert.equal(s.doseColor(150), '#84cc16');
assert.equal(s.doseColor(5e6), '#a21caf');
assert.deepEqual(s.logColor(0, 100), [0, 0, 0, 0]);                 // zero → transparent
assert.deepEqual(s.logColor(0.001, 100), [0, 0, 0, 0]);             // below vmax·1e-4 → transparent
const lo = s.logColor(0.02, 100), hi = s.logColor(100, 100);
assert.ok(lo[3] > 0 && hi[3] > lo[3] && hi[0] > lo[0]);             // more opaque and redder toward vmax
assert.deepEqual(s.logTicks(100).map((x) => +x.toPrecision(3)), [0.01, 0.1, 1, 10, 100]);
assert.equal(s.spreadAlpha(null, 1), null);
assert.equal(s.spreadAlpha(10, 3), 0.24);
assert.equal(s.spreadAlpha(10, 100), 0.8);
assert.equal(s.fmtNum(null), '—');
assert.equal(s.fmtNum(123456), '1.23e+5');
console.log('radiation ui: ok');
