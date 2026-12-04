// Cesium drawing for the weather console: scalar rasters (wind speed / temperature / pressure / precipitation / gust),
// wind arrows coloured by speed, wind particles, AWS station markers and the selected-point marker.
// All model layers come from ECMWF forecast fields; station markers are KMA observations.
import type * as CesiumNS from 'cesium';
import type { EarthEngine } from '@/components/earth/engine';
import type { ScalarField, Stations, WindField } from '@/lib/monitor/weatherTypes';
import { color, css, TEMP, WIND, type Scale } from './colormaps';

const ARROW = (() => {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  if (!g) return '';
  g.strokeStyle = '#ffffff';
  g.fillStyle = '#ffffff';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath(); // shaft pointing up (north) — rotated per point to the direction the wind blows TO
  g.moveTo(16, 29);
  g.lineTo(16, 8);
  g.stroke();
  g.beginPath();
  g.moveTo(16, 2);
  g.lineTo(9, 12);
  g.lineTo(23, 12);
  g.closePath();
  g.fill();
  return c.toDataURL();
})();

export class WeatherLayer {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private raster: CesiumNS.ImageryLayer | null = null;
  private arrows: CesiumNS.BillboardCollection;
  private stations: CesiumNS.PointPrimitiveCollection;
  private stLabels: CesiumNS.LabelCollection;
  private particles: CesiumNS.PolylineCollection;
  private parts: { lat: number; lon: number; age: number; max: number; line: CesiumNS.Polyline }[] = [];
  private flow: WindField | null = null;
  private flowRemove: (() => void) | null = null;
  private marker: CesiumNS.Entity | null = null;

  constructor(private eng: EarthEngine) {
    this.C = eng.C;
    this.v = eng.v;
    const p = this.v.scene.primitives;
    this.particles = p.add(new this.C.PolylineCollection());
    this.arrows = p.add(new this.C.BillboardCollection());
    this.stations = p.add(new this.C.PointPrimitiveCollection());
    this.stLabels = p.add(new this.C.LabelCollection());
  }

  private pump: ReturnType<typeof setInterval> | null = null;
  private render() {
    if (!this.v.isDestroyed()) this.v.scene.requestRender();
  }
  /** imagery decodes asynchronously and requestRenderMode does not always repaint when it lands: keep
   *  requesting frames for a short while after a raster change */
  private renderFor(ms = 4000) {
    if (this.pump) clearInterval(this.pump);
    const end = Date.now() + ms;
    this.pump = setInterval(() => {
      this.render();
      if (Date.now() > end && this.pump) {
        clearInterval(this.pump);
        this.pump = null;
      }
    }, 200);
  }

  /* ---------------- scalar raster ---------------- */
  setRaster(field: ScalarField | WindField | null, scale: Scale | null, alpha = 0.55) {
    const C = this.C;
    if (this.raster) {
      this.v.imageryLayers.remove(this.raster, true);
      this.raster = null;
    }
    if (!field || !scale) return this.render();
    const { lats, lons } = field;
    const vals: (number | null)[][] = 'values' in field ? field.values : field.u.map((row, i) => row.map((u, j) => (u == null || field.v[i][j] == null ? null : Math.hypot(u, field.v[i][j] as number))));
    const w = lons.length, h = lats.length;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d');
    if (!g || w < 2 || h < 2) return;
    const img = g.createImageData(w, h);
    for (let i = 0; i < h; i++)
      for (let j = 0; j < w; j++) {
        const x = vals[i][j];
        const o = (i * w + j) * 4;
        if (x == null) {
          img.data[o + 3] = 0;
          continue;
        }
        const [r, gg, b, a] = color(scale, x);
        img.data[o] = r;
        img.data[o + 1] = gg;
        img.data[o + 2] = b;
        img.data[o + 3] = 255 * a;
      }
    g.putImageData(img, 0, 0);
    const dLon = Math.abs(lons[1] - lons[0]), dLat = Math.abs(lats[0] - lats[1]);
    const west = Math.max(-180, lons[0] - dLon / 2), east = Math.min(180, lons[w - 1] + dLon / 2);
    const north = Math.min(90, lats[0] + dLat / 2), south = Math.max(-90, lats[h - 1] - dLat / 2);
    const provider = new C.SingleTileImageryProvider({ url: cv.toDataURL(), tileWidth: w, tileHeight: h, rectangle: C.Rectangle.fromDegrees(west, south, east, north), credit: 'ECMWF (CC BY 4.0) forecast' });
    this.raster = new C.ImageryLayer(provider, { alpha });
    this.raster.minificationFilter = C.TextureMinificationFilter.LINEAR;
    this.raster.magnificationFilter = C.TextureMagnificationFilter.LINEAR;
    this.v.imageryLayers.add(this.raster);
    this.renderFor();
  }

