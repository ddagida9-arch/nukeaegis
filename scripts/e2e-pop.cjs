// Population data in the simulator, headless Chromium against `next start` with POP_DATA_DIR set to a
// test fixture (scripts/pop/build_pop_tiles.py on a synthetic raster: 1000 persons per 30" cell over 125–129°E,
// 36–39°N — test data, not population).
//   node scripts/e2e-pop.cjs [base=http://localhost:3000]
// Checks the three modes: grid (inside the dataset), built-in Korean approximation (Korea, outside dataset),
// no data (elsewhere: dashes, never invented numbers), the per-ring counts against the fixture's known density,
// and the country line (World Bank total).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = process.argv[2] || 'http://localhost:3000';
const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};
const num = (s) => Number(String(s).replace(/[^\d]/g, ''));

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  { const nc = b.newContext.bind(b); b.newContext = async (o) => { const c = await nc(o); await c.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }); return c; }; }  // v5.8.0: skip the first-visit language chooser
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  const tiles = [];
  p.on('request', (r) => { if (/\/api\/pop\/t\//.test(r.url())) tiles.push(r.url()); });
  await p.addInitScript(() => localStorage.setItem('kns-lang', 'ko'));
  await p.goto(base + '/');
  await p.waitForSelector('.cesium-viewer', { timeout: 60000 });
  const box = p.locator('form[role="search"] input').first();
  await box.waitFor();
  await p.waitForFunction(() => !document.querySelector('form[role="search"] input')?.disabled, null, { timeout: 60000 });
  const go = async (q) => {
    await box.fill(q);
    await box.press('Enter');
    await p.getByRole('tab', { name: '피해' }).first().click().catch(() => {});
    await p.waitForSelector('[data-pop-mode]', { timeout: 30000 });
    await p.waitForFunction(() => !/불러오는 중/.test(document.querySelector('[data-pop-mode]')?.textContent || ''), null, { timeout: 30000 });
    await p.waitForTimeout(800);
  };

  await check('index.json served by /api/pop', async () => {
    const r = await ctx.request.get(base + '/api/pop/index.json');
    assert.equal(r.status(), 200);
    assert.equal((await r.json()).format, 'aegis-pop-v1');
    assert.equal((await ctx.request.get(base + '/api/pop/../../etc/passwd')).status(), 404);
  });

  await check('inside the dataset → grid mode with source line; ring counts match the fixture density', async () => {
    await go('37.5, 127.0');
    const el = p.locator('[data-pop-mode]');
    assert.equal(await el.getAttribute('data-pop-mode'), 'grid');
    const txt = await el.innerText();
    assert.match(txt, /TEST FIXTURE \(synthetic\)/);
    assert.match(txt, /2025/);
    assert.ok(tiles.length >= 1, 'tiles fetched');
    // every cell holds 1000 people → people within radius r ≈ 1000 · π r² / cell area (0.678 km² at 37.5°N)
    for (const k of ['p5', 'p1']) {
      const got = num(await p.locator(`[data-ring-pop="${k}"]`).innerText());
      const em = await p.locator(`[data-ring-pop="${k}"]`).locator('xpath=ancestor::div[1]').locator('em').innerText();
      const r = parseFloat(em.replace(',', '.'));
      const expect = (1000 * Math.PI * r * r) / 0.6782;
      assert.ok(Math.abs(got - expect) / expect < 0.05, `${k}: ${got} vs ≈${Math.round(expect)} (r=${r})`);
    }
    assert.ok(num(await p.locator('[data-pop-dead]').innerText()) > 0, 'casualty estimate uses the grid');
  });

  await check('country line: 대한민국 with World Bank total and year', async () => {
    const c = p.locator('[data-pop-country]');
    await c.waitFor({ timeout: 10000 });
    assert.equal(await c.getAttribute('data-pop-country'), 'KOR');
    assert.match(await c.innerText(), /대한민국.*51,684,564 \(2025, World Bank\)/);
  });

  await check('Korea outside the dataset (Busan) → built-in approximation, labelled as not a real grid', async () => {
    await go('35.1796, 129.0756');
    assert.equal(await p.locator('[data-pop-mode]').getAttribute('data-pop-mode'), 'approx');
    assert.match(await p.locator('[data-pop-mode]').innerText(), /근사/);
    assert.notEqual(await p.locator('[data-pop-dead]').innerText(), '—');
  });

  await check('no data (Paris) → dashes instead of numbers, explicit "not calculated" note, country still shown', async () => {
    await go('48.8566, 2.3522');
    assert.equal(await p.locator('[data-pop-mode]').getAttribute('data-pop-mode'), 'none');
    assert.equal((await p.locator('[data-pop-dead]').innerText()).trim(), '—');
    assert.equal((await p.locator('[data-pop-p1]').innerText()).trim(), '—');
    assert.equal(await p.locator('[data-ring-pop]').count(), 0);
    assert.match(await p.locator('[data-pop-mode]').innerText(), /계산하지 않습니다/);
    await p.locator('[data-pop-country="FRA"]').waitFor({ timeout: 10000 });
  });

  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));
  await b.close();
  for (const r of results) console.log(r.join(' | '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
