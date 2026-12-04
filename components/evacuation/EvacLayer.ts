// Cesium layers for /evacuation: user position, 3D route ribbons, closures, hazards, shelters, guidance animation.
import type * as CesiumNS from 'cesium';
import type { EarthEngine } from '@/components/earth/engine';
import type { FC, Route, Shelter } from '@/lib/evacuation/types';
import { along } from '@/lib/evacuation/geo';

export type EvacPick = { kind: 'evac_shelter'; id: number } | { kind: 'evac_route'; idx: number };
const ROUTE_STYLE: Record<Route['kind'], { color: string; width: number; wall: number; dash: boolean }> = {
  primary: { color: '#22d3ee', width: 9, wall: 18, dash: false },
  alternative: { color: '#e2e8f0', width: 5, wall: 0, dash: true },
  other_shelter: { color: '#fbbf24', width: 5, wall: 0, dash: true },
};

function icon(fill: string, glyph: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.moveTo(32, 62);
  g.lineTo(10, 30);
  g.arc(32, 26, 22, Math.PI * 0.85, Math.PI * 0.15);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = '#0b1220';
  g.stroke();
  g.fillStyle = '#0b1220';
  g.font = 'bold 26px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(glyph, 32, 27);
  return c;
}

export class EvacLayer {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private me: CesiumNS.Entity | null = null;
  private routeEnts: CesiumNS.Entity[] = [];
  private shelterEnts: CesiumNS.Entity[] = [];
  private overlay: CesiumNS.Entity[] = [];
  private guide: CesiumNS.Entity | null = null;
  private raf = 0;
  private icons: Record<string, HTMLCanvasElement> = {};

  constructor(eng: EarthEngine) {
    this.C = eng.C;
    this.v = eng.v;
    this.icons = { ok: icon('#22c55e', '✓'), unknown: icon('#f59e0b', '?'), no: icon('#64748b', '✕'), chosen: icon('#22d3ee', '★') };
  }

  private req() {
    if (!this.v.isDestroyed()) this.v.scene.requestRender();
  }

