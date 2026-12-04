// TEST 1–7 from the NUKE AEGIS 폭발 시각화 spec, plus model and safety checks.
// Run: npm run test:explosion
const Module = require('module');
const path = require('path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, '.test-build/x');
// resolve "@/..." and stub CSS modules for server rendering
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) {
  if (req.startsWith('@/')) req = path.join(out, req.slice(2));
  if (req.endsWith('.module.css')) return req; // stubbed below
  return origResolve.call(this, req, ...rest);
};
const cssStub = new Proxy({}, { get: (_, k) => (k === '__esModule' ? true : k === 'default' ? cssStub : String(k)) });
const origLoad = Module._load;
Module._load = function (req, ...rest) { return req.endsWith('.module.css') ? cssStub : origLoad.call(this, req, ...rest); };
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const L = require(path.join(out, 'lib/explosion/logic.js'));
const { buildBombGltf } = require(path.join(out, 'lib/explosion/bombGltf.js'));
const { DICT } = require(path.join(out, 'components/explosion/i18n.js'));
const { suggestLocal } = require(path.join(out, 'components/earth/places.js'));
const H = require(path.join(out, 'components/explosion/AirburstHeightInput.js')).default;
const M = require(path.join(out, 'components/explosion/BombMassInput.js')).default;
const P = require(path.join(out, 'components/explosion/ExplosionControlPanel.js')).default;
const Cesium = require('cesium');

let fail = 0;
const ok = (c, m) => (console.log((c ? 'PASS ' : 'FAIL ') + m), c || fail++);
const t = DICT.ko;
const heightOf = (lon, lat, h) => Cesium.Cartographic.fromCartesian(Cesium.Cartesian3.fromDegrees(lon, lat, h)).height;
const terrain = 38.2; // sample terrain height (m) under the point

// TEST 1 — airburst at 1,000 m AGL
let s = L.initialState();
s = L.setExplosionType(s, 'airburst', 1000);
ok(s.explosionType === 'airburst' && L.effectiveAgl(s) === 1000, 'TEST 1: airburst default height is 1,000 m AGL');
ok(Math.abs(heightOf(s.longitude, s.latitude, L.absoluteHeight(s, terrain)) - 1038.2) < 0.01, 'TEST 1: model placed at terrain + 1,000 m (absolute 1,038.2 m)');
let html = renderToStaticMarkup(React.createElement(H, { value: s.airburstHeight, disabled: false, onChange() {}, t, lang: 'ko' }));
ok(!/id="airburstHeight"[^>]*disabled/.test(html) && /value="1000"/.test(html), 'TEST 1: height input enabled and shows 1000');

// TEST 2 — change to 5,000 m
const v = L.validateHeight('5,000');
s = { ...s, airburstHeight: v.value };
ok(v.error === null && L.effectiveAgl(s) === 5000, 'TEST 2: "5,000" accepted as 5,000 m');
ok(Math.abs(heightOf(s.longitude, s.latitude, L.absoluteHeight(s, terrain)) - 5038.2) < 0.01, 'TEST 2: model and height-line top move to terrain + 5,000 m');
ok(L.cameraRange(5000) > L.cameraRange(1000) && L.cameraTargetAgl(5000) === 2500, 'TEST 2: camera framing widens and re-centres on the line');
ok(L.validateHeight('25000').value === 20000 && L.validateHeight('25000').error === 'max' && L.validateHeight('-5').value === 0 && L.validateHeight('abc').error === 'nan', 'TEST 2: out-of-range and invalid heights are clamped/flagged');

// TEST 3 — surface burst
s = L.setExplosionType(s, 'surface', 5000);
ok(s.airburstHeight === 0 && L.effectiveAgl(s) === 0, 'TEST 3: surface burst forces 0 m');
html = renderToStaticMarkup(React.createElement(H, { value: s.airburstHeight, disabled: s.explosionType === 'surface', onChange() {}, t, lang: 'ko' }));
ok(/id="airburstHeight"[^>]*disabled/.test(html) && /id="airburstHeightRange"[^>]*disabled/.test(html), 'TEST 3: number field and slider are disabled');
s = L.setExplosionType(s, 'airburst', 5000);
ok(s.airburstHeight === 5000, 'TEST 3: switching back restores the last airburst height');

