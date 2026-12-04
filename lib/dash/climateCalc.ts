// Climate indicators computed from daily series (Open-Meteo ERA5 / CMIP6 HighResMIP). Pure functions — tested in
// scripts/test-dash.cjs. Thresholds follow Korea Meteorological Administration practice where one exists:
//   폭염일  daily max ≥ 33 °C (폭염주의보 기준 온도) · 열대야 daily min ≥ 25 °C · 한파일 daily min ≤ −12 °C (한파주의보 기준 온도)
//   호우일  daily precipitation ≥ 80 mm (KMA "매우 강한 비" daily scale) · 무강수 연속일 = longest run of days < 1 mm
export type Daily = { time: string[]; tmax?: (number | null)[]; tmin?: (number | null)[]; prec?: (number | null)[]; tmean?: (number | null)[] };
export type Indicators = {
  years: number; tmean: number | null; heat: number | null; tropical: number | null; cold: number | null;
  precip: number | null; heavy: number | null; dryRun: number | null; heatByMonth: number[] | null;
};
export const THRESH = { heat: 33, tropical: 25, cold: -12, heavy: 80, dry: 1 } as const;

const ok = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** Average per year over the complete calendar years contained in the series. */
export function indicators(d: Daily): Indicators {
  const byYear = new Map<number, number[]>();
  d.time.forEach((t, i) => { const y = +t.slice(0, 4); (byYear.get(y) ?? byYear.set(y, []).get(y)!).push(i); });
  const years = [...byYear.entries()].filter(([, ix]) => ix.length >= 365).map(([y]) => y);
  const n = years.length;
  if (!n) return { years: 0, tmean: null, heat: null, tropical: null, cold: null, precip: null, heavy: null, dryRun: null, heatByMonth: null };
  const count = (a: (number | null)[] | undefined, f: (v: number) => boolean) => {
    if (!a) return null;
    let c = 0;
    for (const y of years) for (const i of byYear.get(y)!) if (ok(a[i]) && f(a[i] as number)) c++;
    return c / n;
  };
  let tsum = 0, tn = 0;
  for (const y of years) for (const i of byYear.get(y)!) {
    const v = d.tmean?.[i] ?? (ok(d.tmax?.[i]) && ok(d.tmin?.[i]) ? ((d.tmax![i] as number) + (d.tmin![i] as number)) / 2 : null);
    if (ok(v)) { tsum += v; tn++; }
  }
  let psum: number | null = null, dry: number | null = null;
  if (d.prec) {
    psum = 0; dry = 0;
    for (const y of years) {
      let run = 0, best = 0;
      for (const i of byYear.get(y)!) {
        const v = d.prec[i];
        if (ok(v)) psum += v;
        if (ok(v) && v < THRESH.dry) { run++; best = Math.max(best, run); } else run = 0;
      }
      dry += best;
    }
    psum /= n; dry /= n;
  }
  let heatByMonth: number[] | null = null;
  if (d.tmax) {
    heatByMonth = new Array(12).fill(0);
    for (const y of years) for (const i of byYear.get(y)!) if (ok(d.tmax[i]) && (d.tmax[i] as number) >= THRESH.heat) heatByMonth[+d.time[i].slice(5, 7) - 1]++;
    heatByMonth = heatByMonth.map((c) => c / n);
  }
  return {
    years: n, tmean: tn ? tsum / tn : null, heat: count(d.tmax, (v) => v >= THRESH.heat), tropical: count(d.tmin, (v) => v >= THRESH.tropical),
    cold: count(d.tmin, (v) => v <= THRESH.cold), precip: psum, heavy: count(d.prec, (v) => v >= THRESH.heavy), dryRun: dry, heatByMonth,
  };
}

export type Ens = { mean: number; min: number; max: number; n: number } | null;
/** Multi-model mean and spread (min–max) of one indicator. */
export function ensemble(xs: (number | null | undefined)[]): Ens {
  const v = xs.filter(ok);
  if (!v.length) return null;
  return { mean: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v), n: v.length };
}
/** Per-model change future − base, then ensemble of the changes (keeps each model's own bias out). */
export function ensembleDelta(base: (number | null)[], fut: (number | null)[], relative = false): Ens {
  const d = base.map((b, i) => (ok(b) && ok(fut[i]) ? (relative ? (b === 0 ? null : ((fut[i] as number) - b) / b * 100) : (fut[i] as number) - b) : null));
  return ensemble(d);
}

/** Year window used for a local projection: 10 years centred on the chosen year, clipped to the API's 1950–2049 range. */
export function futureWindow(year: number): { start: number; end: number } | null {
  if (year > 2049) return null;
  const end = Math.min(2049, Math.max(year + 4, 2024));
  return { start: end - 9, end };
}

export type Ar6 = { gsat: { ssp: Record<string, Record<string, number | number[]>> }; gmsl_2100: { ssp: Record<string, number[]> } };
/** IPCC AR6 SPM period for a chosen year — only periods whose numbers are included in climate.json. */
export function ar6Period(year: number): '2041-2060' | '2081-2100' | null {
  if (year >= 2041 && year <= 2060) return '2041-2060';
  if (year >= 2081 && year <= 2100) return '2081-2100';
  return null;
}
export function ar6Warming(a: Ar6, ssp: string, year: number): { period: string; best: number; lo: number | null; hi: number | null } | null {
  const p = ar6Period(year);
  if (!p) return null;
  const v = a.gsat.ssp[ssp]?.[p];
  if (v == null) return null;
  return Array.isArray(v) ? { period: p, best: v[0], lo: v[1], hi: v[2] } : { period: p, best: v, lo: null, hi: null };
}
