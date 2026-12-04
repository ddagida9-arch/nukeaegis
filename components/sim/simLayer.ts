// Draws the simulation on the Cesium globe: effect domes and rings, fireball, mushroom cloud,
// fallout overlay, shelters, observer, route — and colours real OSM 3D buildings by damage.
import type * as CesiumNS from 'cesium';
import type { EarthEngine } from '@/components/earth/engine';
import { EFFECT_COLORS, EFFECT_KEYS, PLUME_COLORS, STYPES, type SimModel } from '@/lib/sim/model';

type Lbl = (k: string) => string;

export class SimLayer {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private ents: CesiumNS.Entity[] = [];
  private points: CesiumNS.PointPrimitiveCollection | null = null;
  private plumeEnt: CesiumNS.Entity | null = null;
  private plumeCanvas: HTMLCanvasElement;
  private lastPlume = -1;
  private lastStyleKey = '';
  private ground = 0;
  // state read by CallbackProperties
  t = -1;
  det = false;
  sel = -1;

  constructor(private eng: EarthEngine, private m: SimModel, private label: Lbl) {
    this.C = eng.C;
    this.v = eng.v;
    this.plumeCanvas = document.createElement('canvas');
    this.plumeCanvas.width = this.plumeCanvas.height = 320;
  }

  private ll(x: number, z: number, h = 0) {
    const p = this.m.toLL(x, z);
    return this.C.Cartesian3.fromDegrees(p.lng, p.lat, h);
  }
  private add(e: CesiumNS.Entity.ConstructorOptions) {
    const ent = this.v.entities.add(e);
    this.ents.push(ent);
    return ent;
  }

  clear() {
    this.ents.forEach((e) => this.v.entities.remove(e));
    this.ents = [];
    this.plumeEnt = null;
    if (this.points) {
      this.v.scene.primitives.remove(this.points);
      this.points = null;
    }
    const osm = this.eng.osmTileset;
    if (osm) osm.style = undefined as unknown as CesiumNS.Cesium3DTileStyle;
    this.lastStyleKey = '';
  }
  destroy() {
    this.clear();
  }

