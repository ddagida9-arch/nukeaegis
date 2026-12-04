// Unit tests for the NUKE AEGIS 2.0 safety map and science module logic (npm run test:guide).
const assert = require('node:assert/strict');
const B = '../.test-build/guide/lib';
const geo = require(`${B}/guide/geo.js`);
const share = require(`${B}/guide/share.js`);
const ex = require(`${B}/guide/export.js`);
const sh = require(`${B}/guide/shelters.js`);
const live = require(`${B}/guide/live.js`);
const st = require(`${B}/science/stats.js`);
const fs = require('node:fs');
const path = require('node:path');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ok', name); };

t('haversine Seoul City Hall → Busan City Hall ≈ 325 km', () => {
  const d = geo.distanceM({ lat: 37.5663, lon: 126.9779 }, { lat: 35.1798, lon: 129.075 });
  assert.ok(d > 320000 && d < 330000, String(d));
  assert.equal(geo.fmtDistance(850), '850 m');
  assert.equal(geo.fmtDistance(1234), '1.23 km');
});
t('lat,lon parser validates ranges', () => {
  assert.deepEqual(geo.parseLatLon('37.55, 126.97'), { lat: 37.55, lon: 126.97 });
  assert.equal(geo.parseLatLon('95, 10'), null);
  assert.equal(geo.parseLatLon('서울'), null);
});
t('share link round-trip', () => {
  const s = { ...share.DEFAULT_STATE, lat: 37.12345, lon: 127.98765, zoom: 12.34, theme: 'dark', topic: 'indoor', burst: 'air', layers: ['shelters', 'quakes'], step: 3 };
  const d = share.decodeState(share.encodeState(s));
  assert.equal(d.lat, 37.123); assert.equal(d.lon, 127.988); assert.equal(d.zoom, 12.3);
  assert.equal(d.theme, 'dark'); assert.equal(d.topic, 'indoor'); assert.equal(d.burst, 'air'); assert.deepEqual(d.layers, ['shelters', 'quakes']); assert.equal(d.step, 3);
});
t('share link rejects injected / out-of-range values', () => {
  const d = share.decodeState('#v=1&c=999,0&z=99&t=<script>&topic=evil&b=x&l=shelters,javascript:alert(1)&s=9');
  assert.equal(d.lat, share.DEFAULT_STATE.lat); assert.equal(d.zoom, share.DEFAULT_STATE.zoom); assert.equal(d.theme, 'light');   // WHITE AEGIS 3.0: light is the default
  assert.equal(d.topic, share.DEFAULT_STATE.topic); assert.deepEqual(d.layers, ['shelters']); assert.equal(d.step, 1);
  assert.deepEqual(share.decodeState('#' + 'x'.repeat(500)), share.DEFAULT_STATE);
});
t('share link can omit the centre (privacy)', () => {
  assert.ok(!/(^|[#&])c=/.test(share.encodeState(share.DEFAULT_STATE, { includeCenter: false })));
});
t('CSV: BOM, quoting, formula neutralising', () => {
  const c = ex.toCsv([{ a: '=1+1', b: 'x,"y"', c: null }]);
  assert.ok(c.startsWith('﻿'));
  assert.ok(c.includes("'=1+1"));
  assert.ok(c.includes('"x,""y"""'));
});
t('KML escapes XML and writes lon,lat order', () => {
  const k = ex.toKml('t', [{ name: '<b>&', lat: 37.5, lon: 127, props: { 주소: 'a"b' } }], 'note');
  assert.ok(k.includes('&lt;b&gt;&amp;') && k.includes('a&quot;b') && k.includes('<coordinates>127,37.5,0</coordinates>'));
});
t('GeoJSON is RFC 7946 shaped', () => {
  const g = JSON.parse(ex.toGeoJson([{ name: 'n', lat: 1, lon: 2, props: { k: 1 } }], { title: 'x' }));
  assert.equal(g.type, 'FeatureCollection'); assert.deepEqual(g.features[0].geometry.coordinates, [2, 1]); assert.equal(g.features[0].properties.name, 'n');
});
t('official-style shelter CSV → rows (bad coordinates and empty names skipped, nothing invented)', () => {
  const text = fs.readFileSync(path.join(__dirname, 'data/fixtures/shelters-sample.csv'), 'utf8');
  const { rows, skipped, columns } = sh.rowsFromCsv(text);
  assert.equal(rows.length, 4); assert.equal(skipped, 2);
  assert.equal(columns.lat, '위도(EPSG4326)');
  const b = rows.find((r) => r[0] === '시험용 대피시설 B');
  assert.equal(b[5], null, 'missing capacity stays null');
  assert.equal(b[6], 450.5);
  assert.ok(rows.some((r) => r[0] === '시험용, 쉼표 포함'));
  assert.ok(rows.every((r) => r[9] === null), 'no row is marked as nuclear-verified');
});
t('EPSG:5174 → WGS84 matches pyproj (EPSG "Korean 1985 to WGS 84 (1)") within 5 cm across Korea', () => {
  const { epsg5174ToWgs84 } = require(path.join(__dirname, '../.test-build/guide/lib/guide/crs.js'));
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/fixtures/epsg5174-pyproj.json'), 'utf8'));
  let worst = 0;
  fx.pts.forEach(([x, y], i) => {
    const g = epsg5174ToWgs84(x, y), [lon, lat] = fx.ref[i];
    worst = Math.max(worst, Math.hypot((g.lon - lon) * 111320 * Math.cos(lat * Math.PI / 180), (g.lat - lat) * 110540));
  });
  assert.ok(worst < 0.05, `worst ${worst} m`);
});
t('national 행정안전부 file format (EPSG:5174, 영업상태명, EUC-KR) → converted rows; 폐업 excluded; no coordinates skipped', () => {
  const buf = fs.readFileSync(path.join(__dirname, 'data/fixtures/shelters-localdata-sample.csv'));
  const r = sh.rowsFromCsv(sh.decodeKorean(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
  assert.equal(r.crs, 'EPSG:5174'); assert.equal(r.rows.length, 2); assert.equal(r.excluded, 1); assert.equal(r.skipped, 1);
  const a = r.rows.find((x) => x[0] === '시험용 대피시설 가');
  assert.ok(Math.abs(a[2] - 37.5663) < 1e-5 && Math.abs(a[3] - 126.9779) < 1e-5, `${a[2]},${a[3]}`);
  assert.equal(a[1], '서울특별시 중구 세종대로 110', 'road address preferred');
  assert.equal(a[4], '공공용시설 · 지하'); assert.equal(a[5], 1200); assert.equal(a[6], 990, '시설면적, not 소재지면적');
  assert.ok(!r.rows.some((x) => x[0].includes('나')), 'closed facility is not shown');
});
t('EUC-KR decode fallback', () => {
  const buf = new Uint8Array([0xb4, 0xeb, 0xc7, 0xc7]).buffer;   // "대피" in EUC-KR
  assert.equal(sh.decodeKorean(buf), '대피');
});
t('nearest shelters sorted by distance; protection label never claims nuclear protection without a document', () => {
  const list = [sh.fromRow(['a', '', 37.0, 127.0, '', null, null, '', '', null], '11', 0), sh.fromRow(['b', '', 37.5, 127.0, '', null, null, '', '', null], '11', 1)];
  const nn = sh.nearest(list, { lat: 37.49, lon: 127.0 }, 5);
  assert.equal(nn[0].name, 'b');
  assert.equal(sh.protectionLabel(list[0]).level, 'caution');
  assert.match(sh.protectionLabel(list[0]).text, /검증 자료 없음/);
  assert.deepEqual(sh.sidoFor({ lat: 37.56, lon: 126.98 }, 1), ['11']);
});
t('Open-Meteo parse + freshness (old data is never "live")', () => {
  const now = Date.parse('2026-11-24T09:00:00Z');
  const w = live.parseOpenMeteo({ latitude: 37.56, longitude: 126.97, utc_offset_seconds: 32400, current: { time: '2026-11-24T17:45', temperature_2m: 6.1, relative_humidity_2m: 55, wind_speed_10m: 3.2, wind_direction_10m: 315, precipitation: 0, surface_pressure: 1019.4 } }, now);
  assert.equal(new Date(w.observedAt).toISOString(), '2026-11-24T08:45:00.000Z');
  assert.equal(live.freshness(w, now), 'live');
  assert.equal(live.freshness(w, now + 3 * 3600_000), 'stale');
  assert.equal(live.compass(315), '북서');
  assert.throws(() => live.parseOpenMeteo({}, now));
  assert.ok(live.weatherUrl(37.56789, 126.97654).includes('latitude=37.57'), 'coordinates rounded to 0.01°');
});
t('CEP statistics on virtual points', () => {
  assert.ok(Math.abs(st.CEP_FACTOR - 1.1774) < 1e-4);
  assert.equal(st.pWithin(1), 0.5);
  assert.ok(Math.abs(st.pWithin(2) - 0.9375) < 1e-12);
  const pts = st.sample(20000, 10, 3);
  const e = st.empiricalCep(pts);
  assert.ok(Math.abs(e - st.theoreticalCep(10)) < 0.3, String(e));
  assert.ok(Math.abs(st.fractionWithin(pts, st.theoreticalCep(10)) - 0.5) < 0.02);
  assert.deepEqual(st.sample(3, 1, 42), st.sample(3, 1, 42), 'seeded sample is reproducible');
  const a = st.estimateSpread(10, 10, 200, 1), b = st.estimateSpread(100, 10, 200, 1);
  assert.ok(a.p90 - a.p10 > b.p90 - b.p10, 'smaller samples → wider spread');
});
t('reliability and units', () => {
  assert.ok(Math.abs(st.series([0.9, 0.9]) - 0.81) < 1e-12);
  assert.ok(Math.abs(st.parallel([0.9, 0.8]) - 0.98) < 1e-12);
  assert.equal(st.toJoules(1), 4.184e12);
});
console.log(`guide: ${n} passed`);
