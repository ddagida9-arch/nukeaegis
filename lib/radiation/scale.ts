// Colour scales for /radiation. Dose rate (observations, nSv/h) and model fields use SEPARATE scales and legends:
// a model field may be a different physical quantity (Bq/m³, Bq/m², Sv …) than the station dose rate.

/** Station dose-rate colours by fixed nSv/h bands (display bands only — not regulatory or protective-action levels). */
export const DOSE_BANDS: { max: number; color: string; label: string }[] = [
  { max: 100, color: '#22c55e', label: '< 100' },
  { max: 200, color: '#84cc16', label: '100–200' },
  { max: 500, color: '#eab308', label: '200–500' },
  { max: 1000, color: '#f97316', label: '500–1,000' },
  { max: 10000, color: '#ef4444', label: '1,000–10,000' },
  { max: Infinity, color: '#a21caf', label: '≥ 10,000' },
];
export const doseColor = (nsv: number | null | undefined) => (nsv == null ? '#64748b' : DOSE_BANDS.find((b) => nsv < b.max)!.color);

/** Log colour ramp for model fields scaled to [vmax·10^-decades, vmax]; values below the floor are transparent. */
const RAMP: [number, number, number][] = [[49, 54, 149], [69, 117, 180], [116, 173, 209], [171, 217, 233], [254, 224, 144], [253, 174, 97], [244, 109, 67], [215, 48, 39], [165, 0, 38]];
export function logColor(v: number | null | undefined, vmax: number, decades = 4): [number, number, number, number] {
  if (v == null || !Number.isFinite(v) || v <= 0 || !(vmax > 0)) return [0, 0, 0, 0];
  const floor = vmax * Math.pow(10, -decades);
  if (v < floor) return [0, 0, 0, 0];
  const x = Math.min(1, Math.log10(v / floor) / decades) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x)), t = x - i;
  const a = RAMP[i], b = RAMP[i + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 0.35 + 0.5 * (x / (RAMP.length - 1))];
}
export const logTicks = (vmax: number, decades = 4) => {
  const n = Math.max(2, Math.ceil(decades) + 1);
  return Array.from({ length: n }, (_, k) => vmax * Math.pow(10, -decades + (k * decades) / (n - 1)));
};
export const rampCss = () => `linear-gradient(90deg, ${RAMP.map((c, i) => `rgb(${c.join(',')}) ${(i / (RAMP.length - 1)) * 100}%`).join(', ')})`;

/** Relative spread (uncertainty / value) → grey overlay alpha; null when either is missing. */
export function spreadAlpha(v: number | null | undefined, s: number | null | undefined): number | null {
  if (v == null || s == null || !(v > 0) || !Number.isFinite(s)) return null;
  return Math.max(0, Math.min(0.8, (s / v) * 0.8));
}

export const fmtNum = (v: number | null | undefined, digits = 3) => (v == null ? '—' : Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-2 && v !== 0) ? v.toExponential(2) : Number(v.toPrecision(digits)).toLocaleString('ko-KR'));