  setMe(p: { lat: number; lon: number } | null, accuracy?: number | null) {
    const C = this.C;
    if (this.me) this.v.entities.remove(this.me);
    this.me = null;
    if (!p) return this.req();
    this.me = this.v.entities.add({
      position: C.Cartesian3.fromDegrees(p.lon, p.lat),
      point: { pixelSize: 16, color: C.Color.fromCssColorString('#38bdf8'), outlineColor: C.Color.WHITE, outlineWidth: 3, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      ellipse: accuracy ? { semiMajorAxis: Math.min(accuracy, 2000), semiMinorAxis: Math.min(accuracy, 2000), material: C.Color.fromCssColorString('#38bdf8').withAlpha(0.15), classificationType: C.ClassificationType.BOTH } : undefined,
      label: { text: '현재 위치', font: '600 13px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', pixelOffset: new C.Cartesian2(0, -24), showBackground: true, backgroundColor: C.Color.fromCssColorString('#0b1220').withAlpha(0.8), heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    });
    this.req();
  }

  setRoutes(routes: Route[], visible: Record<string, boolean>) {
    const C = this.C;
    this.routeEnts.forEach((e) => this.v.entities.remove(e));
    this.routeEnts = [];
    routes.forEach((r, idx) => {
      if (visible[r.kind] === false) return;
      const st = ROUTE_STYLE[r.kind];
      const pos = r.geometry.coordinates.flatMap(([x, y]) => [x, y]);
      const col = C.Color.fromCssColorString(st.color);
      this.routeEnts.push(this.v.entities.add({
        polyline: {
          positions: C.Cartesian3.fromDegreesArray(pos), width: st.width, clampToGround: true,
          material: st.dash ? new C.PolylineDashMaterialProperty({ color: col, dashLength: 20 }) : new C.PolylineGlowMaterialProperty({ color: col, glowPower: 0.25 }),
        },
        properties: { pick: { kind: 'evac_route', idx } },
      }));
      // 3D ribbon (wall) above the primary route so it stays readable among buildings
      if (st.wall) {
        this.routeEnts.push(this.v.entities.add({
          wall: { positions: C.Cartesian3.fromDegreesArray(pos), maximumHeights: Array(pos.length / 2).fill(st.wall), minimumHeights: Array(pos.length / 2).fill(0),
            material: col.withAlpha(0.28), outline: false },
        }));
      }
      // connector legs between the point and the road network are drawn thin and dotted (not a road)
      for (const leg of [r.geometry.coordinates.slice(0, 2), r.geometry.coordinates.slice(-2)]) {
        if (leg.length === 2) this.routeEnts.push(this.v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(leg.flat()), width: 2, clampToGround: true, material: new C.PolylineDashMaterialProperty({ color: C.Color.WHITE.withAlpha(0.7), dashLength: 6 }) } }));
      }
    });
    this.req();
  }

  setShelters(items: Shelter[], chosen: number | null) {
    const C = this.C;
    this.shelterEnts.forEach((e) => this.v.entities.remove(e));
    this.shelterEnts = items.map((s) => {
      const kind = s.id === chosen ? 'chosen' : !s.available || s.reachable === false ? 'no' : s.notes.some((n) => n.includes('미확인')) ? 'unknown' : 'ok';
      return this.v.entities.add({
        position: C.Cartesian3.fromDegrees(s.lon, s.lat),
        billboard: { image: this.icons[kind], width: 36, height: 36, verticalOrigin: C.VerticalOrigin.BOTTOM, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        label: { text: s.name, font: '600 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', pixelOffset: new C.Cartesian2(0, -44), showBackground: true,
          backgroundColor: C.Color.fromCssColorString(kind === 'no' ? '#334155' : '#0b1220').withAlpha(0.8), heightReference: C.HeightReference.CLAMP_TO_GROUND,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 12000), disableDepthTestDistance: Number.POSITIVE_INFINITY },
        properties: { pick: { kind: 'evac_shelter', id: s.id } },
      });
    });
    this.req();
  }

  setOverlays(closures: FC | null, hazards: FC | null) {
    const C = this.C;
    this.overlay.forEach((e) => this.v.entities.remove(e));
    this.overlay = [];
    const ring = (g: { type: string; coordinates: unknown }) => {
      const polys = g.type === 'Polygon' ? [g.coordinates as number[][][]] : g.type === 'MultiPolygon' ? (g.coordinates as number[][][][]) : [];
      return polys.map((p) => p[0].flat());
    };
    for (const f of hazards?.features ?? []) {
      const p = f.properties as { severity: string; verified: boolean; title: string };
      const col = C.Color.fromCssColorString(p.severity === 'avoid' && p.verified ? '#ef4444' : '#f97316');
      for (const r of ring(f.geometry)) {
        this.overlay.push(this.v.entities.add({
          polygon: { hierarchy: C.Cartesian3.fromDegreesArray(r), material: p.verified ? col.withAlpha(0.32) : new C.StripeMaterialProperty({ evenColor: col.withAlpha(0.4), oddColor: col.withAlpha(0.05), repeat: 24 }), classificationType: C.ClassificationType.BOTH },
        }));
        this.overlay.push(this.v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(r), width: 2.5, clampToGround: true, material: col } }));
      }
    }
    for (const f of closures?.features ?? []) {
      const p = f.properties as { official: boolean };
      const col = C.Color.fromCssColorString(p.official ? '#dc2626' : '#fb7185');
      const lines = f.geometry.type === 'LineString' ? [(f.geometry.coordinates as number[][]).flat()] : f.geometry.type === 'MultiLineString' ? (f.geometry.coordinates as number[][][]).map((l) => l.flat()) : ring(f.geometry);
      for (const l of lines) {
        this.overlay.push(this.v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(l), width: 7, clampToGround: true, material: new C.PolylineDashMaterialProperty({ color: col, gapColor: C.Color.WHITE.withAlpha(0.9), dashLength: 14 }) } }));
      }
    }
    this.req();
  }

  /** Moving marker along the primary route (loops every `seconds`). */
  animate(route: Route | null, on: boolean, seconds = 12) {
    const C = this.C;
    cancelAnimationFrame(this.raf);
    if (this.guide) this.v.entities.remove(this.guide);
    this.guide = null;
    if (!route || !on) return this.req();
    const coords = route.geometry.coordinates;
    let f = 0;
    const t0 = performance.now();
    this.guide = this.v.entities.add({
      position: new C.CallbackPositionProperty(() => {
        const [x, y] = along(coords, f);
        return C.Cartesian3.fromDegrees(x, y, 6);
      }, false) as unknown as CesiumNS.PositionProperty,
      point: { pixelSize: 13, color: C.Color.WHITE, outlineColor: C.Color.fromCssColorString('#22d3ee'), outlineWidth: 4, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    });
    const tick = (now: number) => {
      f = ((now - t0) / 1000 / seconds) % 1;
      this.req();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  pick(id: unknown): EvacPick | null {
    const e = id as CesiumNS.Entity | undefined;
    const p = e?.properties?.pick?.getValue(this.C.JulianDate.now());
    return p && typeof p === 'object' && 'kind' in p ? (p as EvacPick) : null;
  }

  frame(points: [number, number][]) {
    if (!points.length) return;
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const pad = 0.004;
    this.v.camera.flyTo({ destination: this.C.Rectangle.fromDegrees(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad), duration: 1.4 });
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    if (this.v.isDestroyed()) return;
    [...this.routeEnts, ...this.shelterEnts, ...this.overlay].forEach((e) => this.v.entities.remove(e));
    if (this.me) this.v.entities.remove(this.me);
    if (this.guide) this.v.entities.remove(this.guide);
  }
}
