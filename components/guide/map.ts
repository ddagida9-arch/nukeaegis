// SafetyMap — framework-free wrapper around one MapLibre GL JS map (2D, default map of NUKE AEGIS 2.0).
// - Base map: OpenFreeMap (free, no key; OpenStreetMap data). Styles: dark / positron, overridable in aegis-config.js.
// - Outage plan: if the style or its tiles fail, switch to a built-in low-resolution world map made from the site's own
//   /geo/countries-110m.json (Natural Earth, public domain) — no third-party request, so no usage policy is at stake.
// - Overlays: shelters (clustered), USGS earthquakes, the selected point, a general distance-measuring line.
// - All text that comes from data is put into the page with textContent (never innerHTML).
import type * as ML from 'maplibre-gl';
import { MAPLIBRE_WORKER } from '@/lib/guide/maplibre-version';
import { distanceM, fmtDistance, type LngLat } from '@/lib/guide/geo';
import type { Shelter } from '@/lib/guide/shelters';
import type { QuakeFC } from '@/lib/guide/live';
import type { Layer, Theme } from '@/lib/guide/share';

type MapLibre = typeof ML;
export const OFM = { dark: 'https://tiles.openfreemap.org/styles/dark', light: 'https://tiles.openfreemap.org/styles/positron' };
export const OFM_ATTRIB = 'OpenFreeMap © OpenMapTiles · Data © OpenStreetMap contributors';
export const FALLBACK_ATTRIB = '대체 지도: Natural Earth (public domain) via world-atlas · NUKE AEGIS 내장';
const STYLE_TIMEOUT_MS = 9000;

export type MapEvents = {
  onClick?: (p: LngLat) => void;
  onMove?: (v: { lat: number; lon: number; zoom: number }) => void;
  onFallback?: (reason: string) => void;
  onShelter?: (id: string) => void;
  onMeasure?: (m: number | null) => void;
};

