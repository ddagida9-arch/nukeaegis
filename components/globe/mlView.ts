// MapLibre GL JS 하나로 3D 지구본(globe 투영)과 2D 지도(mercator 투영)를 함께 보여 줍니다. 단추 하나로 투영만 바꿉니다.
// 바탕지도: OpenFreeMap(무료·키 없음, OpenStreetMap 자료) Liberty/어두운/밝은 · 브이월드 위성·기본지도(인증키 있을 때).
// OpenFreeMap이 안 되면 사이트에 내장된 저해상도 세계지도로 바꿉니다(안전 지도와 같은 방식).
// 레이어는 lib/globe/layers.ts의 같은 모양 값으로 그려서, 지구본과 2D 지도에서 똑같이 보입니다.
// 데이터에서 온 글자는 textContent로만 넣습니다.
import type * as ML from 'maplibre-gl';
import { MAPLIBRE_WORKER } from '@/lib/guide/maplibre-version';
import { fallbackStyle } from '@/components/guide/map';
import {
  VWORLD_ATTRIB, VWORLD_BOUNDS, VWORLD_MIN_ZOOM, featureTitle, popupRows, vworldMaxZoom, vworldTileUrl,
  type FC, type LayerStyle, type VwLayer,
} from '@/lib/globe/layers';

type MapLibre = typeof ML;
export type Projection = 'globe' | 'mercator';
export type Basemap = 'liberty' | 'dark' | 'positron' | 'vw-sat' | 'vw-base';
export const BASEMAP_KO: Record<Basemap, string> = {
  liberty: 'OpenFreeMap 기본 (Liberty)', dark: 'OpenFreeMap 어두운 지도', positron: 'OpenFreeMap 밝은 지도',
  'vw-sat': '브이월드 위성영상 + 지명 (한국)', 'vw-base': '브이월드 기본지도 (한국)',
};
const OFM: Record<'liberty' | 'dark' | 'positron', string> = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty', dark: 'https://tiles.openfreemap.org/styles/dark', positron: 'https://tiles.openfreemap.org/styles/positron',
};
export type MapLayer = { id: string; name: string; fc: FC; style: LayerStyle; visible: boolean };
export type PickInfo = { layer: string; title: string; rows: [string, string][]; lon: number; lat: number };
export type View = { lon: number; lat: number; zoom: number; bearing: number; pitch: number };

/** 브이월드 래스터 + 그 밑에 내장 세계지도 (브이월드 타일은 줌 6 이상·한국 주변에만 있음) */
async function vworldStyle(key: string, kind: 'vw-sat' | 'vw-base'): Promise<ML.StyleSpecification> {
  const base = await fallbackStyle('dark');
  const tiles = (l: VwLayer): ML.RasterSourceSpecification => ({ type: 'raster', tiles: [vworldTileUrl(key, l)], tileSize: 256, minzoom: VWORLD_MIN_ZOOM, maxzoom: vworldMaxZoom(l), bounds: VWORLD_BOUNDS, attribution: VWORLD_ATTRIB });
  const sources: ML.StyleSpecification['sources'] = { ...base.sources };
  const layers: ML.LayerSpecification[] = [...base.layers];
  if (kind === 'vw-sat') {
    sources.vwSat = tiles('Satellite'); sources.vwHyb = tiles('Hybrid');
    layers.push({ id: 'vw-sat', type: 'raster', source: 'vwSat' }, { id: 'vw-hyb', type: 'raster', source: 'vwHyb' });
  } else {
    sources.vwBase = tiles('Base');
    layers.push({ id: 'vw-base', type: 'raster', source: 'vwBase' });
  }
  return { ...base, name: `nuke-aegis-${kind}`, sources, layers };
}

export class GlobeMap {
  private constructor(private ml: MapLibre, readonly map: ML.Map, private ev: { onPick?: (p: PickInfo) => void; onFallback?: (why: string) => void; onMove?: (v: View) => void }) {}
  fallback = false;
  projection: Projection = 'globe';
  basemap: Basemap = 'liberty';
  private vwKey = '';
  private layers: MapLayer[] = [];
  private styleReady = false;
  private popup: ML.Popup | null = null;

