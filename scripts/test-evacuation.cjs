// Unit checks for lib/evacuation/geo.ts
const assert = require('node:assert/strict');
const g = require('../.test-build/evac/lib/evacuation/geo.js');
const line = [[127.0, 37.0], [127.01, 37.0], [127.01, 37.01]];
assert.deepEqual(g.along(line, 0), [127.0, 37.0]);
assert.deepEqual(g.along(line, 1), [127.01, 37.01]);
const mid = g.along(line, 0.5);
const d1 = g.haversine(127, 37, 127.01, 37), d2 = g.haversine(127.01, 37, 127.01, 37.01);
assert.ok(Math.abs(g.haversine(127, 37, ...mid) - (d1 + d2) / 2) < 1 || Math.abs(mid[0] - 127.01) < 1e-9);   // half-way along the path, not the chord
assert.equal(g.movedEnough(null, { lat: 1, lon: 1 }), true);
assert.equal(g.movedEnough({ lat: 37, lon: 127 }, { lat: 37.0001, lon: 127 }), false);
assert.equal(g.movedEnough({ lat: 37, lon: 127 }, { lat: 37.001, lon: 127 }), true);
assert.equal(g.fmtDist(950), '950 m');
assert.equal(g.fmtDist(1530), '1.5 km');
assert.equal(g.fmtMin(30), '1분 미만');
assert.equal(g.fmtMin(61), '2분');
assert.deepEqual(g.parseLatLon('37.56, 126.97'), { lat: 37.56, lon: 126.97 });
assert.equal(g.parseLatLon('127, 37.5'), { lat: 127, lon: 37.5 } && null);
const mem = new Map();
const store = { setItem: (k, v) => mem.set(k, v), getItem: (k) => mem.get(k) ?? null, removeItem: (k) => mem.delete(k) };
g.saveLast({ a: 1 }, store);
const back = g.loadLast(store);
assert.deepEqual(back.data, { a: 1 });
assert.ok(Date.parse(back.savedAt) > 0);
g.clearLast(store);
assert.equal(g.loadLast(store), null);
console.log('evacuation ui: ok');
