// End-to-end check of the integrated screen (Playwright, headless Chromium with SwiftShader WebGL).
//   node scripts/e2e-ops.cjs [baseUrl=http://localhost:3000] [liteUrl] [shotDir]
// Checks: exactly ONE Cesium viewer while switching through all six modules; each module's panel appears;
// layer switches; unified coordinate search; old addresses redirect into the hub; connection status visible;
// lite mode (no backend) shows "미연결" instead of empty data.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = process.argv[2] || 'http://localhost:3000';
const lite = process.argv[3];
const shots = process.argv[4];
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
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  const viewers = () => p.locator('.cesium-viewer').count();
  const shot = async (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });

  await p.goto(`${base}/monitor`);
  await p.waitForSelector('.cesium-viewer', { timeout: 60000 });
  await p.waitForTimeout(6000);
  await check('hub loads with exactly one Cesium viewer', async () => assert.equal(await viewers(), 1));
  await check('connection status is shown for the active module', async () => {
    await p.waitForSelector('[data-module-btn="situation"] i', { timeout: 15000 });
  });
  await shot('o1-situation');

  const panels = { weather: null, scenario: '피해평가 참고정보', radiation: '방사선 상세 정보', evacuation: '대피 안내 결과', shelters: '대피시설 결과와 상세' };
  for (const [m, label] of Object.entries(panels)) {
    await check(`module ${m}: opens in the same viewer`, async () => {
      await p.click(`[data-module-btn="${m}"]`);
      await p.waitForTimeout(m === 'scenario' ? 5000 : 3500);
      assert.equal(await viewers(), 1, 'viewer count');
      if (label) assert.ok(await p.locator(`aside[aria-label="${label}"]`).isVisible(), 'module right panel visible');
      assert.ok(await p.locator(`[data-ops-sources="${m}"]`).isVisible(), 'module data sources visible');
      assert.ok(new URL(p.url()).searchParams.get('m') === m, 'url reflects module');
    });
    await shot(`o-${m}`);
  }
  await check('only the active module panel is visible', async () => {
    const vis = await p.locator('aside[data-module]').evaluateAll((els) => els.filter((e) => !e.hidden).map((e) => e.getAttribute('data-module')));
    assert.deepEqual(vis, ['shelters']);
  });
  await check('layer switch toggles and persists', async () => {
    const box = p.locator('input[data-layer="shelters"]');
    await box.uncheck();
    assert.equal(await box.isChecked(), false);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('nuke-aegis-layers') || '{}').shelters);
    assert.equal(saved, false);
    await box.check();
  });
  await check('every layer declares its data kind (observed / forecast / model / visual / official)', async () => {
    const kinds = await p.locator('label:has(input[data-layer]) i').allTextContents();
    for (const k of ['관측값', '예보값', '모델 결과(시뮬레이션)', '교육용 시각화(계산 아님)', '공식 발표']) assert.ok(kinds.includes(k), k);
  });
  await check('unified search: coordinates fly the shared camera', async () => {
    await p.click('[data-module-btn="situation"]');
    await p.locator('aside form[role="search"] input').first().fill('35.1796, 129.0756');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(4000);
    assert.equal(await viewers(), 1);
    assert.ok(await p.locator('[role="dialog"][aria-label="detail"]').isVisible(), 'place card for the coordinate');
  });
  await check('old feature addresses redirect into the hub', async () => {
    for (const [path, m] of [['/scenario', 'scenario'], ['/radiation', 'radiation'], ['/evacuation', 'evacuation'], ['/shelters', 'shelters']]) {
      const r = await ctx.request.get(base + path, { maxRedirects: 0 });
      assert.equal(r.status(), 307, path);
      assert.ok(r.headers().location.endsWith(`/monitor?m=${m}`), path);
    }
  });
  await check('deep link opens the module directly', async () => {
    await p.goto(`${base}/monitor?m=radiation`);
    await p.waitForSelector('aside[aria-label="방사선 상세 정보"]:not([hidden])', { timeout: 60000 });
    assert.equal(await viewers(), 1);
  });
  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));

  if (lite) {
    const q = await ctx.newPage();
    await q.goto(`${lite}/monitor?m=shelters`);
    await q.waitForSelector('.cesium-viewer', { timeout: 60000 });
    await q.waitForTimeout(5000);
    await check('lite mode: module without backend says 미연결', async () => {
      assert.ok(await q.locator('[data-disconnected="shelters"]').isVisible(), 'disconnected notice');
      assert.ok((await q.locator('[data-ops-sources="shelters"]').textContent()).includes('미연결'));
    });
    if (shots) await q.screenshot({ path: `${shots}/o-lite.png` });
  }
  await b.close();
  for (const r of results) console.log(r.join(' | '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
