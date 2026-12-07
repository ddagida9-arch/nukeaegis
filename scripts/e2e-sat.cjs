// GLOBAL WATCH 위성 관측 탭 — 헤드리스 Chromium으로 `next start`(서버판) 화면을 시험합니다.
//   npm run test:sat && node scripts/e2e-sat.cjs [base=http://localhost:3000] [shotDir]
// 인터넷에 의존하지 않도록 외부 응답은 모두 Playwright 경로 가로채기로 줍니다:
//   · SWPC·EONET = 2026-12-07에 받은 실제 응답 표본 (scripts/data/fixtures/sat/swpc-sample.json)
//   · CEMS 목록·상세·피해 폴리곤, FIRMS 열점 = 합성 시험 자료 (문서화된 형식 그대로)
// 바탕지도(OpenFreeMap)는 막아서 내장 대체 지도로 열리는지도 함께 봅니다.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../.test-build/sat/lib/sat/logic.js');

const base = process.argv[2] || 'http://localhost:3000';
const shots = process.argv[3] || '';
const fx = (f) => fs.readFileSync(path.join(__dirname, 'data/fixtures/sat', f), 'utf8');
const results = [];
const check = async (name, fn) => {
  const t0 = Date.now();
  try { await Promise.race([fn(), new Promise((_, no) => setTimeout(() => no(new Error('timed out after 120 s')), 120000))]); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)]); }
  console.error(`${results.at(-1)[0]} ${name} (${Math.round((Date.now() - t0) / 1000)} s)`);
};

/* ---------- 시험 자료 ---------- */
const sw = JSON.parse(fx('swpc-sample.json'));
const cemsList = { v: 1, fetchedAt: Date.now() - 20 * 60_000, source: 'test', items: L.normalizeCemsList(JSON.parse(fx('cems-list.json'))) };
const cemsDetail = L.normalizeCemsDetail(JSON.parse(fx('cems-detail.json')));
const poly = (x, y, d, props) => ({ type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
const layerFx = {
  observedEventA: { type: 'FeatureCollection', features: Array.from({ length: 40 }, (_, i) => poly(-79.8 + (i % 8) * 0.06, -2.3 + Math.floor(i / 8) * 0.08, 0.05, { event_type: '5-Flood', notation: 'Flooded area', det_method: 'Semi-automatic extraction' })) },
  areaOfInterestA: { type: 'FeatureCollection', features: [poly(-79.9, -2.4, 0.6, { name: 'Babahoyo' })] },
  builtUpP: { type: 'FeatureCollection', features: Array.from({ length: 60 }, (_, i) => ({ type: 'Feature', properties: { damage_gra: ['Destroyed', 'Damaged', 'Possibly damaged', 'No visible damage'][i % 4], obj_type: 'Residential' }, geometry: { type: 'Point', coordinates: [-79.6 + (i % 10) * 0.01, -2.1 + Math.floor(i / 10) * 0.01] } })) },
};
// 7일 동안 번지는 산불 3곳 + 흩어진 열점
function fireSet() {
  const now = Date.UTC(2026, 11, 7, 3, 0);
  const rows = [];
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const fires = [[37.75, 128.85, 0.05, 0.06], [-2.5, 113.9, -0.04, 0.08], [50.2, 127.5, 0.08, 0.02]];
  for (const [la, lo, dla, dlo] of fires) for (let d = 0; d < 7; d++) for (let k = 0; k < 14; k++) {
    const t = now - (6 - d) * 86400_000 - (k % 2 ? 12 : 0) * 3600_000;
    rows.push([+(la + dla * d + (rnd() - 0.5) * 0.08).toFixed(4), +(lo + dlo * d + (rnd() - 0.5) * 0.08).toFixed(4), Math.round(t / 60000), +(5 + rnd() * 80).toFixed(1), rnd() < 0.15 ? 0 : rnd() < 0.5 ? 1 : 2, k % 2]);
  }
  for (let i = 0; i < 40; i++) rows.push([+(20 + rnd() * 30).toFixed(4), +(100 + rnd() * 45).toFixed(4), Math.round((now - rnd() * 6 * 86400_000) / 60000), 2, 1, 0]);
  rows.sort((a, b) => a[2] - b[2]);
  return { v: 1, region: 'asia', days: 7, source: 'test', fetchedAt: Date.now() - 5 * 60_000, rows };
}
const firms = fireSet();
const rendered = (page, re) => page.evaluate((src) => {
  const m = window.__satMap && window.__satMap.map; if (!m) return -1;
  const ids = m.getStyle().layers.map((l) => l.id).filter((id) => new RegExp(src).test(id));
  return ids.length ? m.queryRenderedFeatures({ layers: ids }).length : 0;
}, re.source);
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });

async function mock(page, { serverDown = false } = {}) {
  const seen = { api: 0, snapshot: 0, s3: 0, swpc: 0 };
  await page.route(/tiles\.openfreemap\.org/, (r) => r.abort());
  await page.route('**/api/sat/**', (r) => {
    seen.api++;
    if (serverDown) return r.abort();
    const u = new URL(r.request().url());
    if (u.pathname.endsWith('/cems')) return json(r, u.searchParams.get('code') ? cemsDetail : cemsList);
    if (u.pathname.endsWith('/firms')) return json(r, firms);
    return json(r, { error: true }, 404);
  });
  await page.route('**/data/sat/**', (r) => {
    seen.snapshot++;
    const p = new URL(r.request().url()).pathname;
    if (p.endsWith('/cems.json')) return json(r, cemsList);
    if (p.endsWith('/cems/EMSR936.json')) return json(r, { v: 1, fetchedAt: Date.now(), detail: cemsDetail });
    if (p.endsWith('/firms-asia.json')) return json(r, firms);
    return json(r, 'not found', 404);
  });
  await page.route(/rapidmapping-viewer\.s3/, (r) => {
    seen.s3++;
    const k = Object.keys(layerFx).find((n) => r.request().url().includes(`_${n}_`));
    return k ? json(r, layerFx[k]) : json(r, {}, 404);
  });
  await page.route(/services\.swpc\.noaa\.gov/, (r) => {
    seen.swpc++;
    const u = r.request().url();
    const m = { 'noaa-planetary-k-index-forecast.json': sw.kpfc, 'noaa-planetary-k-index.json': sw.kp, 'noaa-scales.json': sw.scales, 'xrays-6-hour.json': sw.xray, 'alerts.json': sw.alerts };
    const k = Object.keys(m).find((x) => u.endsWith(x));
    return k ? json(r, m[k]) : json(r, {}, 404);
  });
  await page.route(/eonet\.gsfc\.nasa\.gov/, (r) => json(r, sw.eonet));
  return seen;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const errors = [];
  const newPage = async (vp = { width: 1500, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: vp });
    // 첫 방문 언어 선택 창·앱 설치 안내 건너뛰기 (다른 e2e와 같음)
    await ctx.addInitScript(() => { try { localStorage.setItem('aegis-lang-welcome', 'done'); localStorage.setItem('nuke-aegis-install-dismissed', String(Date.now())); } catch { /* */ } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    return page;
  };

  // 정적판(서버 없음)이면 /api/sat가 없음 → API 시험은 건너뛰고 스냅샷 경로를 확인
  const isStatic = (await fetch(`${base}/api/sat/cems?code=EMSR1`)).status === 404;
  console.error(`edition: ${isStatic ? 'static' : 'server'}`);
  if (!isStatic) await check('API 입력 검사 (허용 값만)', async () => {
    const st = async (q) => (await fetch(`${base}/api/sat/${q}`)).status;
    assert.equal(await st('cems?code=..%2F..%2Fetc'), 400);
    assert.equal(await st('cems?code=EMSR1;rm'), 400);
    assert.equal(await st('firms?region=toString'), 400);
    assert.equal(await st('firms?region=__proto__'), 400);
    assert.equal(await st('nope'), 404);
    // 원 서버에 못 가는 시험 환경 → 502 (조용히 빈 값을 주지 않음)
    assert.equal(await st('cems'), 502);
  });

  let page;
  await check('탭 전환: 종합관제 ↔ 위성 관측, 주소 반영', async () => {
    page = await newPage();
    await mock(page);
    await page.goto(`${base}/globalwatch/`);
    await page.waitForSelector('iframe[title^="GLOBAL WATCH"]', { state: 'attached' });
    assert.equal(await page.getAttribute('[data-gw-tab="watch"]', 'aria-selected'), 'true');
    await page.click('[data-gw-tab="sat"]');
    await page.waitForSelector('[data-sat-tab="damage"][aria-selected="true"]');
    assert.ok(page.url().includes('tab=sat'));
    assert.equal(await page.isVisible('iframe[title^="GLOBAL WATCH"]'), false);
    await page.click('[data-gw-tab="watch"]');
    assert.equal(await page.isVisible('iframe[title^="GLOBAL WATCH"]'), true);
    assert.ok(!page.url().includes('tab=sat'));
    await page.close();
  });

  await check('① 재난 피해 지도: 목록 → 선택 → 피해 레이어 겹치기', async () => {
    page = await newPage();
    const seen = await mock(page);
    await page.goto(`${base}/globalwatch/?tab=sat&sat=damage`);
    await page.waitForSelector('[data-act="EMSR936"]', { timeout: 30000 });
    assert.equal(await page.locator('[data-act]').count(), 2);
    assert.ok((await page.textContent('[data-panel="damage"]')).includes(isStatic ? '빌드 때 저장한 스냅샷' : '이 사이트 서버 경유'));
    if (isStatic) assert.equal(seen.api, 0, '정적판은 /api를 부르지 않아야 함');
    await page.waitForFunction(() => document.querySelector('[data-sat-map] canvas'));
    await page.click('[data-act="EMSR936"]');
    await page.waitForSelector('[data-sat-detail="EMSR936"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-sat-detail] li[data-state="ok"]').length === 3, null, { timeout: 30000 });
    const txt = await page.textContent('[data-sat-detail]');
    assert.ok(txt.includes('Flood in Ecuador') && txt.includes('홍수') && txt.includes('Sentinel-1'), txt.slice(0, 200));
    assert.ok(txt.includes('40개') && txt.includes('60개'));
    assert.equal(seen.s3, 3);
    // 진행 중만 → 둘 다 종료라 0건
    await page.check('[data-panel="damage"] input[type=checkbox]');
    assert.equal(await page.locator('[data-act]').count(), 0);
    await page.uncheck('[data-panel="damage"] input[type=checkbox]');
    // 지도에 실제로 그려졌는지: 침수 면·건물 피해 점·분석 구역 선 (바탕지도가 대체 지도로 바뀐 뒤에도)
    await page.waitForFunction(() => window.__satMap && window.__satMap.fallback, null, { timeout: 20000 });
    await page.waitForTimeout(2500);
    assert.ok(await rendered(page, /^sat-cems-\d+-fill$/) >= 20, 'flood polygons not rendered');
    assert.ok(await rendered(page, /^sat-cems-\d+-pt$/) >= 30, 'damage points not rendered');
    assert.ok(await rendered(page, /^sat-cems-\d+-line$/) >= 1, 'AOI outline not rendered');
    if (shots) await page.screenshot({ path: path.join(shots, 'sat-damage.png') });
    await page.close();
  });

  await check('② 산불 확산: 재생·지역 묶음·EONET', async () => {
    page = await newPage();
    await mock(page);
    await page.goto(`${base}/globalwatch/?tab=sat&sat=fire`);
    await page.waitForSelector('[data-fire-slider]', { timeout: 30000 });
    const t1 = await page.textContent('[data-fire-time]');
    assert.ok(/표시 [\d,]+개/.test(t1), t1);
    assert.ok(await page.locator('[data-cluster]').count() >= 3);
    const c0 = await page.textContent('[data-cluster="0"]');
    assert.ok(c0.includes('7일 지속') && c0.includes('확산 추정'), c0);
    // 처음으로 → 재생 → 시각이 앞으로
    await page.click('button[aria-label="처음부터 재생"]');
    await page.waitForTimeout(300);
    const a = await page.textContent('[data-fire-time]');
    await page.waitForTimeout(1500);
    const b = await page.textContent('[data-fire-time]');
    assert.notEqual(a, b);
    await page.click('[data-fire-play]');   // 멈춤
    // 신뢰도 낮음 포함 → 점 수 증가
    const before = Number((await page.textContent('[data-fire-time]')).match(/표시 ([\d,]+)/)[1].replace(/,/g, ''));
    await page.uncheck('text=신뢰도 낮음 제외');
    const sl = page.locator('[data-fire-slider]');
    await sl.evaluate((el) => { el.value = el.max; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(300);
    const after = Number((await page.textContent('[data-fire-time]')).match(/표시 ([\d,]+)/)[1].replace(/,/g, ''));
    assert.ok(after > before, `${before} → ${after}`);
    const p = await page.textContent('[data-panel="fire"]');
    assert.ok(p.includes('Wildfire Gangwon') && p.includes('계획 소각(RX)'));
    await page.click('[data-cluster="0"]');
    await page.waitForFunction(() => window.__satMap && window.__satMap.fallback && window.__satMap.map.getStyle(), null, { timeout: 20000 });
    await page.waitForTimeout(2500);
    assert.ok(await rendered(page, /^sat-fires$/) >= 20, 'fire points not rendered');
    if (shots) await page.screenshot({ path: path.join(shots, 'sat-fire.png') });
    await page.close();
  });

  await check('③ 우주기상: 현재 상태·등급·Kp·X선·경보', async () => {
    page = await newPage();
    const seen = await mock(page);
    await page.goto(`${base}/globalwatch/?tab=sat&sat=space`);
    await page.waitForSelector('[data-sw-level]', { timeout: 30000 });
    const t = await page.textContent('section[aria-label="우주기상"]');
    assert.ok(t.includes('평온 (G0 · R0 · S0)'), t.slice(0, 300));
    assert.ok(t.includes('실시간 (원 기관 직접)'));
    assert.ok(t.includes('X선 B5.2') && t.includes('최고 M2.3'));
    assert.ok(t.includes('3일 예보 최대 G3'));
    assert.ok(t.includes('Type II Radio Emission'));
    assert.equal(await page.locator('[data-scale]').count(), 3);
    assert.ok(seen.swpc >= 5);
    assert.equal(await page.isVisible('[data-sat-map]'), false);
    if (shots) await page.screenshot({ path: path.join(shots, 'sat-space.png'), fullPage: false });
    await page.close();
  });

  await check('서버 경유가 안 되면 스냅샷으로 (정적판 동작)', async () => {
    page = await newPage();
    const seen = await mock(page, { serverDown: true });
    await page.goto(`${base}/globalwatch/?tab=sat&sat=damage`);
    await page.waitForSelector('[data-act="EMSR936"]', { timeout: 30000 });
    assert.ok(seen.snapshot >= 1);
    assert.ok((await page.textContent('[data-panel="damage"]')).includes('빌드 때 저장한 스냅샷'));
    await page.click('[data-sat-tab="fire"]');
    await page.waitForSelector('[data-fire-slider]', { timeout: 30000 });
    await page.close();
  });

  await check('자료가 전혀 없을 때 정직한 안내', async () => {
    page = await newPage();
    await page.route(/tiles\.openfreemap\.org/, (r) => r.abort());
    await page.route('**/api/sat/**', (r) => r.abort());
    await page.route('**/data/sat/**', (r) => r.fulfill({ status: 404, body: 'nf' }));
    await page.route(/swpc|eonet/, (r) => r.abort());
    await page.goto(`${base}/globalwatch/?tab=sat&sat=damage`);
    await page.waitForSelector('[data-panel="damage"] [role="alert"]', { timeout: 30000 });
    assert.ok((await page.textContent('[data-panel="damage"] [role="alert"]')).includes('스냅샷이 아직 없습니다'));
    await page.click('[data-sat-tab="space"]');
    await page.waitForSelector('section[aria-label="우주기상"] [role="alert"]', { timeout: 30000 });
    await page.close();
  });

  await check('휴대폰 화면 · 라이트 모드', async () => {
    page = await newPage({ width: 390, height: 844 });
    await mock(page);
    await page.goto(`${base}/globalwatch/?tab=sat&sat=fire`);
    await page.waitForSelector('[data-cluster="0"]', { timeout: 30000 });
    const box = await page.locator('[data-sat-map]').boundingBox();
    assert.ok(box && box.width > 300 && box.height > 200, JSON.stringify(box));
    if (shots) await page.screenshot({ path: path.join(shots, 'sat-mobile.png') });
    await page.click('[data-theme-toggle]');
    await page.click('[data-sat-tab="space"]');
    await page.waitForSelector('[data-sw-level]');
    if (shots) await page.screenshot({ path: path.join(shots, 'sat-space-light-mobile.png'), fullPage: false });
    await page.close();
  });

  await browser.close();
  const own = errors.filter((e) => !/openfreemap|Failed to fetch|AbortError|NetworkError/i.test(e));
  if (own.length) results.push(['FAIL', '페이지 스크립트 오류 없음', own.slice(0, 3).join(' | ')]); else results.push(['PASS', '페이지 스크립트 오류 없음']);
  const fail = results.filter((r) => r[0] === 'FAIL');
  for (const r of results) console.log(r.join(' — '));
  console.log(`e2e:sat ${results.length - fail.length}/${results.length} passed`);
  process.exit(fail.length ? 1 : 0);
})();
