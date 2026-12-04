// Cesium drawing for the command center: borders, capitals, event markers (risk colours), wind particles,
// temperature grid, shelters, watch areas and the selected-place marker. All primitives are batched.
import type * as CesiumNS from 'cesium';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { EarthEngine } from '@/components/earth/engine';
import type { GridPoint, MonitorEvent, Shelter } from '@/lib/monitor/types';
import { RISK_COLORS } from './i18n';

type Ring = [number, number][];
type CountryShape = { ccn3: string; name: string; bbox: [number, number, number, number]; polys: Ring[][] };
export type PickId = { kind: 'event'; id: string | number } | { kind: 'shelter'; id: number } | { kind: 'city'; name: string; lat: number; lon: number };

export class MonitorLayer {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private borders: CesiumNS.GroundPolylinePrimitive | CesiumNS.Primitive | null = null;
  private shapes: CountryShape[] = [];
  private capPoints: CesiumNS.PointPrimitiveCollection;
  private capLabels: CesiumNS.LabelCollection;
  private evPoints: CesiumNS.PointPrimitiveCollection;
  private evLabels: CesiumNS.LabelCollection;
  private shPoints: CesiumNS.PointPrimitiveCollection;
  private wind: CesiumNS.PolylineCollection;
  private windOn = false;
  private particles: { lat: number; lon: number; age: number; max: number; line: CesiumNS.Polyline }[] = [];
  private gridU: Float32Array | null = null;
  private gridV: Float32Array | null = null;
  private gridMeta = { latMin: -60, step: 15, nLat: 10, nLon: 24 };
  private windRemove: (() => void) | null = null;
  private tempEntities: CesiumNS.Entity[] = [];
  private watchEntities: CesiumNS.Entity[] = [];
  private marker: CesiumNS.Entity | null = null;
  private events: MonitorEvent[] = [];
  private selected: string | number | null = null;

  constructor(private eng: EarthEngine) {
    this.C = eng.C;
    this.v = eng.v;
    const p = this.v.scene.primitives;
    this.capPoints = p.add(new this.C.PointPrimitiveCollection());
    this.capLabels = p.add(new this.C.LabelCollection());
    this.shPoints = p.add(new this.C.PointPrimitiveCollection());
    this.wind = p.add(new this.C.PolylineCollection());
    this.evPoints = p.add(new this.C.PointPrimitiveCollection());
    this.evLabels = p.add(new this.C.LabelCollection());
  }

  private render() {
    if (!this.v.isDestroyed()) this.v.scene.requestRender();
  }

  /* ---------------- borders + country lookup ---------------- */
  async loadCountries(): Promise<void> {
    if (this.shapes.length) return;
    const topo = (await (await fetch('/geo/countries-110m.json')).json()) as Topology;
    const obj = topo.objects.countries as GeometryCollection<{ name: string }>;
    const fc = feature(topo, obj) as unknown as { features: { id: string; properties: { name: string }; geometry: { type: string; coordinates: unknown } | null }[] };
    for (const f of fc.features) {
      if (!f.geometry) continue;
      const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as Ring[][];
      let w = 180, s = 90, e = -180, n = -90;
      for (const poly of polys) for (const [x, y] of poly[0]) {
        w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
      }
      this.shapes.push({ ccn3: String(f.id).padStart(3, '0'), name: f.properties.name, bbox: [w, s, e, n], polys });
    }
    const lines = mesh(topo, obj, (a, b) => a !== b) as unknown as { coordinates: Ring[] };
    const C = this.C;
    const instances = lines.coordinates
      .filter((l) => l.length > 1)
      .map((l) => new C.GeometryInstance({ geometry: new C.GroundPolylineGeometry({ positions: C.Cartesian3.fromDegreesArray(l.flat()), width: 1.2 }) }));
    this.borders = this.v.scene.groundPrimitives.add(
      new C.GroundPolylinePrimitive({ geometryInstances: instances, appearance: new C.PolylineMaterialAppearance({ material: C.Material.fromType('Color', { color: C.Color.fromCssColorString('#00D4FF').withAlpha(0.55) }) }), asynchronous: true }),
    );
    this.render();
  }
  setBorders(on: boolean) {
    if (this.borders) this.borders.show = on;
    this.render();
  }
  /** ISO 3166 numeric code of the country containing the point (Natural Earth 1:110m), or null. */
  countryAt(lat: number, lon: number): string | null {
    const inRing = (r: Ring) => {
      let c = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    for (const s of this.shapes) {
      if (lon < s.bbox[0] || lon > s.bbox[2] || lat < s.bbox[1] || lat > s.bbox[3]) continue;
      for (const poly of s.polys) if (inRing(poly[0]) && !poly.slice(1).some(inRing)) return s.ccn3;
    }
    return null;
  }

  /* ---------------- capitals / cities ---------------- */
  setCapitals(on: boolean, cities: { name: string; lat: number; lon: number; capital: boolean; pop: number }[]) {
    const C = this.C;
    this.capPoints.removeAll();
    this.capLabels.removeAll();
    if (on) {
      for (const c of cities) {
        const pos = C.Cartesian3.fromDegrees(c.lon, c.lat, 0);
        const far = c.capital ? 9e6 : c.pop > 3e6 ? 4e6 : 1.5e6;
        this.capPoints.add({ position: pos, pixelSize: c.capital ? 5 : 3.5, color: C.Color.fromCssColorString(c.capital ? '#F8FAFC' : '#94A3B8'), outlineColor: C.Color.BLACK, outlineWidth: 1,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, far), disableDepthTestDistance: 5e6, id: { kind: 'city', name: c.name, lat: c.lat, lon: c.lon } satisfies PickId });
        this.capLabels.add({ position: pos, text: c.name, font: `${c.capital ? 600 : 500} 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`, fillColor: C.Color.fromCssColorString(c.capital ? '#F8FAFC' : '#CBD5E1'),
          outlineColor: C.Color.fromCssColorString('#07111F'), outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(7, 0),
          horizontalOrigin: C.HorizontalOrigin.LEFT, distanceDisplayCondition: new C.DistanceDisplayCondition(0, far * 0.55), disableDepthTestDistance: 5e6 });
      }
    }
    this.render();
  }

