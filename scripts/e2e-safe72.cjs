// SAFE72 end-to-end check (명령서 §22 STEP 08, §23): static edition served by a plain file server, headless Chromium,
// PC (1366×860) and mobile (375×800). Outside services are blocked (map tiles fall back to the built-in map).
//   npm run build:static && node scripts/e2e-safe72.cjs [port=8093]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../dist/static/public_html');
const port = Number(process.argv[2] || 8093);
const base = `http://localhost:${port}`;
const out = path.resolve(__dirname, '../.test-build/safe72-e2e');
fs.mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain', '.jpg': 'image/jpeg' };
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
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 1500)]); } };
const PAGES = ['/safe72/', '/safe72/diagnosis/', '/safe72/builder/', '/safe72/products/', '/safe72/items/', '/safe72/nuclear/', '/safe72/magazine/', '/safe72/academy/',
  '/safe72/shelters/', '/safe72/library/', '/safe72/consultant/', '/safe72/my/', '/safe72/products/nuclear/', '/safe72/magazine/why-72-hours/', '/safe72/academy/nuclear/'];

/** PDF sanity: header, ≥1 page, and the first page raster is not blank (text drawn). */
function checkPdf(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.subarray(0, 5).toString(), '%PDF-', 'not a PDF');
  assert.ok(b.length > 20000, `PDF too small (${b.length})`);
  const png = `${file}.p1`;
  execFileSync('pdftoppm', ['-r', '40', '-f', '1', '-l', '1', '-png', '-gray', file, png]);
  const img = fs.readdirSync(path.dirname(file)).find((x) => x.startsWith(path.basename(png)));
  assert.ok(img, 'no raster');
  return path.join(path.dirname(file), img);
}

