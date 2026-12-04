// v5.6.0 translation button check (static edition). Google is never contacted: both engines are answered by
// Playwright route mocks — a fake Website Translator (element.js) and a fake Cloud Translation v2 endpoint.
//   npm run build:static && node scripts/e2e-i18n.cjs [port=8093]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../dist/static/public_html');
const port = Number(process.argv[2] || 8093);
const base = `http://localhost:${port}`;
const shots = process.env.SHOTS || '';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, base).pathname);
  let f = path.join(root, u);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': TYPES['.html'] }); return res.end(fs.readFileSync(path.join(root, '404.html'))); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

// fake Google Website Translator: a hidden <select class="goog-te-combo">; "translating" prefixes Hangul text with [lang]
const FAKE_WIDGET = `(function(){var cb=(document.currentScript&&document.currentScript.src.match(/cb=([\\w$]+)/)||[])[1];
window.google={translate:{TranslateElement:function(opt,id){var h=document.getElementById(id);var s=document.createElement('select');s.className='goog-te-combo';
['', 'ko'].concat(opt.includedLanguages.split(',')).forEach(function(c){var o=document.createElement('option');o.value=c;o.textContent=c;s.appendChild(o);});
s.addEventListener('change',function(){window.__gtCalls=(window.__gtCalls||[]).concat(s.value);var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);var n;
while((n=w.nextNode())){if(n.parentElement.closest('.notranslate,[translate=no],script,style'))continue;if(/[\\uac00-\\ud7a3]/.test(n.nodeValue)&&n.nodeValue.indexOf('[')!==0)n.nodeValue='['+s.value+'] '+n.nodeValue;}
document.documentElement.classList.add('translated-ltr');});h.appendChild(s);}}};
setTimeout(function(){window[cb]&&window[cb]();},50);})();`;

const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
};

