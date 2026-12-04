// Personal-safety features in headless Chromium against a running full stack (Next + FastAPI + worker).
//   node scripts/e2e-safety.cjs [base=http://localhost:3000] [email] [password]
// Covers: "지금 할 일" card (mocked GPS, saved card offline), 재난문자 page + web-push subscribe (stubbed PushManager,
// because headless Chromium has no push service) + service-worker push handler (CDP ServiceWorker.deliverPushMessage),
// family plan, training (solo, instructor + trainee), report automation, display preferences, monitor 14 languages + RTL.
// Not covered: the real 행정안전부 API (needs a key), delivery through a real push service, real phones.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const base = process.argv[2] || 'http://localhost:3000';
const email = process.argv[3] || 'admin@demo.local';
const password = process.argv[4] || 'Demo-Admin-2026!';
const results = [];
const check = async (name, fn) => {
  const t0 = Date.now();
  try { await Promise.race([fn(), new Promise((_, no) => setTimeout(() => no(new Error('check timed out after 150 s')), 150000))]); results.push(['PASS', name]); console.error(`PASS ${name} (${Math.round((Date.now() - t0) / 1000)} s)`); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};
const SEOUL = { latitude: 37.5665, longitude: 126.978 };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  { const nc = b.newContext.bind(b); b.newContext = async (o) => { const c = await nc(o); await c.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }); return c; }; }  // v5.8.0: skip the first-visit language chooser
  // web push needs Chromium's new headless mode: the old headless shell always reports Notification.permission 'denied'
  const bn = await chromium.launch({ channel: 'chromium' });
  { const nc = bn.newContext.bind(bn); bn.newContext = async (o) => { const c = await nc(o); await c.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }); return c; }; }  // v5.8.0: skip the first-visit language chooser
  const errors = [];
  const watch = (p) => p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message.slice(0, 160)}`));

  // ---------- 지금 할 일 ----------
  await check('now: GPS → card with mode, actions and source line; saved card shows offline', async () => {
    const ctx = await b.newContext({ viewport: { width: 420, height: 900 }, geolocation: SEOUL, permissions: ['geolocation'] });
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/now`);
    await p.locator('[data-now-consent]').check();
    await p.locator('[data-now-gps]').click();
    const card = p.locator('[data-now-card]');
    await card.waitFor({ timeout: 30000 });
    const mode = await card.getAttribute('data-now-card');
    assert.ok(['shelter_in_place', 'evacuate', 'guide_only'].includes(mode), mode);
    assert.match(await p.locator('body').innerText(), /출처:/);
    assert.match(await p.locator('body').innerText(), /핵방호 등급 아님|대피시설이 없습니다|정보 없음|자료/);
    if (mode === 'shelter_in_place') {
      await p.locator('[data-now-evacuate]').click();
      await p.waitForFunction(() => document.querySelector('[data-now-card]')?.getAttribute('data-now-card') === 'evacuate', null, { timeout: 30000 });
    }
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('nuke-aegis-now-card') || 'null'));
    assert.ok(stored && stored.origin && Math.abs(stored.origin.lat - SEOUL.latitude) < 1e-6, 'card saved to localStorage');
    // offline: service worker precached /now, saved card comes back
    await p.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready, null, { timeout: 15000 }).catch(() => {});
    await p.reload(); await p.waitForTimeout(1500);
    await ctx.setOffline(true);
    await p.reload();
    await p.locator('[data-now-saved]').waitFor({ timeout: 15000 });
    await p.locator('[data-now-card]').waitFor();
    await ctx.setOffline(false);
    await p.locator('[data-now-clear]').click();
    assert.equal(await p.evaluate(() => localStorage.getItem('nuke-aegis-now-card')), null);
    await ctx.close();
  });

  // ---------- 재난문자 + push ----------
  await check('alerts: region chips, honest "not connected" feed note, stubbed push subscribe → status on → off', async () => {
    const ctx = await bn.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.grantPermissions(['notifications'], { origin: base });
    const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
    const p256dh = ecdh.getPublicKey().toString('base64url');
    const auth = crypto.randomBytes(16).toString('base64url');
    const endpoint = `https://push.invalid/e2e-${Date.now()}`;
    await ctx.addInitScript(({ endpoint, p256dh, auth }) => {
      let sub = null;
      const make = () => ({ endpoint, expirationTime: null, toJSON: () => ({ endpoint, keys: { p256dh, auth } }), unsubscribe: async () => { sub = null; return true; } });
      if (window.PushManager) {
        PushManager.prototype.getSubscription = async function () { return sub; };
        PushManager.prototype.subscribe = async function () { sub = make(); return sub; };
      }
    }, { endpoint, p256dh, auth });
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/alerts`);
    await p.locator('[data-alert-sido]').selectOption('서울특별시');
    await p.locator('[data-alert-sgg]').fill('강남구');
    await p.locator('[data-alert-add]').click();
    await p.locator('[data-alert-regions]').getByText('서울특별시 강남구').waitFor();
    await p.locator('[data-alert-unconfigured]').waitFor({ timeout: 15000 });
    await p.locator('[data-push-on]').click();
    await p.locator('[data-push-state="on"]').waitFor({ timeout: 20000 });
    const st = await ctx.request.post(`${base}/api/monitor/alerts/push/status`, { data: { endpoint } });
    const sj = await st.json();
    assert.equal(sj.subscribed, true);
    assert.ok(sj.regions.includes('서울특별시 강남구'), JSON.stringify(sj));
    await p.locator('[data-push-off]').click();
    await p.locator('[data-push-on]').waitFor({ timeout: 15000 });
    assert.equal((await (await ctx.request.post(`${base}/api/monitor/alerts/push/status`, { data: { endpoint } })).json()).subscribed, false);
    await ctx.close();
  });

  await check('service worker: a pushed 재난문자 payload becomes a notification with the official source line', async () => {
    const ctx = await bn.newContext();
    await ctx.grantPermissions(['notifications'], { origin: base });
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/alerts`);
    await p.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('ServiceWorker.enable');
    const reg = await new Promise((res) => {
      cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { const r = e.registrations.find((x) => !x.isDeleted && x.scopeURL.startsWith(base)); if (r) res(r); });
    });
    const data = JSON.stringify({ title: '행정안전부 긴급재난문자 · 안전안내', body: 'e2e 시험 메시지', area: '서울특별시', issued_at: new Date().toISOString(), source: '행정안전부', official: true, tag: 'e2e', url: '/alerts?id=1' });
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(base).origin, registrationId: reg.registrationId, data });
    let n = [];
    for (let i = 0; i < 20 && !n.length; i++) {
      await p.waitForTimeout(250);
      n = await p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => ({ title: x.title, body: x.body, tag: x.tag })));
    }
    assert.ok(n.length, 'no notification shown');
    assert.match(n[0].title, /재난문자/);
    assert.match(n[0].body, /e2e 시험 메시지/);
    await ctx.close();
  });

  // ---------- 가족 대비 계획 ----------
  await check('prepare: kit progress, saved after reload, export JSON file', async () => {
    const ctx = await b.newContext({ acceptDownloads: true });
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/prepare`);
    const prog = p.locator('[data-kit-progress]');
    await prog.waitFor();
    const before = await prog.innerText();
    await p.locator('input[data-kit]').first().check();
    const after = await prog.innerText();
    assert.notEqual(after, before);
    await p.reload();
    assert.equal(await p.locator('[data-kit-progress]').innerText(), after);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-export]').click()]);
    assert.match(dl.suggestedFilename(), /^nuke-aegis-family-plan-\d{4}-\d{2}-\d{2}\.json$/);
    const txt = require('node:fs').readFileSync(await dl.path(), 'utf8');
    JSON.parse(txt);
    await ctx.close();
  });

  // ---------- 훈련 ----------
  await check('training solo: 4 steps of questions → certificate', async () => {
    const ctx = await b.newContext();
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/training`);
    await p.locator('[data-mode="solo"]').click();
    for (let step = 0; step < 4; step++) {
      for (const fs of await p.locator('[data-q]').all()) await fs.locator('[data-choice="1"]').click();
      if (step < 3) await p.locator('[data-train-next]').click();
      else if (await p.locator('[data-train-next]').count()) await p.locator('[data-train-next]').click();
    }
    await p.locator('[data-train-done]').waitFor({ timeout: 10000 });
    await p.locator('[data-cert-name]').fill('홍길동');
    assert.match(await p.locator('[data-cert]').innerText(), /홍길동/);
    await ctx.close();
  });

  let token;
  await check('training live: instructor session, trainee joins and answers, dashboard counts, finish saves result', async () => {
    const login = await (await b.newContext()).request.post(`${base}/api/monitor/auth/login`, { data: { email, password } });
    token = (await login.json()).token;
    assert.ok(token, 'login');
    const ti = await b.newContext();
    await ti.addInitScript((t) => sessionStorage.setItem('kgdi-token', t), token);
    const pi = await ti.newPage(); watch(pi);
    await pi.goto(`${base}/training`);
    await pi.locator('[data-mode="teach"]').click();
    await pi.locator('[data-teach-title]').fill('e2e 합동 훈련');
    await pi.locator('[data-teach-create]').click();
    const code = (await pi.locator('[data-teach-code]').innerText()).trim();
    assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
    const tt = await b.newContext();
    const pt = await tt.newPage(); watch(pt);
    await pt.goto(`${base}/training?code=${code}`);
    await pt.locator('[data-join-name]').fill('참가자1');
    await pt.locator('[data-join]').click();
    await pt.locator('[data-trainee-state="lobby"]').waitFor({ timeout: 15000 });
    await pi.waitForFunction(() => /1명/.test(document.querySelector('[data-teach-count]')?.textContent || ''), null, { timeout: 15000 });
    await pi.locator('[data-teach-start]').click();
    await pt.locator('[data-trainee-state="running"]').waitFor({ timeout: 15000 });
    await pt.locator('[data-q="alert-1"] [data-choice="1"]').click();
    await pt.locator('[data-q="alert-1"] [data-feedback="right"]').waitFor({ timeout: 10000 });
    await pt.locator('[data-q="alert-2"] [data-choice="0"]').click();
    await pt.locator('[data-q="alert-2"] [data-feedback="wrong"]').waitFor({ timeout: 10000 });
    await pi.locator('[data-teach-q="alert-1"]').waitFor();
    await pi.waitForFunction(() => /\(1\/1명 응답\)/.test(document.querySelector('[data-teach-q="alert-1"]')?.textContent || ''), null, { timeout: 15000 });
    await pi.locator('[data-teach-finish]').click();
    await pi.locator('[data-teach-saved]').waitFor({ timeout: 15000 });
    assert.match(await pi.locator('[data-teach-saved]').innerText(), /참가 1명/);
    await pt.locator('[data-trainee-state="ended"]').waitFor({ timeout: 15000 });
    const r = await ti.request.get(`${base}/api/monitor/training/results`, { headers: { Authorization: `Bearer ${token}` } });
    const rows = await r.json();
    const list = rows.items ?? rows;
    assert.ok(list.some((x) => x.title === 'e2e 합동 훈련' && x.participants === 1), 'result saved');
    assert.ok(!JSON.stringify(list).includes('참가자1'), 'trainee name must not be stored');
    await ti.close(); await tt.close();
  });

  // ---------- 보고서 자동화 ----------
  await check('report automation: create training schedule, run now, PDF stored and downloadable', async () => {
    const ctx = await b.newContext({ acceptDownloads: true });
    await ctx.addInitScript((t) => sessionStorage.setItem('kgdi-token', t), token);
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/monitor/admin/reports`);
    const form = p.locator('[data-sched-form]');
    await form.waitFor({ timeout: 20000 });
    const title = `e2e 주간 훈련 비교 ${Date.now() % 100000}`;
    await form.locator('input[name=title]').fill(title);
    await form.locator('button[type=submit]').click();
    const row = p.locator('[data-sched]', { hasText: title });
    await row.waitFor({ timeout: 15000 });
    await row.locator('[data-run]').click();
    const gen = p.locator('[data-gen]', { hasText: title }).first();
    await gen.waitFor({ timeout: 60000 });
    assert.match(await gen.innerText(), /완료/);
    const [dl] = await Promise.all([p.waitForEvent('download'), gen.locator('[data-download]').click()]);
    const buf = require('node:fs').readFileSync(await dl.path());
    assert.equal(buf.subarray(0, 4).toString(), '%PDF');
    await p.locator('[data-training-results]').getByText('e2e 합동 훈련').first().waitFor({ timeout: 10000 });
    // clean the schedule so later runs stay tidy
    p.once('dialog', (d) => d.accept());
    await row.getByRole('button', { name: '삭제' }).click();
    await row.waitFor({ state: 'detached', timeout: 15000 });
    await ctx.close();
  });

  // ---------- 표시 설정 ----------
  await check('display prefs: large text / high contrast / low-data set on <html> before paint and persist', async () => {
    const ctx = await b.newContext();
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/now`);
    const fs0 = await p.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await p.locator('[data-display-settings]').first().click();
    for (const k of ['large', 'contrast', 'lowData']) await p.locator(`[data-pref="${k}"]`).first().check();
    const attrs = await p.evaluate(() => ({ large: document.documentElement.hasAttribute('data-a11y-large'), contrast: document.documentElement.hasAttribute('data-a11y-contrast'), low: document.documentElement.hasAttribute('data-low-data') }));
    assert.deepEqual(attrs, { large: true, contrast: true, low: true });
    const fs1 = await p.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    assert.ok(fs1 > fs0, `${fs0} → ${fs1}`);
    // pre-paint boot script: attribute present at DOMContentLoaded on another page
    await p.goto(`${base}/prepare`, { waitUntil: 'domcontentloaded' });
    assert.ok(await p.evaluate(() => document.documentElement.hasAttribute('data-a11y-large')));
    await ctx.close();
  });

  await check('low-data mode: globe opens in 2D (Cesium SCENE2D) without errors', async () => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => localStorage.setItem('nuke-aegis-prefs', JSON.stringify({ large: false, contrast: false, easy: false, voice: false, lowData: true })));
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/earth`);
    await p.waitForSelector('canvas', { timeout: 60000 });
    await p.waitForTimeout(4000);
    const mode = await p.getAttribute('[data-scene-mode]', 'data-scene-mode');
    assert.equal(mode, '2d');
    await ctx.close();
  });

  // ---------- 통합 상황실 14개 언어 ----------
  await check('monitor: 14-language selector, Vietnamese menu, Arabic switches to RTL, Korean back', async () => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    const p = await ctx.newPage(); watch(p);
    await p.goto(`${base}/monitor`);
    const sel = p.locator('[data-mlang-select]');
    await sel.waitFor({ timeout: 60000 });
    assert.equal(await sel.locator('option').count(), 14);
    await sel.selectOption('vi');
    await p.locator('[data-menu="situation"]').first().getByText('Quả địa cầu 3D').waitFor({ timeout: 5000 });
    assert.equal(await p.locator('[data-mlang]').getAttribute('lang'), 'vi');
    await sel.selectOption('ar');
    assert.equal(await p.locator('[data-mlang]').getAttribute('dir'), 'rtl');
    await p.locator('[data-menu="shelters"]').first().getByText('الملاجئ').waitFor({ timeout: 5000 }).catch(async () => {
      const t = await p.locator('[data-menu="shelters"]').first().innerText(); throw new Error(`ar shelters label: ${t}`);
    });
    await sel.selectOption('ko');
    assert.equal(await p.locator('[data-mlang]').getAttribute('dir'), 'ltr');
    await p.locator('[data-menu="situation"]').first().getByText('3D 지구본').waitFor({ timeout: 5000 });
    await ctx.close();
  });

  await check('no uncaught page errors', async () => { assert.deepEqual(errors, []); });

  await b.close(); await bn.close();
  for (const r of results) console.log(r.join(' | '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
