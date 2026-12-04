// GLOBAL WATCH 서브메뉴 확인 (정적판): /globalwatch 화면, 관제 탭, 전체 메뉴 카드, 언어 전달, 휴대폰 화면.
//   npm run build:static && node scripts/e2e-globalwatch.cjs [port=8097] [shots-dir]
// GLOBAL WATCH 사이트 요청은 GW_LOCAL(기본 http://localhost:3100, GLOBAL WATCH dev-server)로 돌려서 시험합니다.
// GW_LOCAL이 없으면 빈 GLOBAL WATCH 대역 페이지를 돌려줍니다 (외부 사이트에 의존하지 않음).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../dist/static/public_html');
const port = Number(process.argv[2] || 8097);
const shots = process.argv[3] || '';
const base = `http://localhost:${port}`;
const GW_LOCAL = process.env.GW_LOCAL || 'http://localhost:3100';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.txt': 'text/plain', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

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
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0]]); }
};

async function route(page) {
  await page.route('**/*', async (r) => {
    const url = r.request().url();
    if (url.startsWith(base)) return r.continue();
    if (url.startsWith('https://global-watch-rho.vercel.app/')) {
      const rest = url.slice('https://global-watch-rho.vercel.app'.length);
      try { const resp = await r.fetch({ url: GW_LOCAL + rest }); return r.fulfill({ response: resp }); }
      catch { return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>GLOBAL WATCH</title><body><div class="brand">GLOBAL WATCH</div></body>' }); }
    }
    // GLOBAL WATCH가 쓰는 라이브러리(d3·topojson)는 로컬 사본이 있으면 그것으로
    if (/d3\.min\.js$/.test(url) && fs.existsSync('/tmp/wa/d3/package/dist/d3.min.js')) return r.fulfill({ path: '/tmp/wa/d3/package/dist/d3.min.js', contentType: 'text/javascript' });
    if (/topojson\.min\.js$/.test(url) && fs.existsSync('/tmp/wa/tj/package/dist/topojson.min.js')) return r.fulfill({ path: '/tmp/wa/tj/package/dist/topojson.min.js', contentType: 'text/javascript' });
    return r.abort();
  });
}

(async () => {
  await new Promise((ok) => server.listen(port, ok));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', '1'); } catch (e) { /* */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await route(page);

  await check('/globalwatch 열림 · GLOBAL WATCH 탭 선택됨', async () => {
    await page.goto(`${base}/globalwatch/`);
    await page.waitForSelector('iframe[title*="GLOBAL WATCH"]', { timeout: 20000 });
    const cur = await page.locator('nav a[aria-current="page"]').first().innerText();
    assert.match(cur, /GLOBAL WATCH/);
  });
  await check('GLOBAL WATCH 화면을 품고, 한국어로 전달', async () => {
    const src = await page.locator('iframe[title*="GLOBAL WATCH"]').getAttribute('src');
    assert.match(src, /^https:\/\/global-watch-rho\.vercel\.app\/\?lang=ko&from=nukeaegis$/);
    const fr = page.frameLocator('iframe[title*="GLOBAL WATCH"]');
    await fr.locator('text=GLOBAL WATCH').first().waitFor({ timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector('[role="status"]'), null, { timeout: 20000 });
  });
  await check('GLOBAL WATCH 자체 언어 버튼은 숨김 (언어는 NUKE AEGIS가 정함)', async () => {
    const fr = page.frameLocator('iframe[title*="GLOBAL WATCH"]');
    await fr.locator('html[data-embed="nukeaegis"]').waitFor({ state: 'attached', timeout: 20000 });
    assert.equal(await fr.locator('#bLang').count(), 0);
  });
  await check('새 창으로 열기 링크', async () => {
    const href = await page.locator('a', { hasText: '새 창으로 열기' }).first().getAttribute('href');
    assert.match(href, /^https:\/\/global-watch-rho\.vercel\.app\//);
    assert.equal(await page.locator('a', { hasText: '새 창으로 열기' }).first().getAttribute('target'), '_blank');
  });
  if (shots) await page.screenshot({ path: path.join(shots, 'gw-desktop.png') });

  await check('핵재난 관제·기후위기·탄소배출 탭에 GLOBAL WATCH', async () => {
    for (const p of ['/nuclear/', '/climate/', '/carbon/']) {
      await page.goto(`${base}${p}`);
      await page.waitForSelector('nav a[href="/globalwatch"]', { timeout: 20000 });
    }
  });
  await check('전체 메뉴(/dashboards) 카드와 목록', async () => {
    await page.goto(`${base}/dashboards/`);
    await page.waitForSelector('a[data-hub="/globalwatch"]', { timeout: 20000 });
    const img = await page.locator('a[data-hub="/globalwatch"] img').evaluate((i) => i.complete && i.naturalWidth > 0);
    assert.ok(img, '카드 이미지');
  });
  await check('안전 지도(/guide) 메뉴에 GLOBAL WATCH', async () => {
    await page.goto(`${base}/guide/`);
    assert.ok(await page.locator('[data-menu-sim] a[href="/globalwatch/"]').count() >= 1);
  });

  for (const [aegis, gw] of [['ja', 'ja'], ['zh-CN', 'zh'], ['zh-TW', 'zh-TW'], ['tl', 'en'], ['vi', 'vi']]) {
    await check(`언어 전달 ${aegis} → ${gw}`, async () => {
      await page.evaluate((l) => localStorage.setItem('aegis-lang', l), aegis);
      await page.goto(`${base}/globalwatch/`);
      await page.waitForFunction((g) => { const f = document.querySelector('iframe[title*="GLOBAL WATCH"]'); return f && f.getAttribute('src').includes(`lang=${g}&`); }, gw, { timeout: 20000 });
    });
  }
  await page.evaluate(() => localStorage.setItem('aegis-lang', 'ko'));

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', '1'); } catch (e) { /* */ } });
  const mp = await phone.newPage();
  mp.on('pageerror', (e) => errors.push(String(e)));
  await route(mp);
  await check('휴대폰: 가로 넘침 없음 · 화면 높이 대부분을 GLOBAL WATCH가 차지', async () => {
    await mp.goto(`${base}/globalwatch/`);
    await mp.waitForSelector('iframe[title*="GLOBAL WATCH"]', { timeout: 20000 });
    await mp.waitForTimeout(1500);
    const r = await mp.evaluate(() => { const f = document.querySelector('iframe[title*="GLOBAL WATCH"]').getBoundingClientRect(); return { over: document.documentElement.scrollWidth > innerWidth + 1, h: f.height, vh: innerHeight }; });
    assert.ok(!r.over, '가로 넘침');
    assert.ok(r.h > r.vh * 0.6, `높이 ${r.h}/${r.vh}`);
  });
  if (shots) await mp.screenshot({ path: path.join(shots, 'gw-phone.png') });

  await check('페이지 오류 없음', async () => { assert.deepEqual(errors, []); });

  await browser.close(); server.close();
  for (const r of results) console.log(r.join(' · '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\nGLOBAL WATCH 서브메뉴: ${results.length - fail}/${results.length} 통과`);
  process.exit(fail ? 1 : 0);
})();
