// v5.7.0 AI MEDIA CENTER menu check (server edition). Needs a running site (next start, MONITOR_API_URL → backend)
// whose backend reaches a Media Center with at least one approved job. Login is the admin token in sessionStorage.
//   BASE=http://localhost:3000 TOKEN=<admin jwt> node scripts/e2e-media.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const base = process.env.BASE || 'http://localhost:3000';
const token = process.env.TOKEN || 'e2e';
const shots = process.env.SHOTS || '';
const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};

(async () => {
  const b = await chromium.launch();
  const errors = [];
  for (const [vp, size] of [['pc', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport: size });
    await ctx.addInitScript((t) => { try { sessionStorage.setItem('kgdi-token', t); localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }, token);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));

    await check(`${vp}: admin menu has AI MEDIA CENTER on every admin page`, async () => {
      for (const p of ['/monitor/admin/site', '/monitor/admin/newsletter', '/monitor/admin/media']) {
        await page.goto(base + p, { waitUntil: 'domcontentloaded' });
        const a = page.locator('nav[aria-label="관리 메뉴"] a[href="/monitor/admin/media"]');
        await a.waitFor({ timeout: 15000 });
        assert.match(await a.textContent(), /AI MEDIA CENTER/);
      }
    });
    await check(`${vp}: status page shows connection, counts and the open button`, async () => {
      await page.goto(base + '/monitor/admin/media', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-media-kpis]', { timeout: 15000 });
      assert.equal((await page.textContent('[data-media-state]')).trim(), '연결됨');
      assert.match(await page.textContent('[data-media-status]'), /v1\.0\.0/);
      const kpis = await page.textContent('[data-media-kpis]');
      assert.match(kpis, /검수 대기/); assert.match(kpis, /최종 승인/);
      const open = page.locator('[data-media-open]');
      assert.match(await open.getAttribute('href'), /\/admin\/$/);
      assert.equal(await open.getAttribute('target'), '_blank');
      assert.equal(await page.locator('nav[aria-label="관리 메뉴"] a[aria-current="page"]').getAttribute('href'), '/monitor/admin/media');
      if (shots) await page.screenshot({ path: path.join(shots, `media-admin-${vp}.png`), fullPage: true });
    });
    await ctx.close();
  }

  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 } });
    await ctx.addInitScript((t) => { try { sessionStorage.setItem('kgdi-token', t); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }, token);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await check('newsletter: 영상에서 가져오기 lists only approved / published videos', async () => {
      await page.goto(base + '/monitor/admin/newsletter', { waitUntil: 'domcontentloaded' });
      await page.click('[data-nl-tab="write"]');
      await page.click('[data-nl-media]');
      await page.waitForSelector('[data-nl-media-job]', { timeout: 15000 });
      const ids = await page.locator('[data-nl-media-job]').evaluateAll((els) => els.map((e) => e.getAttribute('data-nl-media-job')));
      assert.ok(ids.includes('261201-210000-a1b2c3') && ids.includes('261201-212000-0f9e8d'));
      assert.ok(!ids.includes('261201-211500-d4e5f6'), 'a video still in review must not be listed');
    });
    await check('newsletter: importing fills the item, warns, and the approval check still asks for the fact check', async () => {
      await page.click('[data-nl-media-job="261201-210000-a1b2c3"] button');
      await page.waitForSelector('[data-nl-media-panel]', { state: 'detached', timeout: 10000 });
      assert.equal(await page.locator('[data-nl-item]').count(), 1);
      assert.equal(await page.inputValue('[data-nl-title]'), '북한 탄도미사일 발사 — 합참 발표 정리');
      assert.equal(await page.inputValue('[data-nl-cat]'), 'nuclear-security');
      assert.equal(await page.inputValue('[data-nl-src]'), '합동참모본부');
      assert.equal(await page.inputValue('[data-nl-url]'), 'https://www.jcs.mil.kr/bbs/x');
      assert.equal(await page.inputValue('[data-nl-date]'), '2026-11-30');
      assert.equal(await page.inputValue('[data-nl-subject]'), '북한 탄도미사일 발사 — 합참 발표 정리');
      const msg = await page.textContent('[data-nl-msg]');
      assert.match(msg, /가져왔습니다/); assert.match(msg, /사실 확인/); assert.match(msg, /요약이 비어/);
      assert.equal(await page.isChecked('[data-nl-factcheck]'), false);
      await page.fill('[data-nl-summary]', '합동참모본부 발표 기준으로 정리한 요약입니다.');
      await page.click('[data-nl-save]');
      await page.waitForSelector('[data-nl-check]', { timeout: 10000 });
      const chk = await page.textContent('[data-nl-check]');
      assert.match(chk, /AI 요약/);
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'newsletter-import.png'), fullPage: true });
    });
    await check('newsletter: a second import is added as a new item', async () => {
      await page.click('[data-nl-media]');
      await page.waitForSelector('[data-nl-media-job]');
      await page.click('[data-nl-media-job="261201-212000-0f9e8d"] button');
      await page.waitForFunction(() => document.querySelectorAll('[data-nl-item]').length === 2, null, { timeout: 10000 });
      assert.equal(await page.locator('[data-nl-cat]').nth(1).inputValue(), 'aegis-news');
    });
    await ctx.close();
  }
  await check('no page errors', async () => { assert.deepEqual(errors, []); });
  await b.close();
  for (const r of results) console.log(r.join('  '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
