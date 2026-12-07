// 위도·경도가 있는 CSV(또는 GeoJSON)를 /globe 레이어용 GeoJSON으로 바꿉니다.
//   npm run data:geojson -- <파일.csv|.geojson> [--kind radiation|shelter|nuclear|custom] [--out public/data/geo/radiation-stations.geojson]
//                            [--name "레이어 이름"] [--source "출처 기관·자료명"] [--license "이용 조건"]
// 예) 환경방사선 측정소 목록 CSV(측정소명, 주소, 위도, 경도 …) → public/data/geo/radiation-stations.geojson
// 행을 지어내지 않습니다: 위도·경도가 없거나 범위를 벗어난 행은 빼고 그 수를 알려 줍니다. EUC-KR CSV도 읽습니다.
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../.build-data/globe/lib/globe/layers.js');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const file = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'));
if (!file) { console.error('사용법: npm run data:geojson -- <파일.csv|.geojson> [--kind radiation] [--out public/data/geo/radiation-stations.geojson] [--name …] [--source …] [--license …]'); process.exit(2); }
const kind = opt('kind', 'radiation');
const defaults = { radiation: 'radiation-stations', shelter: 'shelters-extra', nuclear: 'nuclear-extra', custom: 'custom' };
const out = path.resolve(opt('out', `public/data/geo/${defaults[kind] || 'custom'}.geojson`));

const buf = fs.readFileSync(file);
let text = new TextDecoder('utf-8').decode(buf);
if (text.includes('�')) text = new TextDecoder('euc-kr').decode(buf);
const isCsv = /\.(csv|tsv|txt)$/i.test(file);
let c;
try { c = isCsv ? L.csvToGeoJSON(text) : L.sanitizeGeoJSON(JSON.parse(text)); }
catch (e) { console.error(`[data:geojson] ${e.message}`); process.exit(1); }
const total = isCsv ? text.split(/\r?\n/).filter((l) => l.trim()).length - 1 : c.fc.features.length + c.dropped;
const doc = {
  type: 'FeatureCollection', name: opt('name', path.basename(file).replace(/\.[^.]+$/, '')),
  x_source: opt('source', '출처를 --source 로 적어 주세요'), x_license: opt('license', '이용 조건을 --license 로 적어 주세요'),
  x_built: new Date().toISOString().slice(0, 10), x_kind: kind,
  features: c.fc.features,
};
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(doc));
console.log(`[data:geojson] ${out}\n  입력 ${total}행 → 도형 ${c.fc.features.length}개 (점 ${c.points}, 선 ${c.lines}, 면 ${c.polygons}), 뺀 행 ${total - c.fc.features.length}${c.truncated ? ' · 50,000개에서 자름' : ''}`);
if (!opt('source')) console.warn('  ⚠ --source 가 없습니다. 화면에 출처를 보여 주려면 넣어 주세요.');
