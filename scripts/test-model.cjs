// Unit checks for the simulation model and the 3D-building damage style.
// Run: npm run test:model
const { SimModel } = require('../.test-build/model.js');
const geo = require('../lib/sim/geo-data.json');
let fail = 0;
const ok = (c, m) => (console.log((c ? 'PASS ' : 'FAIL ') + m), c || fail++);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// 1. Blast radii vs. published reference values (Hiroshima-class 15 kt airburst)
const h = new SimModel({ lat: 37.55, lng: 126.97, Y: 15, air: true, windFrom: 270, wind: 30 }, null);
ok(near(h.E.p5, 1.6, 0.25), `15 kt airburst 5 psi radius ≈ 1.6 km (got ${h.E.p5.toFixed(2)})`);
ok(near(h.E.p1, 4.6, 0.6), `15 kt airburst 1 psi radius ≈ 4.6 km (got ${h.E.p1.toFixed(2)})`);
ok(near(h.E.th, 2.0, 0.3), `15 kt 3rd-degree burn radius ≈ 2 km (got ${h.E.th.toFixed(2)})`);
ok(h.E.fb < h.E.p20 && h.E.p20 < h.E.p5 && h.E.p5 < h.E.p1, 'radii ordered fireball < 20 psi < 5 psi < 1 psi');
ok(h.fallH1(10, 0) === 0, 'airburst produces no local fallout');

// 2. Cube-root scaling: 8× yield → 2× blast radius
const a = new SimModel({ lat: 37.55, lng: 126.97, Y: 100, air: false, windFrom: 270, wind: 30 }, null);
const b = new SimModel({ lat: 37.55, lng: 126.97, Y: 800, air: false, windFrom: 270, wind: 30 }, null);
ok(near(b.E.p5 / a.E.p5, 2, 0.02), `cube-root scaling of 5 psi radius (ratio ${(b.E.p5 / a.E.p5).toFixed(3)})`);

// 3. Shock arrival ~ speed of sound far out, faster near ground zero
ok(near(a.shockT(20) / (20 / 0.343), 1, 0.15), 'far-field shock arrival ≈ distance / 343 m/s');
ok(near(a.shockR(a.shockT(5)), 5, 0.01), 'shockR is the inverse of shockT');

// 4. Fallout: downwind, decays with the 7-10 rule
const s = new SimModel({ lat: 37.55, lng: 126.97, Y: 250, air: false, windFrom: 270, wind: 30 }, geo);
ok(s.fallH1(30, 0) > 50 * s.fallH1(0, 30), 'wind from the west carries fallout east, not north/south');
const r1 = s.rateAt(20, 0, 1), r7 = s.rateAt(20, 0, 7);
ok(near(r7 / r1, 0.097, 0.01), `dose rate at H+7 ≈ 1/10 of H+1 (ratio ${(r7 / r1).toFixed(3)})`);
ok(s.rateAt(60, 0, 0.5) === 0, 'no fallout before it arrives (60 km at 30 km/h)');
const D = SimModel.doseInt(100, 1, 0, 72);
ok(near(D, 100 * 5 * (1 - Math.pow(72, -0.2)), 1e-6), 'dose integral matches ∫R1·t^-1.2 dt');

// 5. Land mask from coastline data
ok(s.isLand(0, 0), 'Seoul (ground zero) is land');
ok(!s.isLand(-90, 10), 'Yellow Sea 90 km west of Seoul is sea');

// 6. Casualties and shelters are sane
ok(s.A.dead > 0 && s.A.inj > 0 && s.A.fNo > s.A.fYes, 'casualties positive; good sheltering lowers fallout deaths');
ok(s.A.placed <= s.A.need + 1 && s.A.unsh >= 0, 'shelter allocation never exceeds demand');
ok(s.shelters.every((x) => x.occ <= x.eff + 1e-6), 'no shelter is filled beyond its usable capacity');
ok(s.shelters.some((x) => x.st === 2) && s.shelters.some((x) => x.st === 0), 'shelters near ground zero are lost, distant ones usable');

// 7. 72-hour evaluation
const ded = s.shelters.find((x) => x.type === 'pf5') || { ...s.shelters[0], type: 'pf5' };
const vd = SimModel.eval72(SimModel.defaultRes(ded), 'pf5');
ok(vd.life >= 72, `stocked civil-defence shelter lasts ≥ 72 h (${vd.life.toFixed(0)} h)`);
const park = s.shelters.find((x) => x.type === 'pf3');
const vp = SimModel.eval72(SimModel.defaultRes(park), 'pf3');
ok(vp.water === 0 && vp.bott[0] === 'water', 'unstocked parking garage: water is the bottleneck');

// 8. Observer + CSV import
s.setObserver(20, 0);
ok(s.A.O.R1 > 100 && s.A.O.doseBy[0] > s.A.O.doseBy[5] * 500, 'observer downwind: outdoor dose far above shelter dose');
const n = s.importCSV('시설명,위도,경도,최대수용인원,구분\n"A역",37.56,126.98,3000,지하철역\nB주차장,37.50,127.03,1200,지하주차장\n먼곳,33.0,126.0,10,기타', (t) => t);
ok(n === 2 && s.imported && s.shelters[0].type === 'pf4' && s.shelters[1].type === 'pf3', 'CSV import (Korean headers, types, out-of-area row dropped)');

// 9. 3D building damage style expression parses and evaluates in Cesium
const Cesium = require('cesium');
const k = (111.32 * Math.cos((37.55 * Math.PI) / 180)).toFixed(4);
const d = `sqrt(pow((\${feature['cesium#longitude']} - 126.97) * ${k}, 2.0) + pow((\${feature['cesium#latitude']} - 37.55) * 110.574, 2.0))`;
const style = new Cesium.Cesium3DTileStyle({ show: `${d} > 0.5`, color: { conditions: [[`${d} < 2.0`, "color('#4a2420')"], ['true', "color('#ffffff')"]] } });
const feat = (lat, lon) => ({ getPropertyInherited: (n) => (n === 'cesium#latitude' ? lat : n === 'cesium#longitude' ? lon : undefined), getProperty: () => undefined, hasProperty: () => true });
ok(style.show.evaluate(feat(37.55, 126.97)) === false, 'building at ground zero hidden (inside fireball)');
const c1 = style.color.evaluateColor(feat(37.56, 126.97)), c2 = style.color.evaluateColor(feat(37.70, 126.97));
ok(c1.red < 0.4 && c2.red === 1, 'building 1.1 km away coloured as destroyed, 17 km away untouched');

console.log(fail ? `\n${fail} test(s) failed` : '\nall model tests passed');
process.exit(fail ? 1 : 0);
