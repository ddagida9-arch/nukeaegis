// CesiumJS 3D 화면 — Cesium ion을 쓰지 않는 "Apache 2.0 엔진만" 방식.
// CesiumJS 라이브러리는 Apache License 2.0이라 상업적 사이트에서도 자유롭게 씁니다. 반면 Cesium ion(지형·영상 호스팅)은
// 무료 Community 요금제가 비상업용이라, 여기서는 ion 토큰을 비우고 ion 자료를 하나도 부르지 않습니다.
// 바탕 영상(모두 무료, 상업적 이용 가능):
//   · 내장 Natural Earth II (CesiumJS에 들어 있음, 인터넷 없이도 보임)
//   · NASA GIBS Blue Marble (미국 정부 공개 자료)
//   · 브이월드 위성영상·지명 (국토교통부, 인증키 필요, 한국 주변 줌 6 이상)
// 지형은 평평한 타원체입니다 (ion 세계 지형 대신). 한국 지형·건물 3D는 "한국 정밀 3D(브이월드)" 화면에서 봅니다.
// 레이어는 MapLibre 화면과 같은 색·크기(lib/globe/layers.ts): 점 pixelSize = 2 × circle-radius, 테두리 1.5 px.
import type * as CesiumNS from 'cesium';
import {
  VWORLD_ATTRIB, VWORLD_BOUNDS, VWORLD_MIN_ZOOM, featureTitle, hexRgb, popupRows, vworldTileUrl,
  type FC, type LayerStyle,
} from '@/lib/globe/layers';
import type { MapLayer, PickInfo } from './mlView';

type C = typeof CesiumNS;
export type CesiumImagery = 'ne' | 'gibs' | 'vw';
export const CESIUM_IMAGERY_KO: Record<CesiumImagery, string> = {
  ne: '내장 Natural Earth II (오프라인)', gibs: 'NASA Blue Marble (공개 자료)', vw: '브이월드 위성영상 + 지명 (한국, 인증키)',
};
export type CView = { lon: number; lat: number; height: number; heading: number; pitch: number };

export class CesiumGlobe {
  private constructor(private C: C, readonly viewer: CesiumNS.Viewer, private ev: { onPick?: (p: PickInfo) => void }) {}
  private sources = new Map<string, { ds: CesiumNS.CustomDataSource; points: CesiumNS.PointPrimitiveCollection; payload: Map<unknown, PickInfo>; fc: FC }>();
  private imageryLayers: CesiumNS.ImageryLayer[] = [];
  imagery: CesiumImagery = 'ne';

  static async create(el: HTMLElement, o: { imagery: CesiumImagery; vworldKey: string; onPick?: (p: PickInfo) => void }) {
    (window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = '/cesium/';
    const C = await import('cesium');
    C.Ion.defaultAccessToken = '';            // ion 사용 안 함 (비상업 제한 자료를 부르지 않음)
    // 기본 표시는 "Cesium ion" 로고라서, ion을 쓰지 않는 이 화면에서는 엔진 이름(CesiumJS)으로 바꿔 표시합니다.
    C.CreditDisplay.cesiumCredit = new C.Credit('<a href="https://cesium.com/platform/cesiumjs/" target="_blank" rel="noopener">CesiumJS (Apache 2.0)</a>', true);
    const viewer = new C.Viewer(el, {
      baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: true, sceneModePicker: true, navigationHelpButton: false,
      animation: false, timeline: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
      terrainProvider: new C.EllipsoidTerrainProvider(), requestRenderMode: true, maximumRenderTimeChange: Infinity,
    });
    viewer.scene.globe.enableLighting = false;
    viewer.scene.globe.baseColor = C.Color.fromCssColorString('#0b1b33');
    viewer.scene.screenSpaceCameraController.minimumZoomDistance = 100;
    const g = new CesiumGlobe(C, viewer, o);
    await g.setImagery(o.imagery, o.vworldKey);
    const h = new C.ScreenSpaceEventHandler(viewer.scene.canvas);
    h.setInputAction((e: { position: CesiumNS.Cartesian2 }) => g.pick(e.position), C.ScreenSpaceEventType.LEFT_CLICK);
    return g;
  }

  async setImagery(kind: CesiumImagery, vworldKey: string) {
    const C = this.C, layers = this.viewer.imageryLayers;
    for (const l of this.imageryLayers) layers.remove(l, true);
    this.imageryLayers = [];
    // 바닥: 내장 Natural Earth II (늘 깔아 둠 → 다른 영상이 안 와도 지구가 보임)
    const ne = await C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl('Assets/Textures/NaturalEarthII'));
    this.imageryLayers.push(layers.addImageryProvider(ne));
    if (kind === 'gibs') {
      this.imageryLayers.push(layers.addImageryProvider(new C.UrlTemplateImageryProvider({
        url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
        maximumLevel: 8, credit: new C.Credit('NASA GIBS · Blue Marble'),
      })));
    }
    if (kind === 'vw' && vworldKey) {
      const rect = C.Rectangle.fromDegrees(...VWORLD_BOUNDS);
      for (const l of ['Satellite', 'Hybrid'] as const) {
        this.imageryLayers.push(layers.addImageryProvider(new C.UrlTemplateImageryProvider({
          url: vworldTileUrl(vworldKey, l), minimumLevel: VWORLD_MIN_ZOOM, maximumLevel: 19, rectangle: rect, credit: new C.Credit(VWORLD_ATTRIB),
        })));
      }
    }
    this.imagery = kind;
    this.viewer.scene.requestRender();
  }

