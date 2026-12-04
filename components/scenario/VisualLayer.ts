// VISUAL-EFFECT layer of the education scenario: fireball glow, shock-wave ring, mushroom cloud, dust,
// virtual city. Every primitive created here is presentation only and lives in its own collections so it
// can never be confused with (or mixed into) the model-output hazard layers (see ModelLayers.ts).
import type * as CesiumNS from 'cesium';
import type { EarthEngine } from '@/components/earth/engine';
import type { ScenarioSettings } from '@/lib/scenario/types';
import { BASE, VISUAL_SCALE, cameraFor, cloud, dust, fireball, shockRing, virtualCity } from '@/lib/scenario/visual';

type Puff = { kind: 'cap' | 'stem' | 'skirt'; a: number; b: number; r: number; size: number; jitter: number };

function puffImage() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return c;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
}

export class VisualLayer {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private puffs: Puff[] = [];
  private bb: CesiumNS.BillboardCollection;
  private ents: CesiumNS.Entity[] = [];
  private city: CesiumNS.Primitive | null = null;
  private enu: CesiumNS.Matrix4 | null = null;
  private s: ScenarioSettings | null = null;
  private ground = 0;
  private t = -1e9;
  private night = false;

  constructor(private eng: EarthEngine) {
    this.C = eng.C;
    this.v = eng.v;
    this.bb = this.v.scene.primitives.add(new this.C.BillboardCollection({ blendOption: this.C.BlendOption.TRANSLUCENT }));
    const r = rng(42);
    const img = puffImage();
    for (let i = 0; i < 260; i++) this.puffs.push({ kind: 'cap', a: r() * Math.PI * 2, b: r() * Math.PI * 2, r: Math.sqrt(r()), size: 0.7 + r() * 0.7, jitter: r() });
    for (let i = 0; i < 46; i++) this.puffs.push({ kind: 'skirt', a: r() * Math.PI * 2, b: r(), r: 0.8 + r() * 0.35, size: 0.6 + r() * 0.5, jitter: r() });
    for (let i = 0; i < 90; i++) this.puffs.push({ kind: 'stem', a: r() * Math.PI * 2, b: r(), r: Math.sqrt(r()), size: 0.7 + r() * 0.6, jitter: r() });
    for (const _ of this.puffs) this.bb.add({ image: img, show: false, sizeInMeters: true, position: this.C.Cartesian3.ZERO });
  }

