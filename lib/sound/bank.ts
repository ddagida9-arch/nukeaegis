// Sound bank for the alert → explosion sequence.
// Files live in /public/sounds — the user's own siren and explosion recordings, byte-for-byte unmodified.
// Playback is faithful: source → volume → speakers, no compressor or filter (a filter is added only for the
// optional 'distance' timing), and the siren plays its whole file unless a shorter length is chosen.
// Works with one shared AudioContext; nothing plays until the user turns sound on (browser autoplay rules).

export type ExplosionSoundId = 'atomic' | 'nuclear';
export type SoundTiming = 'immediate' | 'distance';
export type SoundSettings = {
  enabled: boolean;
  /** play the civil-defence siren before the explosion */
  alert: boolean;
  /** seconds of siren before the explosion; 0 = the whole siren file (default) */
  alertSec: number;
  explosion: ExplosionSoundId;
  /** 0..1 */
  volume: number;
  /** immediate = with the flash; distance = when the blast reaches the observer (speed of sound) */
  timing: SoundTiming;
};

export const SOUND_FILES = {
  siren: '/sounds/siren.mp3',
  atomic: '/sounds/explosion-atomic.mp3',
  nuclear: '/sounds/explosion-nuclear.mp3',
} as const;
export type SoundKey = keyof typeof SOUND_FILES;

export const EXPLOSION_LABELS: Record<ExplosionSoundId, { ko: string; en: string; sec: number }> = {
  nuclear: { ko: '핵폭발음 (기본)', en: 'Nuclear explosion (default)', sec: 23 },
  atomic: { ko: '원자폭탄 폭발 (짧게)', en: 'Atomic blast (short)', sec: 8 },
};
export const ALERT_LENGTHS = [0, 5, 10, 20] as const; // 0 = whole file

export const DEFAULT_SOUND: SoundSettings = { enabled: false, alert: true, alertSec: 0, explosion: 'nuclear', volume: 1, timing: 'immediate' };

const KEY = 'gee-sound-v3'; // v3: whole-file siren and 100 % volume by default (older saved choices are not carried over)
export function loadSoundSettings(): SoundSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<SoundSettings>;
    return sanitize({ ...DEFAULT_SOUND, ...v, enabled: false }); // never auto-enable sound on load
  } catch {
    return { ...DEFAULT_SOUND };
  }
}
export function saveSoundSettings(s: SoundSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}
export function sanitize(s: SoundSettings): SoundSettings {
  return {
    enabled: !!s.enabled,
    alert: s.alert !== false,
    alertSec: (ALERT_LENGTHS as readonly number[]).includes(s.alertSec) ? s.alertSec : DEFAULT_SOUND.alertSec,
    explosion: (Object.keys(EXPLOSION_LABELS) as ExplosionSoundId[]).includes(s.explosion) ? s.explosion : DEFAULT_SOUND.explosion,
    volume: Math.max(0, Math.min(1, Number.isFinite(s.volume) ? s.volume : DEFAULT_SOUND.volume)),
    timing: s.timing === 'distance' ? 'distance' : 'immediate',
  };
}

/**
 * Distance shaping for the explosion when it is heard at an observer:
 * further away → quieter and duller (high frequencies fade first). Educational approximation.
 */
export function distanceShaping(distKm: number) {
  const d = Math.max(0, distKm);
  return { gain: Math.max(0.12, 1 / (1 + d / 6)), cutoffHz: Math.max(160, 16000 * Math.exp(-d / 4)) };
}

/** Timeline of one sequence in seconds from "press": siren, then explosion. */
export function sequencePlan(s: SoundSettings) {
  const on = s.enabled && s.alert;
  return { alertStart: 0, alertEnd: on ? s.alertSec : 0, wholeFile: on && s.alertSec === 0, explosionAt: on ? s.alertSec : 0 };
}

export type Handle = { stop: (fadeSec?: number) => void; ended: Promise<void> };

export class SoundBank {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SoundKey, AudioBuffer>();
  private loading = new Map<SoundKey, Promise<AudioBuffer | null>>();
  private active = new Set<Handle>();

  /** Share an existing AudioContext/output (e.g. the simulator's synth bus). */
  attach(ctx: AudioContext, out: GainNode) {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.master = out;
    this.buffers.clear();
  }
  /** Must be called from a user gesture (click) the first time. */
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      this.ctx = new C();
      this.master = this.ctx.createGain(); // volume only — no compressor, so the recordings are heard as they are
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  get output() {
    return this.master;
  }
  setVolume(v: number) {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), this.ctx.currentTime, 0.05);
  }
  load(key: SoundKey): Promise<AudioBuffer | null> {
    const have = this.buffers.get(key);
    if (have) return Promise.resolve(have);
    const busy = this.loading.get(key);
    if (busy) return busy;
    const p = (async () => {
      const ctx = this.ctx;
      if (!ctx) return null;
      try {
        const r = await fetch(SOUND_FILES[key]);
        if (!r.ok) return null;
        const buf = await ctx.decodeAudioData(await r.arrayBuffer());
        this.buffers.set(key, buf);
        return buf;
      } catch {
        return null;
      } finally {
        this.loading.delete(key);
      }
    })();
    this.loading.set(key, p);
    return p;
  }
  /** length of a sound file in seconds (loads it if needed) */
  async duration(key: SoundKey): Promise<number | null> {
    return (await this.load(key))?.duration ?? null;
  }
  preload(keys: SoundKey[]) {
    return Promise.all(keys.map((k) => this.load(k)));
  }
  /** Play a loaded sample. Returns null if it is not available (caller may fall back to synthesis). */
  async play(key: SoundKey, opts: { gain?: number; cutoffHz?: number; maxSec?: number; fadeOutSec?: number; delaySec?: number } = {}): Promise<Handle | null> {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out) return null;
    const buf = await this.load(key);
    if (!buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    if (opts.cutoffHz != null && opts.cutoffHz < 18000) {
      const f = ctx.createBiquadFilter(); // only for the 'distance' timing option
      f.type = 'lowpass';
      f.frequency.value = opts.cutoffHz;
      src.connect(f).connect(g).connect(out);
    } else src.connect(g).connect(out);
    const t0 = ctx.currentTime + (opts.delaySec ?? 0);
    const gain = opts.gain ?? 1;
    g.gain.setValueAtTime(gain, t0);
    const len = Math.min(buf.duration, opts.maxSec ?? buf.duration);
    if (opts.maxSec && opts.maxSec < buf.duration) {
      const fd = opts.fadeOutSec ?? 1.2;
      g.gain.setValueAtTime(gain, t0 + Math.max(0, len - fd));
      g.gain.linearRampToValueAtTime(0.0001, t0 + len);
    }
    src.start(t0);
    src.stop(t0 + len + 0.05);
    let done!: () => void;
    const ended = new Promise<void>((r) => (done = r));
    const handle: Handle = {
      ended,
      stop: (fadeSec = 0.3) => {
        try {
          const now = ctx.currentTime;
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(g.gain.value, now);
          g.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
          src.stop(now + fadeSec + 0.02);
        } catch {
          /* already stopped */
        }
      },
    };
    src.onended = () => {
      this.active.delete(handle);
      done();
    };
    this.active.add(handle);
    return handle;
  }
  stopAll(fadeSec = 0.3) {
    this.active.forEach((h) => h.stop(fadeSec));
  }
  pause() {
    if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {});
  }
  resume() {
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }
}
