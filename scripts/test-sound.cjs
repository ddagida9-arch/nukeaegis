// Sound sequence tests: settings, plan, distance shaping, and the siren → explosion order
// using a fake Web Audio implementation (no real audio device in CI).
const fs = require('fs');
const path = require('path');
const B = require('../.test-build/snd/lib/sound/bank.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

console.log('TEST 1 sound files exist and are mp3');
for (const [k, url] of Object.entries(B.SOUND_FILES)) {
  const f = path.join(__dirname, '..', 'public', url);
  const buf = fs.existsSync(f) ? fs.readFileSync(f) : null;
  ok(buf && buf.length > 20000 && (buf.slice(0, 3).toString() === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)), `${k} → ${url} (${buf ? (buf.length / 1024).toFixed(0) : 0} KB)`);
}

console.log('TEST 1b Pixabay-licensed sounds removed');
ok(Object.keys(B.SOUND_FILES).sort().join() === 'atomic,nuclear,siren' && Object.keys(B.EXPLOSION_LABELS).sort().join() === 'atomic,nuclear', 'only siren, atomic, nuclear remain');
for (const f of ['explosion-short.mp3', 'explosion-huge.mp3', 'explosion-long.mp3']) ok(!fs.existsSync(path.join(__dirname, '..', 'public/sounds', f)), `${f} deleted`);
ok(B.sanitize({ ...B.DEFAULT_SOUND, explosion: 'huge' }).explosion === 'nuclear', 'a saved choice of a removed sound falls back to the default');
const crypto = require('crypto');
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(path.join(__dirname, '..', 'public/sounds', f))).digest('hex');
ok(md5('siren.mp3') === '5923c4ab2ce84288d6381731d74e9d3a', 'siren.mp3 is the user-supplied siren file, unmodified');
ok(md5('explosion-nuclear.mp3') === '142a7e95c4cb8584abeb15de8ff447e4', 'explosion-nuclear.mp3 is the user-supplied explosion file, unmodified');
console.log('TEST 2 settings defaults and sanitize');
ok(B.DEFAULT_SOUND.alert === true && B.DEFAULT_SOUND.alertSec === 0 && B.DEFAULT_SOUND.volume === 1 && B.DEFAULT_SOUND.explosion === 'nuclear' && B.DEFAULT_SOUND.timing === 'immediate', 'defaults: whole siren file, 100 % volume, nuclear explosion, immediate');
ok(B.DEFAULT_SOUND.enabled === false, 'sound is off by default (autoplay rules)');
const bad = B.sanitize({ enabled: 1, alert: undefined, alertSec: 7, explosion: 'xx', volume: 9, timing: 'x' });
ok(bad.alertSec === 0 && bad.explosion === 'nuclear' && bad.volume === 1 && bad.timing === 'immediate' && bad.alert === true, 'invalid values fall back to safe defaults');
global.localStorage = { s: {}, getItem(k) { return this.s[k] ?? null; }, setItem(k, v) { this.s[k] = v; } };
B.saveSoundSettings({ ...B.DEFAULT_SOUND, enabled: true, alertSec: 20, explosion: 'atomic' });
const re = B.loadSoundSettings();
ok(re.alertSec === 20 && re.explosion === 'atomic' && re.enabled === false, 'settings persist, but sound never auto-enables on load');

console.log('TEST 3 sequence plan: siren first, explosion after');
const p = B.sequencePlan({ ...B.DEFAULT_SOUND, enabled: true });
ok(p.wholeFile === true, 'default: the whole siren file plays, then the explosion');
const p10 = B.sequencePlan({ ...B.DEFAULT_SOUND, enabled: true, alertSec: 10 });
ok(p10.alertEnd === 10 && p10.explosionAt === 10 && !p10.wholeFile, 'optional 10 s siren, explosion at 10 s');
ok(B.sequencePlan({ ...B.DEFAULT_SOUND, enabled: true, alert: false }).explosionAt === 0, 'alert off → explosion immediately');
ok(B.sequencePlan({ ...B.DEFAULT_SOUND, enabled: false }).explosionAt === 0, 'sound off → no siren delay');

console.log('TEST 4 distance shaping');
const a = B.distanceShaping(0), b = B.distanceShaping(5), c = B.distanceShaping(40);
ok(a.gain === 1 && a.cutoffHz === 16000, 'at 0 km full volume and bright');
ok(b.gain < a.gain && b.cutoffHz < a.cutoffHz && c.gain < b.gain && c.cutoffHz <= b.cutoffHz, 'further → quieter and more muffled');
ok(c.gain >= 0.12 && c.cutoffHz >= 160, 'never fully silent (low rumble remains)');

