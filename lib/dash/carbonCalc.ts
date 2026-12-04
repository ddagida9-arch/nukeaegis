// Carbon dashboard calculations on public/data/carbon.json (OWID: Global Carbon Budget 2025 + Jones et al. 2025).
// Pure functions — tested in scripts/test-dash.cjs.
export type CarbonData = {
  built: string; years: [number, number]; fields: string[]; units: Record<string, string>;
  sources: { name: string; url: string; licence?: string; covers?: string }[];
  entities: Record<string, { name: string; iso3: string | null; agg: boolean; data: ((number | null)[] | null)[] }>;
};
export const REGIONS = ['Asia', 'North America', 'Europe', 'South America', 'Africa', 'Oceania'] as const;
export const REGION_KO: Record<string, string> = { World: '세계', Asia: '아시아', 'North America': '북아메리카', Europe: '유럽', 'South America': '남아메리카', Africa: '아프리카', Oceania: '오세아니아' };
export const FUELS = ['coal_co2', 'oil_co2', 'gas_co2', 'cement_co2', 'flaring_co2', 'other_industry_co2'] as const;
export const FUEL_KO: Record<string, string> = { coal_co2: '석탄', oil_co2: '석유', gas_co2: '가스', cement_co2: '시멘트', flaring_co2: '가스 플레어링', other_industry_co2: '기타 산업 공정' };

export function val(d: CarbonData, key: string, field: string, year: number): number | null {
  const e = d.entities[key];
  const fi = d.fields.indexOf(field);
  const row = e?.data[year - d.years[0]];
  return row && fi >= 0 ? row[fi] ?? null : null;
}
export function series(d: CarbonData, key: string, field: string, from = d.years[0], to = d.years[1]): [number, number | null][] {
  const out: [number, number | null][] = [];
  for (let y = from; y <= to; y++) out.push([y, val(d, key, field, y)]);
  return out;
}
/** Latest year where the field has a value for World (data may end earlier for CH4/N2O than for CO2). */
export function latestYear(d: CarbonData, field: string, key = 'World'): number {
  for (let y = d.years[1]; y >= d.years[0]; y--) if (val(d, key, field, y) != null) return y;
  return d.years[0];
}
export function change(d: CarbonData, key: string, field: string, year: number): number | null {
  const a = val(d, key, field, year), b = val(d, key, field, year - 1);
  return a != null && b != null && b !== 0 ? ((a - b) / b) * 100 : null;
}
/** Countries only (no aggregates), sorted by the field, with share of the World value. */
export function ranking(d: CarbonData, field: string, year: number, n = 10) {
  const w = val(d, 'World', field, year);
  return Object.entries(d.entities)
    .filter(([, e]) => !e.agg)
    .map(([k, e]) => ({ key: k, name: e.name, iso3: e.iso3, value: val(d, k, field, year) }))
    .filter((r): r is { key: string; name: string; iso3: string | null; value: number } => r.value != null)
    .sort((a, b) => b.value - a.value)
    .slice(0, n)
    .map((r, i) => ({ ...r, rank: i + 1, share: w ? (r.value / w) * 100 : null }));
}
export function regions(d: CarbonData, field: string, year: number) {
  const w = val(d, 'World', field, year);
  return REGIONS.map((k) => ({ key: k, ko: REGION_KO[k], value: val(d, k, field, year), share: w ? ((val(d, k, field, year) ?? 0) / w) * 100 : null }))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
}
export function fuels(d: CarbonData, key: string, year: number) {
  return FUELS.map((f) => ({ key: f, ko: FUEL_KO[f], value: val(d, key, f, year) }));
}

/**
 * Reduction scenario: baseline = the entity's fossil CO2 by fuel in the base year. Each fuel is cut by its own
 * percentage, reached linearly by the target year. "Baseline held" = emissions stay at the base-year level (an
 * assumption for comparison, not a forecast).
 */
export function reductionScenario(base: Record<string, number | null>, cutPct: Record<string, number>, baseYear: number, targetYear: number) {
  const years: number[] = [], held: number[] = [], path: number[] = [];
  const b = Object.values(base).reduce<number>((a, v) => a + (v ?? 0), 0);
  const after = Object.entries(base).reduce((a, [k, v]) => a + (v ?? 0) * (1 - Math.min(100, Math.max(0, cutPct[k] ?? 0)) / 100), 0);
  const span = Math.max(1, targetYear - baseYear);
  let avoided = 0;
  for (let y = baseYear; y <= targetYear; y++) {
    const f = (y - baseYear) / span, e = b + (after - b) * f;
    years.push(y); held.push(b); path.push(e); avoided += b - e;
  }
  return { baseline: b, after, reductionPct: b ? ((b - after) / b) * 100 : 0, years, held, path, cumulativeAvoided: avoided };
}
