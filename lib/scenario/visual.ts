// Visual-effect timeline for the nuclear-disaster EDUCATION scenario.
// Pure functions (unit-tested in Node). EVERYTHING here is a presentation curve: sizes, heights and
// speeds are fixed illustrative constants scaled by an abstract "visual class" (S/M/L). They are not
// derived from any yield, are not damage radii and must never be labelled as such in the UI.
import type { CameraMode, Cue, Lighting, Phase, VisualClass } from './types';

export const VISUAL_SCALE: Record<VisualClass, number> = { S: 0.6, M: 1, L: 1.6 };

/** Illustrative base dimensions (metres) for visual class M. */
export const BASE = {
  fireballR: 380,
  airAglM: 600, // where the air-burst flash is drawn above the ground (visual placement only)
  capTopM: 9000,
  capR: 3200,
  stemR: 420,
  ringSpeed: 340, // on-screen ring speed (m/s of scene time)
  ringMaxR: 6500,
  dustR: 1500,
  driftMps: 9,
} as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (t: number, tau: number) => 1 - Math.exp(-Math.max(0, t) / tau);

/** Screen flash overlay 0..1 (t = seconds after detonation). */
export function flash(t: number): number {
  if (t < 0) return 0;
  if (t < 0.15) return t / 0.15;
  return Math.exp(-(t - 0.15) / 0.6);
}

export function fireball(t: number, cls: VisualClass, burst: 'air' | 'surface') {
  const s = VISUAL_SCALE[cls];
  if (t < 0) return { show: false, radius: 0, centerAgl: 0, glow: 0 };
  const radius = BASE.fireballR * s * (0.15 + 0.85 * ease(t, 0.5));
  const h0 = burst === 'air' ? BASE.airAglM * s : radius * 0.35;
  const glow = Math.exp(-t / 5);
  return { show: glow > 0.02, radius: radius * (1 + 0.4 * ease(t - 3, 8)), centerAgl: h0 + cloud(t, cls, burst).rise * 0.6, glow };
}

/** Mushroom-cloud shape at time t (metres, local ENU at the ground point). */
export function cloud(t: number, cls: VisualClass, burst: 'air' | 'surface') {
  const s = VISUAL_SCALE[cls];
  if (t <= 0) return { show: false, rise: 0, capCenter: 0, capR: 0, capThick: 0, stemTop: 0, stemR: 0, stemOpacity: 0, opacity: 0, glow: 0, drift: 0 };
  const top = BASE.capTopM * s * ease(t, 80);
  const capR = BASE.capR * s * (0.12 + 0.88 * ease(t, 110));
  const capThick = Math.max(150, capR * 0.42);
  const capCenter = Math.max(BASE.airAglM * s * (burst === 'air' ? 1 : 0.3), top - capThick * 0.5);
  const stemStart = burst === 'surface' ? 1.5 : 6;
  const stemOpacity = clamp01((t - stemStart) / 10) * (burst === 'surface' ? 1 : 0.7);
  // after ~30 min the cloud thins out and keeps drifting downwind; it never fully vanishes on screen so the
  // fallout lesson still has a visible "where it went" cue
  const opacity = t < 1800 ? clamp01(t / 0.8) : Math.max(0.12, Math.exp(-(t - 1800) / 9000));
  const drift = BASE.driftMps * Math.max(0, t - 90);
  return {
    show: true, rise: top, capCenter, capR, capThick, stemTop: capCenter - capThick * 0.3,
    stemR: BASE.stemR * s * (burst === 'surface' ? 1.25 : 0.8) * (0.6 + 0.4 * ease(t, 40)),
    stemOpacity, opacity, glow: Math.exp(-t / 14), drift,
  };
}

/** Educational shock-wave ring (illustration of "the blast arrives after the flash"). */
export function shockRing(t: number, cls: VisualClass) {
  const s = VISUAL_SCALE[cls];
  const max = BASE.ringMaxR * s;
  const r = BASE.ringSpeed * Math.max(0, t);
  if (t <= 0 || r > max) return { show: false, radius: 0, alpha: 0 };
  return { show: true, radius: Math.max(1, r), alpha: 0.55 * (1 - r / max) };
}

export function dust(t: number, cls: VisualClass) {
  const s = VISUAL_SCALE[cls];
  if (t <= 0) return { show: false, radius: 0, alpha: 0 };
  return { show: true, radius: BASE.dustR * s * (0.1 + 0.9 * ease(t, 5)), alpha: 0.6 * Math.exp(-t / 600) };
}

/* ---------------- timeline (log-scaled slider) ---------------- */
export const T_MIN = -120;
export const T_MAX = 180_000; // 50 h
const LIN = 0.08; // first 8 % of the slider: warning period (linear)
const LOGMAX = Math.log10(T_MAX + 1);

