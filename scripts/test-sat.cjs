// GLOBAL WATCH 위성 관측 계산 시험 (lib/sat/logic.ts) — 실제 응답 표본(SWPC·EONET 2026-12-07)과 합성 표본(CEMS·FIRMS)
//   npm run test:sat
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../.test-build/sat/lib/sat/logic.js');
const fx = (f) => fs.readFileSync(path.join(__dirname, 'data/fixtures/sat', f), 'utf8');
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };

/* ---------- 공통 ---------- */
t('parseUtc: 시간대 없는 시각은 UTC', () => {
  assert.equal(L.parseUtc('2026-11-20T14:51:00'), Date.UTC(2026, 10, 20, 14, 51));
  assert.equal(L.parseUtc('2026-12-06 18:46:42.973'), Date.UTC(2026, 11, 6, 18, 46, 42, 973));
  assert.equal(L.parseUtc('2026-12-07T04:34:00Z'), Date.UTC(2026, 11, 7, 4, 34));
  assert.equal(L.parseUtc(''), null); assert.equal(L.parseUtc('nope'), null); assert.equal(L.parseUtc(5), null);
});
t('WKT point / bbox', () => {
  assert.deepEqual(L.parseWktPoint('POINT (-79.62 -2.11)'), [-79.62, -2.11]);
  assert.equal(L.parseWktPoint('POINT (200 1)'), null);
  assert.equal(L.parseWktPoint('LINESTRING (1 2, 3 4)'), null);
  assert.deepEqual(L.parseWktBBox('POLYGON ((-79.9 -2.4, -79.3 -2.4, -79.3 -1.8, -79.9 -2.4))'), [-79.9, -2.4, -79.3, -1.8]);
  assert.deepEqual(L.parseWktBBox('MULTIPOLYGON (((1 2, 3 4, 1 2)), ((-5 -6, 0 0, -5 -6)))'), [-5, -6, 3, 4]);
  assert.equal(L.parseWktBBox('POINT (1 2)'), null);
});

/* ---------- 1) CEMS ---------- */
t('CEMS 발동 목록: 잘못된 코드·좌표 제외, 최신순', () => {
  const a = L.normalizeCemsList(JSON.parse(fx('cems-list.json')));
  assert.equal(a.length, 2);
  assert.equal(a[0].code, 'EMSR937'); assert.equal(a[1].code, 'EMSR936');
  assert.equal(a[1].categoryKo, '홍수'); assert.equal(a[0].categoryKo, '산사태');
  assert.deepEqual(a[1].countries, ['Ecuador']);
  assert.equal(a[1].nProducts, 3); assert.equal(a[1].closed, true);
  assert.ok(Math.abs(a[1].lat + 2.1198) < 1e-3);
  assert.deepEqual(L.normalizeCemsList(null), []); assert.deepEqual(L.normalizeCemsList({ results: 'x' }), []);
});
t('CEMS 상세: 허용 호스트만, 경로 우회 차단, 최신 판만', () => {
  const d = L.normalizeCemsDetail(JSON.parse(fx('cems-detail.json')));
  assert.equal(d.code, 'EMSR936');
  assert.deepEqual(d.bbox, [-79.9, -2.4, -79.3, -1.8]);
  assert.ok(d.layers.every((l) => l.url.startsWith(L.CEMS_LAYER_HOST) && !l.url.includes('..')));
  const names = d.layers.map((l) => l.url.split('/').pop());
  assert.deepEqual(names.sort(), ['EMSR936_AOI01_FEP_PRODUCT_areaOfInterestA_v1.json', 'EMSR936_AOI01_FEP_PRODUCT_observedEventA_v1.json', 'EMSR936_AOI01_GRA_PRODUCT_builtUpP_v2.json']);
  const bu = d.layers.find((l) => l.kind === 'builtUp');
  assert.equal(bu.geom, 'P'); assert.equal(bu.product, 'GRA'); assert.equal(bu.productKo, '피해 등급 (Grading)');
  assert.equal(d.layers.find((l) => l.kind === 'observedEvent').geom, 'A');
  assert.equal(d.images[0].sensor, 'Sentinel-1');
  assert.equal(d.reportLink.startsWith('https://'), true);
  assert.equal(L.normalizeCemsDetail({ results: [{ code: 'x' }] }), null);
});
t('CEMS 분류·피해 등급', () => {
  assert.equal(L.categoryKo('Wildfire'), '산불'); assert.equal(L.categoryKo('Storm'), '폭풍·태풍');
  assert.equal(L.categoryKo('Industrial accident'), '산업사고'); assert.equal(L.categoryKo('Strange'), 'Strange');
  assert.equal(L.damageLevel('Destroyed'), 3); assert.equal(L.damageLevel('Damaged'), 2);
  assert.equal(L.damageLevel('Possibly damaged'), 1); assert.equal(L.damageLevel('No visible damage'), 0);
  assert.equal(L.damageLevel(''), -1); assert.equal(L.damageLevel(null), -1);
  assert.equal(L.CEMS_CODE.test('EMSR936'), true); assert.equal(L.CEMS_CODE.test('EMSR936/../x'), false);
});

