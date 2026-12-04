// NUKE AEGIS 폭발 시각화 — explosion visualization (civil-defence education).
// Pure, framework-free logic so it can be unit-tested in Node.
//
// IMPORTANT: nothing here estimates yield, damage radius, optimum burst height or any weapon effect.
// Mass only changes the *virtual* display size of a generic model; effect size and duration are
// fixed educational presets that do not depend on mass or height.

export type ExplosionType = 'airburst' | 'surface';

export type ExplosionState = {
  explosionType: ExplosionType;
  /** metres above ground level (AGL); always 0 for a surface burst */
  airburstHeight: number;
  /** kilograms; affects only the virtual model size */
  bombMass: number;
  latitude: number;
  longitude: number;
  isPlaying: boolean;
  showBombModel: boolean;
  showHeightLine: boolean;
};

export const HEIGHT = { min: 0, max: 20_000, def: 1_000 } as const;
export const MASS = { min: 1, max: 100_000, def: 1_000 } as const;
export const DEFAULT_LOCATION = { name: { ko: '서울', en: 'Seoul' }, latitude: 37.5665, longitude: 126.978 };

export const initialState = (): ExplosionState => ({
  explosionType: 'airburst',
  airburstHeight: HEIGHT.def,
  bombMass: MASS.def,
  latitude: DEFAULT_LOCATION.latitude,
  longitude: DEFAULT_LOCATION.longitude,
  isPlaying: false,
  showBombModel: true,
  showHeightLine: true,
});

export type Validated = { value: number; error: 'empty' | 'nan' | 'min' | 'max' | null };

/** Parse a user-typed number (accepts "1,000"), clamp to range and report why it was adjusted. */
export function validateNumber(raw: string | number, min: number, max: number, fallback: number): Validated {
  const s = typeof raw === 'number' ? String(raw) : raw.replace(/[,\s]/g, '');
  if (s === '') return { value: fallback, error: 'empty' };
  const n = Number(s);
  if (!Number.isFinite(n)) return { value: fallback, error: 'nan' };
  if (n < min) return { value: min, error: 'min' };
  if (n > max) return { value: max, error: 'max' };
  return { value: Math.round(n), error: null };
}
export const validateHeight = (raw: string | number) => validateNumber(raw, HEIGHT.min, HEIGHT.max, HEIGHT.def);
export const validateMass = (raw: string | number) => validateNumber(raw, MASS.min, MASS.max, MASS.def);

/** Switching type: surface forces 0 m AGL; airburst restores the last non-zero height (or the default). */
export function setExplosionType(s: ExplosionState, type: ExplosionType, lastAirHeight: number): ExplosionState {
  if (type === 'surface') return { ...s, explosionType: 'surface', airburstHeight: 0 };
  return { ...s, explosionType: 'airburst', airburstHeight: lastAirHeight > 0 ? lastAirHeight : HEIGHT.def };
}

/** Effective AGL used for placement. */
export const effectiveAgl = (s: ExplosionState) => (s.explosionType === 'surface' ? 0 : s.airburstHeight);

/** Absolute height above the ellipsoid given the sampled terrain height (metres). */
export const absoluteHeight = (s: ExplosionState, terrainHeight: number) => terrainHeight + effectiveAgl(s);

/**
 * Educational virtual scale: relative display size ∝ cube root of mass, normalised to 1,000 kg = 1.0×,
 * clamped to 0.4×–3.0× so the model stays legible. Not a physical dimension.
 */
export function relativeScale(massKg: number) {
  const m = Math.min(MASS.max, Math.max(MASS.min, massKg));
  return Math.min(3, Math.max(0.4, Math.cbrt(m / 1000)));
}
/** Virtual model length in metres used for drawing (base 40 m so it is visible from kilometres away). */
export const VIRTUAL_BASE_LENGTH_M = 40;
export const modelScale = (massKg: number) => relativeScale(massKg) * VIRTUAL_BASE_LENGTH_M;
/** Minimum on-screen size grows with relative scale so size differences stay visible when zoomed out. */
export const minimumPixelSize = (massKg: number) => Math.round(36 * relativeScale(massKg));
export const SCALE_LEGEND = [1, 10, 100, 1000, 10_000, 100_000].map((kg) => ({ kg, rel: relativeScale(kg) }));

/** Fixed educational effect presets — identical for every mass and height. */
export const EFFECT_PRESET = {
  airburst: { durationS: 14, lightRadiusM: 450, lightPeakS: 0.8, smokeParticles: 160, smokeLifeS: [6, 10] as [number, number], riseMps: 25 },
  surface: { durationS: 14, lightRadiusM: 380, lightPeakS: 0.8, dustRingMaxM: 1600, smokeParticles: 160, dustParticles: 220, smokeLifeS: [6, 10] as [number, number], riseMps: 30 },
} as const;

/** Normalised animation phase helpers (t in seconds since play started). */
export function lightIntensity(t: number, type: ExplosionType) {
  const p = EFFECT_PRESET[type];
  if (t < 0) return 0;
  if (t < p.lightPeakS) return t / p.lightPeakS;
  return Math.max(0, 1 - (t - p.lightPeakS) / 4);
}
export function lightRadius(t: number, type: ExplosionType) {
  const p = EFFECT_PRESET[type];
  return p.lightRadiusM * Math.min(1, 0.25 + Math.max(0, t) / 1.5);
}
export function dustRingRadius(t: number) {
  return EFFECT_PRESET.surface.dustRingMaxM * (1 - Math.exp(-Math.max(0, t) / 2.5));
}
export const isFinished = (t: number, type: ExplosionType) => t >= EFFECT_PRESET[type].durationS;

/** Camera framing: keep the whole height line and the ground point in view. */
export function cameraRange(agl: number) {
  return Math.max(2500, agl * 2.6 + 1500);
}
/** Look at the middle of the height line. */
export const cameraTargetAgl = (agl: number) => agl / 2;

export const fmtInt = (n: number, lang = 'ko') => new Intl.NumberFormat(lang).format(Math.round(n));

/** Change location while keeping every other input (type, height, mass, toggles). Stops playback. */
export function relocate(s: ExplosionState, lat: number, lon: number): ExplosionState {
  const latitude = Math.max(-90, Math.min(90, lat));
  const longitude = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { ...s, latitude, longitude, isPlaying: false };
}

/** Playback state machine used by the bottom bar. */
export type PlayStatus = 'ready' | 'running' | 'paused' | 'done';
export type PlayAction = 'play' | 'pause' | 'reset' | 'finish' | 'relocate';
export function playback(st: { status: PlayStatus; runId: number }, a: PlayAction): { status: PlayStatus; runId: number; fresh: boolean } {
  switch (a) {
    case 'play':
      return st.status === 'paused' ? { status: 'running', runId: st.runId, fresh: false } : { status: 'running', runId: st.runId + 1, fresh: true };
    case 'pause':
      return { status: st.status === 'running' ? 'paused' : st.status, runId: st.runId, fresh: false };
    case 'finish':
      return { status: 'done', runId: st.runId, fresh: false };
    case 'reset':
    case 'relocate':
      return { status: 'ready', runId: 0, fresh: false };
  }
}
