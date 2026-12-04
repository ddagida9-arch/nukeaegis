// Statistics teaching helpers for the science module (/science). Everything here works on VIRTUAL points in an
// abstract grid ("가상 단위") — no real weapon data, no map coordinates, no damage or kill probability.
// Concepts: circular error probable (CEP) as the median radial miss distance of a 2-D normal scatter, sampling
// uncertainty of an estimate, and generic series / parallel reliability.

/** Small deterministic PRNG (mulberry32) so a given seed always draws the same teaching sample. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal pair (Box–Muller). */
export function gauss2(r: () => number): [number, number] {
  const u = Math.max(r(), 1e-12), v = r();
  const m = Math.sqrt(-2 * Math.log(u));
  return [m * Math.cos(2 * Math.PI * v), m * Math.sin(2 * Math.PI * v)];
}

export type Pt = { x: number; y: number };
/** n virtual points: circular normal with spread sigma plus an optional systematic offset (bias). */
export function sample(n: number, sigma: number, seed: number, bias: Pt = { x: 0, y: 0 }): Pt[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => { const [a, b] = gauss2(r); return { x: bias.x + a * sigma, y: bias.y + b * sigma }; });
}

/** For a circular normal distribution centred on the aim point: CEP = σ·√(2·ln 2) ≈ 1.1774 σ. */
export const CEP_FACTOR = Math.sqrt(2 * Math.LN2);
export const theoreticalCep = (sigma: number) => CEP_FACTOR * sigma;

/** Probability that a point of a centred circular normal falls within k·CEP: 1 − 2^(−k²) (k=1 → 50 %). */
export const pWithin = (k: number) => 1 - Math.pow(2, -(k * k));

export function median(v: number[]): number {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Empirical CEP: median distance from the aim point (0,0). */
export const empiricalCep = (pts: Pt[]) => median(pts.map((p) => Math.hypot(p.x, p.y)));
export const fractionWithin = (pts: Pt[], r: number) => (pts.length ? pts.filter((p) => Math.hypot(p.x, p.y) <= r).length / pts.length : NaN);

/** Spread of the CEP estimate when it is measured from only n points, repeated many times (sampling uncertainty). */
export function estimateSpread(n: number, sigma: number, trials: number, seed: number): { p10: number; p50: number; p90: number } {
  const est = Array.from({ length: trials }, (_, i) => empiricalCep(sample(n, sigma, seed + i * 7919)));
  const s = est.sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { p10: q(0.1), p50: q(0.5), p90: q(0.9) };
}

/** Generic reliability: all parts needed (series) vs any one is enough (parallel / redundancy). */
export const series = (r: number[]) => r.reduce((a, b) => a * b, 1);
export const parallel = (r: number[]) => 1 - r.reduce((a, b) => a * (1 - b), 1);

/** TNT-equivalent energy units (definition: 1 t TNT = 4.184 × 10⁹ J). */
export const KT_J = 4.184e12;
export const toJoules = (kt: number) => kt * KT_J;