  /* ---------------- arrows ---------------- */
  setArrows(field: WindField | null) {
    const C = this.C;
    this.arrows.removeAll();
    if (!field || !ARROW) return this.render();
    const big = window.innerWidth > 2400;
    field.lats.forEach((lat, i) =>
      field.lons.forEach((lon, j) => {
        const u = field.u[i][j], v = field.v[i][j];
        if (u == null || v == null) return;
        const spd = Math.hypot(u, v);
        if (spd < 0.3) return;
        const to = Math.atan2(u, v); // radians clockwise from north, direction the wind blows TO
        const [r, g, b] = color(WIND, spd);
        this.arrows.add({
          position: C.Cartesian3.fromDegrees(lon, lat, 1500),
          image: ARROW,
          scale: (big ? 0.7 : 0.5) * (0.65 + Math.min(1, spd / 20) * 0.6),
          rotation: -to,
          alignedAxis: C.Cartesian3.UNIT_Z,
          color: new C.Color(r / 255, g / 255, b / 255, 0.95),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
      }),
    );
    this.render();
  }

  /* ---------------- particles ---------------- */
  setFlow(field: WindField | null, on: boolean) {
    const C = this.C;
    this.flowRemove?.();
    this.flowRemove = null;
    this.particles.removeAll();
    this.parts = [];
    this.flow = field;
    this.v.scene.requestRenderMode = !(on && field);
    if (!on || !field) return this.render();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const N = window.innerWidth > 2400 ? 2600 : 1600;
    const mat = (spd: number, a: number) => C.Material.fromType('Color', { color: C.Color.fromCssColorString(css(WIND, spd)).withAlpha(a) });
    for (let k = 0; k < N; k++) {
      const p = this.spawn();
      const line = this.particles.add({ positions: [C.Cartesian3.fromDegrees(p.lon, p.lat, 3000), C.Cartesian3.fromDegrees(p.lon + 0.01, p.lat, 3000)], width: 1.6, material: mat(5, 0.6) });
      this.parts.push({ ...p, age: Math.random() * 90, max: 70 + Math.random() * 60, line });
    }
    const step = () => {
      const h = this.v.camera.positionCartographic.height;
      const scale = Math.min(0.05, Math.max(0.0006, h / 3e8)) * (reduce ? 0 : 1);
      for (const p of this.parts) {
        const [u, vv] = this.sample(p.lat, p.lon);
        const spd = Math.hypot(u, vv);
        if (p.age++ > p.max || Math.abs(p.lat) > 82) Object.assign(p, this.spawn(), { age: 0 });
        const dlon = (u * scale) / Math.max(0.2, Math.cos((p.lat * Math.PI) / 180));
        const dlat = vv * scale;
        const lon2 = p.lon - dlon * 7, lat2 = p.lat - dlat * 7;
        p.lon = ((p.lon + dlon + 540) % 360) - 180;
        p.lat += dlat;
        p.line.material.uniforms.color = C.Color.fromCssColorString(css(WIND, spd)).withAlpha(0.3 + 0.6 * Math.min(1, p.age / 12));
        if (Math.abs(lon2 - p.lon) < 30) p.line.positions = [C.Cartesian3.fromDegrees(lon2, lat2, 3000), C.Cartesian3.fromDegrees(p.lon, p.lat, 3000)];
      }
    };
    this.flowRemove = this.v.scene.preRender.addEventListener(step);
  }
  private spawn() {
    const r = this.v.camera.computeViewRectangle();
    const d = this.C.Math.toDegrees;
    if (r) {
      let w = d(r.west), e = d(r.east);
      const s = Math.max(-78, d(r.south)), n = Math.min(80, d(r.north));
      if (e < w) e += 360;
      let lon = w + Math.random() * (e - w);
      if (lon > 180) lon -= 360;
      return { lat: s + Math.random() * (n - s), lon };
    }
    return { lat: -60 + Math.random() * 140, lon: -180 + Math.random() * 360 };
  }
  /** bilinear sample of the particle field (regular 1°×stride grid, north→south rows) */
  private sample(lat: number, lon: number): [number, number] {
    const f = this.flow;
    if (!f || f.lats.length < 2) return [0, 0];
    const dLat = f.lats[0] - f.lats[1], dLon = f.lons[1] - f.lons[0];
    const fi = Math.min(f.lats.length - 1.001, Math.max(0, (f.lats[0] - lat) / dLat));
    let fj = (lon - f.lons[0]) / dLon;
    const n = f.lons.length;
    fj = ((fj % n) + n) % n;
    const i0 = Math.floor(fi), j0 = Math.floor(fj), di = fi - i0, dj = fj - j0, j1 = (j0 + 1) % n;
    const at = (a: (number | null)[][], i: number, j: number) => a[i][j] ?? 0;
    const bil = (a: (number | null)[][]) => (1 - di) * ((1 - dj) * at(a, i0, j0) + dj * at(a, i0, j1)) + di * ((1 - dj) * at(a, i0 + 1, j0) + dj * at(a, i0 + 1, j1));
    return [bil(f.u), bil(f.v)];
  }

  /* ---------------- stations (KMA AWS observations) ---------------- */
  setStations(st: Stations | null, show: boolean, onlyLabelsBelow = 600_000) {
    const C = this.C;
    this.stations.removeAll();
    this.stLabels.removeAll();
    if (!st || !show) return this.render();
    for (const s of st.items) {
      const pos = C.Cartesian3.fromDegrees(s.lon, s.lat, 0);
      const t = s.ta_c ?? null;
      this.stations.add({ position: pos, pixelSize: 7, color: t == null ? C.Color.fromCssColorString('#64748b') : C.Color.fromCssColorString(css(TEMP, t)),
        outlineColor: C.Color.fromCssColorString('#07111F'), outlineWidth: 1.5, disableDepthTestDistance: Number.POSITIVE_INFINITY,
        id: { kind: 'wxstation', id: s.stn_id, lat: s.lat, lon: s.lon }, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 2.5e6) });
      if (t != null)
        this.stLabels.add({ position: pos, text: `${t.toFixed(1)}°`, font: '600 11px "Inter Variable", monospace', fillColor: C.Color.WHITE, outlineColor: C.Color.BLACK, outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -12), disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, onlyLabelsBelow) });
    }
    this.render();
  }

  mark(lat: number | null, lon?: number) {
    const C = this.C;
    if (this.marker) this.v.entities.remove(this.marker);
    this.marker = null;
    if (lat != null && lon != null)
      this.marker = this.v.entities.add({ position: C.Cartesian3.fromDegrees(lon, lat), point: { pixelSize: 14, color: C.Color.TRANSPARENT, outlineColor: C.Color.fromCssColorString('#F59E0B'), outlineWidth: 3, disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    this.render();
  }

  /** arrow spacing from camera height (automatic density) */
  static strideFor(height: number) {
    return height > 9e6 ? 6 : height > 5e6 ? 4 : height > 2.5e6 ? 3 : height > 1.2e6 ? 2 : 1;
  }

  clear() {
    this.setRaster(null, null);
    this.setArrows(null);
    this.setFlow(null, false);
    this.setStations(null, false);
    this.mark(null);
  }
  destroy() {
    this.flowRemove?.();
  }
}
