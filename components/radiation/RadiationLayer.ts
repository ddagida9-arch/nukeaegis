// Cesium layers for /radiation. Observations (stations) and model results (grid, uncertainty, vector frames,
// trajectories) live in separate collections and use separate colour scales.
import type * as CesiumNS from 'cesium';
import type { EarthEngine } from '@/components/earth/engine';
import type { Forecast, Station, Trajectories } from '@/lib/radiation/types';
import { doseColor, fmtNum, logColor, spreadAlpha } from '@/lib/radiation/scale';

export type RadPick = { kind: 'rad_station'; id: number } | { kind: 'rad_traj'; traj: number };

export class RadiationLayer {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private pts: CesiumNS.PointPrimitiveCollection;
  private lbl: CesiumNS.LabelCollection;
  private lines: CesiumNS.PolylineCollection;
  private heads: CesiumNS.PointPrimitiveCollection;
  private raster: CesiumNS.ImageryLayer | null = null;
  private spread: CesiumNS.ImageryLayer | null = null;
  private vector: CesiumNS.DataSource | null = null;
  private traj: Trajectories | null = null;
  private pump: ReturnType<typeof setInterval> | null = null;

  constructor(eng: EarthEngine) {
    this.C = eng.C;
    this.v = eng.v;
    const p = this.v.scene.primitives;
    this.lines = p.add(new this.C.PolylineCollection());
    this.heads = p.add(new this.C.PointPrimitiveCollection());
    this.pts = p.add(new this.C.PointPrimitiveCollection());
    this.lbl = p.add(new this.C.LabelCollection());
  }

  private render(ms = 0) {
    if (this.v.isDestroyed()) return;
    this.v.scene.requestRender();
    if (!ms) return;
    if (this.pump) clearInterval(this.pump);
    const end = Date.now() + ms;
    this.pump = setInterval(() => {
      if (!this.v.isDestroyed()) this.v.scene.requestRender();
      if (Date.now() > end && this.pump) {
        clearInterval(this.pump);
        this.pump = null;
      }
    }, 200);
  }