  /** Place the scene. `ground` = terrain height (m) at the location. */
  setScene(s: ScenarioSettings, ground: number, night: boolean) {
    const C = this.C;
    this.s = s;
    this.ground = ground;
    this.night = night;
    this.enu = C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(s.location.lon, s.location.lat, ground));
    this.ents.forEach((e) => this.v.entities.remove(e));
    this.ents = [];
    if (this.city) {
      this.v.scene.primitives.remove(this.city);
      this.city = null;
    }
    if (s.location.virtual_city) this.buildCity();
    const at = C.Cartesian3.fromDegrees(s.location.lon, s.location.lat, ground + 2);
    this.ents.push(this.v.entities.add({
      position: at,
      point: { pixelSize: 9, color: C.Color.fromCssColorString('#fbbf24'), outlineColor: C.Color.BLACK, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      label: {
        text: `${s.location.virtual_city ? '가상도시 · ' : ''}가상 폭발 지점 (교육용)`, font: '600 13px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fillColor: C.Color.WHITE,
        showBackground: true, backgroundColor: C.Color.fromCssColorString('#0b1220').withAlpha(0.8), pixelOffset: new C.Cartesian2(0, -22),
        disableDepthTestDistance: Number.POSITIVE_INFINITY, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 400_000),
      },
    }));
    this.buildEffects();
    this.update(this.t);
  }

  private local(x: number, y: number, z: number, out = new this.C.Cartesian3()) {
    return this.C.Matrix4.multiplyByPoint(this.enu!, new this.C.Cartesian3(x, y, z), out);
  }

  private buildCity() {
    const C = this.C;
    const inst = virtualCity().map((b) => new C.GeometryInstance({
      geometry: C.BoxGeometry.fromDimensions({ vertexFormat: C.PerInstanceColorAppearance.VERTEX_FORMAT, dimensions: new C.Cartesian3(b.w, b.d, b.h) }),
      modelMatrix: C.Matrix4.multiplyByTranslation(this.enu!, new C.Cartesian3(b.x, b.y, b.h / 2 - 1), new C.Matrix4()),
      attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(new C.Color(0.62 * b.shade + 0.1, 0.66 * b.shade + 0.1, 0.72 * b.shade + 0.12, 1)) },
    }));
    this.city = this.v.scene.primitives.add(new C.Primitive({ geometryInstances: inst, appearance: new C.PerInstanceColorAppearance({ closed: true, translucent: false }), asynchronous: true }));
    this.ents.push(this.v.entities.add({
      position: this.local(0, -2900, 40),
      label: { text: '가상도시 — 실제 도시가 아닌 교육용 절차 생성 건물', font: '12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fillColor: C.Color.fromCssColorString('#cbd5e1'),
        showBackground: true, backgroundColor: C.Color.fromCssColorString('#0b1220').withAlpha(0.7), distanceDisplayCondition: new C.DistanceDisplayCondition(0, 120_000) },
    }));
  }

  private buildEffects() {
    const C = this.C;
    const s = this.s!;
    const fb = () => fireball(this.t, s.visual_class, s.burst);
    // fireball glow
    this.ents.push(this.v.entities.add({
      position: new C.CallbackPositionProperty(() => this.local(0, 0, fb().centerAgl), false) as unknown as CesiumNS.PositionProperty,
      ellipsoid: {
        radii: new C.CallbackProperty(() => { const r = fb().radius; return new C.Cartesian3(r, r, r * 0.92); }, false) as unknown as CesiumNS.Property,
        material: new C.ColorMaterialProperty(new C.CallbackProperty(() => {
          const g = fb().glow;
          return C.Color.fromCssColorString(g > 0.5 ? '#fff7d6' : '#ffb15c').withAlpha(Math.min(0.95, g * 1.1));
        }, false)),
        show: new C.CallbackProperty(() => fb().show, false) as unknown as CesiumNS.Property,
      },
    }));
    // shock-wave ring (illustration)
    const ringPos = () => {
      const r = shockRing(this.t, s.visual_class).radius;
      const pts: CesiumNS.Cartesian3[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(this.local(Math.cos(a) * r, Math.sin(a) * r, 25));
      }
      return pts;
    };
    this.ents.push(this.v.entities.add({
      polyline: {
        positions: new C.CallbackProperty(ringPos, false) as unknown as CesiumNS.Property,
        width: 10,
        material: new C.PolylineGlowMaterialProperty({
          glowPower: 0.35,
          color: new C.CallbackProperty(() => C.Color.fromCssColorString('#e0f2fe').withAlpha(shockRing(this.t, s.visual_class).alpha), false) as unknown as CesiumNS.Property,
        }),
        show: new C.CallbackProperty(() => shockRing(this.t, s.visual_class).show, false) as unknown as CesiumNS.Property,
      },
    }));
    if (s.burst === 'surface') {
      this.ents.push(this.v.entities.add({
        position: this.local(0, 0, 0),
        ellipse: {
          semiMajorAxis: new C.CallbackProperty(() => dust(this.t, s.visual_class).radius, false) as unknown as CesiumNS.Property,
          semiMinorAxis: new C.CallbackProperty(() => dust(this.t, s.visual_class).radius, false) as unknown as CesiumNS.Property,
          material: new C.ColorMaterialProperty(new C.CallbackProperty(() => C.Color.fromCssColorString('#8a6a48').withAlpha(dust(this.t, s.visual_class).alpha), false)),
          classificationType: C.ClassificationType.BOTH,
          show: new C.CallbackProperty(() => dust(this.t, s.visual_class).show, false) as unknown as CesiumNS.Property,
        },
      }));
    }
  }

  /** Advance the visuals to scene time t (seconds after the illustrated detonation). */
  update(t: number) {
    this.t = t;
    const C = this.C;
    const s = this.s;
    if (!s || !this.enu) return;
    const cl = cloud(t, s.visual_class, s.burst);
    const sc = VISUAL_SCALE[s.visual_class];
    const wind = ((s.wind_to_deg ?? 90) * Math.PI) / 180;
    const dx = Math.sin(wind), dy = Math.cos(wind);
    const tmp = new C.Cartesian3();
    const n = this.puffs.length;
    for (let i = 0; i < n; i++) {
      const p = this.puffs[i];
      const b = this.bb.get(i);
      if (!cl.show) {
        b.show = false;
        continue;
      }
      let x = 0, y = 0, z = 0, size = 0, warm = 0;
      const wob = Math.sin(t * 0.05 + p.jitter * 20) * 0.04;
      if (p.kind === 'cap') {
        // torus-like cap: ring of radius 0.62·R with a rounded top
        const ringR = cl.capR * (0.55 + 0.45 * p.r) * (1 + wob);
        const tube = cl.capThick * 0.5;
        x = Math.cos(p.a) * (ringR * 0.75 + Math.cos(p.b) * tube);
        y = Math.sin(p.a) * (ringR * 0.75 + Math.cos(p.b) * tube);
        z = cl.capCenter + Math.sin(p.b) * tube * 0.9 + (1 - p.r) * tube * 0.6;
        size = cl.capR * 0.42 * p.size;
        warm = Math.max(0, -Math.sin(p.b)) * cl.glow;
      } else if (p.kind === 'skirt') {
        const rr = cl.capR * 0.5 * p.r;
        x = Math.cos(p.a) * rr;
        y = Math.sin(p.a) * rr;
        z = cl.capCenter - cl.capThick * (0.45 + 0.35 * p.b);
        size = cl.capR * 0.32 * p.size;
        warm = cl.glow;
      } else {
        const h = p.b * Math.max(0, cl.stemTop);
        const widen = 1 + (s.burst === 'surface' ? 1.6 : 0.6) * Math.max(0, 1 - h / 1200 / sc);
        const rr = cl.stemR * p.r * widen;
        x = Math.cos(p.a) * rr;
        y = Math.sin(p.a) * rr;
        z = h;
        size = cl.stemR * 1.5 * p.size * widen;
        warm = cl.glow * (1 - p.b);
      }
      // downwind drift grows with height (upper cloud moves first)
      const d = cl.drift * (0.4 + 0.6 * Math.min(1, z / (BASE.capTopM * sc)));
      x += dx * d;
      y += dy * d;
      b.position = this.local(x, y, z, tmp);
      b.width = b.height = Math.max(60, size);
      const a = cl.opacity * (p.kind === 'stem' ? cl.stemOpacity : 1) * 0.85;
      const base = this.night ? [0.38, 0.37, 0.4] : s.burst === 'surface' ? [0.72, 0.66, 0.6] : [0.86, 0.85, 0.84];
      const w = Math.min(1, warm * 1.4);
      b.color = new C.Color(base[0] + (1 - base[0]) * w, base[1] + (0.62 - base[1]) * w, base[2] + (0.25 - base[2]) * w, a);
      b.show = a > 0.01;
    }
    if (!this.v.isDestroyed()) this.v.scene.requestRender();
  }

  /** Frame the camera for a mode. Ground mode looks at the cloud from street level. */
  async applyCamera(mode: 'map' | 'orbit' | 'ground', duration = 1.6) {
    const C = this.C;
    const s = this.s;
    if (!s || !this.enu) return;
    const cam = cameraFor(mode, s.visual_class);
    const sc = VISUAL_SCALE[s.visual_class];
    if ('range' in cam) {
      const target = this.local(0, 0, mode === 'map' ? 0 : BASE.capTopM * sc * 0.35);
      this.v.camera.flyToBoundingSphere(new C.BoundingSphere(target, 1), {
        offset: new C.HeadingPitchRange(C.Math.toRadians(cam.heading), C.Math.toRadians(cam.pitch), cam.range), duration,
      });
      return;
    }
    const br = (cam.bearingFrom * Math.PI) / 180;
    const ex = Math.sin(br) * cam.distance, ey = Math.cos(br) * cam.distance;
    // aim at where the (drifting) cloud is a few minutes in, so the whole lesson stays in frame
    const w = ((s.wind_to_deg ?? 90) * Math.PI) / 180;
    const dr = cloud(600, s.visual_class, s.burst).drift * 0.7;
    const heading = Math.atan2(Math.sin(w) * dr - ex, Math.cos(w) * dr - ey);
    const eye = this.local(ex, ey, 0);
    const carto = C.Cartographic.fromCartesian(eye);
    let h = this.ground;
    try {
      const smp = await Promise.race([
        C.sampleTerrainMostDetailed(this.v.terrainProvider, [carto.clone()]),
        new Promise<null>((r) => setTimeout(() => r(null), 3000)),
      ]);
      if (smp && Number.isFinite(smp[0].height)) h = smp[0].height;
    } catch {
      /* ellipsoid terrain */
    }
    this.v.camera.flyTo({
      destination: C.Cartesian3.fromRadians(carto.longitude, carto.latitude, h + cam.eye),
      orientation: { heading, pitch: C.Math.toRadians(cam.pitch), roll: 0 },
      duration,
    });
  }

  /** Layer switch of the integrated screen: hide/show every visual object without losing the scene state. */
  setVisible(on: boolean) {
    if (this.v.isDestroyed()) return;
    this.bb.show = on;
    if (this.city) this.city.show = on;
    this.ents.forEach((e) => (e.show = on));
    this.v.scene.requestRender();
  }

  setAnimating(on: boolean) {
    if (!this.v.isDestroyed()) this.v.scene.requestRenderMode = !on;
  }

  destroy() {
    if (this.v.isDestroyed()) return;
    this.ents.forEach((e) => this.v.entities.remove(e));
    if (this.city) this.v.scene.primitives.remove(this.city);
    this.v.scene.primitives.remove(this.bb);
    this.v.scene.requestRenderMode = true;
  }
}
