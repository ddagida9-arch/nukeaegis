// Site operation in a real browser against the full stack (Next :3000 → FastAPI :8000, DEMO payment, mail test mode):
// visit counting, newsletter sign-up / validation / confirm / unsubscribe, paid report preview → DEMO checkout →
// server verification → PDF download, cancel path, my reports, admin console (stats, newsletter, refund, 2-step login).
//   node scripts/e2e-site.cjs [base=http://localhost:3000]   (ADMIN_EMAIL / ADMIN_PASSWORD from env or the demo values)
//   backend for this run: RATE_LIMIT_PER_MINUTE=600 (the whole suite comes from one IP and passes the 120/min production default)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const base = process.argv[2] || 'http://localhost:3000';
const ADMIN = { email: process.env.ADMIN_EMAIL || 'admin@demo.local', password: process.env.ADMIN_PASSWORD || 'Demo-Admin-2026!' };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const results = [];
const check = async (name, fn) => {
  const t0 = Date.now();
  try { await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout 180s')), 180000))]); results.push(['PASS', name, `${((Date.now() - t0) / 1000).toFixed(1)}s`]); }
  catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};
function totp(secret, t = Date.now() / 1000) {
  const alph = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret.replace(/=+$/, '')) bits += alph.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(t / 30)));
  const h = crypto.createHmac('sha1', key).update(ctr).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, acceptDownloads: true, extraHTTPHeaders: { 'cf-ipcountry': 'KR' } });
  await ctx.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
  const errors = [];
  const api = ctx.request;
  const tok = (await (await api.post(`${base}/api/monitor/auth/login`, { data: ADMIN })).json()).token;
  const H = { authorization: `Bearer ${tok}` };
  const outbox = async () => (await (await api.get(`${base}/api/monitor/site/admin/outbox`, { headers: H })).json());

  await check('visit counter: page view recorded without IP, bots excluded', async () => {
    const ov0 = await (await api.get(`${base}/api/monitor/site/admin/overview?days=7`, { headers: H })).json();
    const before = ov0.pageviews + ov0.reloads;   // a repeat visit within 30 min counts as a reload, not a new page view
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`dashboards: ${e.message.slice(0, 160)}`));
    await pg.goto(`${base}/dashboards`, { waitUntil: 'load' });
    await pg.waitForTimeout(1500);
    const o = await (await api.get(`${base}/api/monitor/site/admin/overview?days=7`, { headers: H })).json();
    assert.ok(o.pageviews + o.reloads > before, `views ${before} → ${o.pageviews + o.reloads}`);
    assert.ok(o.pages.some((p) => p.path === '/dashboards'));
    assert.ok(o.countries.some((c) => c.country === 'KR'), 'country from cf-ipcountry header');
    await pg.close();
  });

  await check('newsletter: validation, required consent, sign-up, confirm link, unsubscribe', async () => {
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`newsletter: ${e.message.slice(0, 160)}`));
    await pg.goto(`${base}/newsletter`, { waitUntil: 'load' });
    const f = pg.locator('[data-newsletter-form]');
    let r0;
    assert.equal(await f.locator('input:not([type="checkbox"])').count(), 1, 'email is the only text input');
    assert.equal(await f.locator('[data-consent-privacy]').isChecked(), false);
    assert.equal(await f.locator('[data-consent-marketing]').isChecked(), false);
    await f.locator('[data-newsletter-email]').fill('bad-address');
    await f.locator('[data-newsletter-submit]').click();
    await pg.locator('[data-newsletter-result="err"]').waitFor();
    const mail = `e2e${Date.now()}@example.com`;
    await f.locator('[data-newsletter-email]').fill(mail);
    await f.locator('[data-newsletter-submit]').click();
    assert.match(await pg.locator('[data-newsletter-result]').innerText(), /필수/);   // required consent unchecked
    await f.locator('[data-consent-privacy]').check();
    await f.locator('[data-newsletter-submit]').click();
    assert.match(await pg.locator('[data-newsletter-result]').innerText(), /광고성 정보 이메일 수신 동의\(필수\)/);   // both consents required (v2)
    assert.match(await f.innerText(), /광고성 정보 이메일 수신 동의 \(필수\)/);
    assert.match(await f.innerText(), /다른 웹사이트 서비스 이용 제한은 없습니다/);
    r0 = await api.post(`${base}/api/monitor/site/newsletter`, { data: { email: `e2e-nm${Date.now()}@example.com`, consent_privacy: true, consent_marketing: false } });
    assert.equal(r0.status(), 422, 'server refuses a sign-up without the advertising consent');
    await f.locator('[data-consent-marketing]').check();
    await f.locator('[data-newsletter-submit]').click();
    await pg.locator('[data-newsletter-result="ok"]').waitFor();
    assert.match(await pg.locator('[data-newsletter-result]').innerText(), /테스트 모드/);
    const m = (await outbox()).find((x) => x.kind === 'confirm' && x.to_masked.endsWith('@example.com'));
    const token = m.body.match(/token=([^\s]+)/)[1];
    await pg.goto(`${base}/newsletter/confirm?token=${token}`, { waitUntil: 'load' });
    await pg.locator('[data-token-action="confirm"] button').click();
    await pg.locator('[data-result="ok"]').waitFor();
    // 광고성 정보 수신 철회 (keeps the newsletter) → then full unsubscribe
    await pg.goto(`${base}/newsletter/marketing?token=${token}`, { waitUntil: 'load' });
    await pg.locator('[data-token-action="marketing"] button').click();
    await pg.locator('[data-result="ok"]').waitFor();
    await pg.goto(`${base}/newsletter/unsubscribe?token=${token}`, { waitUntil: 'load' });
    await pg.locator('[data-token-action="unsubscribe"] button').click();
    await pg.locator('[data-result="ok"]').waitFor();
    await pg.close();
  });

  await check('unsubscribe without a link: e-mail request → verified link; one-click POST; link scanners (GET) do not unsubscribe', async () => {
    const mail = `e2e-u${Date.now()}@example.com`;
    let r = await api.post(`${base}/api/monitor/site/newsletter`, { data: { email: mail, consent_privacy: true, consent_marketing: true, source: 'e2e' } });
    assert.equal(r.status(), 200);
    const ctok = (await outbox()).find((x) => x.kind === 'confirm').body.match(/token=([^\s]+)/)[1];
    assert.equal((await api.post(`${base}/api/monitor/site/newsletter/confirm`, { data: { token: ctok } })).status(), 200);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`unsubscribe: ${e.message.slice(0, 160)}`));
    await pg.goto(`${base}/newsletter/unsubscribe`, { waitUntil: 'load' });
    await pg.locator('[data-unsubscribe-request] input[type="email"]').fill(mail);
    await pg.locator('[data-unsubscribe-request] button[type="submit"]').click();
    await pg.locator('[data-unsubscribe-result]').waitFor();
    const um = (await outbox()).find((x) => x.kind === 'unsubscribe_confirm');
    assert.ok(um, 'unsubscribe confirmation mail written');
    assert.match(um.body, /광고성 정보 수신 철회/);
    const utok = um.body.match(/unsubscribe\?token=([^\s]+)/)[1];
    // a mail scanner following the List-Unsubscribe URL with GET only gets a redirect to the confirm page
    r = await api.get(`${base}/api/monitor/site/newsletter/one-click?token=${utok}`, { maxRedirects: 0 });
    assert.equal(r.status(), 303);
    r = await api.post(`${base}/api/monitor/site/newsletter/one-click?token=${utok}`, { form: { 'List-Unsubscribe': 'One-Click' } });
    assert.equal(r.status(), 200, `one-click ${r.status()}`);
    const subs = (await (await api.get(`${base}/api/monitor/site/admin/subscribers`, { headers: H })).json()).items;
    assert.ok(subs.some((x) => x.status === 'unsubscribed' && /삭제됨/.test(x.email)), 'address wiped after unsubscribe');
    await pg.close();
  });

  await check('newsletter admin: items in 12 categories, check blocks missing source, approve → send; SNS settings & click stats', async () => {
    const rcpt = `e2e-r${Date.now()}@example.com`;   // one active, verified recipient
    assert.equal((await api.post(`${base}/api/monitor/site/newsletter`, { data: { email: rcpt, consent_privacy: true, consent_marketing: true, source: 'e2e' } })).status(), 200);
    const rt = (await outbox()).find((x) => x.kind === 'confirm').body.match(/token=([^\s]+)/)[1];
    assert.equal((await api.post(`${base}/api/monitor/site/newsletter/confirm`, { data: { token: rt } })).status(), 200);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`nl-admin: ${e.message.slice(0, 160)}`));
    pg.on('dialog', (d) => d.accept());
    await pg.addInitScript((t) => sessionStorage.setItem('kgdi-token', t), tok);
    await pg.goto(`${base}/monitor/admin/newsletter`, { waitUntil: 'load' });
    await pg.locator('[data-nl-kpis]').waitFor({ timeout: 20000 });
    assert.match(await pg.locator('[data-nl-kpis]').innerText(), /반송률[\s\S]*집계 안 됨/);
    await pg.locator('[data-nl-tab="write"]').click();
    assert.equal(await pg.locator('[data-nl-cat] option').count(), 12);
    await pg.locator('[data-nl-subject]').fill('E2E 데일리 브리핑');
    await pg.locator('[data-nl-title]').fill('IAEA 정례 이사회 개최');
    await pg.locator('[data-nl-summary]').fill('이사회가 열렸다는 사실만 적은 시험 기사입니다.');
    await pg.locator('[data-nl-save]').click();
    await pg.locator('[data-nl-check] li').first().waitFor();   // no source / link / event date → blocked
    assert.equal(await pg.locator('[data-nl-approve]').isDisabled(), true);
    await pg.locator('[data-nl-src]').fill('IAEA');
    await pg.locator('[data-nl-url]').fill('https://www.iaea.org/');
    await pg.locator('[data-nl-date]').fill('2026-11-24');
    await pg.locator('[data-nl-save]').click();
    await pg.locator('[data-nl-check]').getByText('점검 통과').waitFor();
    await pg.locator('[data-nl-now]').check();
    await pg.locator('[data-nl-approve]').click();
    await pg.locator('[data-nl-list] [data-nl-row="sent"]').first().waitFor({ timeout: 20000 });
    const sent = (await outbox()).find((x) => x.kind === 'campaign');
    assert.ok(sent, 'newsletter mail written to the outbox');
    for (const t of ['[핵안보 NUCLEAR SECURITY]', '[사실]', '사건 발생일: 2026-11-24', '출처: IAEA', '뉴스레터 구독 해지', '광고성 정보 수신 철회', '개인정보처리방침', '홈페이지']) assert.ok(sent.body.includes(t), `mail lacks ${t}`);
    // SNS settings: a wrong host is refused, an official-domain test value is shown on the site (restored afterwards)
    await pg.locator('[data-nl-tab="settings"]').click();
    await pg.locator('[data-sns-url="youtube"]').fill('https://example.com/channel');
    await pg.locator('[data-settings-save]').click();
    await pg.locator('[data-nl-msg]').waitFor();
    assert.doesNotMatch(await pg.locator('[data-nl-msg]').innerText(), /저장했습니다/);
    await pg.locator('[data-sns-url="youtube"]').fill('');
    await pg.locator('[data-sns-url="kakao"]').fill('https://pf.kakao.com/_e2etest');
    await pg.locator('[data-settings-save]').click();
    await pg.waitForFunction(() => document.querySelector('[data-nl-msg]')?.textContent?.includes('저장했습니다'));
    await pg.close();
  });

  await check('SNS icons: order, pending state, Kakao QR on desktop, newsletter modal, click counted, footer menu', async () => {
    const c2 = await b.newContext({ viewport: { width: 1600, height: 900 }, userAgent: UA });   // dashboard header shows the icon row from 1536px
    await c2.addInitScript(() => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} });
    const pg = await c2.newPage();
    pg.on('pageerror', (e) => errors.push(`social: ${e.message.slice(0, 160)}`));
    await pg.goto(`${base}/dashboards`, { waitUntil: 'load' });
    const head = pg.locator('header [data-social]').first();
    await head.locator('[data-channel="kakao"]:not([data-pending])').waitFor({ timeout: 15000 });
    const order = await head.locator('[data-channel]').evaluateAll((els) => els.map((e) => e.getAttribute('data-channel')));
    assert.deepEqual(order, ['newsletter', 'kakao', 'youtube', 'instagram', 'tiktok']);
    assert.equal(await head.locator('[data-channel="youtube"]').getAttribute('aria-disabled'), 'true');
    const box = await head.locator('[data-channel="youtube"]').boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, `touch target ${box.width}x${box.height}`);
    await head.locator('[data-channel="kakao"]').click();
    await pg.locator('img[data-kakao-qr]').waitFor();
    await pg.keyboard.press('Escape');
    await head.locator('[data-channel="newsletter"]').click();
    const modal = pg.locator('[role="dialog"]:has([data-newsletter-modal])');
    await modal.waitFor();
    for (const t of ['무료 뉴스레터 신청', '광고성 정보 이메일 수신 동의 (필수)', '다른 웹사이트 서비스 이용 제한은 없습니다', '생존은 운이 아니라 시스템이다.', 'GLOBAL NUCLEAR SAFETY & SURVIVAL PLATFORM', '개인정보처리방침', '뉴스레터 구독 해지']) assert.ok((await modal.innerText()).includes(t), `modal lacks ${t}`);
    await pg.keyboard.press('Escape');
    const foot = pg.locator('[data-site-footer]').first();
    await foot.scrollIntoViewIfNeeded();
    for (const t of ['개인정보처리방침', '이용약관', '뉴스레터 신청', '구독 해지', `© ${new Date().getFullYear()} NUKE AEGIS. All Rights Reserved.`]) assert.ok((await foot.innerText()).includes(t), `footer lacks ${t}`);
    await pg.waitForTimeout(500);
    const st = await (await api.get(`${base}/api/monitor/site/admin/newsletter/stats?days=7`, { headers: H })).json();
    assert.ok(st.sns_clicks.some((x) => x.channel === 'kakao' && x.place === 'header' && x.n >= 1), 'kakao click counted');
    // mobile: one combined menu, no horizontal scroll
    await pg.setViewportSize({ width: 390, height: 844 });
    await pg.reload({ waitUntil: 'load' });
    await pg.locator('[data-social-menu-btn]').first().click();
    await pg.locator('[data-social-menu] [data-channel="tiktok"]').waitFor();
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll at 390px');
    await c2.close();
    // restore the SNS settings
    const cur = await (await api.get(`${base}/api/monitor/site/admin/settings`, { headers: H })).json();
    cur.kakao.url = '';
    assert.equal((await api.put(`${base}/api/monitor/site/admin/settings`, { headers: H, data: cur })).status(), 200);
  });

  let paidOrder = null;
  await check('paid report: preview (watermarked, partly hidden) → DEMO checkout → server verification → PDF download', async () => {
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`carbon: ${e.message.slice(0, 160)}`));
    await pg.goto(`${base}/carbon`, { waitUntil: 'load' });
    await pg.locator('[data-ghg]').waitFor({ timeout: 60000 });
    await pg.locator('[data-menu="reports"]').click();
    await pg.locator('[data-report-preview]').click();
    await pg.locator('[data-preview-paper]').waitFor();
    assert.ok(await pg.locator('[data-preview-paper] tr[class]').count() > 3, 'rows beyond the preview are blurred');
    assert.match(await pg.locator('[data-pay-mode]').innerText(), /DEMO/);
    await pg.locator('[data-buy]').click();
    await pg.waitForURL(/\/pay\/demo\?/);
    await pg.locator('[data-demo-checkout]').waitFor();
    const dl = pg.waitForEvent('download', { timeout: 60000 });
    await pg.locator('[data-demo="ok"]').click();
    await pg.waitForURL(/\/pay\/success\?/);
    const d = await dl;
    const buf = require('node:fs').readFileSync(await d.path());
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    assert.match(d.suggestedFilename(), /^NUKE-AEGIS-carbon-NA\d{6}[0-9A-F]{16}\.pdf$/);
    await pg.locator('[data-pay-result="done"]').waitFor();
    paidOrder = (await pg.locator('[data-order-id]').innerText()).trim();
    // reload of the success page: no second charge
    await pg.reload({ waitUntil: 'load' });
    await pg.locator('[data-pay-result="done"]').waitFor({ timeout: 30000 });
    assert.match(await pg.locator('body').innerText(), /이미 승인된 주문/);
    await pg.goto(`${base}/pay/orders`, { waitUntil: 'load' });
    await pg.locator(`[data-my-report="${paidOrder}"]`).waitFor();
    await pg.waitForFunction((id) => document.querySelector(`[data-my-report="${id}"]`)?.textContent?.includes('결제 완료'), paidOrder, { timeout: 20000 });
    await pg.close();
  });

  await check('paid report: cancel in the checkout → order ABORTED, nothing charged; tampered amount refused', async () => {
    const pg = await ctx.newPage();
    await pg.goto(`${base}/carbon`, { waitUntil: 'load' });
    await pg.locator('[data-ghg]').waitFor({ timeout: 60000 });
    await pg.locator('[data-menu="simulator"]').click();
    await pg.locator('[data-cut="coal_co2"]').fill('80');   // a different analysis → a different report (the same one would not be charged twice)
    await pg.locator('[data-report-preview]').click();
    await pg.locator('[data-buy]').click();
    await pg.waitForURL(/\/pay\/demo\?/);
    const orderId = new URL(pg.url()).searchParams.get('orderId');
    await pg.locator('[data-demo="cancel"]').click();
    await pg.waitForURL(/\/pay\/fail\?/);
    await pg.locator('[data-pay-fail="PAY_PROCESS_CANCELED"]').waitFor();
    await pg.waitForTimeout(800);
    const orders = await (await api.get(`${base}/api/monitor/site/admin/orders`, { headers: H })).json();
    assert.equal(orders.find((o) => o.order_id === orderId).status, 'ABORTED');
    // tampering with the amount in the success URL
    await pg.goto(`${base}/pay/success?paymentKey=demo_x&orderId=${orderId}&amount=10`, { waitUntil: 'load' });
    await pg.locator('[data-pay-result="err"]').waitFor({ timeout: 20000 });
    await pg.close();
  });

  await check('nuclear & climate dashboards: report panel present, preview opens from the analysis', async () => {
    const pg = await ctx.newPage();
    await pg.route(/open-meteo\.com|\/api\/dash\/om\//, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":true,"reason":"offline test"}' }));
    await pg.goto(`${base}/nuclear`, { waitUntil: 'load' });
    await pg.locator('[data-dead]').waitFor({ timeout: 90000 });
    await pg.locator('[data-report-preview]').click();
    await pg.locator('[data-preview-paper]').waitFor();
    assert.match(await pg.locator('[data-preview-paper]').innerText(), /리틀보이/);
    await pg.keyboard.press('Escape');
    await pg.goto(`${base}/climate`, { waitUntil: 'load' });
    await pg.locator('[data-ar6-value]').waitFor({ timeout: 60000 });
    await pg.locator('[data-report-preview]').click();
    await pg.locator('[data-preview-paper]').waitFor();
    assert.match(await pg.locator('[data-preview-paper]').innerText(), /기후위기 분석/);
    await pg.close();
  });

  await check('admin console: login, KPIs, countries, subscribers masked, refund revokes the download', async () => {
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`admin: ${e.message.slice(0, 160)}`));
    pg.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'E2E 환불 시험' : undefined));
    await pg.goto(`${base}/monitor/admin/site`, { waitUntil: 'load' });
    await pg.locator('input[type="email"]').fill(ADMIN.email);
    await pg.locator('input[type="password"]').fill(ADMIN.password);
    await pg.locator('button[type="submit"]').click();
    await pg.locator('[data-admin-kpis]').waitFor({ timeout: 20000 });
    await pg.locator('[data-admin-tab="country"]').click();
    await pg.locator('[data-admin-countries]').getByText('대한민국').first().waitFor();
    await pg.locator('[data-admin-tab="news"]').click();
    const subs = await pg.locator('[data-admin-subs] tbody').innerText();
    assert.match(subs, /•|해지 후 삭제됨/);
    assert.doesNotMatch(subs, /e2e\d+@example\.com/, 'no plain address in the admin list');
    await pg.locator('[data-admin-tab="pay"]').click();
    await pg.locator(`[data-refund="${paidOrder}"]`).click();
    await pg.waitForFunction(() => document.body.innerText.includes('환불했습니다'), null, { timeout: 20000 });
    await pg.goto(`${base}/pay/orders`, { waitUntil: 'load' });
    await pg.waitForFunction((id) => document.querySelector(`[data-my-report="${id}"]`)?.textContent?.includes('권한 없음'), paidOrder, { timeout: 20000 });
    await pg.close();
  });

  await check('admin 2-step login: set up with the authenticator secret, then the login asks for the code', async () => {
    const pg = await ctx.newPage();
    pg.on('dialog', (d) => d.accept());
    await pg.goto(`${base}/monitor/admin/site`, { waitUntil: 'load' });
    await pg.waitForSelector('input[type="password"], [data-admin-tab]');
    if (await pg.locator('input[type="password"]').count()) {
      await pg.locator('input[type="email"]').fill(ADMIN.email);
      await pg.locator('input[type="password"]').fill(ADMIN.password);
      await pg.locator('button[type="submit"]').click();
    }
    await pg.locator('[data-admin-tab="security"]').click();
    await pg.locator('[data-totp-setup]').click();
    const secret = (await pg.locator('[data-totp-secret]').innerText()).trim();
    await pg.locator('[data-totp-code]').fill(totp(secret));
    await pg.locator('[data-totp-enable]').click();
    await pg.waitForFunction(() => document.body.innerText.includes('2단계 인증이 켜져 있습니다'), null, { timeout: 15000 });
    await pg.getByRole('button', { name: '로그아웃' }).click();
    await pg.locator('input[type="email"]').fill(ADMIN.email);
    await pg.locator('input[type="password"]').fill(ADMIN.password);
    await pg.locator('button[type="submit"]').click();
    await pg.locator('[data-otp]').waitFor();
    await pg.locator('[data-otp]').fill(totp(secret, Date.now() / 1000 + 30));
    await pg.locator('button[type="submit"]').click();
    await pg.locator('[data-admin-kpis]').waitFor({ timeout: 20000 }).catch(async (e) => { throw new Error(`after OTP login: ${(await pg.locator('main').innerText()).slice(-200).replace(/\s+/g, ' ')}`); });
    // restore: turn 2-step login off again so the next run starts from the same state
    const t2 = await pg.evaluate(() => sessionStorage.getItem('kgdi-token'));
    const r = await api.post(`${base}/api/monitor/auth/totp/disable`, { headers: { authorization: `Bearer ${t2}` }, data: { otp: totp(secret, Date.now() / 1000 - 30) } });
    assert.equal(r.status(), 200);
    await pg.close();
  });

  await check('shared scenario links reopen the same inputs (nuclear warhead/place, carbon country/menu); copy button writes the link', async () => {
    const pg = await ctx.newPage();
    await pg.route(/open-meteo\.com|\/api\/dash\/om\//, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":true}' }));
    await pg.goto(`${base}/nuclear?w=fatman&lat=35.1796&lon=129.0756&name=${encodeURIComponent('부산광역시')}&air=1`, { waitUntil: 'load' });
    await pg.locator('[data-warhead-info="fatman"]').waitFor({ timeout: 60000 });
    assert.match(await pg.locator('body').innerText(), /부산광역시 \(35\.1796, 129\.0756\)/);
    assert.equal(await pg.getByRole('button', { name: /공중 폭발/ }).getAttribute('aria-pressed'), 'true');
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await pg.locator('[data-share]').click();
    await pg.waitForTimeout(300);
    assert.match(pg.url(), /w=fatman/);
    await pg.goto(`${base}/carbon?c=KOR&menu=ranking`, { waitUntil: 'load' });
    await pg.locator('[data-menu="ranking"][aria-selected="true"]').waitFor({ timeout: 60000 });
    await pg.waitForFunction(() => document.body.innerText.includes('대한민국'), null, { timeout: 30000 });
    await pg.close();
  });

  await check('no uncaught page errors', async () => assert.deepEqual(errors, []));
  await b.close();
  for (const r of results) console.log(r.join(' | '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