/* ---------- 2) FIRMS ---------- */
const csv = fx('firms-sample.csv');
t('FIRMS CSV: 범위·형식 오류 제외, 신뢰도·주야', () => {
  const all = L.parseFirmsCsv(csv);
  assert.equal(all.length, 18 + 2);                     // 3일×6 + 고립 2 (형식 오류 2줄 제외)
  const asia = L.parseFirmsCsv(csv, L.FIRMS_REGIONS.asia.bbox);
  assert.equal(asia.length, 19);                         // 아프리카 점 제외
  const r = asia[0];
  assert.equal(r.length, 6);
  assert.equal(r[2], Date.UTC(2026, 11, 3, 17, 12) / 60000);
  assert.equal(r[4], 2); assert.equal(r[5], 1);           // high, night
  assert.deepEqual(L.parseFirmsCsv('a,b\n1,2'), []);
});
t('FIRMS 지역·주소', () => {
  assert.equal(L.isFirmsRegion('asia'), true); assert.equal(L.isFirmsRegion('toString'), false); assert.equal(L.isFirmsRegion('x'), false);
  assert.deepEqual(L.firmsUrls('global'), ['https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv']);
  assert.equal(L.firmsUrls('asia').length, 2); assert.ok(L.firmsUrls('asia')[0].endsWith('_Russia_Asia_7d.csv'));
});
t('산불: 시간 재생·나이·일별', () => {
  const rows = L.prepareFires(L.parseFirmsCsv(csv, L.FIRMS_REGIONS.asia.bbox));
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i][2] >= rows[i - 1][2]);
  assert.equal(L.prepareFires(rows, { minConf: 1 }).length, rows.length - 1);   // low 1개 제외
  const [a, b] = L.timeRange(rows);
  assert.ok(b > a);
  assert.equal(L.firesUntil(rows, a).length >= 1, true);
  assert.equal(L.firesUntil(rows, b).length, rows.length);
  const last = L.firesUntil(rows, b).filter((x) => x.ageH === 0);
  assert.ok(last.length >= 1);
  assert.equal(L.ageClass(0), 0); assert.equal(L.ageClass(6), 0); assert.equal(L.ageClass(7), 1); assert.equal(L.ageClass(30), 2); assert.equal(L.ageClass(100), 3);
  const dc = L.dailyCounts(rows);
  assert.deepEqual(dc.map((d) => d.day), ['2026-12-03', '2026-12-04', '2026-12-05']);
  assert.equal(dc.reduce((s, d) => s + d.n, 0), rows.length);
  assert.equal(L.timeRange([]), null);
});
t('산불 지역 묶기: 확산 거리·기간', () => {
  const rows = L.prepareFires(L.parseFirmsCsv(csv, L.FIRMS_REGIONS.asia.bbox));
  const cl = L.clusterFires(rows, 0.1, 3);
  assert.equal(cl.length, 1);                            // 강릉 근처 한 덩어리, 고립점 제외
  const c = cl[0];
  assert.equal(c.n, 18); assert.equal(c.days, 3);
  assert.ok(c.growthKm > 5 && c.growthKm < 20, `growth ${c.growthKm}`);
  assert.ok(c.spanKm > c.growthKm * 0.5);
  assert.ok(c.lat > 37.7 && c.lat < 37.8 && c.lon > 128.8 && c.lon < 128.9);
  assert.ok(Math.abs(L.kmBetween(37.5, 127, 37.5, 128) - 88.2) < 1);
  assert.deepEqual(L.clusterFires([], 0.1, 3), []);
});
t('EONET: 좌표 검사, 위험한 링크 제거, 계획 소각 표시', () => {
  const sw = JSON.parse(fx('swpc-sample.json'));
  const e = L.parseEonet(sw.eonet);
  assert.equal(e.length, 2);
  assert.equal(e[0].title, 'Wildfire Gangwon'); assert.equal(e[0].link, ''); assert.equal(e[0].prescribed, false);
  assert.equal(e[1].prescribed, true); assert.equal(e[1].size, '620 acres'); assert.equal(e[1].source, 'IRWIN');
  assert.deepEqual(L.parseEonet({}), []);
});