  /* ---------------- 레이어 (MapLibre와 같은 모양) ---------------- */
  setLayers(list: MapLayer[]) {
    const keep = new Set(list.map((l) => l.id));
    for (const [id, s] of this.sources) if (!keep.has(id)) { this.viewer.dataSources.remove(s.ds, true); this.viewer.scene.primitives.remove(s.points); this.sources.delete(id); }
    for (const l of list) {
      let s = this.sources.get(l.id);
      if (!s || s.fc !== l.fc) {
        if (s) { this.viewer.dataSources.remove(s.ds, true); this.viewer.scene.primitives.remove(s.points); }
        s = this.build(l);
        this.sources.set(l.id, s);
      }
      s.ds.show = l.visible; s.points.show = l.visible;
    }
    this.viewer.scene.requestRender();
  }
  private build(l: MapLayer) {
    const C = this.C, st = l.style;
    const ds = new C.CustomDataSource(l.id);
    void this.viewer.dataSources.add(ds);
    const points = this.viewer.scene.primitives.add(new C.PointPrimitiveCollection()) as CesiumNS.PointPrimitiveCollection;
    const payload = new Map<unknown, PickInfo>();
    const col = (s: LayerStyle['color'], a = 1) => { const [r, g, b] = hexRgb(s); return C.Color.fromBytes(r, g, b, Math.round(a * 255)); };
    const fill = col(st.color), stroke = col(st.stroke), area = col(st.color, st.fillOpacity);
    const info = (p: FC['features'][number]['properties'], lon: number, lat: number): PickInfo => ({ layer: l.name, title: featureTitle(p) || l.name, rows: popupRows(p), lon, lat });
    const addPoint = (c: number[], p: FC['features'][number]['properties']) => {
      const pt = points.add({ position: C.Cartesian3.fromDegrees(c[0], c[1], 0), pixelSize: st.radius * 2, color: fill, outlineColor: stroke, outlineWidth: 1.5, disableDepthTestDistance: Number.POSITIVE_INFINITY });
      payload.set(pt, info(p, c[0], c[1]));
    };
    const line = (cs: number[][], p: FC['features'][number]['properties']) => {
      const e = ds.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(cs.flatMap((c) => [c[0], c[1]])), width: st.lineWidth, material: fill, arcType: C.ArcType.GEODESIC } });
      payload.set(e, info(p, cs[0][0], cs[0][1]));
    };
    const poly = (rings: number[][][], p: FC['features'][number]['properties']) => {
      const pos = (r: number[][]) => C.Cartesian3.fromDegreesArray(r.flatMap((c) => [c[0], c[1]]));
      const e = ds.entities.add({ polygon: { hierarchy: new C.PolygonHierarchy(pos(rings[0]), rings.slice(1).map((r) => new C.PolygonHierarchy(pos(r)))), material: area, arcType: C.ArcType.GEODESIC } });
      payload.set(e, info(p, rings[0][0][0], rings[0][0][1]));
      line(rings[0], p);   // 테두리 (Cesium 면 테두리는 두께를 못 바꿔서 선으로)
    };
    for (const f of l.fc.features) {
      const g = f.geometry, p = f.properties;
      if (g.type === 'Point') addPoint(g.coordinates, p);
      else if (g.type === 'MultiPoint') g.coordinates.forEach((c) => addPoint(c, p));
      else if (g.type === 'LineString') line(g.coordinates, p);
      else if (g.type === 'MultiLineString') g.coordinates.forEach((c) => line(c, p));
      else if (g.type === 'Polygon') poly(g.coordinates, p);
      else if (g.type === 'MultiPolygon') g.coordinates.forEach((c) => poly(c, p));
    }
    return { ds, points, payload, fc: l.fc };
  }
  /** 화면에 보이는 점·선·면 개수 (자동 시험용) */
  count(id: string): number { const s = this.sources.get(id); return s && s.ds.show ? s.points.length + s.ds.entities.values.length : 0; }

  private pick(at: CesiumNS.Cartesian2) {
    const hit = this.viewer.scene.pick(at) as { primitive?: unknown; id?: unknown } | undefined;
    if (!hit) return;
    for (const s of this.sources.values()) {
      const p = s.payload.get(hit.primitive) || s.payload.get(hit.id);
      if (p) { this.ev.onPick?.(p); return; }
    }
  }

  /* ---------------- 카메라 ---------------- */
  getView(): CView {
    const C = this.C, cam = this.viewer.camera;
    const c = cam.positionCartographic;
    return { lon: C.Math.toDegrees(c.longitude), lat: C.Math.toDegrees(c.latitude), height: c.height, heading: C.Math.toDegrees(cam.heading), pitch: C.Math.toDegrees(cam.pitch) };
  }
  setView(v: Partial<CView>, animate = false) {
    const C = this.C;
    const dest = C.Cartesian3.fromDegrees(v.lon ?? 127.5, v.lat ?? 36, v.height ?? 3_000_000);
    const orientation = { heading: C.Math.toRadians(v.heading ?? 0), pitch: C.Math.toRadians(v.pitch ?? -90), roll: 0 };
    if (animate) this.viewer.camera.flyTo({ destination: dest, orientation, duration: 1.2 }); else this.viewer.camera.setView({ destination: dest, orientation });
    this.viewer.scene.requestRender();
  }
  fit(b: [number, number, number, number]) {
    const C = this.C;
    const [w, s, e, n] = b;
    const pad = Math.max(0.05, (e - w) * 0.15, (n - s) * 0.15);
    this.viewer.camera.flyTo({ destination: C.Rectangle.fromDegrees(w - pad, s - pad, e + pad, n + pad), duration: 1.2 });
  }
  destroy() { if (!this.viewer.isDestroyed()) this.viewer.destroy(); }
}
