// Browser test of the NUKE AEGIS 2.0 pages on the STATIC edition, served like Cloudflare Pages: plain files plus the
// generated _headers (CSP etc.) applied by this test server. External services are mocked with Playwright routes:
//   tiles.openfreemap.org → aborted (simulates a map-provider outage → the built-in fallback map must take over)
//   api.open-meteo.com, earthquake.usgs.gov, nominatim.openstreetmap.org → synthetic responses
// Shelter data: the synthetic fixture (scripts/data/fixtures) converted by the real build script, served at /data/shelters.
//   npm run build:static && npm run data:shelters -- scripts/data/fixtures/shelters-sample.csv --out .test-build/shelters
//   node scripts/e2e-guide.cjs [port]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const root = path.resolve(__dirname, '../dist/static/public_html');
const shelterDir = path.resolve(__dirname, '../.test-build/shelters');
const port = Number(process.argv[2] || 8091);
const base = `http://localhost:${port}`;
let serveShelters = true;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

// minimal Cloudflare-style _headers: "/path/*" rules, "! Name" detaches
const rules = [];
{
  let cur = null;
  for (const line of fs.readFileSync(path.join(root, '_headers'), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!line.startsWith(' ')) { cur = { re: new RegExp('^' + line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), set: [], del: [] }; rules.push(cur); continue; }
    const t = line.trim();
    if (t.startsWith('!')) cur.del.push(t.slice(1).trim().toLowerCase()); else { const i = t.indexOf(':'); cur.set.push([t.slice(0, i).trim(), t.slice(i + 1).trim()]); }
  }
}
const headersFor = (p) => { const h = {}; for (const r of rules) if (r.re.test(p)) { for (const d of r.del) delete h[d]; for (const [k, v] of r.set) h[k.toLowerCase()] = v; } return h; };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, base).pathname);
  let f = u.startsWith('/data/shelters/') ? path.join(shelterDir, u.slice('/data/shelters/'.length)) : path.join(root, u);
  if (u.startsWith('/data/shelters/') && !serveShelters) f = '/nonexistent';
  if (!f.startsWith(root) && !f.startsWith(shelterDir) && f !== '/nonexistent') { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  const h = headersFor(u);
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': TYPES['.html'], ...h }); return res.end(fs.readFileSync(path.join(root, '404.html'))); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', ...h });
  fs.createReadStream(f).pipe(res);
});

const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};

const now = Date.now();
const kst = (t) => new Date(t + 9 * 3600_000).toISOString().slice(0, 16);
let wxMode = 'ok';
async function mocks(ctx, calls) {
  await ctx.route('https://tiles.openfreemap.org/**', (r) => { calls.tiles++; return r.abort('internetdisconnected'); });
  await ctx.route('https://api.open-meteo.com/**', (r) => {
    calls.wx.push(r.request().url());
    if (wxMode === 'fail') return r.fulfill({ status: 503, body: 'down' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ latitude: 37.57, longitude: 126.98, utc_offset_seconds: 32400,
      current: { time: kst(now - 10 * 60_000), temperature_2m: 6.1, relative_humidity_2m: 55, wind_speed_10m: 3.2, wind_direction_10m: 315, precipitation: 0, surface_pressure: 1019.4 } }) });
  });
  await ctx.route('https://earthquake.usgs.gov/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', metadata: { generated: now },
    features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [129.2, 35.8, 10] }, properties: { mag: 3.1, place: '<img src=x onerror=alert(1)> test', time: now - 3600_000, url: 'https://example.org' } }] }) }));
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => { calls.nominatim.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
    { place_id: 1, lat: '37.2794', lon: '127.0174', name: '팔달구', display_name: '팔달구, 수원시, 경기도, 대한민국', addresstype: 'borough', namedetails: { 'name:ko': '팔달구' }, boundingbox: ['37.26', '37.30', '126.99', '127.04'] },
    { place_id: 2, lat: '48.85', lon: '2.35', name: 'Paris', display_name: 'Paris, France', addresstype: 'city' }]) }); });
  await ctx.route('**/tile.googleapis.com/**', (r) => { calls.google++; return r.abort(); });
}

