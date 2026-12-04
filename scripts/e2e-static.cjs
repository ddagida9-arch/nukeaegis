// Static edition check: serve dist/static/public_html with a plain file server (no Node app, no rewrites — like
// ordinary web hosting) and open every page in headless Chromium.
//   npm run build:static && node scripts/e2e-static.cjs [port=8090]
// Place search / Wikipedia are answered by Playwright route mocks (this test must not depend on the public services),
// which also proves the browser calls them directly and never asks for /api/*.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../dist/static/public_html');
const port = Number(process.argv[2] || 8090);
const base = `http://localhost:${port}`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.txt': 'text/plain', '.jpg': 'image/jpeg', '.ktx2': 'image/ktx2' };

// minimal static host: file, or dir/index.html, else 404.html (what Apache with the shipped .htaccess does)
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, base).pathname);
  let f = path.join(root, u);
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': TYPES['.html'] }); return res.end(fs.readFileSync(path.join(root, '404.html'))); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};

(async () => {
  await new Promise((r) => server.listen(port, r));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 860 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
  const apiCalls = [], errors = [];
  ctx.on('request', (r) => { if (r.url().startsWith(base + '/api/')) apiCalls.push(r.url()); });
  await ctx.route(/nominatim\.openstreetmap\.org\/search/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify([
    { place_id: 1, lat: '35.1796', lon: '129.0756', name: '부산광역시', display_name: '부산광역시, 대한민국', addresstype: 'city', boundingbox: ['34.88', '35.39', '128.76', '129.31'], namedetails: { 'name:ko': '부산광역시', 'name:en': 'Busan' } },
  ]) }));
  await ctx.route(/wikipedia\.org\//, (r) => r.fulfill({ contentType: 'application/json', body: r.request().url().includes('/page/summary/')
    ? JSON.stringify({ type: 'standard', title: '부산광역시', extract: '부산광역시는 대한민국 남동부의 광역시이다.', content_urls: { desktop: { page: 'https://ko.wikipedia.org/wiki/부산광역시' } } })
    : JSON.stringify({ query: { pages: [] } }) }));

  for (const [p, name] of [['/', '시뮬레이터'], ['/earth/', '지구 탐색'], ['/explosion/', '폭발 시각화'], ['/earth/embed/?lang=en', '임베드'], ['/nuclear/', '핵재난 대시보드'], ['/climate/', '기후 대시보드'], ['/carbon/', '탄소 대시보드']]) {
    await check(`${name} ${p}: opens from plain files, globe starts, no page errors`, async () => {
      const pg = await ctx.newPage();
      pg.on('pageerror', (e) => errors.push(`${p}: ${e.message.slice(0, 160)}`));
      const r = await pg.goto(base + p, { waitUntil: 'load' });
      assert.equal(r.status(), 200);
      await pg.waitForSelector('.cesium-viewer', { timeout: 60000 });
      assert.equal(await pg.evaluate(() => typeof window.AEGIS_CONFIG), 'object', 'aegis-config.js loaded');
      await pg.close();
    });
  }
  await check('server-only links are hidden (no 통합 상황실 link to /monitor)', async () => {
    const pg = await ctx.newPage();
    await pg.goto(base + '/', { waitUntil: 'load' });
    await pg.waitForTimeout(2000);
    assert.equal(await pg.locator('a[href="/monitor"]').count(), 0);
    for (const u of ['/explosion/', '/nuclear/', '/dashboards/']) {
      await pg.goto(base + u, { waitUntil: 'load' });
      await pg.waitForTimeout(3000);
      assert.equal(await pg.locator('a[href^="/monitor"]').count(), 0, u);
    }
    await pg.close();
  });
  await check('safety pages (/now, /prepare, /training) work from plain files; /alerts is server-only and hidden', async () => {
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`safety: ${e.message.slice(0, 160)}`));
    await ctx.grantPermissions(['geolocation']);
    await ctx.setGeolocation({ latitude: 35.1796, longitude: 129.0756 });
    await pg.goto(base + '/now/', { waitUntil: 'load' });
    assert.equal(await pg.locator('a[href="/alerts"]').count(), 0, 'no link to server-only /alerts');
    await pg.locator('[data-now-consent]').check();
    await pg.locator('[data-now-gps]').click();
    await pg.locator('[data-now-card]').waitFor({ timeout: 15000 });
    assert.match(await pg.locator('body').innerText(), /정적판|서버판/);   // honest: no shelter data in the static edition
    await pg.goto(base + '/prepare/', { waitUntil: 'load' });
    await pg.locator('[data-kit-progress]').waitFor();
    await pg.goto(base + '/training/', { waitUntil: 'load' });
    await pg.locator('[data-mode="solo"]').waitFor();
    assert.equal(await pg.locator('[data-mode="teach"]').count(), 0, 'instructor mode needs the server');
    assert.equal((await ctx.request.get(base + '/alerts/')).status(), 404);
    await pg.close();
  });
  await check('dashboards work from plain files: carbon inventory, AR6 values; Open-Meteo is called directly (no /api)', async () => {
    const pg = await ctx.newPage();
    const om = [];
    pg.on('request', (r) => { if (/open-meteo\.com/.test(r.url())) om.push(r.url()); });
    await pg.goto(base + '/carbon/', { waitUntil: 'load' });
    await pg.locator('[data-ghg]').waitFor({ timeout: 30000 });
    await pg.goto(base + '/climate/', { waitUntil: 'load' });
    await pg.locator('[data-ar6-value]').waitFor({ timeout: 30000 });
    await pg.waitForTimeout(3000);
    assert.ok(om.length > 0, 'browser calls Open-Meteo directly in the static edition');
    await pg.close();
  });
  await check('place search on /earth calls Nominatim from the browser (no /api) and shows the result', async () => {
    const pg = await ctx.newPage();
    await pg.goto(base + '/earth/', { waitUntil: 'load' });
    await pg.waitForSelector('.cesium-viewer', { timeout: 60000 });
    await pg.waitForTimeout(3000);
    const box = pg.locator('input[type="search"], input[placeholder*="검색"]').first();
    await box.fill('부산 해운대 근처');
    await box.press('Enter');
    await pg.waitForSelector('text=부산광역시', { timeout: 15000 });
    await pg.close();
  });
  await check('manifest: valid for installation (Chromium installability check)', async () => {
    const pg = await ctx.newPage();
    await pg.goto(base + '/', { waitUntil: 'load' });
    await pg.evaluate(async () => navigator.serviceWorker.ready);
    await pg.reload({ waitUntil: 'load' });
    const cdp = await ctx.newCDPSession(pg);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors, [], JSON.stringify(installabilityErrors));
    const man = await (await pg.request.get(base + '/manifest.webmanifest')).json();
    assert.ok(man.shortcuts.every((s) => !s.url.startsWith('/monitor')), 'no shortcuts to server-only screens');
    await pg.close();
  });
  await check('unknown address → 404 page; /monitor is not part of the static edition', async () => {
    const r = await ctx.request.get(base + '/monitor/');
    assert.equal(r.status(), 404);
    assert.match(await r.text(), /404/);
  });
  await check('.htaccess shipped (MIME types for .wasm / .webmanifest, 404 page)', async () => {
    const h = fs.readFileSync(path.join(root, '.htaccess'), 'utf8');
    assert.match(h, /AddType application\/wasm \.wasm/);
    assert.match(h, /ErrorDocument 404 \/404\.html/);
  });
  await check('SNS icons & newsletter in the static edition: order, "준비 중" without URLs, honest sign-up notice, footer, mobile menu', async () => {
    const pg = await ctx.newPage();
    await pg.setViewportSize({ width: 1600, height: 900 });
    await pg.goto(`${base}/dashboards/`, { waitUntil: 'load' });
    const head = pg.locator('header [data-social]').first();
    await head.waitFor();
    assert.deepEqual(await head.locator('[data-channel]').evaluateAll((els) => els.map((e) => e.getAttribute('data-channel'))), ['newsletter', 'kakao', 'youtube', 'instagram', 'tiktok']);
    for (const ch of ['kakao', 'youtube', 'instagram', 'tiktok']) assert.notEqual(await head.locator(`[data-channel="${ch}"]`).getAttribute('data-pending'), null, `${ch} pending`);
    assert.equal(await head.locator('a[data-channel]').count(), 0, 'no outbound SNS link without an official URL');
    await head.locator('[data-channel="newsletter"]').click();
    await pg.locator('[data-newsletter-off]').waitFor();
    assert.equal(await pg.locator('[data-newsletter-submit]').isDisabled(), true, 'static edition cannot accept sign-ups');
    await pg.keyboard.press('Escape');
    const foot = pg.locator('[data-site-footer]').first();
    assert.match(await foot.innerText(), /이용약관[\s\S]*구독 해지/);
    for (const href of await foot.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href').split('#')[0]))) {
      assert.equal((await pg.request.get(base + href)).status(), 200, `footer link ${href} works on plain hosting`);
    }
    await pg.goto(`${base}/terms/`, { waitUntil: 'load' });
    await pg.getByText('초안').first().waitFor();
    await pg.setViewportSize({ width: 390, height: 844 });
    await pg.goto(`${base}/safe72/`, { waitUntil: 'load' });
    await pg.locator('[data-social-menu-btn]').first().click();
    await pg.locator('[data-social-menu] [data-channel="tiktok"]').waitFor();
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll at 390px');
    await pg.close();
  });
  await check('내 비상 카드 works from plain files: no shelter data → honest message; manual entry saved on the device', async () => {
    const pg = await ctx.newPage();
    await pg.goto(`${base}/card/`, { waitUntil: 'load' });
    await pg.locator('[data-emergency-card]').waitFor();
    await pg.locator('[data-card-manual-name]').fill('시험 입력 대피소');
    await pg.locator('[data-card-manual-add]').click();
    await pg.locator('[data-card-shelters]').getByText('시험 입력 대피소').waitFor();
    await pg.reload({ waitUntil: 'load' });
    await pg.locator('[data-card-shelters]').getByText('시험 입력 대피소').waitFor();
    assert.match(await pg.locator('[data-card-steps]').innerText(), /경보가 울리면/);
    await pg.close();
  });
  await check('no request to /api/* in the static edition', async () => assert.deepEqual(apiCalls, []));
  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));
  await b.close();
  server.close();
  for (const r of results) console.log(r.join(' | '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
