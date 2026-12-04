// Installable web app (PWA) check in headless Chromium.
//   node scripts/e2e-pwa.cjs [baseUrl=http://localhost:3000]   (needs a production build: `npm run build && npm start`)
// Uses Chromium's own installability check (DevTools Page.getInstallabilityErrors), then checks icons, service worker,
// offline pages, the install bar and the iPhone hint.
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');

const base = process.argv[2] || 'http://localhost:3000';
const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};
const pngSize = (buf) => (buf.subarray(1, 4).toString() === 'PNG' ? `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}` : null);

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  { const nc = b.newContext.bind(b); b.newContext = async (o) => { const c = await nc(o); await c.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }); return c; }; }  // v5.8.0: skip the first-visit language chooser
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const api = ctx.request;
  let man;

  await check('manifest: served, required fields', async () => {
    const r = await api.get(`${base}/manifest.webmanifest`);
    assert.equal(r.status(), 200);
    assert.match(r.headers()['content-type'], /manifest\+json|application\/json/);
    man = await r.json();
    for (const k of ['name', 'short_name', 'start_url', 'scope', 'display', 'icons', 'theme_color', 'background_color', 'id']) assert.ok(man[k], k);
    assert.equal(man.display, 'standalone');
    assert.equal(man.lang, 'ko');
  });
  await check('manifest: every icon / screenshot exists with the declared pixel size', async () => {
    const files = [...man.icons, ...man.screenshots];
    assert.ok(man.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
    assert.ok(man.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
    assert.ok(man.icons.some((i) => i.purpose === 'maskable'));
    for (const f of files) {
      const r = await api.get(base + f.src);
      assert.equal(r.status(), 200, f.src);
      if (f.type === 'image/png') assert.equal(pngSize(await r.body()), f.sizes, f.src);
    }
    for (const s of man.shortcuts) assert.equal((await api.get(base + s.url, { maxRedirects: 0 })).status(), 200, s.url);
  });
  await check('headers: service worker not cached, apple icon present', async () => {
    const r = await api.get(`${base}/sw.js`);
    assert.equal(r.status(), 200);
    assert.match(r.headers()['cache-control'], /no-cache/);
    assert.equal((await api.get(`${base}/icons/apple-touch-icon.png`)).status(), 200);
  });

  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await p.goto(`${base}/`, { waitUntil: 'load' });

  await check('page head: manifest, theme-color, apple-touch-icon, apple web app tags', async () => {
    assert.equal(await p.locator('link[rel="manifest"]').getAttribute('href'), '/manifest.webmanifest');
    assert.ok(await p.locator('meta[name="theme-color"]').count());
    assert.ok(await p.locator('link[rel="apple-touch-icon"]').count());
    assert.ok(await p.locator('meta[name="mobile-web-app-capable"]').count());
  });
  await check('service worker: registered for "/", active, controls the page after reload', async () => {
    const scope = await p.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    assert.equal(scope, `${base}/`);
    await p.reload({ waitUntil: 'load' });
    assert.match(await p.evaluate(() => navigator.serviceWorker.controller?.scriptURL || ''), /\/sw\.js$/);
  });
  await check('Chromium installability check: no errors (the browser will offer "Install app")', async () => {
    const cdp = await ctx.newCDPSession(p);
    const m = await cdp.send('Page.getAppManifest');
    assert.deepEqual(m.errors, [], JSON.stringify(m.errors));
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors, [], JSON.stringify(installabilityErrors));
  });
  await check('install bar: appears on beforeinstallprompt, 설치 opens the browser prompt, 닫기 is remembered', async () => {
    await p.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = () => { window.__prompted = true; return Promise.resolve(); };
      e.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(e);
    });
    await p.waitForSelector('[data-pwa="install"]', { timeout: 5000 });
    await p.getByRole('button', { name: '설치' }).click();
    await p.waitForFunction(() => window.__prompted === true);
    assert.ok(await p.evaluate(() => Number(localStorage.getItem('nuke-aegis-install-dismissed')) > 0), 'dismiss remembered');
    // within the quiet period a new event shows nothing
    await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => Promise.resolve(); e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
    await p.waitForTimeout(500);
    assert.equal(await p.locator('[data-pwa="install"]').count(), 0);
  });
  await check('/monitor keeps its own offline worker (evac-sw.js, scope /monitor)', async () => {
    await p.goto(`${base}/monitor`, { waitUntil: 'load' });
    await p.waitForTimeout(3000);
    const regs = await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => [r.scope, (r.active || r.installing || r.waiting)?.scriptURL]));
    assert.ok(regs.some(([s, u]) => s === `${base}/monitor` && /evac-sw\.js$/.test(u)), JSON.stringify(regs));
    assert.ok(regs.some(([s, u]) => s === `${base}/` && /\/sw\.js$/.test(u)), JSON.stringify(regs));
  });
  await check('offline: a visited page reopens; an unvisited page shows the offline guide', async () => {
    await p.goto(`${base}/`, { waitUntil: 'load' });
    await p.waitForTimeout(1500);
    await ctx.setOffline(true);
    await p.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
    assert.match(await p.title(), /NUKE AEGIS/);
    assert.equal(await p.locator('text=인터넷에 연결되어 있지 않습니다').count(), 0);
    await p.goto(`${base}/explosion`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('text=인터넷에 연결되어 있지 않습니다', { timeout: 5000 });
    await ctx.setOffline(false);
  });
  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));
  await ctx.close();

  await check('iPhone Safari: shows the "홈 화면에 추가" hint', async () => {
    const ic = await b.newContext({ ...devices['iPhone 13'] });
    const q = await ic.newPage();
    await q.goto(`${base}/`, { waitUntil: 'load' });
    await q.waitForSelector('[data-pwa="ios"]', { timeout: 10000 });
    assert.match(await q.locator('[data-pwa="ios"]').textContent(), /홈 화면에 추가/);
    await ic.close();
  });
  await check('installed app (standalone display mode): no install bar', async () => {
    const sc = await b.newContext({ ...devices['iPhone 13'] });
    await sc.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
    const q = await sc.newPage();
    await q.goto(`${base}/`, { waitUntil: 'load' });
    await q.waitForTimeout(5500);
    assert.equal(await q.locator('[data-pwa]').count(), 0);
    await sc.close();
  });

  await b.close();
  for (const r of results) console.log(r.join(' | '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