export function sliderToTime(x: number): number {
  const v = clamp01(x);
  if (v <= LIN) return T_MIN + (v / LIN) * -T_MIN;
  return Math.pow(10, ((v - LIN) / (1 - LIN)) * LOGMAX) - 1;
}
export function timeToSlider(t: number): number {
  if (t <= 0) return clamp01(((t - T_MIN) / -T_MIN) * LIN);
  return clamp01(LIN + (Math.log10(Math.min(T_MAX, t) + 1) / LOGMAX) * (1 - LIN));
}

/** Automatic playback rate: real time around the flash, accelerating for the hours-long sheltering lesson. */
export function autoRate(t: number): number {
  if (t < -5) return 6;
  if (t < 40) return 1;
  if (t < 180) return 4;
  if (t < 900) return 30;
  if (t < 3600) return 240;
  if (t < 86_400) return 3600;
  return 7200;
}

export function fmtT(t: number): string {
  const sign = t < 0 ? 'T−' : 'T+';
  const a = Math.abs(t);
  if (a < 60) return `${sign}${Math.floor(a)}초`;
  if (a < 3600) return `${sign}${Math.floor(a / 60)}분 ${String(Math.floor(a % 60)).padStart(2, '0')}초`;
  const h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60);
  return `${sign}${h}시간 ${String(m).padStart(2, '0')}분`;
}

/** Compact tick label: −2분, 0, 8초, 1분, 10분, 1시간, 49시간 */
export function fmtTick(t: number): string {
  const a = Math.abs(t), sign = t < 0 ? '−' : '';
  if (a === 0) return '0';
  if (a < 60) return `${sign}${Math.round(a)}초`;
  if (a < 3600) return `${sign}${Math.round(a / 60)}분`;
  return `${sign}${Math.round(a / 3600)}시간`;
}

export function activeCue(t: number, cues: Cue[]): Cue | null {
  if (!cues.length) return null;
  const sorted = [...cues].sort((a, b) => a.t_s - b.t_s);
  let cur: Cue | null = null;
  for (const c of sorted) if (c.t_s <= t) cur = c;
  return cur ?? sorted[0];
}
export const phaseAt = (t: number, cues: Cue[]): Phase => activeCue(t, cues)?.phase ?? 'warning';

/** Sun time for the lighting: local SOLAR time at the location (visual approximation). */
export function sunDate(date: string | null | undefined, localTime: string, lon: number, lighting: Lighting, today = new Date()): Date {
  const [y, mo, d] = (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today.toISOString().slice(0, 10)).split('-').map(Number);
  const hm = lighting === 'day' ? '12:00' : lighting === 'night' ? '23:00' : localTime;
  const [hh, mm] = hm.split(':').map(Number);
  return new Date(Date.UTC(y, mo - 1, d, hh, mm) - (lon / 15) * 3_600_000);
}

/** Camera framing per mode (visual). Ground mode: eye height 1.7 m, looking at the cloud from a fixed distance. */
export type CamOrbit = { range: number; pitch: number; heading: number };
export type CamGround = { distance: number; eye: number; pitch: number; bearingFrom: number };
export function cameraFor(mode: CameraMode, cls: VisualClass): CamOrbit | CamGround {
  const s = VISUAL_SCALE[cls];
  if (mode === 'map') return { range: 34_000 * s, pitch: -89.9, heading: 0 };
  if (mode === 'orbit') return { range: 30_000 * s, pitch: -16, heading: 25 };
  return { distance: 16_000 * s, eye: 1.7, pitch: 13, bearingFrom: 200 };
}

/* ---------------- virtual city (procedural, deterministic) ---------------- */
export type Block = { x: number; y: number; w: number; d: number; h: number; shade: number };
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
/** Blocks in metres east/north of the centre. Taller near the centre; streets every `pitch` metres. */
export function virtualCity(seed = 7, radius = 2600, pitch = 110): Block[] {
  const r = rng(seed);
  const out: Block[] = [];
  for (let x = -radius; x <= radius; x += pitch)
    for (let y = -radius; y <= radius; y += pitch) {
      const dist = Math.hypot(x, y);
      if (dist > radius || r() < 0.18) continue;
      if (Math.abs(x) < pitch * 0.6 || Math.abs(y) < pitch * 0.6) continue; // two main avenues
      const core = Math.max(0, 1 - dist / radius);
      const h = 8 + Math.pow(r(), 1.6) * (20 + 150 * core * core);
      out.push({ x: x + (r() - 0.5) * 18, y: y + (r() - 0.5) * 18, w: 34 + r() * 46, d: 30 + r() * 46, h: Math.round(h), shade: 0.55 + r() * 0.35 });
    }
  return out;
}