  /** (Re)build every simulation graphic for the model's current scenario. */
  async build() {
    const { C, m } = this;
    this.clear();
    this.ground = 0;
    try {
      if (this.eng.ionOk) {
        const s = await Promise.race([
          C.sampleTerrainMostDetailed(this.v.terrainProvider, [C.Cartographic.fromDegrees(m.sc.lng, m.sc.lat)]),
          new Promise<null>((r) => setTimeout(() => r(null), 2500)),
        ]);
        const h = s?.[0]?.height;
        if (h !== undefined && Number.isFinite(h)) this.ground = h;
      }
    } catch {
      /* sea level */
    }
    const gz = C.Cartesian3.fromDegrees(m.sc.lng, m.sc.lat, this.ground);
    const E = m.E;

    // ground zero marker
    this.add({
      position: gz,
      point: { pixelSize: 10, color: C.Color.fromCssColorString('#f2b33d'), outlineColor: C.Color.BLACK, outlineWidth: 2, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    });

    // effect rings (always visible as a plan before detonation) + labels + expanding domes
    // Labels: every ring is labelled where it crosses the same bearing (east of ground zero), and each label gets
    // its own fixed vertical slot in screen space (largest ring on top). Rings with similar radii (small yields,
    // or zoomed out) used to put their labels on top of each other; with one slot per ring they never overlap.
    const ringKeys = EFFECT_KEYS.filter((k) => k !== 'fb').slice().sort((a, b) => E[b] - E[a]);
    const slot = (k: string) => (ringKeys.indexOf(k as typeof ringKeys[number]) - (ringKeys.length - 1) / 2) * 24;
    for (const k of EFFECT_KEYS) {
      const R = E[k], col = C.Color.fromCssColorString(EFFECT_COLORS[k]);
      if (k !== 'fb') {
        const pts: CesiumNS.Cartesian3[] = [];
        for (let i = 0; i <= 128; i++) {
          const a = (i / 128) * Math.PI * 2;
          pts.push(this.ll(Math.cos(a) * R, Math.sin(a) * R));
        }
        const reached = () => !this.det || k === 'th' || k === 'rad' || m.shockR(this.t) >= R;
        this.add({ polyline: { positions: pts, width: 2.5, clampToGround: true, material: col.withAlpha(0.95), show: new C.CallbackProperty(reached, false) as unknown as CesiumNS.Property } });
        this.add({
          position: this.ll(R, 0, 0),
          label: {
            text: `${this.label(k)} · ${R < 10 ? R.toFixed(2) : R.toFixed(1)} km`,
            font: '600 13px sans-serif',
            horizontalOrigin: C.HorizontalOrigin.LEFT,
            verticalOrigin: C.VerticalOrigin.CENTER,
            pixelOffset: new C.Cartesian2(10, slot(k)),
            fillColor: C.Color.WHITE,
            outlineColor: C.Color.BLACK,
            outlineWidth: 3,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            showBackground: true,
            backgroundColor: C.Color.BLACK.withAlpha(0.55),
            heightReference: C.HeightReference.CLAMP_TO_GROUND,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            show: new C.CallbackProperty(reached, false) as unknown as CesiumNS.Property,
          },
        });
      }
      // dome (fireball is a full glowing sphere; others are flattened hemispheres)
      const isFb = k === 'fb';
      const radius = () => {
        if (!this.det || this.t < 0) return 0;
        if (isFb) return R * Math.min(1, 0.35 + this.t / 1.2);
        if (k === 'th' || k === 'rad') return R;
        return Math.min(R, m.shockR(this.t));
      };
      this.add({
        position: gz,
        ellipsoid: {
          radii: new C.CallbackProperty(() => {
            const r = Math.max(1, radius() * 1000);
            return new C.Cartesian3(r, r, isFb ? r : r * 0.55);
          }, false) as unknown as CesiumNS.Property,
          maximumCone: isFb ? Math.PI : Math.PI / 2,
          material: new C.ColorMaterialProperty(
            new C.CallbackProperty(() => {
              if (isFb) return C.Color.fromCssColorString('#fff1b8').withAlpha(Math.max(0, 0.95 - this.t / 12));
              const growing = m.shockR(this.t) < R && k !== 'th' && k !== 'rad';
              return col.withAlpha(growing ? 0.2 : 0.08);
            }, false),
          ),
          outline: false,
          show: new C.CallbackProperty(() => this.det && this.t >= 0 && (!isFb || this.t < 12) && radius() > 0.001, false) as unknown as CesiumNS.Property,
        },
      });
    }

    // mushroom cloud: stem + cap that rise, widen and drift downwind
    const cloud = () => {
      const t = this.t, Ht = E.cloud;
      const top = Math.max(E.fb * 2, Ht * (1 - Math.exp(-t / 150)));
      const capR = Math.max(E.fb, 0.5 * Ht * (1 - Math.exp(-t / 240)));
      const drift = t > 300 ? (m.sc.wind * (t - 300)) / 3600 : 0;
      return { top, capR, drift };
    };
    const cloudShow = () => this.det && this.t >= 1 && this.t < 6 * 3600;
    const cloudCol = () => {
      const heat = Math.max(0, 1 - this.t / 40), fade = this.t > 3600 ? Math.max(0, 1 - (this.t - 3600) / (5 * 3600)) : 1;
      return new C.Color(0.55 + heat * 0.45, 0.5 + heat * 0.25, 0.47, 0.78 * fade);
    };
    this.add({
      position: new C.CallbackProperty(() => {
        const c = cloud();
        return this.ll(m.DW.dx * c.drift * 0.4, m.DW.dz * c.drift * 0.4, this.ground + (c.top * 1000) / 2);
      }, false) as unknown as CesiumNS.PositionProperty,
      cylinder: {
        length: new C.CallbackProperty(() => cloud().top * 1000, false) as unknown as CesiumNS.Property,
        topRadius: new C.CallbackProperty(() => cloud().capR * 0.22 * 1000, false) as unknown as CesiumNS.Property,
        bottomRadius: new C.CallbackProperty(() => cloud().capR * 0.3 * 1000, false) as unknown as CesiumNS.Property,
        material: new C.ColorMaterialProperty(new C.CallbackProperty(cloudCol, false)),
        show: new C.CallbackProperty(cloudShow, false) as unknown as CesiumNS.Property,
      },
    });
    this.add({
      position: new C.CallbackProperty(() => {
        const c = cloud();
        return this.ll(m.DW.dx * c.drift, m.DW.dz * c.drift, this.ground + c.top * 1000);
      }, false) as unknown as CesiumNS.PositionProperty,
      ellipsoid: {
        radii: new C.CallbackProperty(() => {
          const c = cloud();
          return new C.Cartesian3(c.capR * 1000, c.capR * 1000, c.capR * 400);
        }, false) as unknown as CesiumNS.Property,
        material: new C.ColorMaterialProperty(new C.CallbackProperty(cloudCol, false)),
        show: new C.CallbackProperty(cloudShow, false) as unknown as CesiumNS.Property,
      },
    });

    // fallout overlay draped on terrain and 3D tiles
    const H = m.H, nw = m.toLL(-H, -H), se = m.toLL(H, H);
    this.plumeEnt = this.add({
      rectangle: {
        coordinates: C.Rectangle.fromDegrees(nw.lng, se.lat, se.lng, nw.lat),
        material: new C.ImageMaterialProperty({ image: this.blankPng(), transparent: true }),
        classificationType: C.ClassificationType.BOTH,
      },
    });
    this.lastPlume = -1;

    // observer, route to the recommended shelter, crosswind escape arrow
    this.add({
      id: 'sim-observer',
      position: new C.CallbackProperty(() => this.ll(m.obs.x, m.obs.z), false) as unknown as CesiumNS.PositionProperty,
      point: { pixelSize: 14, color: C.Color.fromCssColorString('#3fd0b5'), outlineColor: C.Color.WHITE, outlineWidth: 2, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      label: {
        text: this.label('obs'),
        font: '600 13px sans-serif',
        fillColor: C.Color.fromCssColorString('#3fd0b5'),
        outlineColor: C.Color.BLACK,
        outlineWidth: 3,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new C.Cartesian2(0, -22),
        heightReference: C.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    this.add({
      polyline: {
        positions: new C.CallbackProperty(() => {
          const b = m.A?.O?.best;
          return b ? [this.ll(m.obs.x, m.obs.z), this.ll(b.s.x, b.s.z)] : [];
        }, false) as unknown as CesiumNS.Property,
        width: 4,
        clampToGround: true,
        material: new C.PolylineDashMaterialProperty({ color: C.Color.fromCssColorString('#3fd0b5'), dashLength: 14 }),
      },
    });
    this.add({
      polyline: {
        positions: new C.CallbackProperty(() => {
          const O = m.A?.O;
          if (!O || m.sc.air || O.R1 < 1) return [];
          const yc = m.obs.x * m.DW.px + m.obs.z * m.DW.pz, sg = yc >= 0 ? 1 : -1, L = Math.max(1, m.H * 0.06);
          return [this.ll(m.obs.x, m.obs.z, this.ground + 60), this.ll(m.obs.x + m.DW.px * sg * L, m.obs.z + m.DW.pz * sg * L, this.ground + 60)];
        }, false) as unknown as CesiumNS.Property,
        width: 14,
        material: new C.PolylineArrowMaterialProperty(C.Color.fromCssColorString('#dfe85a')),
      },
    });

    this.buildShelters();
    this.update(this.t, this.det, true);
  }

  private blankPng() {
    const c = document.createElement('canvas');
    c.width = c.height = 2;
    return c.toDataURL();
  }

  buildShelters() {
    const { C, m } = this;
    if (this.points) this.v.scene.primitives.remove(this.points);
    const pc = new C.PointPrimitiveCollection();
    m.shelters.forEach((s, i) => {
      const p = m.toLL(s.x, s.z);
      pc.add({ id: { shelter: i }, position: C.Cartesian3.fromDegrees(p.lng, p.lat, this.ground + 15), pixelSize: 7, color: C.Color.fromCssColorString(STYPES[s.type].col), outlineColor: C.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Number.POSITIVE_INFINITY });
    });
    this.v.scene.primitives.add(pc);
    this.points = pc;
    this.colorShelters();
  }
  colorShelters() {
    const { C, m } = this;
    if (!this.points) return;
    for (let i = 0; i < this.points.length; i++) {
      const s = m.shelters[i], pt = this.points.get(i);
      if (!s) continue;
      const st = this.det ? s.st : 0;
      pt.color = i === this.sel ? C.Color.WHITE : C.Color.fromCssColorString(st === 2 ? '#7a2a2a' : st === 1 ? '#f2b33d' : STYPES[s.type].col);
      pt.pixelSize = i === this.sel ? 13 : 7;
    }
    this.v.scene.requestRender();
  }

  /** Advance the visual state to time t (seconds after detonation). */
  update(t: number, det: boolean, force = false) {
    this.t = t;
    this.det = det;
    const hrs = det ? t / 3600 : 0;
    // fallout overlay: redraw when time moved enough
    if (force || Math.abs(hrs - this.lastPlume) > 0.003 || (hrs > 1 && Math.abs(Math.log(hrs / Math.max(1e-6, this.lastPlume))) > 0.04)) {
      this.drawPlume(hrs);
      this.lastPlume = hrs;
    }
    this.styleBuildings();
    this.colorShelters();
    this.v.scene.requestRender();
  }

  private drawPlume(hrs: number) {
    const { m } = this;
    const cv = this.plumeCanvas, N = cv.width, g = cv.getContext('2d');
    if (!g || !this.plumeEnt?.rectangle) return;
    const img = g.createImageData(N, N), d = img.data;
    if (this.det && !m.sc.air && hrs > 0) {
      const H = m.H;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const x = -H + ((i + 0.5) / N) * 2 * H, z = -H + ((j + 0.5) / N) * 2 * H;
          const rate = m.rateAt(x, z, hrs);
          if (rate < 1) continue;
          for (const [th, c] of PLUME_COLORS)
            if (rate >= th) {
              const o = (j * N + i) * 4;
              d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = th >= 10 ? 150 : 90;
              break;
            }
        }
    }
    g.putImageData(img, 0, 0);
    this.plumeEnt.rectangle.material = new this.C.ImageMaterialProperty({ image: cv.toDataURL(), transparent: true });
  }

  /** Colour OSM buildings by blast damage as the shock front passes (needs Cesium OSM Buildings). */
  private styleBuildings() {
    const { C, m } = this;
    const osm = this.eng.osmTileset;
    if (!osm) return;
    if (!this.det || this.t < 0) {
      if (this.lastStyleKey !== 'none') {
        osm.style = new C.Cesium3DTileStyle({ color: "color('#ffffff')" });
        this.lastStyleKey = 'none';
      }
      return;
    }
    const sr = m.shockR(this.t), E = m.E;
    const r5 = Math.min(sr, E.p5), r2 = Math.min(sr, m.rForPsi(2)), rf = E.fb, rth = this.t >= 0 ? E.th : 0;
    const key = `${r5.toFixed(2)}|${r2.toFixed(2)}|${rth.toFixed(2)}`;
    if (key === this.lastStyleKey) return;
    this.lastStyleKey = key;
    const k = (111.32 * Math.cos((m.sc.lat * Math.PI) / 180)).toFixed(4);
    const d = `sqrt(pow((\${feature['cesium#longitude']} - ${m.sc.lng}) * ${k}, 2.0) + pow((\${feature['cesium#latitude']} - ${m.sc.lat}) * 110.574, 2.0))`;
    osm.style = new C.Cesium3DTileStyle({
      show: `${d} > ${rf.toFixed(3)}`,
      color: {
        conditions: [
          [`${d} < ${r5.toFixed(3)}`, "color('#4a2420')"],
          [`${d} < ${r2.toFixed(3)}`, "color('#9a6a48')"],
          [`${d} < ${rth.toFixed(3)}`, "color('#ff9a4a')"],
          ['true', "color('#ffffff')"],
        ],
      },
    });
  }
}
