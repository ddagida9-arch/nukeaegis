// Builds reference geography for the monitoring platform from open datasets:
//   countries: world-countries (mledoze, ODbL 1.0)          → backend/seed/countries.json
//   cities:    GeoNames via all-the-cities (CC BY 4.0)       → backend/seed/cities.json, public/geo/gazetteer.json
//   borders:   Natural Earth 1:110m via world-atlas (ISC / public domain) → public/geo/countries-110m.json
// Korean names come from the project's own bilingual gazetteer (components/earth/places.ts, lib/sim/model.ts).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const countries = require('world-countries/countries.json');
const cities = require('all-the-cities');

// Korean names from local bilingual lists
const koByEn = [];
const placesTxt = fs.readFileSync(path.join(root, 'components/earth/places.ts'), 'utf8');
for (const m of placesTxt.matchAll(/\['([^']+)', '([^']+)', '[^']*', (-?[\d.]+), (-?[\d.]+)\]/g)) koByEn.push({ ko: m[1], en: m[2], lat: +m[3], lon: +m[4] });
const modelTxt = fs.readFileSync(path.join(root, 'lib/sim/model.ts'), 'utf8');
for (const m of modelTxt.matchAll(/\['[a-z-]+', '([^']+)', '([^']+)', (-?[\d.]+), (-?[\d.]+)/g)) koByEn.push({ ko: m[1], en: m[2], lat: +m[3], lon: +m[4] });
const near = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) < 0.35;
const koName = (name, lat, lon) => koByEn.find((k) => k.en.toLowerCase() === name.toLowerCase() && near(k, { lat, lon }))?.ko ?? null;

const KO_OVERRIDE = { KR: '대한민국', KP: '북한' }; // South Korean standard usage
const C = countries
  .filter((c) => c.cca2 && c.cca3)
  .map((c) => ({
    iso2: c.cca2, iso3: c.cca3, ccn3: c.ccn3 || null, name_en: c.name.common, name_ko: KO_OVERRIDE[c.cca2] ?? c.translations?.kor?.common ?? null,
    official_en: c.name.official, capital: (c.capital || [])[0] ?? null, region: c.region || null, subregion: c.subregion || null,
    area_km2: c.area ?? null, lat: c.latlng?.[0] ?? null, lon: c.latlng?.[1] ?? null,
  }));

const pick = cities.filter((x) => x.featureCode === 'PPLC' || x.population >= 300000 || (x.country === 'KR' && x.population >= 100000) || (x.country === 'KP' && x.population >= 150000));
const T = pick.map((x) => {
  const [lon, lat] = x.loc.coordinates;
  return { geonames_id: x.cityId, name: x.name, name_ko: koName(x.name, lat, lon), country_iso2: x.country, feature_code: x.featureCode, is_capital: x.featureCode === 'PPLC', population: x.population, lat, lon };
});
T.sort((a, b) => b.population - a.population);

fs.mkdirSync(path.join(root, 'backend/seed'), { recursive: true });
fs.mkdirSync(path.join(root, 'public/geo'), { recursive: true });
fs.writeFileSync(path.join(root, 'backend/seed/countries.json'), JSON.stringify(C));
fs.writeFileSync(path.join(root, 'backend/seed/cities.json'), JSON.stringify(T));
// compact client gazetteer: [type, nameEn, nameKo, iso2, lat, lon, pop|area, capital?]
const G = {
  attribution: 'Countries: world-countries (ODbL 1.0, mledoze). Cities: GeoNames (CC BY 4.0). Borders: Natural Earth (public domain) via world-atlas.',
  countries: C.filter((c) => c.lat != null).map((c) => [c.iso2, c.iso3, c.ccn3, c.name_en, c.name_ko, c.capital, c.region, c.subregion, c.area_km2, +c.lat.toFixed(3), +c.lon.toFixed(3)]),
  cities: T.map((t) => [t.name, t.name_ko, t.country_iso2, +t.lat.toFixed(4), +t.lon.toFixed(4), t.population, t.is_capital ? 1 : 0]),
};
fs.writeFileSync(path.join(root, 'public/geo/gazetteer.json'), JSON.stringify(G));
fs.copyFileSync(require.resolve('world-atlas/countries-110m.json'), path.join(root, 'public/geo/countries-110m.json'));
console.log(`countries ${C.length} (ko ${C.filter((c) => c.name_ko).length}) · cities ${T.length} (capitals ${T.filter((t) => t.is_capital).length}, ko ${T.filter((t) => t.name_ko).length})`);
for (const n of ['Seoul', 'Pyongyang', 'Tokyo', 'Beijing', 'Washington']) {
  const f = T.find((t) => t.name === n || t.name.startsWith(n));
  console.log(n, '→', f ? `${f.name} ${f.country_iso2} ${f.lat},${f.lon} ko=${f.name_ko}` : 'MISSING');
}
