// 전국 민방위 대피시설 정적 JSON 만들기 (NUKE AEGIS 2.0 §10, §14-D).
//   1) 공공데이터포털(data.go.kr) 등에서 행정안전부 민방위 대피시설 CSV를 직접 내려받습니다 (위도·경도 WGS84 열 포함).
//   2) npm run data:shelters -- <파일.csv> --published 2026-10-31 --license "공공누리 제1유형" --url <데이터 페이지 주소>
//   → public/data/shelters/index.json + 시·도별 <코드>.json  (Cloudflare Pages에 함께 배포됩니다)
// Never invents rows: lines without a valid name and WGS84 coordinates inside Korea are skipped and counted.
// The licence is written exactly as given; without --license the index says the licence must be checked.
const fs = require('node:fs');
const path = require('node:path');
const { rowsFromCsv, decodeKorean } = require('../../.build-data/lib/guide/shelters.js');
const { SIDO } = require('../../.build-data/lib/guide/regions.js');
const { distanceM } = require('../../.build-data/lib/guide/geo.js');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
if (!file) { console.error('사용법: npm run data:shelters -- <민방위대피시설.csv> [--published YYYY-MM-DD] [--license "…"] [--url …] [--org …] [--title …] [--out public/data/shelters]'); process.exit(2); }

const ALIAS = { '강원도': '51', '전라북도': '52', '제주도': '50' };
const byName = (addr) => {
  const a = addr.replace(/\s+/g, '');
  for (const [k, c] of Object.entries(ALIAS)) if (a.startsWith(k)) return c;
  const r = SIDO.find((x) => a.startsWith(x.name) || a.startsWith(x.short));
  return r ? r.code : null;
};
const nearestSido = (lat, lon) => SIDO.map((r) => ({ c: r.code, d: distanceM({ lat, lon }, r) })).sort((a, b) => a.d - b.d)[0].c;

const raw = fs.readFileSync(file);
const text = decodeKorean(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));   // Buffer may share a pooled ArrayBuffer
const { rows, skipped, excluded, columns, crs } = rowsFromCsv(text);
if (!rows.length) { console.error('읽을 수 있는 행이 없습니다. 열 이름:', columns); process.exit(1); }
const out = path.resolve(opt('out', 'public/data/shelters'));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const groups = new Map();
let byCoord = 0;
for (const r of rows) {
  let c = byName(r[1]);
  if (!c) { c = nearestSido(r[2], r[3]); byCoord++; }
  if (!groups.has(c)) groups.set(c, []);
  groups.get(c).push(r);
}
const files = {};
for (const [c, items] of groups) {
  const name = `${c}.json`;
  fs.writeFileSync(path.join(out, name), JSON.stringify({ sido: c, count: items.length, items }));
  files[c] = name;
}
const index = {
  version: 1,
  source: {
    org: opt('org', '행정안전부'), title: opt('title', '민방위 대피시설 (공공데이터)'), url: opt('url', 'https://www.data.go.kr/'),
    license: opt('license', '원본 데이터의 이용허락 조건 확인 필요'), published_at: opt('published', null), fetched_at: new Date().toISOString().slice(0, 10),
    note: '일반 민방위 대피시설 목록입니다. 핵폭발·방사선 방호성능 검증 자료가 아닙니다. 실시간 수용 현황은 포함하지 않습니다.',
  },
  count: rows.length, files, columns, skipped, excluded, crs,
};
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 1));
console.log(`[shelters] ${rows.length} rows → ${groups.size} files in ${out} (좌표계 ${crs}, 폐업·해제 제외 ${excluded}, 좌표 오류 제외 ${skipped}, 시·도 by coordinate ${byCoord})`);
