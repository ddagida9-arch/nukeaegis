// /globe 지구본·지도 — 헤드리스 Chromium 시험.  node scripts/e2e-globe.cjs [base=http://localhost:3000] [shotDir]
// 인터넷 없이 돌도록: OpenFreeMap은 막아서 내장 지도로 열리는지 보고, 대피시설 자료·브이월드 3D 스크립트는 가로채서 줍니다.
// 브이월드 3D 스크립트 대신 주는 것은 시험용 흉내(vw.Map·ws3d.viewer·Cesium 일부)이며, 실제 브이월드 화면은 인증키를 넣은 뒤 확인해야 합니다.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.argv[2] || 'http://localhost:3000';
const shots = process.argv[3] || '';
const results = [];
const check = async (name, fn) => {
  const t0 = Date.now();
  try { await Promise.race([fn(), new Promise((_, no) => setTimeout(() => no(new Error('timed out after 150 s')), 150000))]); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
  console.error(`${results.at(-1)[0]} ${name} (${Math.round((Date.now() - t0) / 1000)} s)`);
};
const KEY = 'ABCD1234-EF56-7890-ABCD-1234567890AB';
// 브이월드 WebGL 3D 3.0 흉내: vw.Map을 만들면 ws3d.viewer와 Cesium 최소 기능을 내어 줌
const VW_STUB = `
window.__vwStubLoaded = true;
(function(){
  function DS(n){ this.name=n; this.entities={ values:[], add:function(e){ this.values.push(e); return e; } }; }
  window.Cesium = {
    Color: { fromBytes: function(r,g,b,a){ return {r:r,g:g,b:b,a:a}; } },
    Cartesian3: { fromDegrees: function(x,y,z){ return [x,y,z||0]; }, fromDegreesArray: function(a){ return a; } },
    CustomDataSource: DS, HeightReference: { CLAMP_TO_GROUND: 1 },
    ScreenSpaceEventHandler: function(){ this.setInputAction=function(){}; }, ScreenSpaceEventType: { LEFT_CLICK: 1 },
    Math: { toDegrees: function(r){ return r*180/Math.PI; } }
  };
  window.vw = {
    BasemapType: { GRAPHIC: 'g', PHOTO: 'p', PHOTO_HYBRID: 'ph' }, DensityType: { FULL: 'f', BASIC: 'b', EMPTY: 'e' },
    CoordZ: function(x,y,z){ this.x=x; this.y=y; this.z=z; }, Direction: function(h,t,r){ this.h=h; this.t=t; this.r=r; },
    CameraPosition: function(c,d){ this.c=c; this.d=d; }, MapOptions: function(){ window.__vwOpts = Array.prototype.slice.call(arguments); },
    Map: function(id){ var self = this; window.__vwMapDiv = id;
      this.setOption = function(o){ window.__vwMapDiv = o.mapId; window.__vwOpt = o; };
      this.start = function(){ window.__vwStarted = true; };
      var list = [];
      window.ws3d = { viewer: { dataSources: { add: function(d){ list.push(d); }, remove: function(d){ list.splice(list.indexOf(d),1); } },
        scene: { canvas: document.createElement('canvas'), pick: function(){ return null; } },
        camera: { flyTo: function(o){ window.__vwFly = o; }, positionCartographic: { longitude: 2.2, latitude: 0.65, height: 3000 } } } };
    }
  };
})();`;

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const errors = [], ionHits = [];
  const newPage = async (vp = { width: 1500, height: 900 }, init) => {
    const ctx = await browser.newContext({ viewport: vp });
    await ctx.addInitScript((k) => { try { localStorage.setItem('aegis-lang-welcome', 'done'); localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); if (k) localStorage.setItem('nuke-aegis-vworld-key', k); } catch { /* */ } }, init?.key || '');
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    page.on('request', (r) => { if (/cesium\.com|ion\.cesium/.test(r.url())) ionHits.push(r.url()); });
    await page.route(/tiles\.openfreemap\.org|gibs\.earthdata\.nasa\.gov|api\.vworld\.kr/, (r) => r.abort());
    await page.route('**/data/shelters/index.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, count: 3, files: { 11: '11.json' }, source: { org: '시험 자료', published_at: '2026-10-31' } }) }));
    await page.route('**/data/shelters/11.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [['시청 지하', '서울 중구', 37.566, 126.978, '', 1200, 500, '중구청', '2026-10-01', null], ['역 지하', '서울 중구', 37.556, 126.972, '', 3000, null, '', '', null], ['bad', '', 'x', 1]] }) }));
    if (init?.noConfigKey) await page.route('**/aegis-config.js', async (r) => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/vworldApiKey: '[^']*'/, "vworldApiKey: ''") }); });
    await page.route(/map\.vworld\.kr\/js\/webglMapInit/, (r) => r.fulfill({ contentType: 'application/javascript', body: VW_STUB }));
    return page;
  };
  const G = (page, expr) => page.evaluate(`(() => { const g = window.__globe; return ${expr}; })()`);
  const waitReady = (page) => page.waitForFunction(() => window.__globe && window.__globe.ml && window.__globe.ml.map.isStyleLoaded && window.__globe.ml.map.getStyle(), null, { timeout: 30000 });

  let page;
  await check('3D 지구본으로 열림 · 원전 5곳이 그려짐', async () => {
    page = await newPage(undefined, { noConfigKey: true });
    await page.goto(`${base}/globe/`);
    await waitReady(page);
    await page.waitForSelector('[data-layer="nuclear"][data-status="ok"]', { timeout: 20000 });
    assert.equal(await page.getAttribute('[data-view-btn="globe"]', 'aria-selected'), 'true');
    assert.equal(await G(page, 'g.ml.getProjection()'), 'globe');
    await page.waitForFunction(() => window.__globe.ml.fallback, null, { timeout: 20000 });   // OpenFreeMap 막힘 → 내장 지도
    await page.waitForTimeout(2500);
    if (shots) await page.screenshot({ path: path.join(shots, 'globe-3d-world.png') });
    // 지구본 투영에서도 한반도로 다가가면 5곳 모두 그려짐 (멀리서 본 지구본은 점이 겹쳐 셈이 부정확해 가까이서 셈)
    await page.evaluate(() => window.__globe.ml.setView({ lon: 128.2, lat: 36.4, zoom: 6 }));
    await page.waitForTimeout(2500);
    assert.equal(await G(page, 'g.ml.getProjection()'), 'globe');
    assert.equal(await G(page, 'g.ml.renderedCount("nuclear")'), 5);
    assert.ok((await page.textContent('[data-layer="nuclear"]')).includes('5개'));
    if (shots) await page.screenshot({ path: path.join(shots, 'globe-3d.png') });
  });
  await check('단추로 2D 지도 ↔ 3D 지구본 (같은 레이어 그대로)', async () => {
    await page.click('[data-toggle]');
    await page.waitForFunction(() => window.__globe.ml.getProjection() === 'mercator');
    assert.equal((await page.textContent('[data-toggle]')).trim(), '3D 지구본으로');
    assert.equal(await page.getAttribute('[data-view-btn="map"]', 'aria-selected'), 'true');
    assert.ok(page.url().includes('#v=map'));
    await page.waitForTimeout(1500);
    assert.equal(await G(page, 'g.ml.renderedCount("nuclear")'), 5);
    if (shots) await page.screenshot({ path: path.join(shots, 'globe-2d.png') });
    await page.click('[data-toggle]');
    await page.waitForFunction(() => window.__globe.ml.getProjection() === 'globe');
    assert.equal((await page.textContent('[data-toggle]')).trim(), '2D 지도로');
  });
  await check('레이어: 30 km 반경·대피시설·측정소(자료 없음 안내)·파일 불러오기', async () => {
    await page.check('[data-layer="nuclear30"] input');
    await page.check('[data-layer="shelters"] input');
    await page.waitForSelector('[data-layer="shelters"][data-status="ok"]', { timeout: 20000 });
    assert.ok((await page.textContent('[data-layer="shelters"]')).includes('2개'));
    assert.ok((await page.textContent('[data-layer="shelters"]')).includes('시험 자료'));
    await page.waitForSelector('[data-layer="radiation"][data-status="none"]');
    assert.ok((await page.textContent('[data-layer="radiation"]')).includes('npm run data:geojson'));
    await page.setInputFiles('[data-file]', path.join(__dirname, 'data/fixtures/globe/stations-sample.csv'));
    await page.waitForSelector('[data-layer^="file"][data-status="ok"]');
    assert.ok((await page.textContent('[data-layer^="file"]')).includes('2개'));
    // 잘못된 파일 → 알기 쉬운 오류
    await page.setInputFiles('[data-file]', { name: 'bad.geojson', mimeType: 'application/json', buffer: Buffer.from('{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"Point","coordinates":[198000,451000]}}]}') });
    await page.waitForSelector('[role="alert"]');
    assert.ok((await page.textContent('[role="alert"]')).includes('WGS84'));
    // 원전 근처로 이동해서 반경·대피시설이 그려졌는지
    await page.evaluate(() => window.__globe.ml.setView({ lon: 128.2, lat: 36.4, zoom: 6 }));
    await page.waitForTimeout(2000);
    assert.equal(await G(page, 'g.ml.renderedCount("nuclear30")') >= 5, true);
    assert.ok(await page.evaluate(() => { const id = [...document.querySelectorAll('[data-layer^="file"]')][0].dataset.layer; return window.__globe.ml.renderedCount(id); }) >= 2);
  });
  await check('3D (Cesium): ion 없이 열리고 같은 레이어 표시', async () => {
    await page.click('[data-view-btn="cesium"]');
    await page.waitForFunction(() => { const c = window.__globe.cs(); return c && c.viewer; }, null, { timeout: 60000 });
    await page.waitForTimeout(3000);
    assert.equal(await G(page, 'g.cs().count("nuclear")'), 5);
    assert.equal(await G(page, 'g.cs().count("shelters")'), 2);
    assert.ok(await G(page, 'g.cs().count("nuclear30")') >= 5);
    // 끈 레이어는 안 보임
    await page.uncheck('[data-layer="shelters"] input');
    await page.waitForTimeout(300);
    assert.equal(await G(page, 'g.cs().count("shelters")'), 0);
    assert.equal(ionHits.length, 0, `Cesium ion 요청: ${ionHits[0]}`);
    // 보던 위치 이어받기 (경위도 ±1°)
    const v = await G(page, 'g.cs().getView()');
    assert.ok(Math.abs(v.lon - 128.2) < 1.5 && Math.abs(v.lat - 36.4) < 1.5, JSON.stringify(v));
    if (shots) await page.screenshot({ path: path.join(shots, 'globe-cesium.png') });
  });
  await check('한국 정밀 3D: 키가 없으면 발급 안내', async () => {
    await page.click('[data-view-btn="vworld"]');
    const fr = page.frameLocator('iframe[data-vworld]');
    await fr.locator('#msg:not([hidden])').waitFor({ timeout: 20000 });
    assert.ok((await fr.locator('#msg').textContent()).includes('인증키가 없습니다'));
    assert.ok((await page.textContent('[data-vwkey]')).includes('없음'));
    await page.close();
  });
  await check('브이월드 키 입력 → 3D 스크립트 로드 · 레이어 전달 (시험용 흉내)', async () => {
    page = await newPage();
    await page.goto(`${base}/globe/#v=globe&c=129.29,35.32,9`);
    await waitReady(page);
    await page.fill('input[aria-label="브이월드 인증키"]', 'short');
    await page.click('text=저장');
    assert.ok((await page.textContent('[role="alert"]')).includes('형식'));
    await page.fill('input[aria-label="브이월드 인증키"]', KEY);
    await page.click('text=저장');
    await page.waitForSelector('[data-vwkey="set"]');
    assert.ok((await page.textContent('[data-vwkey]')).includes('…90AB'));
    const req = page.waitForRequest(/map\.vworld\.kr\/js\/webglMapInit/);
    await page.click('[data-view-btn="vworld"]');
    const r = await req;
    assert.ok(r.url().includes(`apiKey=${KEY}`) && r.url().includes('version=3.0'));
    const frame = page.frames().find((f) => f.url().includes('/vworld3d.html'));
    assert.ok(frame.url().includes('lon=129.29') && frame.url().includes('lat=35.32'), frame.url());
    await frame.waitForFunction(() => window.__aegisVworld && window.__aegisVworld.count() >= 5, null, { timeout: 20000 });
    assert.equal(await frame.evaluate(() => window.__vwMapDiv), 'vmap');
    assert.equal(await frame.evaluate(() => window.__vwStarted), true);   // 3.0 방식: setOption → start
    // 바탕지도에 브이월드가 생김
    await page.click('[data-view-btn="globe"]');
    assert.ok(await page.locator('[data-basemap] option[value="vw-sat"]').count() === 1);
    await page.selectOption('[data-basemap]', 'vw-sat');
    await page.waitForFunction(() => window.__globe.ml.map.getSource('vwSat'));
    const tiles = await page.evaluate(() => window.__globe.ml.map.getStyle().sources.vwSat.tiles[0]);
    assert.equal(tiles, `https://api.vworld.kr/req/wmts/1.0.0/${KEY}/Satellite/{z}/{y}/{x}.jpeg`);
    await page.waitForTimeout(1500);
    assert.equal(await G(page, 'g.ml.renderedCount("nuclear") >= 2'), true);   // 바탕지도를 바꿔도 레이어 유지
    await page.close();
  });
  await check('대시보드 메뉴에 지구본·지도 링크', async () => {
    page = await newPage();
    await page.goto(`${base}/nuclear/`, { waitUntil: 'domcontentloaded' });
    const a = page.locator('nav[aria-label="대시보드"] a', { hasText: '지구본·지도' });
    await a.waitFor({ timeout: 30000 });
    assert.equal(await a.getAttribute('href'), '/globe/');
    await page.goto(`${base}/dashboards/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('a[href="/globe/"]').length >= 2, null, { timeout: 30000 });
    await page.close();
  });
  await check('휴대폰 화면', async () => {
    page = await newPage({ width: 390, height: 844 });
    await page.goto(`${base}/globe/`);
    await waitReady(page);
    await page.waitForSelector('[data-layer="nuclear"][data-status="ok"]');
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(w <= 392, `가로 넘침 ${w}`);
    await page.waitForTimeout(2000);
    if (shots) await page.screenshot({ path: path.join(shots, 'globe-mobile.png') });
    await page.close();
  });

  await browser.close();
  const own = errors.filter((e) => !/openfreemap|Failed to fetch|AbortError|NetworkError|gibs|vworld/i.test(e));
  results.push(own.length ? ['FAIL', '페이지 스크립트 오류 없음', own.slice(0, 3).join(' | ')] : ['PASS', '페이지 스크립트 오류 없음']);
  const fail = results.filter((r) => r[0] === 'FAIL');
  for (const r of results) console.log(r.join(' — '));
  console.log(`e2e:globe ${results.length - fail.length}/${results.length} passed`);
  process.exit(fail.length ? 1 : 0);
})();