async function newCtx(b, opts = {}) {
  const ctx = await b.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, locale: opts.locale || 'ko-KR' });
  await ctx.addInitScript((welcome) => { try { localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); if (!welcome) localStorage.setItem('aegis-lang-welcome', 'done'); } catch {} }, !!opts.welcome);
  // block every other outside host (tiles, weather…) so the test is offline-stable
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    const u = r.request().url();
    if (u.startsWith('https://translate.google.com/translate_a/element.js')) {
      if (opts.widgetDown) return r.abort();
      return r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_WIDGET });
    }
    if (u.startsWith('https://translation.googleapis.com/language/translate/v2')) {
      if (opts.apiRefuse) return r.fulfill({ status: 403, contentType: 'application/json', body: '{"error":{"code":403}}' });
      const body = JSON.parse(r.request().postData());
      ctx.__apiCalls = (ctx.__apiCalls || 0) + 1;
      return r.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ data: { translations: body.q.map((t) => ({ translatedText: `{${body.target}} ${t}` })) } }) });
    }
    return r.abort();
  });
  if (opts.apiKey) {
    await ctx.route(`${base}/aegis-config.js`, async (r) => {
      const txt = fs.readFileSync(path.join(root, 'aegis-config.js'), 'utf8')
        .replace("zeroCostMode: true", 'zeroCostMode: false').replace('enablePaidApi: false', 'enablePaidApi: true')
        .replace("googleTranslateApiKey: ''", "googleTranslateApiKey: 'TEST-KEY'");
      return r.fulfill({ status: 200, contentType: 'application/javascript', body: txt });
    });
  }
  return ctx;
}
const open = async (page, url) => { await page.goto(base + url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.aegis-i18n__btn', { timeout: 15000 }); };
const pick = async (page, code) => {
  await page.click('.aegis-i18n__btn');
  await page.click(`.aegis-i18n__opt[data-lang="${code}"]`);
};

(async () => {
  await new Promise((r) => server.listen(port, r));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const errors = [];

  // 1. button on every main screen, 21 entries, keyboard
  const pages = ['/', '/dashboards/', '/guide/', '/safe72/', '/now/', '/science/', '/climate/', '/carbon/', '/nuclear/', '/training/', '/prepare/', '/card/', '/earth/', '/explosion/'];
  {
    const ctx = await newCtx(b); const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    for (const p of pages) {
      await check(`language button on ${p}`, async () => {
        await open(page, p);
        assert.equal(await page.locator('.aegis-i18n__btn').isVisible(), true);
      });
    }
    await check('menu lists Korean + 20 languages, opens with keyboard, closes with Escape', async () => {
      await open(page, '/safe72/');
      await page.focus('.aegis-i18n__btn'); await page.keyboard.press('Enter');
      assert.equal(await page.locator('.aegis-i18n__opt').count(), 21);
      assert.equal(await page.locator('.aegis-i18n__panel').isVisible(), true);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.aegis-i18n__panel').isVisible(), false);
    });
    await ctx.close();
  }

  // 2. free widget engine
  {
    const ctx = await newCtx(b); const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await check('widget: choosing English translates the page and shows the notice in English', async () => {
      await open(page, '/safe72/');
      await pick(page, 'en');
      await page.waitForFunction(() => document.documentElement.classList.contains('translated-ltr'), null, { timeout: 8000 });
      assert.deepEqual(await page.evaluate(() => window.__gtCalls.slice(-1)), ['en']);
      assert.match(await page.locator('.aegis-i18n__lbl').textContent(), /English/);
      await page.click('.aegis-i18n__btn');
      assert.match(await page.locator('.aegis-i18n__note').textContent(), /official government instructions/);
      assert.equal(await page.evaluate(() => /googtrans=\/ko\/en/.test(document.cookie)), true);
      if (shots) await page.screenshot({ path: path.join(shots, 'i18n-menu-pc.png') });
    });
    await check('widget: choice is remembered on the next page', async () => {
      await open(page, '/now/');
      await page.waitForFunction(() => (window.__gtCalls || []).includes('en'), null, { timeout: 8000 });
      assert.equal(await page.evaluate(() => window.AegisI18n.get()), 'en');
    });
    await check('widget: back to Korean clears the cookie and restores the page', async () => {
      await pick(page, 'ko');
      await page.waitForLoadState('domcontentloaded');
      await page.waitForSelector('.aegis-i18n__btn');
      assert.equal(await page.evaluate(() => /googtrans=\/ko\//.test(document.cookie)), false);
      assert.equal(await page.evaluate(() => document.body.innerText.includes('[en]')), false);
      assert.equal(await page.evaluate(() => window.AegisI18n.get()), 'ko');
    });
    await check('?lang=vi opens in Vietnamese', async () => {
      await open(page, '/guide/?lang=vi');
      await page.waitForFunction(() => (window.__gtCalls || []).includes('vi'), null, { timeout: 8000 });
      assert.match(await page.locator('.aegis-i18n__lbl').textContent(), /Tiếng Việt/);
    });
    await check('Arabic notice is right-to-left', async () => {
      await pick(page, 'ar'); await page.click('.aegis-i18n__btn');
      assert.equal(await page.locator('.aegis-i18n__note').getAttribute('dir'), 'rtl');
    });
    await ctx.close();
  }

  // 3. widget unreachable → clear error, Korean stays
  {
    const ctx = await newCtx(b, { widgetDown: true }); const page = await ctx.newPage();
    await check('widget unreachable: error message, page stays Korean', async () => {
      await open(page, '/now/');
      await pick(page, 'ja');
      await page.waitForSelector('.aegis-i18n__err:not([hidden])', { timeout: 20000 });
      assert.match(await page.locator('.aegis-i18n__err').textContent(), /번역 서비스에 연결하지 못했습니다/);
    });
    await ctx.close();
  }

  // 4. paid API engine (only with zeroCostMode off + enablePaidApi on + key)
  {
    const ctx = await newCtx(b, { apiKey: true }); const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await check('API: text translated in place, attributes too, no widget loaded', async () => {
      await open(page, '/safe72/');
      assert.equal(await page.evaluate(() => window.AegisI18n.engine()), 'api');
      await pick(page, 'ja');
      await page.waitForFunction(() => document.body.innerText.includes('{ja}'), null, { timeout: 8000 });
      assert.equal(await page.evaluate(() => !!document.querySelector('#aegis-gt')), false);
      const korLeft = await page.evaluate(() => {
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n, k = 0;
        while ((n = w.nextNode())) { const el = n.parentElement; if (!el || el.closest('.notranslate,[translate=no],script,style,noscript')) continue;
          if (/[가-힣]/.test(n.nodeValue) && !n.nodeValue.includes('{ja}') && el.offsetParent) k++; }
        return k; });
      assert.ok(korLeft <= 2, `Korean text nodes left untranslated: ${korLeft}`);
    });
    await check('API: content added later is translated too', async () => {
      await page.evaluate(() => { const p = document.createElement('p'); p.id = 'late'; p.textContent = '나중에 나타난 문장 3개'; document.querySelector('main, body').appendChild(p); });
      await page.waitForFunction(() => document.getElementById('late').textContent.startsWith('{ja}'), null, { timeout: 5000 });
      assert.equal(await page.textContent('#late'), '{ja} 나중에 나타난 문장 3개');
    });
    await check('API: numbers-only change reuses the cached translation (no new request)', async () => {
      const before = ctx.__apiCalls;
      await page.evaluate(() => { document.getElementById('late').firstChild.nodeValue = '나중에 나타난 문장 7개'; });
      await page.waitForFunction(() => document.getElementById('late').textContent === '{ja} 나중에 나타난 문장 7개', null, { timeout: 5000 });
      assert.equal(ctx.__apiCalls, before);
    });
    await check('API: back to Korean restores the original text', async () => {
      await pick(page, 'ko');
      await page.waitForFunction(() => !document.body.innerText.includes('{ja}'), null, { timeout: 5000 });
      assert.equal(await page.textContent('#late'), '나중에 나타난 문장 7개');
    });
    await ctx.close();
  }
  {
    const ctx = await newCtx(b, { apiKey: true, apiRefuse: true }); const page = await ctx.newPage();
    await check('API key refused → falls back to the free widget', async () => {
      await open(page, '/now/');
      await pick(page, 'en');
      await page.waitForFunction(() => (window.__gtCalls || []).includes('en'), null, { timeout: 10000 });
      assert.equal(await page.evaluate(() => window.AegisI18n.engine()), 'widget');
    });
    await ctx.close();
  }
  {
    // key present but ZERO COST MODE still on → the paid API is never called
    const ctx = await newCtx(b); await ctx.route(`${base}/aegis-config.js`, (r) => r.fulfill({ status: 200, contentType: 'application/javascript',
      body: fs.readFileSync(path.join(root, 'aegis-config.js'), 'utf8').replace("googleTranslateApiKey: ''", "googleTranslateApiKey: 'TEST-KEY'") }));
    const page = await ctx.newPage();
    await check('ZERO COST MODE on: key ignored, paid API never called', async () => {
      await open(page, '/now/');
      assert.equal(await page.evaluate(() => window.AegisI18n.engine()), 'widget');
      await pick(page, 'de');
      await page.waitForFunction(() => (window.__gtCalls || []).includes('de'), null, { timeout: 8000 });
      assert.equal(ctx.__apiCalls || 0, 0);
    });
    await ctx.close();
  }

  // 5. top-right corner on every screen, never on top of a page control (PC + phone)
  const covered = (page) => page.evaluate(() => {
    const box = document.querySelector('.aegis-i18n'); const r = box.querySelector('.aegis-i18n__btn').getBoundingClientRect(); const out = [];
    const SEL = 'a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="tab"],[tabindex]:not([tabindex="-1"])';
    for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) {
      const x = r.left + (r.width * i) / 6, y = r.top + (r.height * j) / 6;
      for (const el of document.elementsFromPoint(x, y)) {
        if (box.contains(el) || el.tagName === 'CANVAS') continue;
        const c = el.closest(SEL); if (c && !box.contains(c)) out.push(`${c.tagName}.${String(c.className).slice(0, 30)}`);
      }
    }
    return [...new Set(out)];
  });
  for (const [vp, size] of [['PC', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await newCtx(b, { viewport: size }); const page = await ctx.newPage();
    for (const p of ['/', '/dashboards/', '/guide/', '/safe72/', '/now/', '/climate/', '/science/', '/earth/', '/explosion/', '/safe72/academy/']) {
      await check(`${vp} ${p}: button in the top-right corner, covering no control`, async () => {
        await open(page, p);
        await page.waitForTimeout(p === '/' || p === '/earth/' || p === '/explosion/' ? 6000 : 2200);
        await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
        const r = await page.locator('.aegis-i18n__btn').boundingBox();
        assert.ok(r.x + r.width >= size.width - 20, `right edge ${r.x + r.width}`);
        assert.ok(r.y <= (vp === 'PC' ? 130 : 180), `top ${r.y}`);
        assert.deepEqual(await covered(page), []);
        const host = await page.evaluate(() => { const h = document.querySelector('[data-aegis-i18n-host]'); return h ? h.scrollWidth <= h.clientWidth + 1 : true; });
        assert.ok(host, 'reserved header overflows');
      });
    }
    await ctx.close();
  }
  {
    const ctx = await newCtx(b, { viewport: { width: 390, height: 844 }, locale: 'vi-VN' }); const page = await ctx.newPage();
    await check('phone: Vietnamese browser → dot on the button, Vietnamese listed first, menu opens under the button', async () => {
      await open(page, '/dashboards/');
      assert.equal(await page.locator('.aegis-i18n__dot').isVisible(), true);
      await page.click('.aegis-i18n__btn');
      assert.equal(await page.locator('.aegis-i18n__opt').nth(1).getAttribute('data-lang'), 'vi');
      const btn = await page.locator('.aegis-i18n__btn').boundingBox(); const pan = await page.locator('.aegis-i18n__panel').boundingBox();
      assert.ok(pan.y >= btn.y + btn.height && pan.x >= 0 && pan.x + pan.width <= 390, JSON.stringify(pan));
      if (shots) await page.screenshot({ path: path.join(shots, 'i18n-menu-mobile.png') });
    });
    await ctx.close();
  }

  // 6. first visit: language chooser
  {
    const ctx = await newCtx(b, { welcome: true }); const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await check('first visit to the home page shows the chooser with 21 languages', async () => {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.aegis-i18n-welcome', { timeout: 15000 });
      assert.equal(await page.locator('.aegis-i18n-welcome__opt').count(), 21);
      assert.equal(await page.locator('.aegis-i18n-welcome[role="dialog"][aria-modal="true"]').count(), 1);
      if (shots) await page.screenshot({ path: path.join(shots, 'i18n-welcome-pc.png') });
    });
    await check('choosing Japanese translates this page and closes the chooser', async () => {
      await page.click('.aegis-i18n-welcome__opt[data-lang="ja"]');
      await page.waitForFunction(() => (window.__gtCalls || []).includes('ja'), null, { timeout: 8000 });
      assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
      assert.match(await page.locator('.aegis-i18n__code').textContent(), /JA/);
    });
    for (const p of ['/safe72/', '/guide/', '/climate/', '/now/']) {
      await check(`every page opens in Japanese automatically: ${p}`, async () => {
        await open(page, p);
        await page.waitForFunction(() => (window.__gtCalls || []).includes('ja'), null, { timeout: 8000 });
        assert.equal(await page.evaluate(() => window.AegisI18n.get()), 'ja');
        assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
      });
    }
    await check('the home page does not ask again', async () => {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.aegis-i18n__btn');
      await page.waitForTimeout(500);
      assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
    });
    await ctx.close();
  }
  {
    const ctx = await newCtx(b, { welcome: true }); const page = await ctx.newPage();
    await check('Korean browser: no chooser on inner pages; closing it on the home page keeps Korean and never asks again', async () => {
      await open(page, '/safe72/'); await page.waitForTimeout(400);
      assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.aegis-i18n-welcome');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
      assert.equal(await page.evaluate(() => window.AegisI18n.get()), 'ko');
      assert.equal(await page.evaluate(() => (window.__gtCalls || []).length), 0);
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.aegis-i18n__btn'); await page.waitForTimeout(400);
      assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
    });
    await ctx.close();
  }
  {
    const ctx = await newCtx(b, { welcome: true, locale: 'en-US', viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
    await check('English browser: no chooser on emergency pages; chooser on other pages with English suggested first', async () => {
      await open(page, '/now/'); await page.waitForTimeout(400);
      assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
      await page.goto(base + '/safe72/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.aegis-i18n-welcome');
      assert.equal(await page.locator('.aegis-i18n-welcome__opt').nth(1).getAttribute('data-lang'), 'en');
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-lang')), 'en');
      if (shots) await page.screenshot({ path: path.join(shots, 'i18n-welcome-mobile.png') });
      await page.click('.aegis-i18n-welcome__x');
      assert.equal(await page.locator('.aegis-i18n-welcome').count(), 0);
    });
    await check('?lang= link skips the chooser', async () => {
      const c2 = await newCtx(b, { welcome: true }); const p2 = await c2.newPage();
      await p2.goto(base + '/?lang=es', { waitUntil: 'domcontentloaded' }); await p2.waitForSelector('.aegis-i18n__btn'); await p2.waitForTimeout(500);
      assert.equal(await p2.locator('.aegis-i18n-welcome').count(), 0);
      assert.equal(await p2.evaluate(() => window.AegisI18n.get()), 'es');
      await c2.close();
    });
    await ctx.close();
  }

  await check('no page errors', async () => { assert.deepEqual(errors.filter((e) => !/ResizeObserver/.test(e)), []); });

  await b.close(); server.close();
  for (const r of results) console.log(r.join('  '));
  const fail = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