  /* ---------------- events ---------------- */
  setEvents(events: MonitorEvent[], show: boolean) {
    this.events = events;
    this.drawEvents(show, null);
  }
  /** replay: only events up to `t` (ms) are shown; the most recent 10 % of the window glow larger */
  drawEvents(show: boolean, t: number | null, windowMs = 7 * 86400_000) {
    const C = this.C;
    this.evPoints.removeAll();
    this.evLabels.removeAll();
    if (!show) return this.render();
    const sorted = [...this.events].sort((a, b) => a.risk_level - b.risk_level);
    for (const e of sorted) {
      if (e.lat == null || e.lon == null) continue;
      const at = Date.parse(e.occurred_at);
      if (t !== null && at > t) continue;
      const fresh = t !== null && t - at < windowMs * 0.1;
      const col = C.Color.fromCssColorString(RISK_COLORS[e.risk_level]);
      const sel = this.selected !== null && String(this.selected) === String(e.id);
      const pos = C.Cartesian3.fromDegrees(e.lon, e.lat, 0);
      this.evPoints.add({
        position: pos, pixelSize: (5 + e.risk_level * 2.4) * (fresh ? 1.4 : 1) + (sel ? 6 : 0), color: col.withAlpha(e.verification === 'verified' ? 0.95 : 0.6),
        outlineColor: sel ? C.Color.WHITE : C.Color.fromCssColorString('#07111F'), outlineWidth: sel ? 3 : 1.5, disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new C.NearFarScalar(2e5, 1.25, 2e7, 0.75), id: { kind: 'event', id: e.id } satisfies PickId,
      });
      if (e.risk_level >= 4 || sel) {
        this.evLabels.add({
          position: pos, text: e.title.length > 42 ? e.title.slice(0, 41) + '…' : e.title, font: '600 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fillColor: C.Color.WHITE,
          outlineColor: C.Color.fromCssColorString('#07111F'), outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -18),
          showBackground: true, backgroundColor: C.Color.fromCssColorString('#07111F').withAlpha(0.72), backgroundPadding: new C.Cartesian2(6, 3),
          disableDepthTestDistance: Number.POSITIVE_INFINITY, distanceDisplayCondition: new C.DistanceDisplayCondition(0, sel ? 4e7 : 1.4e7),
        });
      }
    }
    this.render();
  }
  select(id: string | number | null, show: boolean, t: number | null) {
    this.selected = id;
    this.drawEvents(show, t);
  }

  /* ---------------- weather ---------------- */
  setGrid(points: GridPoint[], step = 15) {
    const lats = [...new Set(points.map((p) => p.lat))].sort((a, b) => a - b);
    const nLon = Math.round(360 / step);
    this.gridMeta = { latMin: lats[0] ?? -60, step, nLat: lats.length, nLon };
    this.gridU = new Float32Array(lats.length * nLon);
    this.gridV = new Float32Array(lats.length * nLon);
    for (const p of points) {
      const i = Math.round((p.lat - this.gridMeta.latMin) / step), j = ((Math.round((p.lon + 180) / step) % nLon) + nLon) % nLon;
      if (i < 0 || i >= lats.length || p.wind_speed_ms == null || p.wind_dir_deg == null) continue;
      const r = (p.wind_dir_deg * Math.PI) / 180; // meteorological: direction the wind blows FROM
      this.gridU[i * nLon + j] = -p.wind_speed_ms * Math.sin(r);
      this.gridV[i * nLon + j] = -p.wind_speed_ms * Math.cos(r);
    }
  }
  private sample(lat: number, lon: number): [number, number] {
    const { latMin, step, nLat, nLon } = this.gridMeta;
    if (!this.gridU || !this.gridV || nLat < 2) return [0, 0];
    const fi = Math.min(nLat - 1.001, Math.max(0, (lat - latMin) / step));
    const fj = (((lon + 180) / step) % nLon + nLon) % nLon;
    const i0 = Math.floor(fi), j0 = Math.floor(fj), di = fi - i0, dj = fj - j0, j1 = (j0 + 1) % nLon;
    const at = (a: Float32Array, i: number, j: number) => a[i * nLon + j];
    const bil = (a: Float32Array) => (1 - di) * ((1 - dj) * at(a, i0, j0) + dj * at(a, i0, j1)) + di * ((1 - dj) * at(a, i0 + 1, j0) + dj * at(a, i0 + 1, j1));
    return [bil(this.gridU), bil(this.gridV)];
  }
  private spawn(): { lat: number; lon: number } {
    const r = this.v.camera.computeViewRectangle();
    if (r) {
      const C = this.C;
      let w = C.Math.toDegrees(r.west), e = C.Math.toDegrees(r.east);
      const s = Math.max(-75, C.Math.toDegrees(r.south)), n = Math.min(80, C.Math.toDegrees(r.north));
      if (e < w) e += 360;
      let lon = w + Math.random() * (e - w);
      if (lon > 180) lon -= 360;
      return { lat: s + Math.random() * (n - s), lon };
    }
    return { lat: -60 + Math.random() * 140, lon: -180 + Math.random() * 360 };
  }
  setWind(on: boolean) {
    const C = this.C;
    this.windOn = on;
    this.windRemove?.();
    this.windRemove = null;
    this.wind.removeAll();
    this.particles = [];
    this.eng.v.scene.requestRenderMode = !on;
    if (!on || !this.gridU) return this.render();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const N = window.innerWidth > 2400 ? 2200 : 1300;
    for (let k = 0; k < N; k++) {
      const p = this.spawn();
      const line = this.wind.add({ positions: [C.Cartesian3.fromDegrees(p.lon, p.lat, 4000), C.Cartesian3.fromDegrees(p.lon + 0.01, p.lat, 4000)], width: 1.6, material: C.Material.fromType('Color', { color: C.Color.fromCssColorString('#E0F7FF').withAlpha(0.7) }) });
      this.particles.push({ ...p, age: Math.random() * 80, max: 60 + Math.random() * 60, line });
    }
    const step = () => {
      const h = this.v.camera.positionCartographic.height;
      const scale = Math.min(0.06, Math.max(0.0008, h / 2.5e8)); // degrees per (m/s) per frame, zoom-aware
      for (const p of this.particles) {
        const [u, vv] = this.sample(p.lat, p.lon);
        const spd = Math.hypot(u, vv);
        if (p.age++ > p.max || spd < 0.2 || Math.abs(p.lat) > 80) {
          Object.assign(p, this.spawn(), { age: 0 });
        }
        const dlon = (u * scale * (reduce ? 0 : 1)) / Math.max(0.2, Math.cos((p.lat * Math.PI) / 180));
        const dlat = vv * scale * (reduce ? 0 : 1);
        const tail = 6;
        const lon2 = p.lon - dlon * tail, lat2 = p.lat - dlat * tail;
        p.lon = ((p.lon + dlon + 540) % 360) - 180;
        p.lat += dlat;
        const t = Math.min(1, spd / 20);
        p.line.material.uniforms.color = C.Color.fromCssColorString(t > 0.6 ? '#F59E0B' : t > 0.3 ? '#F8FAFC' : '#00D4FF').withAlpha(0.35 + 0.55 * Math.min(1, p.age / 10));
        if (Math.abs(lon2 - p.lon) < 30) p.line.positions = [C.Cartesian3.fromDegrees(lon2, lat2, 4000), C.Cartesian3.fromDegrees(p.lon, p.lat, 4000)];
      }
    };
    this.windRemove = this.v.scene.preRender.addEventListener(step);
    this.render();
  }

  setTemperature(on: boolean, points: GridPoint[], step = 15) {
    const C = this.C;
    this.tempEntities.forEach((e) => this.v.entities.remove(e));
    this.tempEntities = [];
    if (on) {
      for (const p of points) {
        if (p.temperature_c == null) continue;
        const t = Math.max(-30, Math.min(40, p.temperature_c));
        const k = (t + 30) / 70; // 0 cold → 1 hot
        const col = C.Color.fromHsl((1 - k) * 0.62, 0.85, 0.5, 0.32);
        this.tempEntities.push(this.v.entities.add({
          rectangle: { coordinates: C.Rectangle.fromDegrees(p.lon - step / 2, Math.max(-89, p.lat - step / 2), p.lon + step / 2, Math.min(89, p.lat + step / 2)), material: col, classificationType: C.ClassificationType.TERRAIN },
          position: C.Cartesian3.fromDegrees(p.lon, p.lat),
          label: { text: `${p.temperature_c.toFixed(0)}°`, font: '600 11px "Inter Variable", monospace', fillColor: C.Color.WHITE, outlineColor: C.Color.BLACK, outlineWidth: 2, style: C.LabelStyle.FILL_AND_OUTLINE, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 2.6e7), disableDepthTestDistance: 1e7 },
        }));
      }
    }
    this.render();
  }

  /* ---------------- shelters, watch areas, marker ---------------- */
  setShelters(items: Pick<Shelter, 'id' | 'lat' | 'lon' | 'protection_class' | 'protection_verified'>[]) {
    const C = this.C;
    this.shPoints.removeAll();
    const col = { A: '#94A3B8', B: '#22C55E', C: '#A78BFA' } as const;
    for (const s of items) {
      if (s.lat == null || s.lon == null) continue;
      const k = s.protection_verified ? s.protection_class : 'A';
      this.shPoints.add({ position: C.Cartesian3.fromDegrees(s.lon, s.lat, 0), pixelSize: 7, color: C.Color.fromCssColorString(col[k]), outlineColor: C.Color.fromCssColorString('#07111F'), outlineWidth: 1.5,
        disableDepthTestDistance: Number.POSITIVE_INFINITY, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 4e5), id: { kind: 'shelter', id: s.id } satisfies PickId });
    }
    this.render();
  }
  setWatch(areas: { name: string; lat: number; lon: number; radius_km: number; max_risk_7d?: number }[], on: boolean) {
    const C = this.C;
    this.watchEntities.forEach((e) => this.v.entities.remove(e));
    this.watchEntities = [];
    if (on) for (const a of areas) {
      const col = C.Color.fromCssColorString(RISK_COLORS[Math.max(1, Math.min(5, a.max_risk_7d ?? 1))]);
      this.watchEntities.push(this.v.entities.add({
        position: C.Cartesian3.fromDegrees(a.lon, a.lat),
        ellipse: { semiMajorAxis: a.radius_km * 1000, semiMinorAxis: a.radius_km * 1000, material: col.withAlpha(0.06), outline: true, outlineColor: col.withAlpha(0.9), height: 0 },
        label: { text: a.name, font: '600 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fillColor: col, outlineColor: C.Color.BLACK, outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      }));
    }
    this.render();
  }
  mark(lat: number | null, lon?: number) {
    const C = this.C;
    if (this.marker) this.v.entities.remove(this.marker);
    this.marker = null;
    if (lat != null && lon != null)
      this.marker = this.v.entities.add({ position: C.Cartesian3.fromDegrees(lon, lat), point: { pixelSize: 12, color: C.Color.TRANSPARENT, outlineColor: C.Color.fromCssColorString('#00D4FF'), outlineWidth: 3, disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    this.render();
  }
  viewBbox(): string | null {
    const r = this.v.camera.computeViewRectangle();
    if (!r) return null;
    const d = this.C.Math.toDegrees;
    return [d(r.west), d(r.south), d(r.east), d(r.north)].map((x) => x.toFixed(3)).join(',');
  }
  destroy() {
    this.windRemove?.();
  }
}
