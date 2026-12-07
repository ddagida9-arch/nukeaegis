// 정적판용 위성 관측 스냅샷 — 서버 없이 올리는 사이트(Cloudflare Pages·Vercel 정적판·일반 웹호스팅)에서
// GLOBAL WATCH "위성 관측" 탭이 쓸 자료를 빌드할 때 받아 public/data/sat/ 에 저장합니다.
//   npm run data:sat                (build:static이 자동으로 먼저 실행)
//   npm run data:sat -- --strict    (하나라도 실패하면 오류로 끝냄)
// 실패한 항목은 건너뛰고(이전 파일이 있으면 그대로 둠) 화면은 "스냅샷 없음"으로 안내합니다.
const fs = require('node:fs');
const path = require('node:path');
const S = require('../../.build-data/sat/lib/sat/sources.js');
const L = require('../../.build-data/sat/lib/sat/logic.js');

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const out = path.resolve(args[args.indexOf('--out') + 1] && args.includes('--out') ? args[args.indexOf('--out') + 1] : 'public/data/sat');
const DETAILS = 25;

const write = (f, v) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), JSON.stringify(v)); return fs.statSync(path.join(out, f)).size; };
const kb = (b) => `${(b / 1024).toFixed(0)} KB`;

async function getJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'NUKE-AEGIS-satellite-watch (static snapshot)' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${new URL(url).host} HTTP ${r.status}`);
  return r.json();
}

(async () => {
  const index = { v: 1, fetchedAt: Date.now(), parts: {} };
  const fail = [];
  const step = async (name, fn) => {
    try { const info = await fn(); index.parts[name] = { ok: true, ...info }; console.log(`[data:sat] ${name}: ${JSON.stringify(info)}`); }
    catch (e) { index.parts[name] = { ok: false, error: String(e.message || e).slice(0, 200) }; fail.push(name); console.warn(`[data:sat] ${name} 실패: ${e.message || e}`); }
  };

  await step('cems', async () => {
    const list = await S.fetchCemsList(40);
    if (!list.items.length) throw new Error('발동 목록이 비어 있음');
    const size = write('cems.json', list);
    let details = 0;
    for (const a of list.items.slice(0, DETAILS)) {
      try { const d = await S.fetchCemsDetail(a.code); if (d) { write(`cems/${a.code}.json`, { v: 1, fetchedAt: Date.now(), detail: d }); details++; } }
      catch (e) { console.warn(`[data:sat] ${a.code} 상세 실패: ${e.message || e}`); }
      await new Promise((r) => setTimeout(r, 300));    // 원 서버 배려
    }
    return { items: list.items.length, details, size: kb(size) };
  });
  for (const region of Object.keys(L.FIRMS_REGIONS)) {
    await step(`firms-${region}`, async () => {
      const set = await S.fetchFirms(region);
      return { points: set.rows.length, size: kb(write(`firms-${region}.json`, set)) };
    });
  }
  // 브라우저가 직접 받지 못할 때(사내망 차단 등)를 위한 예비본
  await step('swpc', async () => {
    const raw = {};
    for (const [k, u] of Object.entries(L.SWPC)) raw[k] = await getJson(u);
    if (Array.isArray(raw.xray)) raw.xray = raw.xray.filter((r) => r && r.energy === '0.1-0.8nm');
    if (Array.isArray(raw.alerts)) raw.alerts = raw.alerts.slice(0, 20);
    return { size: kb(write('swpc.json', { v: 1, fetchedAt: Date.now(), raw })) };
  });
  await step('eonet', async () => {
    const raw = await getJson(L.EONET_URL);
    return { events: (raw.events || []).length, size: kb(write('eonet.json', { v: 1, fetchedAt: Date.now(), raw })) };
  });

  // index는 지난 성공 기록을 유지하며 덮어씀
  try {
    const prev = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
    for (const [k, v] of Object.entries(prev.parts || {})) if (!index.parts[k]?.ok && v.ok) index.parts[k] = { ...v, stale: true };
  } catch { /* 처음 */ }
  write('index.json', index);
  console.log(`[data:sat] ${out} — 성공 ${Object.keys(index.parts).length - fail.length}, 실패 ${fail.length}`);
  if (strict && fail.length) process.exit(1);
})().catch((e) => { console.error('[data:sat]', e); process.exit(strict ? 1 : 0); });