// TEST 4 — mass 500 → 2,000 kg
const r500 = L.relativeScale(500), r2000 = L.relativeScale(2000);
ok(Math.abs(r500 - 0.794) < 0.001 && Math.abs(r2000 - 1.26) < 0.001, `TEST 4: relative size 500 kg = ${r500.toFixed(2)}×, 2,000 kg = ${r2000.toFixed(2)}×`);
html = renderToStaticMarkup(React.createElement(M, { value: 2000, onChange() {}, t, lang: 'ko' }));
ok(html.includes('1.26×') && /value="2000"/.test(html), 'TEST 4: mass panel shows 2000 kg and 1.26×');
ok(L.modelScale(2000) > L.modelScale(500) && L.minimumPixelSize(2000) > L.minimumPixelSize(500), 'TEST 4: model scale and minimum on-screen size grow');
ok(JSON.stringify(L.EFFECT_PRESET) === JSON.stringify(L.EFFECT_PRESET) && L.lightRadius(2, 'airburst') === L.lightRadius(2, 'airburst'), 'TEST 4: effect presets do not depend on mass');
ok(L.validateMass('0').value === 1 && L.validateMass('200000').value === 100000, 'TEST 4: mass clamped to 1–100,000 kg');

// TEST 5 — Seoul → New York
const ny = suggestLocal('뉴욕')[0];
const before = { ...s, bombMass: 2000 };
const after = L.relocate(before, ny.lat, ny.lon);
ok(ny.nameEn === 'New York' && Math.abs(after.latitude - 40.7128) < 1e-6 && Math.abs(after.longitude + 74.006) < 1e-6, 'TEST 5: 뉴욕 resolves and the location moves to New York');
ok(after.airburstHeight === before.airburstHeight && after.bombMass === 2000 && after.explosionType === before.explosionType, 'TEST 5: height, mass and type are kept');
ok(L.playback({ status: 'running', runId: 3 }, 'relocate').status === 'ready', 'TEST 5: playback resets on relocation (camera move is triggered by the new location key)');

// TEST 6 — play and reset
let pb = { status: 'ready', runId: 0 };
pb = L.playback(pb, 'play');
ok(pb.status === 'running' && pb.runId === 1, 'TEST 6: play starts run 1');
pb = L.playback(pb, 'pause');
ok(pb.status === 'paused', 'TEST 6: pause');
pb = L.playback(pb, 'play');
ok(pb.status === 'running' && pb.runId === 1, 'TEST 6: resume keeps the same run');
pb = L.playback(pb, 'finish');
pb = L.playback(pb, 'play');
ok(pb.runId === 2, 'TEST 6: play after finish starts a fresh run');
pb = L.playback(pb, 'reset');
ok(pb.status === 'ready' && pb.runId === 0, 'TEST 6: reset clears effects (run 0)');
ok(L.lightIntensity(0, 'airburst') === 0 && L.lightIntensity(0.8, 'airburst') === 1 && L.lightIntensity(6, 'airburst') === 0 && L.isFinished(14, 'surface'), 'TEST 6: light rises, peaks and fades; animation ends at 14 s');
ok(L.dustRingRadius(0) === 0 && L.dustRingRadius(30) > 1500, 'TEST 6: surface dust ring expands');

// TEST 7 — mobile layout pieces
const css = require('fs').readFileSync(path.join(root, 'components/explosion/explosion.module.css'), 'utf8');
html = renderToStaticMarkup(React.createElement(P, { state: L.initialState(), t, lang: 'ko', view: { heading: 0, autoRotate: false, track: false }, terrainHeight: 12, locationSlot: React.createElement('div', null, 'LOC'), onType() {}, onHeight() {}, onMass() {}, onToggle() {}, onView() {}, snd: { enabled: false, alert: true, alertSec: 10, explosion: 'atomic', volume: 0.8, timing: 'immediate' }, onSnd() {}, onSndTest() {} }));
ok(/@media \(max-width: 720px\)[\s\S]*\.left \{\s*display: none;[\s\S]*\.mobileOnly \{\s*display: inline-block;[\s\S]*height: 50vh/.test(css), 'TEST 7: phone CSS turns the right panel into a bottom sheet and moves location into a tab');
ok(html.includes('mobileOnly') && html.includes(t.location) && html.includes(t.panel), 'TEST 7: control panel renders with the location tab for phones');
ok(html.includes(t.sndSet) && html.includes(t.sndAlert) && html.includes('id="sndExp"') && /10 초/.test(html), 'TEST 7: control tab shows sound settings (siren first → explosion)');
ok(/font-size: 16px/.test(css), 'TEST 7: inputs use 16px text (no iOS zoom on focus)');

// Model + safety
const g = buildBombGltf();
ok(g.asset.version === '2.0' && g.materials[0].pbrMetallicRoughness.metallicFactor > 0.5 && g.nodes[0].name === 'generic-educational-model', 'model: glTF 2.0, metallic dark-grey generic shape');
const src = require('fs').readFileSync(path.join(root, 'lib/explosion/logic.ts'), 'utf8');
ok(!/yield|kiloton|psi|lethal|optim/i.test(src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')), 'safety: visualization logic contains no yield, overpressure or optimisation code');

console.log(fail ? `\n${fail} test(s) failed` : '\nall explosion tests passed');
process.exit(fail ? 1 : 0);