export async function fallbackStyle(theme: Theme): Promise<ML.StyleSpecification> {
  const [{ feature }, topo] = await Promise.all([import('topojson-client'), fetch('/geo/countries-110m.json').then((r) => r.json())]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const land = feature(topo, (topo as any).objects.countries) as unknown as GeoJSON.FeatureCollection;
  const dark = theme === 'dark';
  return {
    version: 8, name: 'nuke-aegis-fallback',
    sources: { countries: { type: 'geojson', data: land, attribution: FALLBACK_ATTRIB } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': dark ? '#071224' : '#dfe9f3' } },
      { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': dark ? '#16263d' : '#f6f3ea' } },
      { id: 'boundary-country', type: 'line', source: 'countries', paint: { 'line-color': dark ? '#4d6585' : '#9aa7b6', 'line-width': 0.8 } },
    ],
  };
}

export class SafetyMap {
  private constructor(private ml: MapLibre, readonly map: ML.Map, private ev: MapEvents, private theme: Theme) {}
  fallback = false;
  private shelters: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  private quakes: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  private sel: LngLat | null = null;
  private layers = new Set<Layer>();
  private measuring = false;
  private measurePts: LngLat[] = [];
  private popup: ML.Popup | null = null;

  static async create(el: HTMLElement, o: { theme: Theme; center: LngLat; zoom: number; layers: Layer[]; styles?: { dark?: string; light?: string }; allowFallback: boolean } & MapEvents) {
    const ml = (await import('maplibre-gl')) as unknown as MapLibre;
    ml.setWorkerUrl(MAPLIBRE_WORKER);
    const url = (o.styles?.[o.theme] || OFM[o.theme]).trim();
    const map = new ml.Map({
      container: el, style: url, center: [o.center.lon, o.center.lat], zoom: o.zoom, maxZoom: 18, minZoom: 1,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: false,
      // keep the frame so the PNG screenshot always has the map in it
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    const sm = new SafetyMap(ml, map, o, o.theme);
    o.layers.forEach((l) => sm.layers.add(l));
    map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'top-left');
    map.addControl(new ml.AttributionControl({ compact: false }), 'bottom-right');
    map.on('style.load', () => sm.addOverlays());
    map.on('moveend', () => { const c = map.getCenter(); o.onMove?.({ lat: c.lat, lon: c.lng, zoom: map.getZoom() }); });
    map.on('click', (e) => sm.click(e));
    sm.watchStyle(o.allowFallback);
    return sm;
  }

  /** Base-map failure → built-in map (once). Tile errors before the first rendered frame, or no style in time. */
  private watchStyle(allow: boolean) {
    let ok = false, errors = 0;
    const go = (why: string) => { if (!ok && !this.fallback && allow) void this.useFallback(why); };
    const timer = setTimeout(() => go('지도 서비스 응답 없음'), STYLE_TIMEOUT_MS);
    this.map.once('idle', () => { if (!this.fallback) { ok = true; clearTimeout(timer); } });
    this.map.on('error', (e: ML.ErrorEvent & { sourceId?: string }) => {
      if (ok || this.fallback) return;
      const ours = ['shelters', 'quakes', 'sel', 'measure'].includes(e.sourceId ?? '');
      if (!ours && ++errors >= 3) { clearTimeout(timer); go(`지도 서비스 오류: ${String(e.error?.message ?? e.error ?? '').slice(0, 80)}`); }
    });
  }

  private async useFallback(why: string) {
    this.fallback = true;
    this.map.setStyle(await fallbackStyle(this.theme));
    this.ev.onFallback?.(why);
  }

  async setTheme(t: Theme, styles?: { dark?: string; light?: string }) {
    if (t === this.theme) return;
    this.theme = t;
    this.map.setStyle(this.fallback ? await fallbackStyle(t) : (styles?.[t] || OFM[t]));
  }

  attribution(): string { return this.fallback ? FALLBACK_ATTRIB : OFM_ATTRIB; }

  private dark() { return this.theme === 'dark'; }

  private addOverlays() {
    const m = this.map;
    const glyphs = !!m.getStyle().glyphs;   // the built-in fallback map has no font server → no text labels
    if (!m.getSource('shelters')) m.addSource('shelters', { type: 'geojson', data: this.shelters, cluster: true, clusterRadius: 44, clusterMaxZoom: 14 });
    if (!m.getSource('quakes')) m.addSource('quakes', { type: 'geojson', data: this.quakes, attribution: 'USGS Earthquake Hazards Program (public domain)' });
    if (!m.getSource('sel')) m.addSource('sel', { type: 'geojson', data: this.selData() });
    if (!m.getSource('measure')) m.addSource('measure', { type: 'geojson', data: this.measureData() });
    const add = (l: ML.AddLayerObject) => { if (!m.getLayer(l.id)) m.addLayer(l); };
    add({ id: 'quakes', type: 'circle', source: 'quakes', paint: { 'circle-color': '#FF9F43', 'circle-opacity': 0.75, 'circle-stroke-color': '#3a1d00', 'circle-stroke-width': 1,
      'circle-radius': ['interpolate', ['linear'], ['get', 'mag'], 2.5, 3, 5, 7, 7, 14] } });
    add({ id: 'sh-cluster', type: 'circle', source: 'shelters', filter: ['has', 'point_count'], paint: { 'circle-color': '#4DA3FF', 'circle-opacity': 0.85,
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5, 'circle-radius': ['step', ['get', 'point_count'], 14, 20, 18, 100, 24] } });
    if (glyphs) add({ id: 'sh-count', type: 'symbol', source: 'shelters', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'] }, paint: { 'text-color': '#04121f' } });
    add({ id: 'sh-point', type: 'circle', source: 'shelters', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ['case', ['get', 'verified'], '#00DBA5', '#4DA3FF'],
      'circle-radius': 7, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
    add({ id: 'measure-line', type: 'line', source: 'measure', paint: { 'line-color': '#FFD166', 'line-width': 3, 'line-dasharray': [2, 1] } });
    add({ id: 'measure-pt', type: 'circle', source: 'measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#FFD166', 'circle-radius': 5 } });
    add({ id: 'sel', type: 'circle', source: 'sel', paint: { 'circle-color': '#FF5B64', 'circle-radius': 8, 'circle-stroke-color': this.dark() ? '#ffffff' : '#0a1729', 'circle-stroke-width': 3 } });
    for (const id of ['sh-cluster', 'sh-point']) {
      m.on('mouseenter', id, () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', id, () => { m.getCanvas().style.cursor = ''; });
    }
    this.applyLayers();
  }

  private applyLayers() {
    const m = this.map;
    const vis = (on: boolean) => (on ? 'visible' : 'none');
    for (const id of ['sh-cluster', 'sh-count', 'sh-point']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', vis(this.layers.has('shelters')));
    if (m.getLayer('quakes')) m.setLayoutProperty('quakes', 'visibility', vis(this.layers.has('quakes')));
    for (const l of m.getStyle().layers ?? []) if (/boundary/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', vis(this.layers.has('admin')));
  }

  setLayers(ls: Layer[]) { this.layers = new Set(ls); if (this.map.isStyleLoaded()) this.applyLayers(); }

  setShelters(list: Shelter[]) {
    this.shelters = { type: 'FeatureCollection', features: list.map((s) => ({ type: 'Feature', id: undefined, geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { id: s.id, name: s.name, verified: !!s.verified } })) };
    (this.map.getSource('shelters') as ML.GeoJSONSource | undefined)?.setData(this.shelters);
  }

  setQuakes(fc: QuakeFC | null) {
    this.quakes = (fc as unknown as GeoJSON.FeatureCollection) ?? { type: 'FeatureCollection', features: [] };
    (this.map.getSource('quakes') as ML.GeoJSONSource | undefined)?.setData(this.quakes);
  }

  private selData(): GeoJSON.FeatureCollection {
    return { type: 'FeatureCollection', features: this.sel ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [this.sel.lon, this.sel.lat] } }] : [] };
  }

  select(p: LngLat | null, fly?: number) {
    this.sel = p;
    (this.map.getSource('sel') as ML.GeoJSONSource | undefined)?.setData(this.selData());
    if (p && fly) this.map.flyTo({ center: [p.lon, p.lat], zoom: fly, essential: true, duration: 1200 });
  }

  flyTo(p: LngLat, zoom: number) { this.map.flyTo({ center: [p.lon, p.lat], zoom, essential: true, duration: 1200 }); }

  // ---- general distance measurement (two points). Pure geography, not linked to any other information. ----
  setMeasuring(on: boolean) {
    this.measuring = on;
    this.measurePts = [];
    this.updateMeasure();
    this.map.getCanvas().style.cursor = on ? 'crosshair' : '';
  }
  private measureData(): GeoJSON.FeatureCollection {
    const pts = this.measurePts.map((p) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] } }));
    const line = this.measurePts.length === 2 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: this.measurePts.map((p) => [p.lon, p.lat]) } }] : [];
    return { type: 'FeatureCollection', features: [...pts, ...line] };
  }
  private updateMeasure() {
    (this.map.getSource('measure') as ML.GeoJSONSource | undefined)?.setData(this.measureData());
    this.ev.onMeasure?.(this.measurePts.length === 2 ? distanceM(this.measurePts[0], this.measurePts[1]) : null);
  }

  private click(e: ML.MapMouseEvent) {
    const p = { lat: e.lngLat.lat, lon: e.lngLat.lng };
    if (this.measuring) {
      this.measurePts = this.measurePts.length >= 2 ? [p] : [...this.measurePts, p];
      this.updateMeasure();
      return;
    }
    const f = this.map.getLayer('sh-cluster') ? this.map.queryRenderedFeatures(e.point, { layers: ['sh-cluster', 'sh-point'].filter((l) => this.map.getLayer(l)) }) : [];
    if (f.length) {
      const props = f[0].properties as { cluster_id?: number; id?: string };
      if (props.cluster_id != null) {
        const src = this.map.getSource('shelters') as ML.GeoJSONSource;
        void src.getClusterExpansionZoom(props.cluster_id).then((z) => this.map.easeTo({ center: (f[0].geometry as GeoJSON.Point).coordinates as [number, number], zoom: z }));
      } else if (props.id) this.ev.onShelter?.(props.id);
      return;
    }
    this.ev.onClick?.(p);
  }

  showShelterPopup(s: Shelter, lines: string[]) {
    this.popup?.remove();
    const box = document.createElement('div');
    const h = document.createElement('strong');
    h.textContent = s.name;
    box.appendChild(h);
    for (const l of lines) { const d = document.createElement('div'); d.textContent = l; box.appendChild(d); }
    this.popup = new this.ml.Popup({ closeButton: true, maxWidth: '280px' }).setLngLat([s.lon, s.lat]).setDOMContent(box).addTo(this.map);
  }

  /** PNG of the current map with the provider credit written onto the image (the credit is never removed). */
  screenshot(extra: { legend: string[]; footer: string[] }): string {
    const c = this.map.getCanvas();
    const out = document.createElement('canvas');
    const pad = 12 * (window.devicePixelRatio || 1), fs = Math.round(13 * (window.devicePixelRatio || 1));
    out.width = c.width; out.height = c.height;
    const ctx = out.getContext('2d') as CanvasRenderingContext2D;
    ctx.drawImage(c, 0, 0);
    ctx.font = `${fs}px "IBM Plex Sans KR","Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR",sans-serif`;
    ctx.textBaseline = 'top';
    const box = (lines: string[], x: number, y: number, alignBottom: boolean) => {
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2;
      const h = lines.length * fs * 1.4 + pad * 1.4;
      const top = alignBottom ? y - h : y;
      ctx.fillStyle = 'rgba(6,13,25,0.78)'; ctx.fillRect(x, top, w, h);
      ctx.fillStyle = '#f5f8ff';
      lines.forEach((l, i) => ctx.fillText(l, x + pad, top + pad * 0.7 + i * fs * 1.4));
    };
    if (extra.legend.length) box(extra.legend, pad, pad, false);
    box([...extra.footer, this.attribution()], pad, out.height - pad, true);
    return out.toDataURL('image/png');
  }

  /** Smaller JPEG of the map for reports. */
  reportImage(): string | null {
    try { return this.map.getCanvas().toDataURL('image/jpeg', 0.85); } catch { return null; }
  }

  resize() { this.map.resize(); }
  destroy() { this.popup?.remove(); this.map.remove(); }
}

export const distLabel = fmtDistance;
