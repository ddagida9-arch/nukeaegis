// v5.9.0 핵무기 백과사전 · 핵폭발 위력 시각화 check (static edition, offline: every outside request is blocked).
//   npm run build:static && node scripts/e2e-encyclopedia.cjs [port=8094]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../dist/static/public_html');
const port = Number(process.argv[2] || 8094);
const base = `http://localhost:${port}`;
const shots = process.env.SHOTS || '';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };
const served = [];
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, base).pathname);
  let f = path.join(root, u);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': TYPES['.html'] }); return res.end(fs.readFileSync(path.join(root, '404.html'))); }
  served.push([u, fs.statSync(f).size]);
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'none' });
  fs.createReadStream(f).pipe(res);
});
const results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); } };

async function ctxOf(b, vp = { width: 1440, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp, locale: 'ko-KR' });
  await ctx.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  return ctx;
}
const imagesOk = (page) => page.evaluate(async () => {
  for (const el of document.querySelectorAll('img')) el.scrollIntoView();
  await new Promise((r) => setTimeout(r, 600));
  return [...document.querySelectorAll('main img, aside img')].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
});

(async () => {
  await new Promise((r) => server.listen(port, r));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const ctx = await ctxOf(b); const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(`${page.url()}: console ${m.text().slice(0, 160)}`); });

  const secs = ['', 'weapons', 'yield', 'world', 'north-korea', 'compare', 'science', 'hazards', 'survival', 'sources'];
  for (const sl of secs) {
    await check(`encyclopedia /${sl}: loads, Korean text, menu, every image shows`, async () => {
      await page.goto(`${base}/encyclopedia/${sl ? sl + '/' : ''}`, { waitUntil: 'networkidle' });
      assert.match(await page.textContent('header h1'), /핵무기 백과사전/);
      assert.equal(await page.locator('nav[aria-label*="하위 메뉴"] a').count(), 9);
      if (sl) assert.equal(await page.locator(`nav[aria-label*="하위 메뉴"] a[aria-current="page"]`).getAttribute('href'), `/encyclopedia/${sl}/`);
      const txt = await page.textContent('main');
      assert.ok(/[가-힣]{2,}/.test(txt) && !txt.includes('�'), 'Korean text / no broken characters');
      assert.deepEqual(await imagesOk(page), []);
      if (shots && ['', 'world', 'north-korea'].includes(sl)) await page.screenshot({ path: path.join(shots, `enc-${sl || 'home'}.png`), fullPage: false });
    });
  }

  await check('weapons: 5 warhead/type cards + 5 delivery cards, delivery clearly separated', async () => {
    await page.goto(`${base}/encyclopedia/weapons/`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('[data-weapon]').count(), 10);
    assert.equal(await page.locator('#w2 ~ div [data-weapon]').count(), 5);
    for (const id of ['kn23', 'pks1', 'pks3', 'pks4', 'pks5']) assert.equal(await page.locator(`[data-weapon="${id}"] [data-cat="delivery"]`).count(), 1, id);
  });
  await check('detail dialog: picture, yield, history, reliability, sources (links), last verified; Esc closes', async () => {
    await page.click('[data-open="fatman"]');
    const d = page.locator('[data-weapon-modal="fatman"]');
    await d.waitFor();
    const t = await d.textContent();
    assert.match(t, /21 kt/); assert.match(t, /1945-08-09/); assert.match(t, /공식 확인/); assert.match(t, /최종 검증일: 2026-12-02/);
    assert.ok(await d.locator('[data-sources] a[href^="https://www.osti.gov/"]').count() >= 1);
    assert.equal(await d.locator('img').evaluate((i) => i.naturalWidth > 0), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-weapon-modal]').count(), 0);
  });
  await check('Hwasan-31: yield shown as 미확인, no kt number; missile dialog says delivery vehicle', async () => {
    await page.click('[data-open="hwasan31"]');
    const y = await page.textContent('[data-weapon-modal="hwasan31"] [data-yield]');
    assert.match(y, /미확인/); assert.doesNotMatch(y, /\d+\s*kt/);
    assert.equal(await page.locator('[data-weapon-modal="hwasan31"] [data-rel="unverified"]').count() >= 1, true);
    await page.click('[data-weapon-modal] button[aria-label="닫기"]');
    await page.click('[data-open="kn23"]');
    assert.match(await page.textContent('[data-weapon-modal="kn23"]'), /운반체/);
    if (shots) await page.screenshot({ path: path.join(shots, 'enc-modal-kn23.png') });
    await page.keyboard.press('Escape');
  });
  await check('world: 9 countries, numbers add up to the SIPRI total 12,187', async () => {
    await page.goto(`${base}/encyclopedia/world/`, { waitUntil: 'networkidle' });
    const rows = page.locator('[data-world-table] tbody tr');
    assert.equal(await rows.count(), 9);
    const sum = await page.evaluate(() => [...document.querySelectorAll('[data-world-table] tbody tr')].reduce((a, r) => a + Number(r.children[4].textContent.replace(/[^0-9]/g, '')), 0));
    assert.equal(sum, 12187);
    assert.ok(await page.locator('a[href*="sipri.org"]').count() >= 2);
  });
  await check('yield classes are labelled as NUKE AEGIS education classes, not official', async () => {
    await page.goto(`${base}/encyclopedia/yield/`, { waitUntil: 'networkidle' });
    const t = await page.textContent('main');
    assert.match(t, /NUKE AEGIS 교육용 분류/); assert.match(t, /공식 분류가 아닙니다/); assert.match(t, /단순히 비례하지 않습니다/);
    assert.equal(await page.locator('table tbody tr').count(), 7);
  });
  await check('comparison: 11 energy levels, zoom in/out, 50 Mt shows Tsar Bomba with source, symbol not a size', async () => {
    await page.goto(`${base}/encyclopedia/compare/`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('[data-kt]').count(), 11);
    await page.click('button[aria-label="확대"]');
    assert.match(await page.getAttribute('[data-yield-compare] [class*="cmpRow"]', 'style'), /scale\(1\.25\)/);
    await page.click('button[aria-label="50 Mt 선택"]');
    const d = await page.textContent('[data-yield-detail]');
    assert.match(d, /차르봄바/); assert.match(d, /TNT 5,000만 톤/);
    assert.match(await page.textContent('[data-yield-compare]'), /실제 버섯구름의 높이·폭이나 피해 범위가 아닙니다/);
  });
  await check('KO/EN switch changes menu, names and labels', async () => {
    await page.goto(`${base}/encyclopedia/weapons/`, { waitUntil: 'networkidle' });
    await page.click('[data-enc-lang]');
    await page.waitForFunction(() => document.querySelector('header h1').textContent.includes('Nuclear Encyclopedia'));
    assert.match(await page.textContent('[data-weapon="littleboy"] h3'), /^Little Boy/);
    assert.match(await page.textContent('nav[aria-label*="하위 메뉴"]'), /World nuclear forces/);
    await page.click('[data-enc-lang]');
    await page.waitForFunction(() => document.querySelector('header h1').textContent.includes('핵무기 백과사전'));
  });
  await check('hazards: 5 hazards with concept, effects, actions; immediate-actions picture and official sources', async () => {
    await page.goto(`${base}/encyclopedia/hazards/`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('[data-hazard]').count(), 5);
    for (const id of ['blast', 'thermal', 'initial', 'fallout', 'emp']) assert.match(await page.textContent(`[data-hazard="${id}"]`), /국민행동요령/);
    assert.ok(await page.locator('a[href*="dobong.go.kr"]').count() >= 1);
    assert.ok(await page.locator('a[href*="cdc.gov"]').count() >= 1);
  });
  await check('survival: links to existing SAFE72, shelters, /now, card, prepare, safekorea', async () => {
    await page.goto(`${base}/encyclopedia/survival/`, { waitUntil: 'networkidle' });
    for (const h of ['/now/', '/safe72/shelters/', '/safe72/builder/', '/card/', '/prepare/', 'https://www.safekorea.go.kr']) assert.ok(await page.locator(`[data-survival] a[href="${h}"]`).count() >= 1, h);
    for (const h of ['/safe72/shelters/', '/safe72/builder/', '/card/', '/prepare/']) { const r = await page.request.get(base + h); assert.equal(r.status(), 200, h); }
  });

  // ── visualization
  await check('visualization: 7 tabs switch, operator images in AVIF, videos never autoplay', async () => {
    await page.goto(`${base}/visualization/`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('[data-vis-tab]').count(), 7);
    await page.click('[data-vis-tab="airburst"]');
    await page.waitForFunction(() => { const i = document.querySelector('main picture img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    assert.match(await page.evaluate(() => document.querySelector('main picture img').currentSrc), /airburst-1280\.avif|airburst-1672\.avif/);
    assert.match(await page.textContent('main'), /교육용 재현/);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('video')].every((v) => !v.autoplay && v.paused && v.muted)), true);
    for (const t of ['surface', 'mushroom', 'hazards', 'survival', 'compare']) { await page.click(`[data-vis-tab="${t}"]`); assert.equal(await page.getAttribute(`[data-vis-tab="${t}"]`, 'aria-pressed'), 'true'); }
    if (shots) { await page.click('[data-vis-tab="airburst"]'); await page.waitForTimeout(500); await page.screenshot({ path: path.join(shots, 'vis-airburst.png') }); }
  });
  await check('visualization card dialog shows air-burst / mushroom image buttons', async () => {
    await page.click('[data-vis-tab="compare"]');
    await page.click('[data-open="tsar"]');
    await page.click('[data-pic="air"]');
    await page.waitForSelector('[data-zoom-view] img');
    assert.equal(await page.locator('[data-zoom-view] img').evaluate((i) => new Promise((r) => (i.complete ? r(i.naturalWidth > 0) : (i.onload = () => r(true))))), true);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  });
  await check('3D tab: WebGL scene starts only when 재생 is pressed, flash reduction on by default', async () => {
    await page.click('[data-vis-tab="3d"]');
    await page.waitForSelector('[data-3d][data-3d-ready="1"], [data-3d-error]', { timeout: 30000 });
    assert.equal(await page.locator('[data-3d-error]').count(), 0, 'WebGL error');
    assert.equal(await page.isChecked('text=섬광 감소 >> input'), true);
    await page.click('[data-3d-play]');
    await page.waitForTimeout(2500);
    const lit = await page.evaluate(() => { const c = document.querySelector('[data-3d] canvas'); return c && c.width > 100; });
    assert.equal(lit, true);
    if (shots) await page.screenshot({ path: path.join(shots, 'vis-3d.png') });
  });
  await check('cinematic: nothing plays before 시작; sound off, flash reduction on; 7 scenes; controls; exit', async () => {
    await page.click('[data-open-cinema]');
    await page.waitForSelector('[data-cine-gate]');
    assert.equal(await page.isChecked('[data-opt="flash"]'), true);
    assert.equal(await page.isChecked('[data-opt="sound"]'), false);
    assert.equal(await page.locator('[data-cinematic] video').count(), 0);
    if (shots) await page.screenshot({ path: path.join(shots, 'vis-cine-gate.png') });
    await page.click('[data-cine-start]');
    await page.waitForSelector('[data-scene="s1"]');
    for (const ctl of ['play', 'restart', 'prev', 'next', 'air', 'cloud', '2d', '3d', 'full', 'sound', 'quality', 'flash', 'motion', 'actions', 'exit']) assert.equal(await page.locator(`[data-ctl="${ctl}"]`).count(), 1, ctl);
    await page.click('[data-ctl="next"]');
    await page.waitForSelector('[data-scene="s2"]');
    assert.equal(await page.getAttribute('[data-scene="s2"] [data-strength]', 'data-strength'), 'low');
    await page.click('[data-ctl="next"]');
    await page.waitForSelector('[data-scene="s3"] video');
    assert.equal(await page.locator('[data-scene="s3"] video').evaluate((v) => v.muted), true);
    if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: path.join(shots, 'vis-cine-s3.png') }); }
    await page.click('[data-ctl="3d"]');
    await page.waitForSelector('[data-cinematic] [data-3d-ready="1"]', { timeout: 30000 });
    await page.click('[data-ctl="2d"]');
    await page.click('[data-ctl="actions"]');
    await page.waitForSelector('[data-scene="s7"]');
    assert.ok(await page.locator('[data-scene="s7"] a[href="/safe72/shelters/"]').count() === 1);
    assert.ok(await page.locator('[data-scene="s7"] a[href="/safe72/builder/"]').count() === 1);
    await page.click('[data-ctl="exit"]');
    assert.equal(await page.locator('[data-cinematic]').count(), 0);
  });
  await check('cinematic: scenes advance on their own while playing (scene 1 → 2)', async () => {
    await page.click('[data-open-cinema]');
    await page.click('[data-cine-start]');
    await page.waitForSelector('[data-scene="s2"]', { timeout: 12000 });
    await page.keyboard.press('Escape');
  });
  await check('?cinema=1 opens the cinematic gate (link from the simulation panel)', async () => {
    await page.goto(`${base}/visualization/?cinema=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-cine-gate]');
    await page.keyboard.press('Escape');
  });

  // ── existing screens
  await check('explosion simulation: 핵무기 정보 보기 opens the side panel; the map stays', async () => {
    await page.goto(`${base}/explosion/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-weapon-info]', { timeout: 20000 });
    assert.equal(await page.locator('a[data-nav-vis][href="/visualization/"]').count(), 1);
    await page.click('[data-weapon-info]');
    await page.waitForSelector('[data-weapon-panel]');
    assert.equal(await page.locator('[data-panel-weapon]').count(), 10);
    await page.click('[data-panel-weapon="littleboy"]');
    await page.waitForSelector('[data-weapon-modal="littleboy"]');
    if (shots) await page.screenshot({ path: path.join(shots, 'explosion-weapon-info.png') });
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-weapon-panel]').count(), 0);
    assert.ok(await page.locator('.cesium-widget, canvas').count() >= 1, 'map canvas still there');
  });
  await check('full menu hub (cards + footer links) links to both new menus', async () => {
    await page.goto(`${base}/dashboards/`, { waitUntil: 'networkidle' });
    assert.ok(await page.locator('main a[href="/encyclopedia/"]').count() >= 1);
    assert.ok(await page.locator('main a[href="/visualization/"]').count() >= 1);
    assert.ok(await page.locator('footer a[href="/encyclopedia/"], main nav a[href="/encyclopedia/"]').count() >= 1);
  });
  await ctx.close();

  // ── phone
  {
    const c2 = await ctxOf(b, { width: 390, height: 844 }); const p2 = await c2.newPage();
    p2.on('pageerror', (e) => errors.push(`phone ${p2.url()}: ${e.message}`));
    for (const u of ['/encyclopedia/', '/encyclopedia/weapons/', '/encyclopedia/world/', '/encyclopedia/compare/', '/visualization/']) {
      await check(`phone ${u}: no sideways page scroll, content visible`, async () => {
        await p2.goto(base + u, { waitUntil: 'networkidle' });
        const over = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 1, `page wider than screen by ${over}px`);
        assert.ok(await p2.locator('main section').first().isVisible());
      });
    }
    await check('phone: comparison scrolls sideways inside its own box; dialog fits the screen', async () => {
      await p2.goto(`${base}/encyclopedia/compare/`, { waitUntil: 'networkidle' });
      const sc = await p2.evaluate(() => { const e = document.querySelector('[class*="cmpScroll"]'); return e.scrollWidth > e.clientWidth; });
      assert.equal(sc, true);
      await p2.goto(`${base}/encyclopedia/weapons/`, { waitUntil: 'networkidle' });
      await p2.click('[data-open="tsar"]');
      const bb = await p2.locator('[data-weapon-modal]').boundingBox();
      assert.ok(bb.width <= 390 && bb.x >= 0);
      if (shots) await p2.screenshot({ path: path.join(shots, 'enc-modal-phone.png') });
      await p2.keyboard.press('Escape');
      await p2.goto(`${base}/visualization/`, { waitUntil: 'networkidle' });
      await p2.click('[data-open-cinema]'); await p2.click('[data-cine-start]'); await p2.click('[data-ctl="next"]');
      await p2.waitForTimeout(800);
      if (shots) await p2.screenshot({ path: path.join(shots, 'vis-cine-phone.png') });
    });
    await c2.close();
  }

  await check('no page errors or console errors', async () => { assert.deepEqual(errors.filter((e) => !/ResizeObserver|Cesium ion|ion\.cesium/.test(e)), []); });
  const kb = (re) => Math.round(served.filter(([u]) => re.test(u)).reduce((a, [, n]) => a + n, 0) / 1024);
  console.log(`bytes served: operator images ${kb(/\/img\/nx\//)} KB, videos ${kb(/\/video\//)} KB, illustrations ${kb(/\/img\/(warheads|nx\/illust)\//)} KB`);
  await b.close(); server.close();
  for (const r of results) console.log(r.join('  '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