/* ---------- 3) SWPC ---------- */
const sw = JSON.parse(fx('swpc-sample.json'));
t('Kp → G 등급 경계', () => {
  const cases = [[0, 0], [4.33, 0], [4.67, 1], [5, 1], [5.33, 1], [5.67, 2], [6, 2], [6.67, 3], [7.33, 3], [7.67, 4], [8, 4], [8.67, 4], [9, 5]];
  for (const [kp, g] of cases) assert.equal(L.kpToG(kp), g, `Kp ${kp}`);
  assert.equal(L.kpToG(NaN), 0);
});
t('Kp 두 형식 (2026 객체 / 이전 배열)', () => {
  const a = L.parseKp(sw.kp);
  assert.equal(a.length, 3); assert.equal(a[2].kp, 2.67); assert.equal(a[2].kind, 'observed');
  const b = L.parseKp(sw.kpLegacy);
  assert.equal(b.length, 2); assert.equal(b[1].kp, 5); assert.equal(b[1].g, 1);
  const f = L.parseKp(sw.kpfc);
  assert.deepEqual(f.map((p) => p.kind), ['observed', 'estimated', 'predicted', 'predicted']);
  assert.equal(f[3].g, 3);
  assert.deepEqual(L.parseKp(null), []); assert.deepEqual(L.parseKp([{ time_tag: 'x', kp: 3 }, { time_tag: '2026-12-07T00:00:00', kp: 12 }]), []);
});
t('NOAA 등급 현재·3일', () => {
  const s = L.parseScales(sw.scales);
  assert.equal(s.g, 0); assert.equal(s.r, 0); assert.equal(s.s, 0);
  assert.equal(s.at, Date.UTC(2026, 11, 7, 4, 39));
  assert.equal(s.days.length, 3); assert.equal(s.days[0].r12, 15); assert.equal(s.days[0].r35, 1); assert.equal(s.days[2].g, 1);
  assert.equal(L.parseScales(null), null); assert.equal(L.parseScales({}), null);
});
t('X선 플레어 등급·R 등급', () => {
  assert.equal(L.flareClass(5.3e-7), 'B5.3'); assert.equal(L.flareClass(2.3e-5), 'M2.3'); assert.equal(L.flareClass(1.2e-4), 'X1.2');
  assert.equal(L.flareClass(0), '—');
  assert.equal(L.fluxToR(9e-6), 0); assert.equal(L.fluxToR(1e-5), 1); assert.equal(L.fluxToR(5e-5), 2); assert.equal(L.fluxToR(1e-4), 3); assert.equal(L.fluxToR(1e-3), 4); assert.equal(L.fluxToR(2e-3), 5);
  const x = L.parseXray(sw.xray);
  assert.equal(x.series.length, 3);                       // 0.1–0.8 nm만
  assert.equal(x.cls, 'B5.2'); assert.equal(x.peak6h.cls, 'M2.3'); assert.equal(x.r, 0);
  assert.equal(L.parseXray([]), null);
});
t('경보 목록', () => {
  const a = L.parseAlerts(sw.alerts);
  assert.equal(a.length, 3);
  assert.equal(a[0].kind, 'ALERT'); assert.equal(a[0].title, 'Type II Radio Emission');
  assert.equal(a[1].kind, 'WARNING'); assert.equal(a[2].kind, 'WARNING');   // EXTENDED WARNING
  assert.ok(!a[0].body.includes('\r'));
  assert.equal(L.parseAlerts(sw.alerts, 1).length, 1);
});
t('요약·영향 문구', () => {
  assert.deepEqual(L.swSummary(0, 0, 0), { level: 0, text: '평온 (G0 · R0 · S0)' });
  assert.equal(L.swSummary(1, 0, 0).level, 1); assert.equal(L.swSummary(3, 1, 0).level, 2); assert.equal(L.swSummary(0, 4, 0).level, 3);
  assert.equal(L.swSummary(2, 1, 0).text, '지자기 폭풍 G2 · 전파 두절 R1');
  assert.equal(L.G_IMPACT.length, 6); assert.equal(L.R_IMPACT.length, 6); assert.equal(L.S_IMPACT.length, 6);
});

console.log(`sat: ${n} tests passed`);