  /* ---------------- observations ---------------- */
  setStations(items: Station[] | null, opts: { labels: boolean; selected?: number | null } = { labels: true }) {
    const C = this.C;
    this.pts.removeAll();
    this.lbl.removeAll();
    for (const s of items ?? []) {
      const pos = C.Cartesian3.fromDegrees(s.lon, s.lat, 50);
      const col = C.Color.fromCssColorString(s.stale ? '#475569' : doseColor(s.value_nsv_h));
      const sel = opts.selected === s.id;
      this.pts.add({
        position: pos, pixelSize: sel ? 16 : 11, color: col,
        outlineColor: s.is_sample ? C.Color.fromCssColorString('#e879f9') : sel ? C.Color.WHITE : C.Color.BLACK,
        outlineWidth: s.is_sample ? 3 : 1.5, disableDepthTestDistance: Number.POSITIVE_INFINITY, id: { kind: 'rad_station', id: s.id } satisfies RadPick,
      });
      if (opts.labels) {
        const val = s.value == null ? '결측' : `${fmtNum(s.value)} ${s.unit}`;
        this.lbl.add({
          position: pos, text: `${s.is_sample ? '[샘플] ' : ''}${val}${s.stale ? ' (지연)' : ''}`, font: '600 11px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
          fillColor: C.Color.WHITE, showBackground: true, backgroundColor: C.Color.fromCssColorString(s.is_sample ? '#581c87' : '#0b1220').withAlpha(0.78),
          pixelOffset: new C.Cartesian2(0, -16), disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 1_500_000), scale: 0.95,
        });
      }
    }
    this.render();
  }

  /* ---------------- model: grid frame ---------------- */
  setGrid(f: Forecast | null, vmax: number, opts: { spread: boolean; alpha?: number; decades?: number } = { spread: false }) {
    const dec = opts.decades ?? 3;
    const C = this.C;
    for (const l of [this.raster, this.spread]) if (l) this.v.imageryLayers.remove(l, true);
    this.raster = this.spread = null;
    if (this.vector) {
      this.v.dataSources.remove(this.vector, true);
      this.vector = null;
    }
    if (!f) return this.render();
    if (f.format === 'geojson') return void this.setVector(f, vmax, dec);
    const { lats = [], lons = [], values = [] } = f;
    const h = lats.length, w = lons.length;
    if (w < 2 || h < 2) return this.render();
    const mk = (pix: (i: number, j: number) => [number, number, number, number] | null) => {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const g = cv.getContext('2d')!;
      const img = g.createImageData(w, h);
      for (let i = 0; i < h; i++)
        for (let j = 0; j < w; j++) {
          const c = pix(i, j);
          if (!c) continue;
          const o = (i * w + j) * 4;
          img.data[o] = c[0];
          img.data[o + 1] = c[1];
          img.data[o + 2] = c[2];
          img.data[o + 3] = 255 * c[3];
        }
      g.putImageData(img, 0, 0);
      const dLon = Math.abs(lons[1] - lons[0]), dLat = Math.abs(lats[0] - lats[1]);
      const rect = C.Rectangle.fromDegrees(Math.max(-180, lons[0] - dLon / 2), Math.max(-90, lats[h - 1] - dLat / 2), Math.min(180, lons[w - 1] + dLon / 2), Math.min(90, lats[0] + dLat / 2));
      const layer = new C.ImageryLayer(new C.SingleTileImageryProvider({ url: cv.toDataURL(), tileWidth: w, tileHeight: h, rectangle: rect, credit: 'dispersion model output' }), { alpha: opts.alpha ?? 0.8 });
      layer.magnificationFilter = C.TextureMagnificationFilter.LINEAR;
      this.v.imageryLayers.add(layer);
      return layer;
    };
    this.raster = mk((i, j) => {
      const c = logColor(values[i]?.[j], vmax, dec);
      return c[3] > 0 ? c : null;
    });
    if (opts.spread && f.spread) {
      const sp = f.spread;
      this.spread = mk((i, j) => {
        const a = spreadAlpha(values[i]?.[j], sp[i]?.[j]);
        if (a == null || a < 0.02 || logColor(values[i]?.[j], vmax, dec)[3] === 0) return null;
        // diagonal hatch: uncertainty is drawn as a texture, never as a colour that could be read as a value
        return (i + j) % 4 < 2 ? [240, 240, 240, a] : null;
      });
    }
    this.render(3000);
  }

  private async setVector(f: Forecast, vmax: number, dec: number) {
    const C = this.C;
    const ds = await C.GeoJsonDataSource.load(f.geojson as object, { clampToGround: true });
    for (const e of ds.entities.values) {
      const val = Number(e.properties?.value?.getValue(C.JulianDate.now()));
      const c = logColor(val, vmax, dec);
      const col = new C.Color(c[0] / 255, c[1] / 255, c[2] / 255, Math.max(0.5, c[3]));
      if (e.polygon) e.polygon.material = new C.ColorMaterialProperty(col.withAlpha(0.55));
      if (e.polyline) e.polyline.material = new C.ColorMaterialProperty(col);
      if (e.billboard) {
        e.billboard = undefined;
        e.point = new C.PointGraphics({ pixelSize: 10, color: col, outlineColor: C.Color.BLACK, outlineWidth: 1, heightReference: C.HeightReference.CLAMP_TO_GROUND });
      }
    }
    await this.v.dataSources.add(ds);
    this.vector = ds;
    this.render(2000);
  }

  /* ---------------- model: trajectories ---------------- */
  setTrajectories(t: Trajectories | null) {
    const C = this.C;
    this.traj = t;
    this.lines.removeAll();
    this.heads.removeAll();
    for (const tr of t?.items ?? []) {
      const pos = tr.points.map((p) => C.Cartesian3.fromDegrees(p.lon, p.lat, Math.max(30, p.agl_m)));
      if (pos.length < 2) continue;
      const hue = (tr.traj_no * 0.17) % 1;
      this.lines.add({ positions: pos, width: 3, material: C.Material.fromType('PolylineDash', { color: C.Color.fromHsl(hue, 0.85, 0.65, 0.95), dashLength: 18 }), id: { kind: 'rad_traj', traj: tr.traj_no } satisfies RadPick });
      this.heads.add({ position: pos[0], pixelSize: 8, color: C.Color.fromHsl(hue, 0.85, 0.7, 1), outlineColor: C.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Number.POSITIVE_INFINITY });
    }
    this.render();
  }

  /** Move trajectory head markers to time t (ms). */
  setTime(t: number) {
    const C = this.C;
    const items = this.traj?.items ?? [];
    let k = 0;
    for (const tr of items) {
      if (tr.points.length < 2) continue;
      const head = this.heads.get(k++);
      const ts = tr.points.map((p) => Date.parse(p.t));
      let i = ts.findIndex((x) => x > t);
      if (i === -1) i = ts.length - 1;
      if (i === 0) i = 1;
      const a = tr.points[i - 1], b = tr.points[i];
      const f = Math.max(0, Math.min(1, (t - ts[i - 1]) / Math.max(1, ts[i] - ts[i - 1])));
      head.position = C.Cartesian3.fromDegrees(a.lon + (b.lon - a.lon) * f, a.lat + (b.lat - a.lat) * f, Math.max(30, a.agl_m + (b.agl_m - a.agl_m) * f));
      head.show = t >= ts[0] - 1 && t <= ts[ts.length - 1] + 1;
    }
    this.render();
  }

  flyTo(bbox: [number, number, number, number]) {
    const [w, s, e, n] = bbox;
    this.v.camera.flyTo({ destination: this.C.Rectangle.fromDegrees(w - 0.5, s - 0.5, e + 0.5, n + 0.5), duration: 1.6 });
  }

  destroy() {
    if (this.v.isDestroyed()) return;
    this.setGrid(null, 1);
    const p = this.v.scene.primitives;
    [this.pts, this.lbl, this.lines, this.heads].forEach((x) => p.remove(x));
    if (this.pump) clearInterval(this.pump);
  }
}
