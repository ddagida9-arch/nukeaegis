// Accessibility audit (axe-core, WCAG 2.0–2.2 A/AA rules) of the main pages in dark and light themes.
//   node scripts/a11y-audit.cjs [base=http://localhost:3000]   → exits 1 on serious / critical violations
// The Cesium canvas is excluded (WebGL content has no DOM to audit); its controls around it are checked.
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');

const base = process.argv[2] || 'http://localhost:3000';
const PAGES = ['/dashboards', '/', '/science', '/guide', '/explosion', '/nuclear', '/climate', '/carbon', '/newsletter', '/privacy', '/now', '/prepare', '/card', '/training', '/pay/orders', '/monitor/admin/site', '/monitor/admin/newsletter', '/terms', '/newsletter/unsubscribe', '/newsletter/marketing',
  '/safe72', '/safe72/diagnosis', '/safe72/builder', '/safe72/products', '/safe72/products/nuclear', '/safe72/items', '/safe72/nuclear', '/safe72/magazine', '/safe72/academy', '/safe72/academy/kit',
  '/safe72/shelters', '/safe72/library', '/safe72/consultant', '/safe72/my', '/monitor/admin/safe72'];

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  let bad = 0;
  for (const theme of ['dark', 'light']) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, userAgent: 'Mozilla/5.0 Chrome/140 a11y-audit' });
    await ctx.addInitScript((t) => {
      try {
        localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); localStorage.setItem('aegis-lang-welcome', 'done');
        for (const d of ['dark', 'light']) localStorage.setItem(`nuke-aegis-dash-theme-${d}`, t);
        localStorage.setItem('safe72-theme', t);
      } catch {}
    }, theme);
    for (const p of PAGES) {
      const pg = await ctx.newPage();
      await pg.route(/open-meteo\.com|\/api\/dash\/om\//, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":true}' }));
      await pg.goto(base + p, { waitUntil: 'load' });
      await pg.waitForTimeout(p.match(/nuclear|climate|carbon/) ? 6000 : 1500);
      const r = await new AxeBuilder({ page: pg }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('.cesium-viewer').exclude('canvas').analyze();
      const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      bad += serious.length;
      console.log(`${theme.padEnd(5)} ${p.padEnd(22)} ${serious.length ? 'FAIL' : 'ok  '} ${r.violations.map((v) => `${v.id}(${v.impact},${v.nodes.length})`).join(' ')}`);
      for (const v of serious) for (const n of v.nodes.slice(0, 4)) console.log(`        ${v.id}: ${n.target.join(' ')} — ${(n.failureSummary || '').split('\n').slice(1, 2).join(' ').slice(0, 160)}`);
      await pg.close();
    }
    await ctx.close();
  }
  await b.close();
  console.log(bad ? `\n${bad} serious/critical violation groups` : '\nno serious or critical violations');
  process.exit(bad ? 1 : 0);
})();
