// WHITE AEGIS 3.0 checks on the static build (dist/static/public_html):
//   home structure, light default, mobile tab bar + full-menu sheet, no horizontal scroll on phones.
//   npm run build:static && node scripts/e2e-white.cjs
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..', 'dist', 'static', 'public_html');
const T = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, s) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { s.writeHead(404, { 'Content-Type': T['.html'] }); return s.end(fs.readFileSync(path.join(root, '404.html'))); }
  s.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const PORT = 8772, B = `http://localhost:${PORT}`;
let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FAIL', name, '\n       ', e.message.split('\n')[0]); } }

(async () => {
  await new Promise((r) => srv.listen(PORT, r));
  const b = await chromium.launch();
  const pc = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const ph = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const c of [pc, ph]) { await c.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }); await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort()); }

  console.log('WHITE AEGIS 3.0');
  await check('home: slogan KO/EN, 6 core services, menu 01–12 tiles kept, globe not loaded until asked', async () => {
    const p = await pc.newPage(); await p.goto(B + '/dashboards/'); await p.waitForSelector('[data-home-hero]');
    assert.match(await p.locator('h1').first().innerText(), /위협을 분석하고,\s*생명을 보호하다\./);
    assert.ok(await p.getByText('Analyze Threats. Protect Lives.').first().isVisible());
    assert.equal(await p.locator('[data-core]').count(), 6);
    assert.ok(await p.locator('[data-menu12]').count() >= 9, 'menu tiles');
    assert.ok(await p.locator('[data-hub]').count() >= 3 && await p.locator('[data-portal]').count() > 5, 'existing hub sections kept');
    assert.equal(await p.locator('[data-home-globe] iframe').count(), 0, 'globe is lazy');
    await p.click('[data-globe-start]'); await p.waitForSelector('[data-home-globe] iframe');
    for (const sel of ['[data-home-news]', '[data-home-shelter]', '[data-home-safe72]', '[data-home-report]', '[data-home-footer]']) assert.ok(await p.locator(sel).count(), sel);
    await p.close();
  });
  await check('home: light theme by default, white page background, brand-blue primary button', async () => {
    const p = await pc.newPage(); await p.goto(B + '/dashboards/'); await p.waitForSelector('[data-home-hero]');
    assert.equal(await p.locator('[data-theme]').first().getAttribute('data-theme'), 'light');
    const bg = await p.evaluate(() => getComputedStyle(document.querySelector('main#main')).backgroundColor);
    assert.ok(/rgba?\(0, 0, 0, 0\)|rgb\(255, 255, 255\)/.test(bg), bg);
    const btn = await p.evaluate(() => getComputedStyle(document.querySelector('a[href="/"][class*="btnPri"]')).backgroundColor);
    assert.equal(btn, 'rgb(37, 99, 235)');
    await p.close();
  });
  await check('fonts: Pretendard self-hosted (no Google Fonts request)', async () => {
    const p = await pc.newPage(); const req = []; p.on('request', (r) => req.push(r.url()));
    await p.goto(B + '/dashboards/'); await p.waitForTimeout(800);
    assert.ok(!req.some((u) => /fonts\.(googleapis|gstatic)\.com/.test(u)), 'google fonts requested');
    assert.ok(req.some((u) => /\/fonts\/pretendard\//.test(u)), 'pretendard css');
    assert.match(await p.evaluate(() => getComputedStyle(document.body).fontFamily), /Pretendard/);
    await p.close();
  });
  await check('phone: bottom tab bar (홈·시뮬레이션·대피시설·SAFE72) and the full-menu sheet (Esc closes)', async () => {
    const p = await ph.newPage(); await p.goto(B + '/dashboards/'); await p.waitForSelector('[data-tabbar]');
    assert.ok(await p.locator('[data-tabbar]').isVisible());
    for (const k of ['home', 'sim', 'shelter', 'safe72']) assert.equal(await p.locator(`[data-tab="${k}"]`).count(), 1, k);
    assert.equal(await p.locator('[data-tab="home"]').getAttribute('aria-current'), 'page');
    await p.getByRole('button', { name: /전체 메뉴/ }).click();
    await p.waitForSelector('[data-tab-sheet]');
    assert.ok(await p.locator('[data-tab-sheet] a').count() >= 10, 'sheet lists menus');
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    assert.equal(await p.locator('[data-tab-sheet]').count(), 0);
    const box = await p.locator('[data-tab="sim"]').boundingBox(); assert.ok(box.height >= 44, 'touch target ' + box.height);
    await p.close();
  });
  await check('desktop: tab bar hidden', async () => {
    const p = await pc.newPage(); await p.goto(B + '/dashboards/'); await p.waitForSelector('[data-home-hero]');
    assert.ok(!(await p.locator('[data-tabbar]').isVisible()));
    await p.close();
  });
  for (const u of ['/dashboards/', '/now/', '/training/', '/prepare/', '/science/', '/safe72/', '/guide/', '/nuclear/']) {
    await check(`phone: no horizontal scroll on ${u}`, async () => {
      const p = await ph.newPage(); await p.goto(B + u, { waitUntil: 'load' }); await p.waitForTimeout(u === '/nuclear/' ? 3000 : 1200);
      const [sw, cw] = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      assert.ok(sw <= cw + 1, `scrollWidth ${sw} > ${cw}`);
      await p.close();
    });
  }
  await check('approved logo is live: shield mark in headers, new favicon/app icons; brand sources kept out of the site', async () => {
    const pg = await pc.newPage(); await pg.goto(B + '/dashboards/'); await pg.waitForSelector('[data-home-hero]');
    assert.ok(await pg.locator('header [data-aegis-mark]').count() >= 1, 'mark in header');
    await pg.goto(B + '/guide/'); await pg.waitForSelector('[data-aegis-mark]');
    await pg.close();
    assert.equal(fs.readFileSync(path.join(root, 'icons', 'icon.svg'), 'utf8'), fs.readFileSync(path.join(__dirname, '..', 'docs', 'brand', 'favicon.svg'), 'utf8'));
    for (const f of ['logo-white-bg.svg', 'logo-dark-bg.svg', 'app-icon.svg', 'favicon.svg', 'sns-profile.svg', 'wordmark-en.svg'])
      assert.ok(fs.existsSync(path.join(__dirname, '..', 'docs', 'brand', f)), f);
    assert.ok(!fs.existsSync(path.join(root, 'brand')), 'drafts must not be published with the site');
  });
  await b.close(); srv.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
