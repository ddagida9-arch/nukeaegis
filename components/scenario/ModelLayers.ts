// MODEL-OUTPUT layer: draws reviewed external hazard-model results (GeoJSON / OGC 3D Tiles) exactly as
// delivered. Nothing is computed, smoothed or extrapolated here. Every entity is tagged with its output id
// so a click can show the model, version, assumptions, uncertainty and limits. Styled with diagonal
// stripes so it can never be mistaken for the visual-effect layer.
import type * as CesiumNS from 'cesium';
import type { EarthEngine } from '@/components/earth/engine';
import type { LayerKind, ModelOutput } from '@/lib/scenario/types';

export const KIND_COLOR: Record<LayerKind, string> = {
  thermal: '#f97316', blast: '#ef4444', initial_radiation: '#a855f7', fallout: '#eab308',
  building_protection: '#22c55e', shelter_exposure: '#38bdf8', other: '#94a3b8',
};
export const KIND_NAME: Record<LayerKind, string> = {
  thermal: '열복사', blast: '폭풍압', initial_radiation: '초기 방사선', fallout: '낙진·잔류 방사선',
  building_protection: '건축물 방호성능', shelter_exposure: '대피·노출 평가', other: '기타',
};
export type PickedFeature = { outputId: number; properties: Record<string, unknown> };

export class ModelLayers {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private ds = new Map<number, CesiumNS.DataSource>();
  private tiles = new Map<number, CesiumNS.Cesium3DTileset>();
  private kinds = new Map<number, LayerKind>();
  /** which output kinds are switched on (independent map layers: blast, thermal, fallout, other) */
  private visible: (k: LayerKind) => boolean = () => true;

  constructor(eng: EarthEngine) {
    this.C = eng.C;
    this.v = eng.v;
  }

  setVisible(on: boolean) {
    this.setKindVisibility(() => on);
  }

  /** Show or hide outputs by hazard kind, e.g. blast on, thermal off. */
  setKindVisibility(fn: (k: LayerKind) => boolean) {
    this.visible = fn;
    this.ds.forEach((d, id) => (d.show = fn(this.kinds.get(id) ?? 'other')));
    this.tiles.forEach((t, id) => (t.show = fn(this.kinds.get(id) ?? 'other')));
    if (!this.v.isDestroyed()) this.v.scene.requestRender();
  }

  has(id: number) {
    return this.ds.has(id) || this.tiles.has(id);
  }

  async show(o: ModelOutput, fetchGeojson: (o: ModelOutput) => Promise<unknown>) {
    const C = this.C;
    if (this.has(o.id)) return;
    this.kinds.set(o.id, o.layer_kind);
    const col = C.Color.fromCssColorString(KIND_COLOR[o.layer_kind]);
    if (o.format === '3dtiles' && o.tileset_url) {
      const ts = await C.Cesium3DTileset.fromUrl(o.tileset_url);
      ts.style = new C.Cesium3DTileStyle({ color: `color('${KIND_COLOR[o.layer_kind]}', 0.75)` });
      ts.show = this.visible(o.layer_kind);
      this.v.scene.primitives.add(ts);
      this.tiles.set(o.id, ts);
      this.v.scene.requestRender();
      return;
    }
    const gj = await fetchGeojson(o);
    const ds = await C.GeoJsonDataSource.load(gj as object, { clampToGround: true, fill: col.withAlpha(0.3), stroke: col, strokeWidth: 2, markerColor: col });
    for (const e of ds.entities.values) {
      (e as unknown as { _mo: number })._mo = o.id;
      if (e.polygon) {
        e.polygon.material = new C.StripeMaterialProperty({ evenColor: col.withAlpha(0.42), oddColor: col.withAlpha(0.1), repeat: 28, orientation: C.StripeOrientation.HORIZONTAL });
        // ground-clamped polygons cannot draw outlines: add a clamped polyline along each outer ring
        const h = e.polygon.hierarchy?.getValue(C.JulianDate.now()) as CesiumNS.PolygonHierarchy | undefined;
        if (h?.positions?.length) {
          const outline = ds.entities.add({ polyline: { positions: [...h.positions, h.positions[0]], clampToGround: true, width: 2.5, material: col.withAlpha(0.95) } });
          (outline as unknown as { _mo: number })._mo = o.id;
          outline.properties = e.properties;
        }
      }
      if (e.polyline) {
        e.polyline.material = new C.PolylineDashMaterialProperty({ color: col, dashLength: 14 });
        e.polyline.width = new C.ConstantProperty(3);
      }
      if (e.billboard) {
        e.billboard = undefined;
        e.point = new C.PointGraphics({ pixelSize: 9, color: col, outlineColor: C.Color.BLACK, outlineWidth: 1.5, heightReference: C.HeightReference.CLAMP_TO_GROUND });
      }
      const label = e.properties?.label?.getValue(C.JulianDate.now());
      if (label && e.polygon) {
        const h = e.polygon.hierarchy?.getValue(C.JulianDate.now()) as CesiumNS.PolygonHierarchy | undefined;
        if (h?.positions?.length) {
          const center = C.BoundingSphere.fromPoints(h.positions).center;
          ds.entities.add({
            position: center,
            label: { text: String(label), font: '600 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fillColor: C.Color.WHITE, showBackground: true,
              backgroundColor: col.withAlpha(0.75), heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
          });
        }
      }
    }
    ds.show = this.visible(o.layer_kind);
    await this.v.dataSources.add(ds);
    this.ds.set(o.id, ds);
    this.v.scene.requestRender();
  }

  hide(id: number) {
    const d = this.ds.get(id);
    if (d) {
      this.v.dataSources.remove(d, true);
      this.ds.delete(id);
    }
    this.kinds.delete(id);
    const t = this.tiles.get(id);
    if (t) {
      this.v.scene.primitives.remove(t);
      this.tiles.delete(id);
    }
    this.v.scene.requestRender();
  }

  flyTo(o: ModelOutput) {
    const C = this.C;
    if (o.bbox) {
      const [w, s, e, n] = o.bbox;
      this.v.camera.flyTo({ destination: C.Rectangle.fromDegrees(w - 0.02, s - 0.02, e + 0.02, n + 0.02), duration: 1.4 });
    } else {
      const t = this.tiles.get(o.id);
      if (t) this.v.flyTo(t, { duration: 1.4 });
    }
  }

  /** If a picked Cesium object belongs to a model output, return its id and feature properties. */
  pick(id: unknown): PickedFeature | null {
    const e = id as (CesiumNS.Entity & { _mo?: number }) | undefined;
    if (!e || typeof e !== 'object' || typeof e._mo !== 'number') return null;
    const props: Record<string, unknown> = {};
    e.properties?.propertyNames.forEach((k) => (props[k] = e.properties?.[k]?.getValue(this.C.JulianDate.now())));
    return { outputId: e._mo, properties: props };
  }

  clear() {
    [...this.ds.keys(), ...this.tiles.keys()].forEach((id) => this.hide(id));
  }
}