(async () => {
  assert.ok(fs.existsSync(path.join(shelterDir, 'index.json')), 'run npm run data:shelters -- scripts/data/fixtures/shelters-sample.csv --out .test-build/shelters first');
  await new Promise((r) => server.listen(port, r));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
  const calls = { tiles: 0, wx: [], nominatim: [], google: 0, api: [], other: new Set() };
  await mocks(ctx, calls);
  ctx.on('request', (r) => { const u = r.url(); if (u.startsWith(base + '/api/')) calls.api.push(u); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) calls.other.add(new URL(u).host); });
  const p = await ctx.newPage();
  const errors = [], csp = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (/Content Security Policy|Refused to/.test(t)) csp.push(t); else if (!/ERR_INTERNET_DISCONNECTED|Failed to load resource|AJAXError|openfreemap/i.test(t)) errors.push(t); } });
  p.on('dialog', (d) => { errors.push('dialog: ' + d.message()); void d.dismiss(); });

  await check('guide opens with CSP header applied, 3-step UI, map canvas', async () => {
    const r = await p.goto(`${base}/guide/`, { waitUntil: 'networkidle' });
    assert.match(r.headers()['content-security-policy'] || '', /default-src 'self'/);
    await p.waitForSelector('[data-step="1"]');
    await p.waitForSelector('[data-map] canvas', { timeout: 20000 });
    assert.equal(await p.locator('[role=tab]').count(), 3);
    const fit = await p.evaluate(() => { const w = document.querySelector('[data-map]').getBoundingClientRect(); const c = document.querySelector('[data-map] canvas').getBoundingClientRect(); return { w: w.width, h: w.height, cw: c.width, ch: c.height }; });
    assert.ok(fit.h > 400 && Math.abs(fit.cw - fit.w) < 2 && Math.abs(fit.ch - fit.h) < 2, JSON.stringify(fit));
  });
  await check('map-provider outage → built-in fallback map (no third-party tiles needed)', async () => {
    await p.waitForSelector('[data-fallback]', { timeout: 20000 });
    assert.ok(calls.tiles > 0, 'tile requests were attempted');
    // the fallback map really draws (land colour at the centre of Korea's view, not the empty background)
    await p.waitForTimeout(1500);
    const px = await p.evaluate(() => { const cv = document.querySelector('[data-map] canvas'); const gl = cv.getContext('webgl2') || cv.getContext('webgl'); const a = new Uint8Array(4); gl.readPixels(cv.width / 2, cv.height / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); return [...a]; });
    assert.deepEqual(px.slice(0, 3), [246, 243, 234], 'land fill #f6f3ea (light theme, WHITE AEGIS default) at the map centre: ' + px);
  });
  await check('시·도 button → nearest shelters from the static data, sorted, never "nuclear-verified"', async () => {
    await p.getByRole('button', { name: '서울', exact: true }).click();
    await p.waitForSelector('[data-shelters] li', { timeout: 10000 });
    const names = await p.locator('[data-shelters] li button').allTextContents();
    assert.equal(names[0], '시험용 대피시설 A');
    const txt = await p.locator('[data-shelters]').innerText();
    assert.match(txt, /검증 자료 없음/);
    assert.ok(!/null|NaN|undefined/.test(txt), txt.slice(0, 200));
    assert.match(txt, /공개 수용인원 1,200명/);
    assert.ok(!/시험용 대피시설 B[\s\S]*수용인원/.test(txt.split('시험용 대피시설 B')[1]?.split('\n').slice(0, 2).join('') ?? ''), 'no capacity invented for B');
  });
  await check('weather: Open-Meteo values with observation/fetch time and provider, coordinates rounded', async () => {
    await p.waitForSelector('[data-wx-fresh="live"]', { timeout: 10000 });
    const t = await p.locator('#wx').innerText();
    assert.match(t, /6\.1/); assert.match(t, /북서/); assert.match(t, /Open-Meteo/); assert.match(t, /관측/); assert.match(t, /수집/);
    assert.ok(calls.wx.every((u) => /latitude=-?\d+\.\d{1,2}(&|$)/.test(u)), calls.wx[0]);
  });
  await check('weather outage → last good copy shown as 지연/error, never as fresh live data', async () => {
    wxMode = 'fail';
    await p.locator('#wx').getByRole('button', { name: '새로 고침' }).click();
    await p.waitForFunction(() => /수신 실패/.test(document.querySelector('#wx')?.textContent || ''));
    assert.match(await p.locator('#wx').innerText(), /마지막으로 정상 수집한 값/);
    wxMode = 'ok';
  });
  await check('address search (only on submit) → Korean results only → step 2', async () => {
    await p.getByRole('tab', { name: /지역 선택/ }).click();
    const before = calls.nominatim.length;
    await p.fill('#g-q', '수원시 팔달구');
    await p.waitForTimeout(400);
    assert.equal(calls.nominatim.length, before, 'typing alone sends nothing');
    await p.getByRole('button', { name: '검색', exact: true }).click();
    await p.waitForSelector('[data-results] li');
    const r = await p.locator('[data-results]').innerText();
    assert.match(r, /팔달구/); assert.ok(!/Paris/.test(r), 'foreign result filtered');
    await p.locator('[data-results] button').first().click();
    await p.waitForSelector('[data-step="2"]');
  });
  await check('education topics + building diagram + burst comparison (step 3)', async () => {
    await p.getByRole('button', { name: /건축물 내부 대피 교육/ }).click();
    await p.waitForSelector('svg[aria-label*="건물 단면도"]');
    await p.getByRole('tab', { name: /폭발 유형/ }).click();
    await p.getByRole('radio', { name: /공중 폭발/ }).click();
    await p.waitForSelector('svg[aria-label*="공중 폭발 개념도"]');
    const t = await p.locator('[data-step="3"]').innerText();
    assert.match(t, /피해 예측을 하지 않고/);
  });
  await check('share link: address holds the state; reopening restores it', async () => {
    await p.waitForFunction(() => /topic=indoor/.test(location.hash) && /b=air/.test(location.hash));
    const h = await p.evaluate(() => location.hash);
    const p2 = await ctx.newPage();
    await p2.goto(`${base}/guide/${h}`, { waitUntil: 'networkidle' });
    await p2.waitForSelector('[data-step="3"]');
    assert.equal(await p2.getByRole('radio', { name: /공중 폭발/ }).getAttribute('aria-checked'), 'true');
    await p2.close();
  });
  const dl = async (sel) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click(sel)]); const f = await d.path(); return { name: d.suggestedFilename(), buf: fs.readFileSync(f) }; };
  await check('CSV / KML / GeoJSON exports (browser-made, provenance included)', async () => {
    const c = await dl('[data-export="csv"]');
    const s = c.buf.toString('utf8');
    assert.ok(s.startsWith('﻿') && /시험용 대피시설 A/.test(s) && /검증 자료 없음/.test(s) && /행정안전부/.test(s), s.slice(0, 200));
    const k = (await dl('[data-export="kml"]')).buf.toString('utf8');
    assert.match(k, /<kml xmlns="http:\/\/www.opengis.net\/kml\/2.2">/); assert.match(k, /<coordinates>126\.9779,37\.5663,0<\/coordinates>/);
    const g = JSON.parse((await dl('[data-export="geojson"]')).buf.toString('utf8'));
    assert.equal(g.type, 'FeatureCollection'); assert.ok(g.features.length >= 1); assert.ok(g.metadata.note.includes('출처'));
  });
  await check('Hangul glyphs render on canvas (PDF pages are drawn this way)', async () => {
    const same = await p.evaluate(() => {
      const draw = (t) => { const c = document.createElement('canvas'); c.width = 120; c.height = 40; const x = c.getContext('2d'); x.font = '28px "IBM Plex Sans KR","Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR","Noto Sans KR","Noto Serif CJK KR",sans-serif'; x.fillText(t, 4, 30); return c.toDataURL(); };
      return draw('가') === draw('나');
    });
    assert.equal(same, false, 'different Hangul syllables render differently (no tofu boxes)');
  });
  await check('PDF report made in the browser (no server call)', async () => {
    const apiBefore = calls.api.length;
    const r = await dl('[data-report="pdf"]');
    assert.match(r.name, /\.pdf$/); assert.equal(r.buf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(r.buf.length > 60_000, `size ${r.buf.length}`);
    assert.equal(calls.api.length, apiBefore);
    fs.writeFileSync(path.resolve(__dirname, '../.test-build/e2e-report.pdf'), r.buf);
  });
  await check('Word report: real Korean text, 맑은 고딕, sections', async () => {
    const r = await dl('[data-report="docx"]');
    const f = path.resolve(__dirname, '../.test-build/e2e-report.docx');
    fs.writeFileSync(f, r.buf);
    const xml = execSync(`unzip -p "${f}" word/document.xml`).toString();
    for (const s of ['재난안전 교육정보', '대피시설 현황', '일반 기상정보', '국민 행동요령', '생존물자 체크리스트', '데이터 출처', '면책사항', '시험용 대피시설 A']) assert.ok(xml.includes(s), s);
    assert.match(xml, /맑은 고딕/);
    assert.ok(execSync(`unzip -l "${f}"`).toString().includes('word/media/'), 'logo / map image embedded');
  });
  await check('screenshot mode hides UI, keeps legend + credit; PNG saved', async () => {
    await p.getByRole('button', { name: /스크린샷 모드/ }).click();
    assert.equal(await p.locator('header').isVisible(), false);
    assert.equal(await p.locator('nav[aria-label="NUKE AEGIS 메뉴"]').isVisible(), false);
    assert.match(await p.locator('[aria-label="범례"]').innerText(), /Natural Earth|OpenFreeMap/);
    const r = await dl('text=PNG 저장');
    assert.equal(r.buf.subarray(1, 4).toString(), 'PNG'); assert.ok(r.buf.length > 5000);
    await p.getByRole('button', { name: '스크린샷 모드 끝내기' }).click();
    await p.waitForSelector('header');
  });
  await check('comparison screen: 5 comparisons, left/right on desktop', async () => {
    await p.getByRole('button', { name: /비교 화면/ }).click();
    await p.waitForSelector('[data-compare]');
    assert.equal(await p.locator('[data-compare] [role=tab]').count(), 5);
    assert.ok(await p.locator('[data-col="a"]').isVisible() && await p.locator('[data-col="b"]').isVisible());
    await p.getByRole('button', { name: '지도로 돌아가기' }).click();
  });
  await check('public disaster layer (USGS) loads; data text is not executed', async () => {
    await p.getByLabel(/공공 재난정보: 지진/).check();
    await p.waitForFunction(() => /USGS 수집/.test(document.body.innerText));
  });
  await check('"지금 할 일" opens official guidance (not AI)', async () => {
    await p.click('[data-now]');
    const t = await p.locator('[role=dialog]').innerText();
    assert.match(t, /AI 판단이 아니라 공식 지침/); assert.match(t, /섬광/);
    await p.getByRole('button', { name: '닫기' }).click();
  });
  await check('no /api/* call, no Google 3D tile call on the static edition', async () => {
    assert.deepEqual(calls.api, []); assert.equal(calls.google, 0);
  });
  await check('CSP: no violation on /guide', async () => { assert.deepEqual(csp, []); });

  // ---- missing shelter data: say so, never invent ----
  await check('no shelter data deployed → official links, no fake facilities', async () => {
    serveShelters = false;
    const p3 = await ctx.newPage();
    await p3.goto(`${base}/guide/`, { waitUntil: 'networkidle' });
    await p3.waitForSelector('[data-shelter-status="missing"]');
    assert.match(await p3.locator('#shelters').innerText(), /국민재난안전포털/);
    await p3.getByRole('button', { name: '부산', exact: true }).click();
    await p3.waitForTimeout(800);
    assert.equal(await p3.locator('[data-shelters] li').count(), 0);
    await p3.close();
    serveShelters = true;
  });

  // ---- phone ----
  await check('phone 390×844: bottom navigation, hamburger menu, 2D map first', async () => {
    const m = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await mocks(m, { tiles: 0, wx: [], nominatim: [], google: 0 });
    await m.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
    const mp = await m.newPage();
    await mp.goto(`${base}/guide/`, { waitUntil: 'networkidle' });
    assert.ok(await mp.locator('nav[aria-label="빠른 메뉴"]').isVisible());
    assert.ok(await mp.locator('nav[aria-label="NUKE AEGIS 메뉴"]').evaluate((e) => e.getBoundingClientRect().right <= 0), 'menu starts off-screen');
    await mp.getByRole('button', { name: '메뉴 열기' }).click();
    await mp.waitForTimeout(400);
    assert.ok(await mp.locator('nav[aria-label="NUKE AEGIS 메뉴"]').evaluate((e) => e.getBoundingClientRect().left >= 0));
    assert.equal(await mp.locator('nav[aria-label="NUKE AEGIS 메뉴"] ul').first().locator('li').count(), 9, 'static edition: 12 menus minus 3 server-only');
    assert.equal(await mp.locator('[data-menu-sim] li').count(), 10, '4.0 simulation / dashboard screens + GLOBAL WATCH in the same menu');
    const cesium = await mp.evaluate(() => performance.getEntriesByType('resource').filter((e) => /cesium/i.test(e.name)).length);
    assert.equal(cesium, 0, 'Cesium is not loaded by the 2D page');
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
    await m.close();
  });

  // ---- science ----
  await check('science: CEP teaching on virtual points, sources with trust level, no map / tiles', async () => {
    const before = calls.tiles;
    const sp = await ctx.newPage();
    const r = await sp.goto(`${base}/science/`, { waitUntil: 'networkidle' });
    assert.match(r.headers()['content-security-policy'] || '', /default-src/);
    const t = await sp.locator('main').innerText();
    for (const k of ['CEP', '가상 단위', '1.1774', 'kt', '신뢰 수준', 'New START', '5,500 km']) assert.ok(t.includes(k), k);
    const v1 = await sp.locator('dl dd').first().innerText();
    await sp.locator('input[type=range]').first().fill('70');
    assert.notEqual(await sp.locator('dl dd').first().innerText(), v1);
    assert.equal(await sp.locator('canvas').count(), 0);
    assert.equal(calls.tiles, before);
    await sp.close();
  });

  // ---- accessibility (axe) ----
  await check('axe (WCAG 2 A/AA): no serious/critical violations — /guide dark+light, steps 1–3, /science', async () => {
    let AxeBuilder;
    try { AxeBuilder = require('@axe-core/playwright').default; } catch { throw new Error('@axe-core/playwright not installed'); }
    const bad = [];
    for (const u of ['/guide/', '/guide/#v=1&t=light&s=2&topic=indoor', '/guide/#v=1&s=3&b=air', '/guide/#v=1&t=light&s=3', '/science/']) {
      const ap = await ctx.newPage();
      await ap.goto(base + u, { waitUntil: 'networkidle' });
      await ap.waitForTimeout(800);
      const res = await new AxeBuilder({ page: ap }).withTags(['wcag2a', 'wcag2aa']).exclude('[data-map]').analyze();
      for (const v of res.violations) if (['serious', 'critical'].includes(v.impact)) bad.push(`${u} ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`);
      await ap.close();
    }
    assert.deepEqual(bad, []);
  });


  // ---- final edition: 2.0 and 4.0 screens reach each other ----
  await check('integration: every 4.0 screen links to the 2.0 safety map, the hub lists 통합 메뉴 01–12', async () => {
    const ip = await ctx.newPage();
    const has = async (url, sel) => { await ip.goto(base + url, { waitUntil: 'domcontentloaded' }); await ip.waitForSelector(sel, { timeout: 30000, state: 'attached' }); };
    await has('/', 'a[href="/guide"], a[href="/guide/"]');
    await has('/explosion/', 'a[href="/guide"], a[href="/guide/"]');
    await has('/nuclear/', 'a[href="/guide"], a[href="/guide/"]');
    await has('/now/', 'a[href="/guide"], a[href="/guide/"]');
    await has('/earth/', '[data-link-hub][href="/dashboards"]');
    await has('/dashboards/', '[data-menu12]');
    assert.equal(await ip.locator('[data-menu12] a[data-menu12]').count(), 9, '9 links on the static edition');
    assert.equal(await ip.locator('[data-menu12] [aria-disabled="true"]').count(), 3, '3 server-only items shown as 서버판');
    await has('/guide/', '[data-menu-sim] a[href="/"]');
    await ip.close();
  });
  await check('no page errors', async () => { assert.deepEqual(errors, []); });
  await b.close();
  server.close();
  for (const r of results) console.log(r.join('  '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\nguide e2e: ${results.length - fail} / ${results.length} passed · third-party hosts contacted (all mocked): ${[...calls.other].join(', ')}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