  static async create(el: HTMLElement, o: { projection: Projection; basemap: Basemap; vworldKey: string; view: Partial<View> } & GlobeMap['ev']) {
    const ml = (await import('maplibre-gl')) as unknown as MapLibre;
    ml.setWorkerUrl(MAPLIBRE_WORKER);
    const map = new ml.Map({
      container: el, style: OFM.liberty, center: [o.view.lon ?? 127.0, o.view.lat ?? 37.5], zoom: o.view.zoom ?? 1.5,
      bearing: o.view.bearing ?? 0, pitch: o.view.pitch ?? 0, maxPitch: 75, attributionControl: false,
    });
    const g = new GlobeMap(ml, map, o);
    g.projection = o.projection; g.vwKey = o.vworldKey;
    map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-left');   // 오른쪽 위는 사이트 번역 단추 자리
    map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
    // 사용자 예시처럼 서울에 표시
    new ml.Marker({ color: '#2563eb' }).setLngLat([126.978, 37.566]).setPopup(new ml.Popup({ offset: 24 }).setText('서울 (서울특별시청)')).addTo(map);
    map.on('style.load', () => { g.styleReady = true; g.applyProjection(); g.addAll(); });
    map.on('click', (e) => g.click(e));
    map.on('moveend', () => o.onMove?.(g.getView()));
    map.once('load', () => el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    g.watchStyle();
    if (o.basemap !== 'liberty') await g.setBasemap(o.basemap);
    return g;
  }

  /** OpenFreeMap이 안 되면 내장 지도로 (한 번) */
  private watchStyle() {
    let ok = false, errors = 0;
    const go = async (why: string) => {
      if (ok || this.fallback || this.basemap.startsWith('vw')) return;
      this.fallback = true;
      this.styleReady = false;
      this.map.setStyle(await fallbackStyle(this.basemap === 'positron' ? 'light' : 'dark'), { diff: false });
      this.ev.onFallback?.(why);
    };
    const timer = setTimeout(() => void go('지도 서비스 응답 없음'), 9000);
    this.map.once('idle', () => { if (!this.fallback) { ok = true; clearTimeout(timer); } });
    this.map.on('error', (e: ML.ErrorEvent & { sourceId?: string }) => {
      if (ok || this.fallback || (e.sourceId ?? '').startsWith('g-') || (e.sourceId ?? '').startsWith('vw')) return;
      if (++errors >= 3) { clearTimeout(timer); void go('지도 서비스 오류'); }
    });
  }

  async setBasemap(b: Basemap, vworldKey = this.vwKey) {
    this.basemap = b; this.vwKey = vworldKey;
    this.styleReady = false;
    let style: string | ML.StyleSpecification;
    if (b === 'vw-sat' || b === 'vw-base') style = await vworldStyle(vworldKey, b);
    else if (this.fallback) style = await fallbackStyle(b === 'positron' ? 'light' : 'dark');
    else style = OFM[b];
    this.map.setStyle(style, { diff: false });
  }

  /** 3D 지구본 ↔ 2D 지도: 투영만 바꿉니다 (레이어·위치 그대로) */
  setProjection(p: Projection) { this.projection = p; this.applyProjection(); }
  private applyProjection() {
    if (!this.styleReady) return;
    try {
      this.map.setProjection({ type: this.projection });
      // 지구본일 때 대기권 느낌(줌을 당기면 사라짐)
      this.map.setSky(this.projection === 'globe' ? { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] } as ML.SkySpecification : {} as ML.SkySpecification);
    } catch { /* 오래된 브라우저 */ }
    this.map.getContainer().dataset.projection = this.projection;
  }
  getProjection(): string { try { return (this.map.getProjection() as { type?: string })?.type || this.projection; } catch { return this.projection; } }

