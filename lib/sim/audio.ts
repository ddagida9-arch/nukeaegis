// Simulator sound: recorded siren/explosion samples (public/sounds) with synthesized fallback.
// Starts only after the user turns sound on.
import { SoundBank, distanceShaping, type ExplosionSoundId, type Handle } from '../sound/bank';

type Ctx = AudioContext;

export class SimAudio {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  readonly bank = new SoundBank();
  private seq: Handle[] = [];
  private seqId = 0;
  private drone: { g: GainNode; nodes: AudioScheduledSourceNode[] } | null = null;
  private gT: ReturnType<typeof setTimeout> | null = null;
  enabled = false;

  enable(on: boolean) {
    this.enabled = on;
    if (on) {
      if (!this.ctx) {
        const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!C) return;
        this.ctx = new C();
        const comp = this.ctx.createDynamicsCompressor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5; // keep peak loudness moderate
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        // samples go through their own gain into the same bus
        // recorded sounds bypass the synth bus (gain 0.5 + compressor) and go straight to the speakers
        const sg = this.ctx.createGain();
        sg.gain.value = 1;
        sg.connect(this.ctx.destination);
        this.bank.attach(this.ctx, sg);
        this.bank.preload(['siren', 'nuclear']);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } else {
      this.stopDrone();
      this.geiger(0);
      this.cancelSequence();
    }
  }
  setVolume(v: number) {
    this.bank.setVolume(Math.max(0, Math.min(1, v)));
  }
  /** Stop a running siren/explosion sequence (reset, new place, sound off). */
  cancelSequence() {
    this.seqId++;
    this.seq.forEach((h) => h.stop(0.4));
    this.seq = [];
  }
  /**
   * Play the nuclear-danger siren: the whole file when sec = 0 (default), otherwise `sec` seconds with a fade.
   * Resolves true when the alert has finished, false if cancelled.
   */
  async sirenSeconds(sec: number): Promise<number> {
    if (sec > 0) return sec;
    return (await this.bank.duration('siren')) ?? 20;
  }
  async alert(sec: number): Promise<boolean> {
    const id = ++this.seqId;
    if (!this.ok()) return true;
    const whole = sec <= 0;
    sec = await this.sirenSeconds(sec);
    const h = await this.bank.play('siren', whole ? {} : { maxSec: sec, fadeOutSec: Math.min(2, sec / 3) });
    if (id !== this.seqId) {
      h?.stop(0.2);
      return false;
    }
    if (h) this.seq.push(h);
    else this.siren(sec); // sample unavailable → synthesized siren
    await new Promise((r) => setTimeout(r, sec * 1000));
    return id === this.seqId;
  }
  /**
   * Explosion sample. distKm = null → heard as at the scene (full); a number shapes it by distance.
   * Falls back to the synthesized blast if the sample cannot be loaded.
   */
  async explosion(sound: ExplosionSoundId, distKm: number | null, psi = 5) {
    if (!this.ok()) return;
    const id = this.seqId;
    const sh = distKm == null ? { gain: 1, cutoffHz: 20000 } : distanceShaping(distKm);
    const h = await this.bank.play(sound, { gain: sh.gain, cutoffHz: sh.cutoffHz });
    if (id !== this.seqId) return h?.stop(0.2);
    if (h) this.seq.push(h);
    else this.blast(psi, distKm ?? 0);
  }
  private testing: string | null = null;
  /** Settings-panel preview: plays the whole file; pressing the same button again stops it. */
  async test(kind: 'siren' | ExplosionSoundId) {
    if (!this.ok()) return;
    const again = this.testing === kind;
    this.cancelSequence();
    this.testing = null;
    if (again) return;
    this.testing = kind;
    const h = await this.bank.play(kind);
    if (h) {
      this.seq.push(h);
      h.ended.then(() => {
        if (this.testing === kind) this.testing = null;
      });
    } else if (kind === 'siren') this.siren(4);
    else this.blast(5, 0);
  }
  pauseAll() {
    if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {});
  }
  resumeAll() {
    if (this.enabled && this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  private ok() {
    return this.enabled && this.ctx && this.master ? { c: this.ctx, m: this.master } : null;
  }
  private noise(c: Ctx, sec: number) {
    const b = c.createBuffer(1, Math.floor(c.sampleRate * sec), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = b;
    return s;
  }
  startDrone() {
    const o = this.ok();
    if (!o || this.drone) return;
    const { c, m } = o, g = c.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.06, c.currentTime + 2);
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.frequency.value = 55;
    o2.frequency.value = 82.6;
    o2.type = 'triangle';
    const n = this.noise(c, 4);
    n.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    const ng = c.createGain();
    ng.gain.value = 0.25;
    n.connect(f).connect(ng).connect(g);
    o1.connect(g);
    o2.connect(g);
    g.connect(m);
    o1.start();
    o2.start();
    n.start();
    this.drone = { g, nodes: [o1, o2, n] };
  }
  stopDrone() {
    const d = this.drone;
    if (!d || !this.ctx) return;
    d.g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 1);
    setTimeout(() => d.nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } }), 1200);
    this.drone = null;
  }
  whoosh() {
    const o = this.ok();
    if (!o) return;
    const { c, m } = o, n = this.noise(c, 3), f = c.createBiquadFilter(), g = c.createGain(), T = c.currentTime;
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(200, T);
    f.frequency.exponentialRampToValueAtTime(1800, T + 1.5);
    f.frequency.exponentialRampToValueAtTime(150, T + 3);
    g.gain.setValueAtTime(0, T);
    g.gain.linearRampToValueAtTime(0.3, T + 1.3);
    g.gain.linearRampToValueAtTime(0, T + 3);
    n.connect(f).connect(g).connect(m);
    n.start();
  }
  /** Civil-defence style wailing siren */
  siren(sec: number) {
    const o = this.ok();
    if (!o) return;
    const { c, m } = o, osc = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), T = c.currentTime;
    osc.type = 'sawtooth';
    f.type = 'lowpass';
    f.frequency.value = 1400;
    for (let i = 0; i <= sec; i += 2) {
      osc.frequency.setValueAtTime(380, T + i);
      osc.frequency.linearRampToValueAtTime(820, T + i + 1.4);
    }
    g.gain.setValueAtTime(0, T);
    g.gain.linearRampToValueAtTime(0.09, T + 0.4);
    g.gain.setValueAtTime(0.09, T + sec - 0.4);
    g.gain.linearRampToValueAtTime(0, T + sec);
    osc.connect(f).connect(g).connect(m);
    osc.start();
    osc.stop(T + sec + 0.1);
  }
  flash() {
    const o = this.ok();
    if (!o) return;
    const { c, m } = o, n = this.noise(c, 0.6), f = c.createBiquadFilter(), g = c.createGain(), T = c.currentTime;
    f.type = 'highpass';
    f.frequency.value = 1800;
    g.gain.setValueAtTime(0.5, T);
    g.gain.exponentialRampToValueAtTime(0.001, T + 0.5);
    n.connect(f).connect(g).connect(m);
    n.start();
  }
  /** Blast arrival: louder and brighter when close, only low rumble far away. */
  blast(psi: number, distKm: number) {
    const o = this.ok();
    if (!o) return;
    const { c, m } = o, T = c.currentTime, amp = Math.min(1, 0.25 + 0.3 * Math.log10(1 + psi * 3));
    const n = this.noise(c, 6), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.max(90, 2400 * Math.exp(-distKm / 5)), T);
    f.frequency.exponentialRampToValueAtTime(70, T + 5);
    g.gain.setValueAtTime(0, T);
    g.gain.linearRampToValueAtTime(amp, T + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, T + 5.5);
    n.connect(f).connect(g).connect(m);
    n.start();
    const osc = c.createOscillator(), og = c.createGain();
    osc.frequency.setValueAtTime(48, T);
    osc.frequency.exponentialRampToValueAtTime(22, T + 1.6);
    og.gain.setValueAtTime(amp * 0.9, T);
    og.gain.exponentialRampToValueAtTime(0.001, T + 2);
    osc.connect(og).connect(m);
    osc.start();
    osc.stop(T + 2.1);
  }
  /** Geiger-counter clicks; cps = clicks per second (0 stops). */
  geiger(cps: number) {
    if (this.gT) clearTimeout(this.gT);
    this.gT = null;
    const o = this.ok();
    if (!o || cps <= 0) return;
    const loop = () => {
      const q = this.ok();
      if (!q) return;
      const n = this.noise(q.c, 0.01), g = q.c.createGain(), f = q.c.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 2500;
      g.gain.value = 0.25;
      n.connect(f).connect(g).connect(q.m);
      n.start();
      this.gT = setTimeout(loop, (-Math.log(1 - Math.random()) * 1000) / cps);
    };
    loop();
  }
}
