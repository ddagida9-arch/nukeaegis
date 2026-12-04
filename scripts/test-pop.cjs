// Unit test for lib/pop/grid.ts with an in-memory synthetic dataset (test fixture, not population data).
//   npm run test:pop
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { PopGrid, cellAreaKm2 } = require('../.test-build/pop/lib/pop/grid.js');

const N = 120;
const files = new Map();
const bits = Buffer.alloc(8100);
const put = (lat, lon, fill) => {
  const a = new Float32Array(N * N);
  fill(a);
  files.set(`/p/t/${lat}/${lon}.bin`, zlib.deflateSync(Buffer.from(a.buffer)));
  const k = (lat + 90) * 360 + lon + 180;
  bits[k >> 3] |= 1 << (k & 7);
};
// tile (37,126): 10 people in every cell; tile (37,127): one cell of 5000 at row 60 col 0 (lat 37.4958, lon 127.0042)
put(37, 126, (a) => a.fill(10));
put(37, 127, (a) => { a[60 * N + 0] = 5000; });
files.set('/p/index.json', Buffer.from(JSON.stringify({ format: 'aegis-pop-v1', source: { name: 'T', producer: 't', epoch: '2025', licence: 'x', url: 'x' },
  res_arcsec: 30, tile_deg: 1, n: N, bbox: [120, 30, 135, 45], tiles: 2, total_population: 149000, bitset: bits.toString('base64'), built_at: 'x' })));
const fetcher = async (u) => (files.has(u) ? new Response(files.get(u)) : new Response('nope', { status: 404 }));

(async () => {
  let n = 0;
  const g = new PopGrid('/p', fetcher);
  const m = await g.init();
  assert.equal(m.tiles, 2); n++;
  assert.equal(g.cellAt(37.5, 126.5), null, 'not loaded yet → null'); n++;
  await g.ensure(37.5, 126.9, 20);
  assert.equal(g.cellAt(37.5, 126.5), 10); n++;
  assert.equal(g.cellAt(37.5, 127.5), 0, 'loaded tile, empty cell'); n++;
  assert.equal(g.cellAt(37.4958, 127.0042), 5000); n++;
  assert.equal(g.cellAt(36.5, 126.9), null, 'tile not fetched (outside ensure square)'); n++;
  await g.ensure(36.5, 126.9, 5);
  assert.equal(g.cellAt(36.5, 126.9), 0, 'tile without people → 0, no request'); n++;
  assert.equal(g.cellAt(50, 126), null, 'outside dataset bbox → null (no data)'); n++;
  const a = cellAreaKm2(37.5, 30);
  assert.ok(Math.abs(a - 0.6782) < 0.001, `cell area ${a}`); n++;
  assert.ok(Math.abs(g.density(37.5, 126.5) - 10 / a) < 1e-6); n++;
  // circle of 5 km fully inside tile (37,126): ≈ π·25 / cell area cells × 10 people
  const s = g.sumCircle(37.5, 126.5, 5);
  const expect = (Math.PI * 25 / a) * 10;
  assert.ok(Math.abs(s.pop - expect) / expect < 0.02, `${s.pop} vs ${expect}`); assert.equal(s.partial, false); n++;
  // circle around the 5000 cell picks it up exactly once
  const c = g.sumCircle(37.4958, 127.0042, 1.5);
  assert.ok(c.pop >= 5000 && c.pop < 5100, `whole 5000 cell inside (+ a few 10-person neighbours west of 127°): ${c.pop}`); n++;
  // small circle inside one 10-person cell: area-weighted, ≈ 10 · π·0.2² / cell area
  const tiny = g.sumCircle(37.504, 126.504, 0.2).pop, te = (10 * Math.PI * 0.04) / a;
  assert.ok(Math.abs(tiny - te) / te < 0.25, `tiny ${tiny} vs ${te}`); n++;
  // radius 0.68 km on uniform 10/cell → ≈ 10 · π·0.68² / a (cells-by-centre would be far off)
  const fb = g.sumCircle(37.5, 126.5, 0.68).pop, fe = (10 * Math.PI * 0.68 * 0.68) / a;
  assert.ok(Math.abs(fb - fe) / fe < 0.06, `fb ${fb} vs ${fe}`); n++;
  // straddling the dataset edge → partial flag
  await g.ensure(44.99, 130, 3);
  assert.equal(g.sumCircle(44.99, 130, 3).partial, true); n++;
  // no dataset installed → init() null
  assert.equal(await new PopGrid('/missing', fetcher).init(), null); n++;
  console.log(`pop grid: ${n} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