  /* ---------------- 레이어 ---------------- */
  setLayers(list: MapLayer[]) {
    const keep = new Set(list.map((l) => l.id));
    for (const old of this.layers) if (!keep.has(old.id)) this.removeLayer(old.id);
    this.layers = list;
    if (this.styleReady) this.addAll();
  }
  private removeLayer(id: string) {
    for (const s of ['fill', 'line', 'pt']) if (this.map.getLayer(`g-${id}-${s}`)) this.map.removeLayer(`g-${id}-${s}`);
    if (this.map.getSource(`g-${id}`)) this.map.removeSource(`g-${id}`);
  }
  private addAll() {
    const m = this.map;
    for (const l of this.layers) {
      const sid = `g-${l.id}`;
      const src = m.getSource(sid) as ML.GeoJSONSource | undefined;
      if (src) src.setData(l.fc as GeoJSON.FeatureCollection); else m.addSource(sid, { type: 'geojson', data: l.fc as GeoJSON.FeatureCollection });
      const st = l.style;
      const add = (spec: ML.AddLayerObject) => { if (!m.getLayer(spec.id)) m.addLayer(spec); };
      add({ id: `${sid}-fill`, type: 'fill', source: sid, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': st.color, 'fill-opacity': st.fillOpacity } });
      add({ id: `${sid}-line`, type: 'line', source: sid, filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]], paint: { 'line-color': st.color, 'line-width': st.lineWidth } });
      add({ id: `${sid}-pt`, type: 'circle', source: sid, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': st.color, 'circle-radius': st.radius, 'circle-stroke-color': st.stroke, 'circle-stroke-width': 1.5, 'circle-pitch-alignment': 'viewport' } });
      for (const s of ['fill', 'line', 'pt']) m.setLayoutProperty(`${sid}-${s}`, 'visibility', l.visible ? 'visible' : 'none');
    }
  }
  renderedCount(id: string): number {
    const ids = ['fill', 'line', 'pt'].map((s) => `g-${id}-${s}`).filter((x) => this.map.getLayer(x));
    return ids.length ? this.map.queryRenderedFeatures({ layers: ids }).length : 0;
  }

  private click(e: ML.MapMouseEvent) {
    const ids = this.layers.filter((l) => l.visible).flatMap((l) => ['pt', 'line', 'fill'].map((s) => `g-${l.id}-${s}`)).filter((x) => this.map.getLayer(x));
    const f = ids.length ? this.map.queryRenderedFeatures(e.point, { layers: ids })[0] : undefined;
    if (!f) return;
    const lid = f.layer.id.replace(/^g-/, '').replace(/-(pt|line|fill)$/, '');
    const layer = this.layers.find((l) => l.id === lid);
    const props = (f.properties || {}) as Record<string, string | number | boolean | null>;
    const info: PickInfo = { layer: layer?.name || '', title: featureTitle(props) || layer?.name || '', rows: popupRows(props), lon: e.lngLat.lng, lat: e.lngLat.lat };
    this.ev.onPick?.(info);
    const box = document.createElement('div');
    box.className = 'globe-pop';
    const h = document.createElement('b'); h.textContent = info.title; box.append(h);
    const sm = document.createElement('small'); sm.textContent = info.layer; box.append(sm);
    for (const [k, v] of info.rows) { const d = document.createElement('div'); const s = document.createElement('span'); s.textContent = k; d.append(s, document.createTextNode(` ${v}`)); box.append(d); }
    this.popup?.remove();
    this.popup = new this.ml.Popup({ maxWidth: '300px' }).setLngLat(e.lngLat).setDOMContent(box).addTo(this.map);
  }

  /* ---------------- 카메라 ---------------- */
  getView(): View { const c = this.map.getCenter(); return { lon: c.lng, lat: c.lat, zoom: this.map.getZoom(), bearing: this.map.getBearing(), pitch: this.map.getPitch() }; }
  setView(v: Partial<View>, animate = false) {
    const o = { center: [v.lon ?? this.map.getCenter().lng, v.lat ?? this.map.getCenter().lat] as [number, number], zoom: v.zoom ?? this.map.getZoom(), bearing: v.bearing ?? 0, pitch: v.pitch ?? 0 };
    if (animate) this.map.flyTo({ ...o, duration: 1200 }); else this.map.jumpTo(o);
  }
  fit(b: [number, number, number, number]) {
    const [w, s, e, n] = b;
    if (e - w < 1e-6 && n - s < 1e-6) { this.map.flyTo({ center: [w, s], zoom: 12 }); return; }
    this.map.fitBounds([[w, s], [e, n]], { padding: 60, maxZoom: 13, duration: 1000 });
  }
  resize() { this.map.resize(); }
  destroy() { this.popup?.remove(); this.map.remove(); }
}
