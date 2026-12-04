// Three dashboards in headless Chromium against `next start` (server edition).
//   node scripts/e2e-dash.cjs [base=http://localhost:3000]
// Open-Meteo is answered by Playwright route mocks with SYNTHETIC test responses in Open-Meteo's documented JSON
// shape (this test must not depend on the internet). One block runs without mocks to check the honest
// "DATA UNAVAILABLE" state when the service cannot be reached.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = process.argv[2] || 'http://localhost:3000';
const results = [];
const check = async (name, fn) => {
  const t0 = Date.now();
  try { await Promise.race([fn(), new Promise((_, no) => setTimeout(() => no(new Error('timed out after 180 s')), 180000))]); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
  console.error(`${results.at(-1)[0]} ${name} (${Math.round((Date.now() - t0) / 1000)} s)`);
};
const num = (s) => Number(String(s).replace(/[^\d.-]/g, ''));

/* ---------- synthetic Open-Meteo responses (test fixtures) ---------- */
const days = (a, b) => { const out = []; for (let d = new Date(a + 'T00:00:00Z'); d <= new Date(b + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; };
function climateFixture(u) {
  const p = new URL(u).searchParams, time = days(p.get('start_date'), p.get('end_date')), models = (p.get('models') || '').split(',').filter(Boolean);
  const warm = +p.get('start_date').slice(0, 4) > 2020 ? 2 : 0;
  const daily = { time };
  models.forEach((m, i) => {
    const tmax = time.map((d) => { const doy = (Date.parse(d) - Date.parse(d.slice(0, 4) + '-01-01')) / 864e5; return +(18 + 15 * Math.sin(((doy - 110) / 365) * 2 * Math.PI) + warm + i * 0.3).toFixed(1); });
    daily[`temperature_2m_max_${m}`] = tmax;
    daily[`temperature_2m_min_${m}`] = tmax.map((v) => +(v - 9).toFixed(1));
    daily[`temperature_2m_mean_${m}`] = tmax.map((v) => +(v - 4.5).toFixed(1));
    daily[`precipitation_sum_${m}`] = time.map((d) => (d.endsWith('-07-10') ? 95 : d.slice(5, 7) === '02' ? 0 : 3 + (warm ? 0.2 : 0)));
  });
  return { latitude: +p.get('latitude'), longitude: +p.get('longitude'), daily };
}
function archiveFixture(u) {
  const p = new URL(u).searchParams, time = days(p.get('start_date'), p.get('end_date'));
  const tmax = time.map((d) => { const doy = (Date.parse(d) - Date.parse(d.slice(0, 4) + '-01-01')) / 864e5; return +(18 + 14 * Math.sin(((doy - 110) / 365) * 2 * Math.PI)).toFixed(1); });
  return { daily: { time, temperature_2m_max: tmax, temperature_2m_min: tmax.map((v) => v - 9), temperature_2m_mean: tmax.map((v) => v - 4.5), precipitation_sum: time.map(() => 3) } };
}
const forecastFixture = () => ({
  current: { time: '2026-11-04T10:00', temperature_2m: 12.3, relative_humidity_2m: 52, precipitation: 0, pressure_msl: 1018.2, wind_speed_10m: 4.2, wind_direction_10m: 315, weather_code: 2 },
  hourly: { time: ['2026-11-04T09:00', '2026-11-04T10:00', '2026-11-04T11:00'], wind_speed_850hPa: [11, 12.5, 13], wind_direction_850hPa: [290, 292, 295] },
});
const airFixture = () => ({ current: { time: '2026-11-04T10:00', pm10: 31.4, pm2_5: 18.7, ozone: 54, nitrogen_dioxide: 22.1, us_aqi: 64 } });
async function mockOm(ctx) {
  await ctx.route('**/api/dash/om/**', async (route) => {
    const u = route.request().url(), kind = u.split('/api/dash/om/')[1].split('?')[0];
    const body = kind === 'climate' ? climateFixture(u) : kind === 'archive' ? archiveFixture(u) : kind === 'forecast' ? forecastFixture() : airFixture();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  { const nc = b.newContext.bind(b); b.newContext = async (o) => { const c = await nc(o); await c.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }); return c; }; }  // v5.8.0: skip the first-visit language chooser
  const errors = [];
  const page = async (ctx, url) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${url}: ${e.message.slice(0, 160)}`)); await p.goto(base + url); return p; };

  await check('proxy: unknown parameter and missing coordinates are refused', async () => {
    const ctx = await b.newContext();
    assert.equal((await ctx.request.get(`${base}/api/dash/om/forecast?latitude=1&longitude=2&apikey=x`)).status(), 400);
    assert.equal((await ctx.request.get(`${base}/api/dash/om/forecast?current=x`)).status(), 400);
    assert.equal((await ctx.request.get(`${base}/api/dash/om/other?latitude=1&longitude=2`)).status(), 404);
    await ctx.close();
  });

  /* ---------- nuclear ---------- */
  await check('nuclear: 4 warhead cards with public facts; Hwasan-31 needs an assumed yield', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    await mockOm(ctx);
    const p = await page(ctx, '/nuclear');
    await p.waitForSelector('[data-warhead]', { timeout: 60000 });
    assert.equal(await p.locator('[data-warhead]').count(), 4);
    await p.locator('[data-warhead="fatman"]').click();
    await p.locator('[data-warhead-info="fatman"]').getByText('21 kt (불확실성 ±10%').waitFor();
    await p.locator('[data-warhead="hwasan31"]').click();
    await p.locator('[data-warhead-info="hwasan31"]').getByText('공개적으로 검증된 위력 없음').waitFor();
    assert.equal(await p.locator('[data-start]').isDisabled(), true, 'no run without an assumption');
    await p.locator('[data-assumed-yield]').fill('10');
    await p.waitForFunction(() => !document.querySelector('[data-start]').disabled, null, { timeout: 60000 });
    await ctx.close();
  });

  await check('nuclear: model weather used for fallout wind, casualties with yield-uncertainty range, run → fallout over time', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    await mockOm(ctx);
    const p = await page(ctx, '/nuclear');
    await p.locator('[data-weather="ok"]').getByText('12.3°C').waitFor({ timeout: 60000 });
    await p.locator('[data-wind850="ok"]').getByText('12.5 m/s').waitFor();
    await p.getByText('Open-Meteo 850 hPa 예보 (모델)').first().waitFor();
    await p.waitForFunction(() => /\d/.test(document.querySelector('[data-dead]')?.textContent || ''), null, { timeout: 90000 });
    assert.match(await p.locator('[data-dead]').innerText(), /\(\d[\d,]*–\d[\d,]*\)/, 'range from ±20 %');
    await p.locator('[data-start]').click();
    const phases = new Set();
    for (let i = 0; i < 200 && !phases.has('run'); i++) { phases.add(await p.getAttribute('[data-phase]', 'data-phase')); await p.waitForTimeout(50); }
    assert.ok(phases.has('descent') && phases.has('run'), `phases seen: ${[...phases]}`);
    await p.waitForFunction(() => /^\+/.test([...document.querySelectorAll('section h3')].find((h) => h.textContent.includes('방사성 낙진'))?.nextElementSibling?.textContent || ''), null, { timeout: 60000 });
    await ctx.close();
  });

  await check('nuclear: no population data (Paris) → casualties shown as "—", not invented', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    await mockOm(ctx);
    const p = await page(ctx, '/nuclear');
    await p.waitForSelector('[data-start]', { timeout: 60000 });
    await p.getByLabel('시연 위치 검색').fill('48.8566, 2.3522');
    await p.getByRole('button', { name: '검색', exact: true }).click();
    await p.waitForFunction(() => (document.querySelector('[data-dead]')?.textContent || '').trim().startsWith('—'), null, { timeout: 90000 });
    await p.getByText('인구 자료 없음 — 인구·사상자 미계산').first().waitFor();
    await ctx.close();
  });

  await check('nuclear: Open-Meteo unreachable → DATA UNAVAILABLE and the assumed wind is named', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    await ctx.route('**/api/dash/om/**', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":true,"reason":"Open-Meteo unreachable"}' }));
    const p = await page(ctx, '/nuclear');
    await p.locator('[data-weather="err"]').getByText('DATA UNAVAILABLE').waitFor({ timeout: 60000 });
    await p.getByText('가정값 (기상 자료 미연결)').first().waitFor();
    await ctx.close();
  });

  /* ---------- climate ---------- */
  await check('climate: local CMIP6 indicators (model past vs projection), SSP note, AR6 periods only', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    await mockOm(ctx);
    const p = await page(ctx, '/climate');
    await p.locator('[data-local-ok]').waitFor({ timeout: 90000 });
    const txt = await p.locator('[data-local-ok]').innerText();
    assert.match(txt, /\+2\.\d°C/, 'fixture future is ≈ +2 °C');
    await p.locator('[data-ssp-note]').waitFor();
    await p.locator('[data-ssp]').selectOption('SSP5-8.5');
    assert.equal(await p.locator('[data-ssp-note]').count(), 0);
    await p.locator('[data-year]').fill('2070');
    await p.locator('[data-local-note]').waitFor();
    await p.locator('[data-ar6]').getByText('기간 밖').waitFor();
    await p.locator('[data-year]').fill('2090');
    assert.equal((await p.locator('[data-ar6-value]').innerText()).trim(), '+4.4°C');
    await ctx.close();
  });

  await check('climate: hazard tabs — sea level table, air quality (model), events honest when none', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    await mockOm(ctx);
    const p = await page(ctx, '/climate');
    await p.locator('[data-hazard="sea"]').click();
    await p.locator('[data-sea]').getByText('0.77 m (0.63–1.01)').waitFor();
    await p.locator('[data-hazard="air"]').click();
    await p.locator('[data-air="ok"]').getByText('18.7 µg/m³').waitFor({ timeout: 30000 });
    await p.locator('[data-hazard="typhoon"]').click();
    await p.waitForFunction(() => { const v = document.querySelector('[data-events]')?.getAttribute('data-events'); return v && v !== 'loading'; }, null, { timeout: 30000 });
    const st = await p.locator('[data-events]').getAttribute('data-events');
    assert.ok(['ok', 'err'].includes(st), st);
    await ctx.close();
  });

  await check('climate: Open-Meteo unreachable → DATA UNAVAILABLE for the point, global AR6 still shown', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    await ctx.route('**/api/dash/om/**', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":true,"reason":"Open-Meteo unreachable"}' }));
    const p = await page(ctx, '/climate');
    await p.locator('[data-local-unavailable]').waitFor({ timeout: 60000 });
    await p.locator('[data-ar6-value]').waitFor();
    await ctx.close();
  });

  /* ---------- carbon ---------- */
  await check('carbon: global totals from the bundled inventory, ranking, menus, simulator arithmetic, CSV', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
    const p = await page(ctx, '/carbon');
    await p.waitForFunction(() => /^\d+\.\d Gt/.test(document.querySelector('[data-ghg]')?.textContent || ''), null, { timeout: 60000 });
    const first = await p.locator('[data-ranking] li').first().innerText();
    assert.match(first, /중국/);   // Korean country names (v4.0)
    await p.locator('[data-menu="satellite"]').click();
    await p.locator('[data-satellite]').getByText('DATA UNAVAILABLE').waitFor();
    await p.locator('[data-menu="simulator"]').click();
    for (const f of ['coal_co2', 'oil_co2', 'gas_co2', 'cement_co2', 'flaring_co2', 'other_industry_co2']) await p.locator(`[data-cut="${f}"]`).fill('0');
    assert.equal((await p.locator('[data-sim-pct]').innerText()).trim(), '0.0%');
    await p.locator('[data-cut="coal_co2"]').fill('100');
    const base0 = num(await p.locator('[data-sim-base]').innerText()), after = num(await p.locator('[data-sim-after]').innerText());
    assert.ok(after < base0, `${after} < ${base0}`);
    await p.locator('[data-menu="ai"]').click();
    await p.locator('[data-ai]').getByText('규칙 기반 요약').waitFor();
    await p.locator('[data-menu="reports"]').click();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-csv]').click()]);
    const csv = require('node:fs').readFileSync(await dl.path(), 'utf8');
    assert.match(csv, /entity,year,co2,methane/);
    assert.match(csv, /Global Carbon Budget/);
    await ctx.close();
  });

  await check('theme switch: light (default) ↔ dark remembered per dashboard', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    const p = await page(ctx, '/carbon');
    await p.waitForSelector('[data-dash="carbon"]', { timeout: 60000 });
    assert.equal(await p.locator('[data-dash]').getAttribute('data-theme'), 'light');   // WHITE AEGIS 3.0 default
    await p.locator('[data-theme-toggle]').click();
    assert.equal(await p.locator('[data-dash]').getAttribute('data-theme'), 'dark');
    await p.reload(); await p.waitForSelector('[data-dash="carbon"]');
    await p.waitForFunction(() => document.querySelector('[data-dash]')?.getAttribute('data-theme') === 'dark', null, { timeout: 10000 });
    await ctx.close();
  });

  await check('hub page links to the three dashboards; phone width has no horizontal scroll', async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await page(ctx, '/dashboards');
    await p.waitForSelector('[data-hub]');
    assert.deepEqual(await p.locator('[data-hub]').evaluateAll((a) => a.map((x) => x.getAttribute('href'))), ['/nuclear', '/climate', '/carbon']);
    for (const u of ['/nuclear', '/climate', '/carbon']) {
      await p.goto(base + u); await p.waitForTimeout(4000);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 1, `${u} overflows by ${over}px`);
    }
    await ctx.close();
  });

  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));
  await b.close();
  for (const r of results) console.log(r.join(' | '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
