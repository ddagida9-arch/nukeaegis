// Browser test of the report feature in the integrated screen (Playwright, headless Chromium + SwiftShader WebGL).
//   node scripts/e2e-reports.cjs [baseUrl=http://localhost:3000] [email] [password] [outDir] [liteUrl]
// Logs in through the API, opens the scenario module, moves the scenario to a real location, then:
// preview dialog, PDF download (+ embedded map image), Word download, 401 handling after logout, lite-mode 503 handling.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.argv[2] || 'http://localhost:3000';
const email = process.argv[3] || 'admin@demo.local';
const password = process.argv[4] || 'Demo-Admin-2026!';
const out = process.argv[5] || '.';
const lite = process.argv[6];
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]);
  }
};

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  { const nc = b.newContext.bind(b); b.newContext = async (o) => { const c = await nc(o); await c.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }); return c; }; }  // v5.8.0: skip the first-visit language chooser
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
  const login = await ctx.request.post(`${base}/api/monitor/auth/login`, { data: { email, password } });
  const token = (await login.json()).token;
  await ctx.addInitScript((t) => sessionStorage.setItem('kgdi-token', t), token);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await p.goto(`${base}/monitor?m=scenario`);
  await p.waitForSelector('[data-report="pdf"]', { timeout: 60000 });
  await p.waitForTimeout(6000);
  await p.getByLabel('위치 검색').fill('서울');
  await p.waitForTimeout(500);
  await p.locator('ul button', { hasText: '서울' }).first().click();
  await p.waitForTimeout(8000);

  await check('preview dialog shows the report with all chapters', async () => {
    await p.click('[data-report="preview"]');
    await p.waitForSelector('[role="dialog"] iframe', { timeout: 90000 });
    const html = await p.locator('[role="dialog"] iframe').getAttribute('srcdoc');
    for (const s of ['제1장 시뮬레이션 개요', '제9장 종합 결론', '부록 E 면책 및 사용 제한', '분석 구역 3D 지도']) assert.ok(html.includes(s), s);
    if (out) await p.screenshot({ path: path.join(out, 'r1-preview.png') });
    await p.locator('[role="dialog"]').getByRole('button', { name: '닫기', exact: true }).click();   // the shell also has '제어 패널 닫기'
  });
  await check('PDF download: file, name, embedded map image', async () => {
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('[data-report="pdf"]')]);
    const f = path.join(out, 'e2e-report.pdf');
    await dl.saveAs(f);
    const buf = fs.readFileSync(f);
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    assert.match(dl.suggestedFilename(), /^nuke-aegis-report-RPT-\d{8}-\d{6}-[0-9A-F]{4}\.pdf$/);
    assert.ok(buf.includes('/Subtype /Image'), 'map image embedded');
    assert.ok(buf.includes('NanumGothic'), 'Korean font embedded');
    await p.waitForSelector('[data-report-status="done"]', { timeout: 10000 });
    if (out) await p.screenshot({ path: path.join(out, 'r2-pdf-done.png') });
  });
  await check('Word download: DOCX package with the map picture', async () => {
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('[data-report="docx"]')]);
    const f = path.join(out, 'e2e-report.docx');
    await dl.saveAs(f);
    const buf = fs.readFileSync(f);
    assert.equal(buf.subarray(0, 2).toString(), 'PK');
    assert.ok(buf.includes('word/media/'), 'picture part present');
    assert.match(dl.suggestedFilename(), /\.docx$/);
  });
  await check('report settings tab: options and format', async () => {
    await p.getByRole('tab', { name: '보고서' }).click();
    await p.locator('input[data-chapter="weather"]').uncheck();
    await p.getByRole('radio', { name: 'Word (DOCX)' }).click();
    assert.equal(await p.getByRole('radio', { name: 'Word (DOCX)' }).getAttribute('aria-checked'), 'true');
    await p.locator('input[data-chapter="weather"]').check();
    if (out) await p.screenshot({ path: path.join(out, 'r3-panel.png') });
  });
  await check('not signed in → clear 401 message, no download', async () => {
    const anon = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
    await anon.goto(`${base}/monitor?m=scenario`);
    await anon.waitForSelector('[data-report="pdf"]', { timeout: 60000 });
    await anon.waitForTimeout(4000);
    await anon.click('[data-report="pdf"]');
    await anon.waitForSelector('[data-report-status="error"]', { timeout: 60000 });
    assert.match(await anon.locator('[data-report-status="error"]').first().textContent(), /로그인/);
    if (out) await anon.screenshot({ path: path.join(out, 'r4-401.png') });
    await anon.close();
  });
  await p.close();   // one WebGL page at a time (software rendering in CI is slow)
  if (lite) {
    await check('lite mode (no backend) → 503 message', async () => {
      const q = await ctx.newPage();
      await q.goto(`${lite}/monitor?m=scenario`);
      await q.waitForSelector('[data-report="docx"]', { timeout: 60000 });
      await q.waitForTimeout(4000);
      await q.click('[data-report="docx"]');
      await q.waitForSelector('[data-report-status="error"]', { timeout: 60000 });
      assert.match(await q.locator('[data-report-status="error"]').first().textContent(), /전체 백엔드|로그인/);
    });
  }
  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));
  await b.close();
  for (const r of results) console.log(r.join(' | '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
