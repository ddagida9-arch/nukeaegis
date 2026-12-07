// /globe 공통 규칙 시험 (lib/globe/layers.ts) — npm run test:globe
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../.test-build/globe/lib/globe/layers.js');
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };

t('모양: 종류별 기본값, 색 바꾸기, hex→rgb', () => {
  assert.equal(L.styleFor('nuclear').color, '#ef4444');
  assert.equal(L.styleFor('radiation', '#123456').color, '#123456');
  assert.equal(L.styleFor('radiation', 'red').color, '#facc15');          // 잘못된 색은 무시
  assert.equal(L.styleFor('nope').color, L.KIND_STYLE.custom.color);
  assert.deepEqual(L.hexRgb('#ff8000'), [255, 128, 0]);
  assert.deepEqual(L.hexRgb('zz'), [56, 189, 248]);
});
t('GeoJSON 검사: 여러 도형, 잘못된 좌표 제외, bbox', () => {
  const c = L.sanitizeGeoJSON({ type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [127, 37] }, properties: { name: 'A', n: 1, o: { x: 1 }, f: () => 1 } },
    { type: 'Feature', geometry: { type: 'LineString', coordinates: [[126, 35], [128, 36]] }, properties: null },
    { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[126, 33], [127, 33], [127, 34], [126, 33]]] } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [200, 37] } },
    { type: 'Feature', geometry: { type: 'GeometryCollection', geometries: [] } },
    { type: 'Feature', geometry: null },
  ] });
  assert.equal(c.fc.features.length, 3); assert.equal(c.dropped, 3);
  assert.equal(c.points, 1); assert.equal(c.lines, 1); assert.equal(c.polygons, 1);
  assert.deepEqual(c.bbox, [126, 33, 128, 37]);
  assert.deepEqual(c.fc.features[0].properties, { name: 'A', n: 1 });   // 객체·함수 속성 제거
});
t('GeoJSON 검사: Feature 하나·Geometry 하나도 받음, 개수 제한', () => {
  assert.equal(L.sanitizeGeoJSON({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] } }).fc.features.length, 1);
  assert.equal(L.sanitizeGeoJSON({ type: 'MultiPoint', coordinates: [[1, 2], [3, 4]] }).points, 1);
  const many = { type: 'FeatureCollection', features: Array.from({ length: 30 }, (_, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [i, 0] } })) };
  const c = L.sanitizeGeoJSON(many, 10);
  assert.equal(c.fc.features.length, 10); assert.equal(c.truncated, true);
});
t('GeoJSON 검사: 투영 좌표·빈 자료는 알기 쉬운 오류', () => {
  assert.throws(() => L.sanitizeGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [198000, 451000] } }] }), /WGS84/);
  assert.throws(() => L.sanitizeGeoJSON({ type: 'FeatureCollection', features: [] }), /도형이 없습니다/);
  assert.throws(() => L.sanitizeGeoJSON('x'), L.GeoError);
  assert.throws(() => L.sanitizeGeoJSON({ type: 'Topology' }), /GeoJSON 형식/);
});
t('속성: 위험한 키 제거·길이 제한', () => {
  const p = JSON.parse('{"__proto__":{"x":1},"constructor":"c","name":"' + 'a'.repeat(500) + '"}');
  const c = L.sanitizeGeoJSON({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: p });
  const props = c.fc.features[0].properties;
  assert.equal(Object.prototype.hasOwnProperty.call(props, '__proto__'), false);
  assert.equal(props.constructor, undefined === props.constructor ? undefined : props.constructor);
  assert.equal(Object.keys(props).includes('constructor'), false);
  assert.equal(props.name.length, 300);
});
t('CSV → GeoJSON: 한글 열 이름, 따옴표, 잘못된 행 제외', () => {
  const c = L.csvToGeoJSON(fs.readFileSync(path.join(__dirname, 'data/fixtures/globe/stations-sample.csv'), 'utf8'));
  assert.equal(c.fc.features.length, 2); assert.equal(c.dropped, 2);
  assert.equal(c.fc.features[0].properties['측정소명'], '서울, 노원');
  assert.deepEqual(c.fc.features[0].geometry.coordinates, [127.0568, 37.6543]);
  assert.equal(L.featureTitle(c.fc.features[0].properties), '서울, 노원');
  assert.throws(() => L.csvToGeoJSON('a,b\n1,2'), /위도·경도 열/);
  assert.equal(L.csvToGeoJSON('name\tlat\tlon\nX\t35\t129').fc.features.length, 1);   // 탭 구분
  assert.deepEqual(L.splitCsvLine('a,"b ""c""",d'), ['a', 'b "c"', 'd']);
});
t('대피시설 압축 행 → 점', () => {
  const f = L.sheltersToFeatures([['시청 지하', '서울 중구', 37.566, 126.978, '', 1200, 500, '중구청', '2026-10-01', null], ['bad', '', 'x', 1]]);
  assert.equal(f.length, 1);
  assert.equal(f[0].properties.유형, '민방위 대피시설');
  assert.equal(f[0].properties.방호성능, '핵·방사선 방호 검증 자료 없음');
  assert.deepEqual(f[0].geometry.coordinates, [126.978, 37.566]);
});
t('참고 반경 원: 반지름·닫힌 고리', () => {
  const r = L.circlePolygon(129.29, 35.32, 30);
  assert.equal(r.length, 65); assert.deepEqual(r[0], r[64]);
  const R = 6371, d = (a, b) => { const k = Math.PI / 180; const x = Math.sin(((b[1] - a[1]) * k) / 2) ** 2 + Math.cos(a[1] * k) * Math.cos(b[1] * k) * Math.sin(((b[0] - a[0]) * k) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  for (const p of r) assert.ok(Math.abs(d([129.29, 35.32], p) - 30) < 0.1);
  const fc = L.ringsAround({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [129.29, 35.32] }, properties: { name: '고리' } }] }, 30);
  assert.equal(fc.features[0].properties.name, '고리 30 km');
  assert.match(fc.features[0].properties['설명'], /지자체가 고시/);
});
t('원전 자료 파일: 5개 부지, 한국 안, 이름·출처', () => {
  const g = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data/geo/nuclear-plants-kr.geojson'), 'utf8'));
  const c = L.sanitizeGeoJSON(g);
  assert.equal(c.fc.features.length, 5);
  for (const f of c.fc.features) {
    const [lon, lat] = f.geometry.coordinates;
    assert.ok(lon > 126 && lon < 130 && lat > 35 && lat < 38, f.properties.name);
    assert.ok(f.properties['좌표 출처']);
  }
});
t('설정 레이어: 허용 주소만', () => {
  const a = L.parseLayerConfig([
    { id: 'a', name: 'A', kind: 'radiation', url: '/data/geo/a.geojson', color: '#00ff00' },
    { id: 'b', url: 'https://example.org/x.json' },
    { id: 'c', url: 'javascript:alert(1)' }, { id: 'd', url: '//evil.com/x.json' }, { id: 'e', url: '/data/../secret.json' },
    { id: 'f', url: 'http://plain.example.org/x.json' }, { id: 'g', url: '/data/x.txt' },
  ]);
  assert.deepEqual(a.map((x) => x.id), ['cfg-a', 'cfg-b']);
  assert.equal(a[0].kind, 'radiation'); assert.equal(a[1].kind, 'custom'); assert.equal(a[0].color, '#00ff00');
  assert.deepEqual(L.parseLayerConfig('x'), []);
});
t('브이월드: 키 검사·WMTS·3D 스크립트 주소', () => {
  const k = 'ABCD1234-EF56-7890-ABCD-1234567890AB';
  assert.equal(L.isVworldKey(k), true); assert.equal(L.isVworldKey('short'), false); assert.equal(L.isVworldKey('a b'), false); assert.equal(L.isVworldKey('x"><script>'), false);
  assert.equal(L.vworldTileUrl(k, 'Satellite'), `https://api.vworld.kr/req/wmts/1.0.0/${k}/Satellite/{z}/{y}/{x}.jpeg`);
  assert.equal(L.vworldTileUrl(k, 'Base'), `https://api.vworld.kr/req/wmts/1.0.0/${k}/Base/{z}/{y}/{x}.png`);
  assert.equal(L.vworldMaxZoom('white'), 18); assert.equal(L.vworldMaxZoom('Satellite'), 19);
  assert.equal(L.vworld3dScript(k), `https://map.vworld.kr/js/webglMapInit.js.do?version=3.0&apiKey=${k}`);
  assert.throws(() => L.vworldTileUrl('bad', 'Base'));
});
t('카메라: 줌 ↔ 높이 왕복', () => {
  for (const [z, lat] of [[3, 0], [8, 37], [14, 37.5], [17, 60]]) {
    const h = L.zoomToHeight(z, lat);
    assert.ok(Math.abs(L.heightToZoom(h, lat) - z) < 0.01, `${z} ${lat}`);
  }
  assert.ok(L.zoomToHeight(0, 0) <= 25_000_000); assert.ok(L.zoomToHeight(22, 0) >= 150);
});
console.log(`globe: ${n} tests passed`);
