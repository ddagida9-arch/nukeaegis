// SAFE72 server edition in a real browser (Next :3000 → FastAPI :8000): admin console (login, form-based editing,
// draft → approve), operator data reaching the public pages (product on sale with official seller, price, CMS article,
// question wording), product inquiry with consent → admin inquiries, AI consultant honestly "off" in ZERO COST MODE.
//   node scripts/e2e-safe72-server.cjs [base=http://localhost:3000]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = process.argv[2] || 'http://localhost:3000';
const ADMIN = { email: process.env.ADMIN_EMAIL || 'admin@demo.local', password: process.env.ADMIN_PASSWORD || 'Demo-Admin-2026!' };
const results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 400)]); } };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const api = ctx.request;
  const tok = (await (await api.post(`${base}/api/monitor/auth/login`, { data: ADMIN })).json()).token;
  assert.ok(tok, 'admin login failed');
  const H = { authorization: `Bearer ${tok}` };
  const errors = [];
  const newPage = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${p.url()} ${e.message}`)); return p; };

  await check('admin console: login form, form-based product edit → draft → approve (on sale with official seller)', async () => {
    const up = await api.post(`${base}/api/monitor/safe72/admin/media`, { headers: H, multipart: { file: { name: 'bag.png', mimeType: 'image/png', buffer: PNG }, alt: 'SAFE72 BASIC' } });
    assert.equal(up.status(), 201); const photo = (await up.json()).url;
    const p = await newPage();
    await p.goto(`${base}/monitor/admin/safe72`, { waitUntil: 'load' });
    await p.fill('[data-login-email]', ADMIN.email); await p.fill('[data-login-pw]', ADMIN.password);
    await p.click('button[type="submit"]');
    await p.waitForSelector('[data-safe72-admin]');
    await p.selectOption('[data-admin-kind]', 'product');
    await p.click('[data-admin-new]');
    await p.selectOption('[data-admin-form] select >> nth=0', 'basic');
    await p.fill('[data-field="name"]', 'SAFE72 BASIC');
    await p.selectOption('[data-field="status"]', 'on-sale');
    await p.fill('[data-field="photo"]', photo);
    await p.fill('[data-field="price"]', '59000');
    await p.selectOption('[data-field="stock"]', 'in');
    await p.fill('[data-field="officialUrl"]', 'https://shop.example.com/safe72-basic');
    await p.click('[data-admin-save]');
    await p.waitForSelector('[data-row="basic"]');
    assert.match(await p.locator('[data-row="basic"]').innerText(), /임시저장/);
    let pub = await (await api.get(`${base}/api/monitor/safe72/content?kind=product`)).json();
    assert.equal(pub.items.length, 0, 'draft must not be public');
    await p.click('[data-approve="basic"]');
    await p.waitForFunction(() => /공개/.test(document.querySelector('[data-row="basic"]')?.textContent || ''));
    pub = await (await api.get(`${base}/api/monitor/safe72/content?kind=product`)).json();
    assert.equal(pub.items[0].data.status, 'on-sale');
    await p.close();
  });

  await check('public product page shows the registered data (판매 중, price, official seller, photo)', async () => {
    const p = await newPage();
    await p.goto(`${base}/safe72/products/basic/`, { waitUntil: 'load' });
    await p.waitForFunction(() => /판매 중/.test(document.querySelector('[data-status]')?.textContent || ''));
    const t = await p.locator('main').innerText();
    assert.match(t, /59,000원/); assert.match(t, /구매 가능/);
    assert.equal(await p.locator('a:has-text("공식 구매처")').getAttribute('href'), 'https://shop.example.com/safe72-basic');
    assert.ok(await p.locator('main img[alt="SAFE72 BASIC"]').count() >= 1);
    // other line-up items stay planned
    await p.goto(`${base}/safe72/products/`, { waitUntil: 'load' });
    await p.waitForFunction(() => /판매 중/.test(document.querySelector('[data-product="basic"]')?.textContent || ''));
    assert.match(await p.locator('[data-product="family"]').innerText(), /출시 예정/);
    await p.close();
  });

  await check('price, article and question wording from the CMS reach builder, magazine and diagnosis', async () => {
    const put = (k, key, data) => api.put(`${base}/api/monitor/safe72/admin/content/${k}/${key}`, { headers: H, data: { data } });
    const ok = (k, key) => api.post(`${base}/api/monitor/safe72/admin/content/${k}/${key}/approve`, { headers: H, data: {} });
    assert.equal((await put('price', 'radio', { price: 32000, seller: '공식몰' })).status(), 200); await ok('price', 'radio');
    assert.equal((await put('article', 'winter-blackout', { title: '겨울 정전 대비 E2E', lead: '요약', body: ['첫 문단'], cat: 'case', sources: ['ready_power'] })).status(), 200); await ok('article', 'winter-blackout');
    assert.equal((await put('question', 'w1', { text: 'E2E 문구: 3일분 물이 있나요?' })).status(), 200); await ok('question', 'w1');
    const p = await newPage();
    await p.goto(`${base}/safe72/builder/`, { waitUntil: 'load' });
    await p.waitForSelector('[data-line="radio"]');
    await p.waitForFunction(() => /32,000원/.test(document.querySelector('[data-total-cost]')?.textContent || ''));
    await p.goto(`${base}/safe72/magazine/`, { waitUntil: 'load' });
    await p.waitForSelector('[data-article="winter-blackout"]');
    await p.click('[data-article="winter-blackout"]');
    await p.waitForSelector('[data-article-view="winter-blackout"]');
    await p.goto(`${base}/safe72/diagnosis/`, { waitUntil: 'load' });
    await p.click('[data-next]');
    await p.waitForFunction(() => /E2E 문구/.test(document.querySelector('[data-step="water"]')?.textContent || ''));
    await p.close();
  });

  await check('product inquiry: consent required, stored, visible to staff in the admin', async () => {
    const p = await newPage();
    await p.goto(`${base}/safe72/products/family/`, { waitUntil: 'load' });
    const f = p.locator('[data-inquiry]');
    await f.locator('select').selectOption('corporate');
    await f.locator('input').nth(0).fill('김안전');
    await f.locator('input').nth(1).fill('safety@example.com');
    await f.locator('textarea').fill('사내 50명분 공급 문의');
    await f.locator('input[type="checkbox"]').check();
    await f.locator('button[type="submit"]').click();
    await p.waitForFunction(() => /접수했습니다/.test(document.querySelector('[data-inquiry] [role="status"]')?.textContent || ''));
    const items = (await (await api.get(`${base}/api/monitor/safe72/admin/inquiries`, { headers: H })).json()).items;
    assert.ok(items.some((x) => x.name === '김안전' && x.product === 'family' && x.topic === 'corporate'));
    await p.goto(`${base}/monitor/admin/safe72`, { waitUntil: 'load' });
    await p.fill('[data-login-email]', ADMIN.email); await p.fill('[data-login-pw]', ADMIN.password);   // the admin token lives per tab (sessionStorage)
    await p.click('button[type="submit"]');
    await p.click('[data-admin-tab="inq"]');
    await p.waitForSelector('[data-admin-inq] td:has-text("김안전")');
    await p.close();
  });

  await check('AI consultant: ZERO COST MODE → status off, page says rule-based (not AI); POST /consult refused', async () => {
    assert.deepEqual(await (await api.get(`${base}/api/monitor/safe72/consult/status`)).json(), { ai: false, mode: 'rule-based' });
    assert.equal((await api.post(`${base}/api/monitor/safe72/consult`, { data: { question: '물은?' } })).status(), 503);
    const p = await newPage();
    await p.goto(`${base}/safe72/consultant/`, { waitUntil: 'load' });
    await p.waitForFunction(() => document.querySelector('[data-ai-mode]')?.getAttribute('data-ai-mode') === 'off');
    await p.close();
  });

  await check('anonymous / no token: admin API refused, admin page shows login only', async () => {
    const anon = await b.newContext();
    assert.equal((await anon.request.get(`${base}/api/monitor/safe72/admin/content`)).status(), 401);
    assert.equal((await anon.request.put(`${base}/api/monitor/safe72/admin/content/product/basic`, { data: { data: { status: 'planned' } } })).status(), 401);
    const p = await anon.newPage();
    await p.goto(`${base}/monitor/admin/safe72`, { waitUntil: 'load' });
    await p.waitForSelector('[data-login-email]');
    assert.equal(await p.locator('[data-safe72-admin]').count(), 0);
    await anon.close();
  });

  await check('cleanup (delete test content)', async () => {
    for (const [k, key] of [['product', 'basic'], ['price', 'radio'], ['article', 'winter-blackout'], ['question', 'w1']]) {
      assert.equal((await api.delete(`${base}/api/monitor/safe72/admin/content/${k}/${key}`, { headers: H })).status(), 200);
    }
    const items = (await (await api.get(`${base}/api/monitor/safe72/admin/inquiries`, { headers: H })).json()).items;
    for (const x of items) await api.delete(`${base}/api/monitor/safe72/admin/inquiries/${x.id}`, { headers: H });
  });
  await check('no page errors', async () => assert.deepEqual(errors, [], errors.join(' | ').slice(0, 800)));
  await b.close();
  for (const r of results) console.log(r[0], '-', r[1], r[2] ? `\n      ${r[2]}` : '');
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
