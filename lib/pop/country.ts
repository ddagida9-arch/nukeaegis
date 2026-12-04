// Which country a point lies in (Natural Earth 1:110m borders, so coarse near borders) and that country's total
// population (World Bank SP.POP.TOTL, latest year — public/geo/country-pop.json).
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';

export type CountryPop = { iso3: string; nameKo: string; nameEn: string; pop: number | null; year: number | null; source: string; url: string };
type Poly = { id: string; bbox: [number, number, number, number]; rings: number[][][] };

let cache: Promise<{ polys: Poly[]; gaz: Map<string, string[]>; pop: Record<string, [number, number]>; source: string; url: string }> | null = null;

function inRing(x: number, y: number, r: number[][]) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

async function load() {
  const [topo, gaz, pop] = await Promise.all([
    fetch('/geo/countries-110m.json').then((r) => r.json() as Promise<Topology>),
    fetch('/geo/gazetteer.json').then((r) => r.json() as Promise<{ countries: (string | number)[][] }>),
    fetch('/geo/country-pop.json').then((r) => r.json() as Promise<{ source: string; url: string; countries: Record<string, [number, number]> }>),
  ]);
  const fc = feature(topo, topo.objects.countries as GeometryCollection) as unknown as { features: { id: string; geometry: { type: string; coordinates: number[][][] | number[][][][] } | null }[] };
  const polys: Poly[] = [];
  for (const f of fc.features) {
    if (!f.geometry) continue;
    const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates as number[][][]] : (f.geometry.coordinates as number[][][][]);
    for (const rings of parts) {
      let w = 180, s = 90, e = -180, n = -90;
      for (const [x, y] of rings[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
      polys.push({ id: String(f.id).padStart(3, '0'), bbox: [w, s, e, n], rings });
    }
  }
  // gazetteer rows: [iso2, iso3, numeric, name_en, name_ko, ...]
  const g = new Map(gaz.countries.map((c) => [String(c[2]).padStart(3, '0'), c.map(String)]));
  return { polys, gaz: g, pop: pop.countries, source: pop.source, url: pop.url };
}

export async function countryAt(lat: number, lng: number): Promise<CountryPop | null> {
  cache ??= load();
  const d = await cache;
  for (const p of d.polys) {
    const [w, s, e, n] = p.bbox;
    if (lng < w || lng > e || lat < s || lat > n) continue;
    if (!inRing(lng, lat, p.rings[0])) continue;
    if (p.rings.slice(1).some((h) => inRing(lng, lat, h))) continue;
    const row = d.gaz.get(p.id);
    if (!row) return null;
    const v = d.pop[row[1]];
    return { iso3: row[1], nameEn: row[3], nameKo: row[4] || row[3], pop: v ? v[1] : null, year: v ? v[0] : null, source: d.source, url: d.url };
  }
  return null;
}