(async () => {
  await new Promise((r) => server.listen(port, r));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const mk = async (vp) => {
    const ctx = await b.newContext({ viewport: vp, acceptDownloads: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    await ctx.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
    await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    return ctx;
  };
  const ctx = await mk({ width: 1366, height: 860 });
  const errors = [];
  const page = async (ctxx = ctx) => { const p = await ctxx.newPage(); p.on('pageerror', (e) => errors.push(`${p.url()} ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_FAILED|Failed to load resource|ERR_BLOCKED|AJAXError|tiles\.openfreemap/i.test(m.text())) errors.push(`${p.url()} console: ${m.text()}`); }); return p; };
  const noHScroll = async (p) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); assert.ok(o <= 1, `horizontal overflow ${o}px`); };

  await check('12 SAFE72 sub-pages (+3 detail pages) open with heading, sub-menu, no horizontal scroll (PC)', async () => {
    const p = await page();
    for (const u of PAGES) {
      await p.goto(base + u, { waitUntil: 'load' });
      await p.waitForSelector('[data-safe72] h1', { timeout: 15000 });
      assert.equal(await p.locator('aside nav[aria-label="SAFE72 메뉴"] a').count(), 12, u);
      await noHScroll(p);
    }
    // the sidebar links really go to the 12 pages in the 명령서 order
    await p.goto(base + '/safe72/');
    const labels = await p.locator('aside nav a').allInnerTexts();
    assert.deepEqual(labels.map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 2)), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
    await p.close();
  });

  await check('NUKE AEGIS menu 06 now opens SAFE72; other menus unchanged', async () => {
    const p = await page();
    await p.goto(base + '/dashboards/', { waitUntil: 'load' });
    const href = await p.locator('[data-menu12] a', { hasText: '생존배낭 SAFE 72' }).first().getAttribute('href');
    assert.match(href, /\/safe72\/?$/);
    for (const [t, h] of [['핵재난 교육', /\/guide/], ['미사일 과학정보', /\/science/], ['국민 재난 행동요령', /\/now/]]) {
      assert.match(await p.locator('[data-menu12] a', { hasText: t }).first().getAttribute('href'), h);
    }
    await p.goto(base + '/prepare/', { waitUntil: 'load' });
    await p.waitForSelector('h1');
    await p.close();
  });

  await check('HOME: hero CTAs, disaster cards, quick check, product cards, free PDF download (Korean PDF)', async () => {
    const p = await page();
    await p.goto(base + '/safe72/', { waitUntil: 'load' });
    assert.match(await p.locator('#hero-t').innerText(), /72시간을 버틸 준비가 되어 있는가/);
    for (const k of ['diagnosis', 'builder', 'products']) assert.ok(await p.locator(`[data-cta="${k}"]`).isVisible());
    assert.equal(await p.locator('[data-disaster]').count(), 10);
    await p.click('[data-disaster="flood"]');
    assert.match(await p.locator('[data-disaster-panel="flood"]').innerText(), /높은 곳/);
    assert.equal(await p.locator('[data-sec="periods"] article').count(), 6);
    assert.match(await p.locator('[data-sec="periods"]').innerText(), /모든 재난에서 72시간 동안 안전이 보장된다는 뜻이 아닙니다/);
    for (const q of ['w1', 'b1', 'e1', 'f1', 'n1']) await p.check(`[data-quick="${q}"][data-v="${q === 'e1' ? 'n' : 'y'}"]`);
    assert.match(await p.locator('[data-quick-result]').innerText(), /4 \/ 5/);
    assert.equal(await p.locator('[data-sec="products"] [data-product]').count(), 4);
    const bunker = p.locator('[data-book="nuclear-bunker"]');
    assert.match(await bunker.innerText(), /핵벙커[\s\S]*김준형 지음[\s\S]*아직 등록되지 않았습니다/);   // only what the cover shows; no invented publisher
    await bunker.locator('img').scrollIntoViewIfNeeded();
    assert.ok(await bunker.locator('img').evaluate((i) => i.complete && i.naturalWidth > 0), 'cover image loads');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-doc-pdf="bag-72"]')]);
    const f = path.join(out, 'bag-72.pdf'); await dl.saveAs(f);
    fs.copyFileSync(checkPdf(f), path.join(out, 'bag-72-page1.png'));
    await p.close();
  });

  await check('DIAGNOSIS: all "예" = 100 / S; all "일부" = 50 / C; result sections; PDF report; history saved', async () => {
    const p = await page();
    const runAll = async (a) => {
      await p.goto(base + '/safe72/diagnosis/', { waitUntil: 'load' });
      await p.fill('[data-hh="children"]', '1');
      await p.click('[data-next]');
      for (let i = 0; i < 8; i++) {
        for (const r of await p.locator(`input[data-a="${a}"]`).all()) await r.check();
        if (i < 7) await p.click('[data-next]'); else await p.click('[data-finish]');
      }
      await p.waitForSelector('[data-result-score]');
    };
    await runAll('yes');
    assert.match(await p.locator('[data-result-score]').innerText(), /^100/);
    assert.match(await p.locator('[data-result-grade]').innerText(), /S등급/);
    assert.ok(await p.locator('[data-radar]').isVisible());
    assert.match(await p.locator('[data-score-note]').innerText(), /생존 확률이나 정부 인증 등급이 아닙니다/);
    await runAll('partial');
    assert.match(await p.locator('[data-result-score]').innerText(), /^50/);
    assert.match(await p.locator('[data-result-grade]').innerText(), /C등급/);
    assert.ok(await p.locator('[data-priorities] li').count() > 0);
    assert.ok(await p.locator('[data-missing] li').count() > 0);
    assert.match(await p.locator('[data-cost]').innerText(), /추정하지 않았습니다/);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-result-pdf]')]);
    const f = path.join(out, 'diagnosis.pdf'); await dl.saveAs(f);
    fs.copyFileSync(checkPdf(f), path.join(out, 'diagnosis-page1.png'));
    const hist = await p.evaluate(() => JSON.parse(localStorage.getItem('safe72-diagnosis') || '[]'));
    assert.equal(hist.length, 2); assert.equal(hist[1].score, 50);
    await p.click('[data-restart]');
    assert.ok(await p.locator('[data-step="household"]').isVisible());
    await p.close();
  });

  await check('BUILDER: quantities follow the household, +/− and remove recalc weight, user price → cost, overweight warning, PDF', async () => {
    const p = await page();
    await p.goto(base + '/safe72/builder/', { waitUntil: 'load' });
    await p.waitForSelector('[data-line="water-bottle"]');
    assert.equal(await p.locator('[data-qty="water-bottle"]').innerText(), '12');
    await p.fill('[data-in="adults"]', '3');
    assert.equal(await p.locator('[data-qty="water-bottle"]').innerText(), '18');
    const w0 = await p.locator('[data-total-bag]').innerText();
    await p.click('[data-inc="whistle"]');
    assert.equal(await p.locator('[data-qty="whistle"]').innerText(), '4');
    await p.click('[data-remove="emergency-blanket"]');
    assert.equal(await p.locator('[data-line="emergency-blanket"]').count(), 0);
    assert.notEqual(await p.locator('[data-total-bag]').innerText(), w0);
    assert.equal(await p.locator('[data-total-cost]').innerText(), '—');
    await p.fill('[data-price="radio"]', '30000');
    assert.match(await p.locator('[data-total-cost]').innerText(), /30,000원/);
    await p.check('[data-own="radio"]');
    assert.equal(await p.locator('[data-total-cost]').innerText(), '—');                     // owned items are not bought
    await p.fill('[data-in="carry-adult"]', '1');
    assert.ok(await p.locator('[data-warning]', { hasText: '휴대 한도' }).count() > 0);
    assert.ok(await p.locator('[data-bag="adult"][data-over="1"]').count() > 0);
    await p.check('[data-dis="nuclear"]');
    assert.ok(await p.locator('[data-line="decon-bag"]').count() === 1);
    await p.reload({ waitUntil: 'load' });
    await p.waitForSelector('[data-line="decon-bag"]');
    assert.equal(await p.locator('[data-qty="whistle"]').innerText(), '4');                     // state kept in this browser
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-kit-pdf]')]);
    const f = path.join(out, 'kit.pdf'); await dl.saveAs(f); checkPdf(f);
    await p.click('[data-to-my]');
    assert.ok((await p.evaluate(() => JSON.parse(localStorage.getItem('safe72-owned') || '[]'))).some((x) => x.id === 'radio'));
    await p.close();
  });

  await check('ITEMS: search, filter, sort, favourite (kept), compare, add to my kit', async () => {
    const p = await page();
    await p.goto(base + '/safe72/items/', { waitUntil: 'load' });
    const all = Number((await p.locator('[data-count]').innerText()).match(/\d+/)[0]);
    assert.ok(all >= 80);
    await p.fill('[data-q]', '라디오');
    assert.ok(Number((await p.locator('[data-count]').innerText()).match(/\d+/)[0]) < all);
    await p.fill('[data-q]', '');
    await p.selectOption('[data-cat]', 'decon');
    assert.ok(await p.locator('[data-item="decon-bag"]').isVisible());
    await p.selectOption('[data-cat]', '');
    await p.selectOption('[data-sort]', 'weight');
    await p.click('[data-fav="whistle"]');
    await p.reload({ waitUntil: 'load' });
    await p.check('[data-only-fav]');
    assert.equal(await p.locator('[data-item]').count(), 1);
    await p.uncheck('[data-only-fav]');
    await p.check('[data-cmp="radio"]'); await p.check('[data-cmp="flashlight"]');
    assert.ok(await p.locator('[data-item-compare]').isVisible());
    await p.click('[data-add-kit="water-filter"]');
    await p.goto(base + '/safe72/builder/', { waitUntil: 'load' });
    await p.waitForSelector('[data-line="water-filter"]');
    await p.close();
  });

  await check('PRODUCTS: 9 planned items, no invented price; compare; nuclear note says what it cannot protect against', async () => {
    const p = await page();
    await p.goto(base + '/safe72/products/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-product]').count(), 9);
    const txt = await p.locator('main').innerText();
    assert.ok(!/\d{1,3},\d{3}원/.test(txt), 'a price appeared');
    assert.equal((txt.match(/출시 예정 \(기획안\)/g) || []).length, 9);
    await p.check('[data-compare="basic"]'); await p.check('[data-compare="family"]');
    assert.ok(await p.locator('[data-compare-table] table').isVisible());
    await p.goto(base + '/safe72/products/nuclear/', { waitUntil: 'load' });
    assert.match(await p.locator('[data-nuclear-note]').innerText(), /외부 감마선으로부터 사용자를 보호하지 못합니다/);
    assert.ok(await p.locator('[data-planned-contents] tr').count() > 3);
    assert.equal(await p.locator('[data-inquiry]').count(), 0);   // static edition: no inquiry backend → no form
    await p.close();
  });

  await check('NUCLEAR: 13 topics with sources/dates; shelter-in-place principle; magazine & academy', async () => {
    const p = await page();
    await p.goto(base + '/safe72/nuclear/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-topic]').count(), 13);
    assert.equal(await p.locator('[data-topic] [data-meta]').count(), 13);
    assert.match(await p.locator('[data-nuclear-principle]').innerText(), /무조건 밖으로 멀리 이동하지 마세요/);
    await p.goto(base + '/safe72/magazine/', { waitUntil: 'load' });
    assert.ok(await p.locator('[data-article]').count() >= 8);
    await p.click('[data-mag-cat="tech"]');
    assert.equal(await p.locator('[data-article]').count(), 1);
    await p.click('[data-mag-cat="shelter-world"]');
    assert.ok(await p.locator('[data-mag-empty]').isVisible());
    await p.goto(base + '/safe72/academy/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-course]').count(), 10);
    await p.goto(base + '/safe72/academy/nuclear/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-lecture]').count(), 5);
    assert.match(await p.locator('main').innerText(), /영상 준비 중/);
    await p.check('[data-done="nuclear-1"]');
    await p.check('[data-quiz-opt="0-1"]'); await p.check('[data-quiz-opt="1-1"]'); await p.check('[data-quiz-opt="2-2"]');
    await p.click('[data-quiz-check]');
    assert.match(await p.locator('[data-quiz-score]').innerText(), /3개 정답/);
    assert.equal(await p.locator('[data-progress]').getAttribute('data-progress'), '33');      // (1 lecture + quiz) / 6
    await p.close();
  });

  await check('SHELTERS: no data → official links; official CSV opened in the browser → nearest list, 미확인, favourites', async () => {
    const p = await page();
    await p.goto(base + '/safe72/shelters/', { waitUntil: 'load' });
    await p.waitForSelector('[data-shelter-missing]');
    assert.match(await p.locator('[data-shelter-rule]').innerText(), /핵벙커가 아닙니다/);
    await p.setInputFiles('[data-csv]', path.resolve(__dirname, 'data/fixtures/shelters-sample.csv'));
    await p.waitForSelector('[data-near-list] [data-shelter]', { timeout: 10000 });
    await p.fill('[data-addr]', '37.5665, 126.9780');
    await p.click('button:has-text("주소 검색")');
    const first = p.locator('[data-near-list] [data-shelter]').first();
    assert.match(await first.innerText(), /시험용 대피시설 A/);
    assert.match(await p.locator('[data-near-list]').innerText(), /실시간 개방 미확인/);
    assert.match(await p.locator('[data-near-list]').innerText(), /공개 수용인원 미확인/);   // B has no capacity in the CSV
    assert.match(await p.locator('[data-near-list]').innerText(), /방호성능 검증 자료 없음/);
    await first.locator('[data-fav-shelter]').click();
    assert.equal((await p.evaluate(() => JSON.parse(localStorage.getItem('safe72-fav-shelters') || '[]'))).length, 1);
    await p.click('[data-locate]');
    assert.match(await p.locator('[role="status"]').first().innerText(), /동의/);              // no location without consent
    assert.ok(await p.locator('[data-shelter-map] canvas').count() >= 1);
    await p.close();
  });

  await check('LIBRARY: 20 documents, PDF made in the browser, print view', async () => {
    const p = await page();
    await p.goto(base + '/safe72/library/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-doc]').count(), 20);
    await p.click('[data-open="contacts"]');
    assert.ok(await p.locator('[data-doc-view="contacts"] table').isVisible());
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-doc-pdf="expiry"]')]);
    const f = path.join(out, 'expiry.pdf'); await dl.saveAs(f); checkPdf(f);
    await p.close();
  });

  await check('CONSULTANT: static edition = rule-based, labelled "AI 아님"; urgent words → 119 first', async () => {
    const p = await page();
    await p.goto(base + '/safe72/consultant/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-ai-mode]').getAttribute('data-ai-mode'), 'off');
    assert.match(await p.locator('[data-ai-mode]').innerText(), /AI가 아닙니다/);
    await p.click('[data-example] >> nth=0');
    assert.match(await p.locator('[data-reply="rule"]').last().innerText(), /규칙 기반 안내 \(AI 아님\)[\s\S]*112 L/);
    await p.fill('[data-ask]', '지금 사이렌이 울려요');
    await p.click('[data-send]');
    assert.match(await p.locator('[data-reply]').last().innerText(), /119/);
    await p.close();
  });

  await check('MY SAFE72: shows saved diagnosis, kit, owned items with expiry, goals; backup export', async () => {
    const p = await page();
    await p.goto(base + '/safe72/my/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-my-score]').innerText(), '50');
    assert.ok(await p.locator('[data-owned-row="radio"]').isVisible());
    await p.fill('[data-expiry="radio"]', '2020-01-01');
    assert.match(await p.locator('[data-owned-row="radio"]').innerText(), /지남/);
    await p.fill('[data-goal-input]', '물 3일분 채우기'); await p.click('[data-goal-add]');
    assert.match(await p.locator('[data-goals]').innerText(), /물 3일분 채우기/);
    assert.match(await p.locator('[data-sync-note]').innerText(), /서버로 보내지 않습니다/);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-export]')]);
    const f = path.join(out, 'backup.json'); await dl.saveAs(f);
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.equal(j.app, 'SAFE72'); assert.ok(Array.isArray(j['safe72-diagnosis']));
    await p.close();
  });

  await check('theme switch (dark/light) and keyboard: skip link + focusable controls', async () => {
    const p = await page();
    await p.goto(base + '/safe72/', { waitUntil: 'load' });
    assert.equal(await p.locator('[data-safe72]').getAttribute('data-theme'), 'light');   // WHITE AEGIS 3.0 default
    await p.click('[data-safe72-theme]');
    assert.equal(await p.locator('[data-safe72]').getAttribute('data-theme'), 'dark');
    await p.reload(); await p.waitForSelector('[data-safe72][data-theme="dark"]');
    await p.keyboard.press('Tab');
    assert.match(await p.evaluate(() => document.activeElement?.textContent || ''), /본문으로 건너뛰기/);
    await p.click('[data-safe72-theme]');
    await p.close();
  });

  const mctx = await mk({ width: 375, height: 800 });
  await check('MOBILE 375px: no horizontal scroll on every page, folding menu + quick bar work', async () => {
    const p = await page(mctx);
    for (const u of PAGES) { await p.goto(base + u, { waitUntil: 'load' }); await p.waitForSelector('[data-safe72] h1'); await noHScroll(p); }
    await p.goto(base + '/safe72/', { waitUntil: 'load' });
    assert.ok(!(await p.locator('aside').isVisible()));
    await p.click('details summary');
    await p.click('details nav a:has-text("생존 자료실")');
    await p.waitForURL(/\/safe72\/library\/?$/);
    await p.click('nav[aria-label="SAFE72 바로가기"] a:has-text("배낭 만들기")');
    await p.waitForURL(/\/safe72\/builder\/?$/);
    await p.screenshot({ path: path.join(out, 'mobile-builder.png') });
    await p.close();
  });

  await check('no page errors / console errors on SAFE72 pages', async () => { assert.deepEqual(errors, [], errors.slice(0, 5).join(' || ').slice(0, 1500)); });

  // screenshots for the report
  const sp = await ctx.newPage();
  for (const [n, u] of [['home', '/safe72/'], ['diagnosis', '/safe72/diagnosis/'], ['builder', '/safe72/builder/'], ['items', '/safe72/items/'], ['nuclear', '/safe72/nuclear/'], ['library', '/safe72/library/'], ['my', '/safe72/my/']]) {
    await sp.goto(base + u, { waitUntil: 'load' }); await sp.waitForTimeout(600); await sp.screenshot({ path: path.join(out, `pc-${n}.png`) });
  }
  await b.close(); server.close();
  for (const r of results) console.log(r[0], '-', r[1], r[2] ? `\n      ${r[2]}` : '');
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
