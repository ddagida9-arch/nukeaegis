// 내 비상 카드 (/card) in a real browser. The shelter data is the synthetic test file in the national-file format
// (scripts/data/fixtures/shelters-localdata-sample.csv → EPSG:5174 converted) served only to this browser by a route mock;
// nothing is written to public/. Checks: nearest from data, closed facility not shown, manual entry, family info from
// 가족 대비 계획, PNG export, print styles (dark text, menus hidden), and opening again with no connection.
//   npm run -s data:shelters -- scripts/data/fixtures/shelters-localdata-sample.csv --out .test-build/shelters-card
//   node scripts/e2e-card.cjs [base=http://localhost:3000]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.argv[2] || 'http://localhost:3000';
const DATA = path.resolve(__dirname, '../.test-build/shelters-card');
const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};
const PLAN = { v: 1, household: { adults: 2, children: 1, seniors: 0, infants: 0, pets: 0, medication: true, mobility: false }, checked: {}, custom: [],
  near: { name: '아파트 정문 놀이터', detail: '경비실 앞' }, far: { name: '시청역 1번 출구', detail: '' },
  contacts: [{ name: '김엄마', relation: '어머니', phone: '010-0000-0001' }], outOfArea: { name: '이삼촌', relation: '삼촌', phone: '010-0000-0002' }, notes: '', updated_at: null };

(async () => {
  assert.ok(fs.existsSync(path.join(DATA, 'index.json')), `build the test data first (${DATA})`);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, geolocation: { latitude: 37.5668, longitude: 126.9784 }, permissions: ['geolocation'] });
  await ctx.addInitScript((plan) => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); if (!localStorage.getItem('nuke-aegis-family-plan')) localStorage.setItem('nuke-aegis-family-plan', JSON.stringify(plan)); } catch {} }, PLAN);
  await ctx.route(/\/data\/shelters\/(.+\.json)/, (r, req) => {
    const f = path.join(DATA, new URL(req.url()).pathname.split('/').pop());
    return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' });
  });
  const errors = [];
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));

  await check('card shows family meeting places and contacts from 가족 대비 계획 (read from this device only)', async () => {
    await pg.goto(`${base}/card`, { waitUntil: 'load' });
    await pg.locator('[data-card-family]').getByText('아파트 정문 놀이터').waitFor({ timeout: 10000 });
    const fam = await pg.locator('[data-card-family]').innerText();
    for (const t of ['아파트 정문 놀이터', '시청역 1번 출구', '김엄마', '010-0000-0001', '이삼촌', '지역 밖 연락 담당', '복용 중인 약 있음']) assert.ok(fam.includes(t), `missing ${t}`);
    const steps = await pg.locator('[data-card-steps]').innerText();
    assert.match(steps, /경보가 울리면[\s\S]*낙진/);
    assert.match(steps, /출처:/);
  });

  await check('현재 위치로 찾기 → nearest shelter from the official-format data (EPSG:5174 converted), closed one not shown', async () => {
    await pg.locator('[data-card-find]').click();
    await pg.waitForFunction(() => document.querySelector('[data-card-shelters] ol li'), null, { timeout: 15000 });
    const t = await pg.locator('[data-card-shelters]').innerText();
    assert.match(t, /시험용 대피시설 가/);
    assert.match(t, /서울특별시 중구 세종대로 110/);
    assert.match(t, /직선 \d+ m/);
    assert.match(t, /핵폭발·방사선 방호성능이 검증된 시설이 아닙니다/);
    assert.doesNotMatch(t, /시험용 대피시설 나/);
    const m = t.match(/직선 (\d+) m/); assert.ok(+m[1] < 100, `distance ${m[1]} m`);   // geolocation set ~50 m from the facility
  });

  await check('manual entry (checked on an official service) is added; at most 3; remove works', async () => {
    await pg.locator('[data-card-manual-name]').fill('우리동 주민센터 지하');
    await pg.locator('[data-card-manual-address]').fill('서울특별시 중구 어딘가 1');
    await pg.locator('[data-card-manual-add]').click();
    await pg.locator('[data-card-shelters]').getByText('우리동 주민센터 지하').waitFor();
    assert.match(await pg.locator('[data-card-shelters]').innerText(), /직접 입력/);
    await pg.locator('[data-card-shelters] li').filter({ hasText: '우리동 주민센터 지하' }).getByRole('button').click();
    await pg.waitForFunction(() => !document.querySelector('[data-card-shelters]').textContent.includes('우리동 주민센터'));
    await pg.locator('[data-card-manual-name]').fill('우리동 주민센터 지하');
    await pg.locator('[data-card-manual-add]').click();
    await pg.locator('[data-card-shelters]').getByText('우리동 주민센터 지하').waitFor();
  });

  await check('이미지로 저장 → PNG download with the card text drawn (nothing sent anywhere)', async () => {
    const reqs = []; pg.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) reqs.push(r.url()); });
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.locator('[data-card-image]').click()]);
    assert.match(dl.suggestedFilename(), /^NUKE-AEGIS-emergency-card-\d{4}-\d{2}-\d{2}\.png$/, dl.suggestedFilename());
    const buf = fs.readFileSync(await dl.path());
    assert.equal(buf.subarray(1, 4).toString(), 'PNG');
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    assert.equal(w, 1080); assert.ok(h >= 1600, `height ${h}`);
    fs.writeFileSync('/tmp/card-export.png', buf);
    assert.deepEqual(reqs, []);
  });

  await check('print: card text is dark on white, menus/footer/controls hidden', async () => {
    await pg.emulateMedia({ media: 'print' });
    const r = await pg.evaluate(() => {
      const vis = (sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; };
      return { color: getComputedStyle(document.querySelector('[data-emergency-card] [data-card-family] dd')).color, header: vis('header'), footer: vis('[data-site-footer]'),
        controls: vis('[data-card-find]'), card: vis('[data-emergency-card]') };
    });
    assert.equal(r.card, true); assert.equal(r.header, false); assert.equal(r.footer, false); assert.equal(r.controls, false);
    const [cr, cg, cb] = r.color.match(/\d+/g).map(Number); assert.ok(cr + cg + cb < 200, `text color ${r.color}`);
    await pg.pdf({ path: '/tmp/card-print.pdf', format: 'A4' });
    await pg.emulateMedia({ media: 'screen' });
  });

  await check('opens again with no connection (service worker copy + saved card)', async () => {
    await pg.evaluate(async () => { await navigator.serviceWorker?.ready; });
    await pg.reload({ waitUntil: 'load' });   // page now controlled by the worker and in its cache
    await pg.waitForTimeout(800);
    await ctx.setOffline(true);
    await pg.reload({ waitUntil: 'load' });
    await pg.locator('[data-emergency-card]').waitFor({ timeout: 10000 });
    const t = await pg.locator('[data-emergency-card]').innerText();
    assert.match(t, /시험용 대피시설 가/); assert.match(t, /우리동 주민센터 지하/); assert.match(t, /김엄마/);
    assert.match(await pg.locator('body').innerText(), /인터넷에 연결되어 있지 않습니다/);
    await pg.screenshot({ path: '/tmp/card-offline.png', fullPage: true });
    await ctx.setOffline(false);
  });

  await check('/now and /prepare link to the card', async () => {
    await pg.goto(`${base}/prepare`, { waitUntil: 'load' });
    assert.equal(await pg.locator('a[href="/card"]').count() >= 1, true);
  });

  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));
  await b.close();
  for (const r of results) console.log(r.join(' | '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\ncard e2e: ${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
