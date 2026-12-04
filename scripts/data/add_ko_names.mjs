// Adds Korean country names to public/data/carbon.json (run after build_carbon.py):
//   node scripts/data/add_ko_names.mjs [public/data/carbon.json]
// name → Korean (world-countries translations, ODbL), name_en keeps the Our World in Data English name.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const countries = require('world-countries');
const file = process.argv[2] || 'public/data/carbon.json';
const ko = new Map(countries.map((c) => [c.cca3, c.translations?.kor?.common]));
const OVERRIDE = { KOR: '대한민국', PRK: '북한', OWID_KOS: '코소보' };
const d = JSON.parse(readFileSync(file, 'utf8'));
let n = 0, miss = [];
for (const [k, e] of Object.entries(d.entities)) {
  if (e.agg) continue;
  const en = e.name_en || e.name;
  const name = OVERRIDE[e.iso3 || k] || (e.iso3 && ko.get(e.iso3));
  if (name) { e.name_en = en; e.name = name; n++; } else miss.push(en);
}
writeFileSync(file, JSON.stringify(d));
console.log(`${n} names in Korean; kept English: ${miss.join(', ') || '—'}`);