// ---- fake Web Audio ----
const log = [];
let now = 0;
class Param { constructor(v) { this.value = v; } setValueAtTime(v) { this.value = v; } linearRampToValueAtTime(v) { this.value = v; } exponentialRampToValueAtTime(v) { this.value = v; } setTargetAtTime(v) { this.value = v; } cancelScheduledValues() {} }
class Node { constructor() { this.gain = new Param(1); this.frequency = new Param(350); this.Q = new Param(1); this.threshold = new Param(0); } connect(n) { return n; } }
class Src extends Node { start(t) { log.push(['start', this.tag, t]); } stop(t) { this.stopAt = t; setTimeout(() => this.onended && this.onended(), 5); } }
class Ctx {
  constructor() { this.state = 'running'; this.sampleRate = 44100; this.destination = new Node(); }
  get currentTime() { return now; }
  createGain() { return new Node(); } createBiquadFilter() { return new Node(); } createDynamicsCompressor() { return new Node(); }
  createOscillator() { const s = new Src(); s.tag = 'osc'; return s; }
  createBuffer(_c, n) { return { getChannelData: () => new Float32Array(n) }; }
  createBufferSource() { const s = new Src(); const self = this; Object.defineProperty(s, 'buffer', { set(b) { s.tag = b && b.tag ? b.tag : 'noise'; s._b = b; }, get() { return s._b; } }); return s; }
  decodeAudioData(ab) { return Promise.resolve({ duration: 30, tag: ab.tag }); }
  resume() { this.state = 'running'; return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); }
}
global.window = { AudioContext: Ctx };
let failFetch = false;
global.fetch = async (url) => (failFetch ? { ok: false } : { ok: true, arrayBuffer: async () => ({ tag: url.split('/').pop() }) });

(async () => {
  console.log('TEST 5 SimAudio: siren then explosion (fake audio)');
  const { SimAudio } = require('../.test-build/snd/lib/sim/audio.js');
  const au = new SimAudio();
  au.enable(true);
  const t0 = Date.now();
  const order = [];
  const done = await au.alert(1); // 1 s for the test
  order.push('alertDone');
  ok(done === true && Date.now() - t0 >= 950, 'alert() waits for the siren length before resolving');
  await au.explosion('atomic', null);
  const starts = log.filter((l) => l[0] === 'start').map((l) => l[1]);
  ok(starts.indexOf('siren.mp3') > -1 && starts.indexOf('explosion-atomic.mp3') > starts.indexOf('siren.mp3'), `played in order: ${starts.filter((s) => s.endsWith('.mp3')).join(' → ')}`);

  console.log('TEST 6 cancel during the siren stops the explosion');
  log.length = 0;
  const pr = au.alert(1);
  setTimeout(() => au.cancelSequence(), 200);
  const r = await pr;
  ok(r === false, 'alert() resolves false when cancelled (reset / new place / sound off)');

  console.log('TEST 7 fallback to synthesized sound when files cannot load');
  const au2 = new SimAudio();
  failFetch = true;
  au2.enable(true);
  log.length = 0;
  await au2.alert(0.2);
  await au2.explosion('nuclear', 3, 5);
  const st = log.filter((l) => l[0] === 'start').map((l) => l[1]);
  ok(st.includes('osc') && !st.some((s) => String(s).endsWith('.mp3')), 'siren + blast synthesized when samples are missing');
  failFetch = false;

  console.log('TEST 8 SoundBank maxSec trims the siren with a fade');
  const bank = new B.SoundBank();
  bank.unlock();
  const h = await bank.play('siren', { maxSec: 5, fadeOutSec: 1.5 });
  ok(h && typeof h.stop === 'function', 'play returns a handle');
  const src = log.filter((l) => l[1] === 'siren.mp3').pop();
  ok(!!src, 'siren source started');

  console.log('TEST 9 preview buttons play the whole file and toggle off');
  const au3 = new SimAudio();
  au3.enable(true);
  log.length = 0;
  await au3.test('siren');
  ok(log.filter((l) => l[1] === 'siren.mp3').length === 1, 'siren preview started');
  await au3.test('siren');
  ok(log.filter((l) => l[1] === 'siren.mp3').length === 1 && au3.testing === null, 'second press stops instead of restarting');
  await au3.test('nuclear');
  ok(log.some((l) => l[1] === 'explosion-nuclear.mp3'), 'explosion preview uses the nuclear explosion file');

  console.log('TEST 10 no ambient effect sounds on the globe start page');
  const sim = fs.readFileSync(path.join(__dirname, '../components/sim/SimApp.tsx'), 'utf8');
  ok(!/startDrone\(|whoosh\(/.test(sim), 'simulator no longer calls the drone or fly whoosh');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
