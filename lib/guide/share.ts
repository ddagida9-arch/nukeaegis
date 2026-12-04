// Shareable education settings in the address (#…). Only public view settings travel in a link: map area, zoom,
// theme, the education topic and burst type, and the public layers. Never the visitor's GPS position (unless they
// tick "현재 위치 포함" — then the centre is rounded to ≈1 km) and never anything typed into checklists or plans.
import { roundCoord, validLat, validLon } from './geo';

export const TOPICS = ['history', 'physics', 'thermal', 'blast', 'fallout', 'indoor', 'longstay'] as const;
export const BURSTS = ['surface', 'air'] as const;
export const LAYERS = ['shelters', 'admin', 'quakes'] as const;
export type Topic = (typeof TOPICS)[number];
export type Burst = (typeof BURSTS)[number];
export type Layer = (typeof LAYERS)[number];
export type Theme = 'dark' | 'light';
export type GuideState = { lat: number; lon: number; zoom: number; theme: Theme; topic: Topic; burst: Burst; layers: Layer[]; step: 1 | 2 | 3 };

export const DEFAULT_STATE: GuideState = { lat: 36.3, lon: 127.8, zoom: 6.2, theme: 'light', topic: 'fallout', burst: 'surface', layers: ['shelters', 'admin'], step: 1 };

const isIn = <T extends string>(list: readonly T[], v: string | null | undefined): v is T => !!v && (list as readonly string[]).includes(v);

export function encodeState(s: GuideState, opts: { includeCenter?: boolean } = {}): string {
  const p = new URLSearchParams();
  p.set('v', '1');
  if (opts.includeCenter !== false) p.set('c', `${roundCoord(s.lat, 3)},${roundCoord(s.lon, 3)}`);
  p.set('z', String(Math.round(s.zoom * 10) / 10));
  p.set('t', s.theme);
  p.set('topic', s.topic);
  p.set('b', s.burst);
  p.set('l', s.layers.join(','));
  p.set('s', String(s.step));
  return '#' + p.toString();
}

/** Strict parser: unknown or out-of-range values fall back to the defaults (a link can never inject anything). */
export function decodeState(hash: string, base: GuideState = DEFAULT_STATE): GuideState {
  const out: GuideState = { ...base, layers: [...base.layers] };
  const h = hash.replace(/^#/, '');
  if (!h || h.length > 400) return out;
  const p = new URLSearchParams(h);
  if (p.get('v') !== '1') return out;
  const c = (p.get('c') || '').split(',').map(Number);
  if (c.length === 2 && validLat(c[0]) && validLon(c[1])) { out.lat = c[0]; out.lon = c[1]; }
  const z = Number(p.get('z'));
  if (Number.isFinite(z) && z >= 1 && z <= 19) out.zoom = z;
  const t = p.get('t');
  if (t === 'dark' || t === 'light') out.theme = t;
  const topic = p.get('topic');
  if (isIn(TOPICS, topic)) out.topic = topic;
  const b = p.get('b');
  if (isIn(BURSTS, b)) out.burst = b;
  if (p.has('l')) out.layers = (p.get('l') || '').split(',').filter((x): x is Layer => isIn(LAYERS, x));
  const st = Number(p.get('s'));
  if (st === 1 || st === 2 || st === 3) out.step = st;
  return out;
}
