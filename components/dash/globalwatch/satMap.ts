// 위성 관측 탭의 2D 지도 (MapLibre 하나). 바탕지도는 안전 지도(/guide)와 같은 OpenFreeMap, 안 되면 내장 저해상도 지도.
// 레이어: CEMS 발동 지점 · CEMS 피해 폴리곤(관측 범위·건물·도로 피해 등급) · FIRMS 산불 탐지점(시간 재생) · EONET 산불 사건.
// 시간 재생은 데이터를 다시 넣지 않고 필터·색 식만 바꿔서 수만 개 점에서도 가볍게 돕니다.
// 데이터에서 온 글자는 textContent로만 넣습니다 (innerHTML 금지).
import type * as ML from 'maplibre-gl';
import { MAPLIBRE_WORKER } from '@/lib/guide/maplibre-version';
import { OFM, fallbackStyle } from '@/components/guide/map';
import { AGE_KO, CEMS_ATTRIB, DAMAGE_KO, FIRMS_ATTRIB, ageClass, damageLevel, type CemsActivation, type CemsLayer, type EonetFire, type FireRow } from '@/lib/sat/logic';

type MapLibre = typeof ML;
export type Theme = 'dark' | 'light';
export type Mode = 'damage' | 'fire';
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const CAT_COLOR: Record<string, string> = { 홍수: '#3b9dff', 산불: '#ff6b2c', 지진: '#c084fc', '폭풍·태풍': '#22d3ee', 산사태: '#d6a35c', 산업사고: '#f43f5e', 화산: '#ef4444' };
export const AGE_COLOR = ['#ff2e2e', '#ff8a00', '#ffc94d', '#9a8574'];
export const DAMAGE_COLOR = ['#64748b', '#facc15', '#fb923c', '#dc2626'];
const catColor = (ko: string) => CAT_COLOR[ko] || '#94a3b8';

export type SatEvents = { onPickActivation?: (code: string) => void; onFallback?: () => void };

export class SatMap {
  private constructor(private ml: MapLibre, readonly map: ML.Map, private ev: SatEvents, private theme: Theme) {}
  fallback = false;
  private acts: GeoJSON.FeatureCollection = EMPTY;
  private fires: GeoJSON.FeatureCollection = EMPTY;
  private eonet: GeoJSON.FeatureCollection = EMPTY;
  private cemsLayers: { id: string; layer: CemsLayer; data: GeoJSON.FeatureCollection }[] = [];
  private mode: Mode = 'damage';
  private tMin = Number.POSITIVE_INFINITY;
  private showEonet = true;
  private popup: ML.Popup | null = null;
  /** 바탕지도 스타일이 붙어 있어 레이어를 더할 수 있는지 (setStyle 중에는 false → style.load에서 addAll이 다시 붙임) */
  private styleReady = false;

  static async create(el: HTMLElement, o: { theme: Theme; styles?: { dark?: string; light?: string } } & SatEvents) {
    const ml = (await import('maplibre-gl')) as unknown as MapLibre;
    ml.setWorkerUrl(MAPLIBRE_WORKER);
    const map = new ml.Map({
      container: el, style: (o.styles?.[o.theme] || OFM[o.theme]).trim(), center: [127.8, 36.3], zoom: 2.2, minZoom: 1, maxZoom: 17,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    });
    const sm = new SatMap(ml, map, o, o.theme);
    map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.addControl(new ml.AttributionControl({ compact: true, customAttribution: [CEMS_ATTRIB, FIRMS_ATTRIB, 'NASA EONET'] }), 'bottom-right');
    map.on('style.load', () => { sm.styleReady = true; sm.addAll(); });
    // 출처 표시는 접어 두고 (i) 단추로 펼침 — 좁은 화면에서 지도를 가리지 않게
    map.once('load', () => el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    map.on('click', (e) => sm.click(e));
    sm.watchStyle();
    return sm;
  }

  private watchStyle() {
    let ok = false, errors = 0;
    const go = async () => {
      if (ok || this.fallback) return;
      this.fallback = true;
      this.styleReady = false;
      this.map.setStyle(await fallbackStyle(this.theme), { diff: false });
      this.ev.onFallback?.();
    };
    const timer = setTimeout(go, 9000);
    this.map.once('idle', () => { if (!this.fallback) { ok = true; clearTimeout(timer); } });
    this.map.on('error', (e: ML.ErrorEvent & { sourceId?: string }) => {
      if (ok || this.fallback || (e.sourceId ?? '').startsWith('sat-')) return;
      if (++errors >= 3) { clearTimeout(timer); void go(); }
    });
  }
  async setTheme(t: Theme, styles?: { dark?: string; light?: string }) {
    if (t === this.theme) return;
    this.theme = t;
    this.styleReady = false;
    this.map.setStyle(this.fallback ? await fallbackStyle(t) : (styles?.[t] || OFM[t]), { diff: false });
  }
  destroy() { this.popup?.remove(); this.map.remove(); }

  /* ---------------- 레이어 만들기 (바탕지도를 바꿔도 다시 붙음) ---------------- */
  private add(l: ML.AddLayerObject) { if (!this.map.getLayer(l.id)) this.map.addLayer(l); }
  private src(id: string, data: GeoJSON.FeatureCollection) {
    const s = this.map.getSource(id) as ML.GeoJSONSource | undefined;
    if (s) s.setData(data); else this.map.addSource(id, { type: 'geojson', data });
  }
  private addAll() {
    const m = this.map;
    // CEMS 피해 레이어 (아래), 발동 지점 (위)
    for (const c of this.cemsLayers) this.addCemsLayer(c.id, c.layer, c.data);
    this.src('sat-acts', this.acts);
    this.add({ id: 'sat-acts-halo', type: 'circle', source: 'sat-acts', filter: ['==', ['get', 'sel'], 1], paint: { 'circle-radius': 16, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
    this.add({ id: 'sat-acts', type: 'circle', source: 'sat-acts', paint: {
      'circle-radius': ['case', ['==', ['get', 'open'], 1], 8, 6], 'circle-color': ['get', 'color'], 'circle-opacity': ['case', ['==', ['get', 'open'], 1], 0.95, 0.6],
      'circle-stroke-color': this.theme === 'dark' ? '#061224' : '#ffffff', 'circle-stroke-width': 1.5 } });
    // 산불 탐지점: 시간 필터·나이 색은 setFireTime이 갱신
    this.src('sat-fires', this.fires);
    this.add({ id: 'sat-fires-glow', type: 'circle', source: 'sat-fires', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 4, 8, 10], 'circle-color': '#ff3b1f', 'circle-blur': 1, 'circle-opacity': 0.35 } });
    this.add({ id: 'sat-fires', type: 'circle', source: 'sat-fires', paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, ['interpolate', ['linear'], ['get', 'frp'], 0, 1.2, 50, 2.4, 500, 4], 9, ['interpolate', ['linear'], ['get', 'frp'], 0, 3, 50, 6, 500, 10]],
      'circle-color': AGE_COLOR[3], 'circle-opacity': 0.9, 'circle-stroke-width': 0 } });
    this.src('sat-eonet', this.eonet);
    this.add({ id: 'sat-eonet', type: 'circle', source: 'sat-eonet', paint: { 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 2, 'circle-stroke-color': ['case', ['==', ['get', 'rx'], 1], '#94a3b8', '#fde047'] } });
    m.getCanvas().style.cursor = '';
    for (const id of ['sat-acts', 'sat-eonet', 'sat-fires']) {
      m.on('mouseenter', id, () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', id, () => { m.getCanvas().style.cursor = ''; });
    }
    this.applyMode();
    this.applyFireTime();
  }
  private addCemsLayer(id: string, layer: CemsLayer, data: GeoJSON.FeatureCollection) {
    this.src(id, data);
    const before = this.map.getLayer('sat-acts-halo') ? 'sat-acts-halo' : undefined;
    const isEvent = layer.kind === 'observedEvent';
    const isAoi = layer.kind === 'areaOfInterest';
    const evColor = ['match', ['get', 'event_type'], '5-Flood', '#3b9dff', '7-Fire', '#ff6b2c', '#f43f5e'];
    const dmg = ['match', ['get', 'damage_gra'], 'Destroyed', DAMAGE_COLOR[3], 'Damaged', DAMAGE_COLOR[2], 'Possibly damaged', DAMAGE_COLOR[1], DAMAGE_COLOR[0]];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const color: any = isEvent ? evColor : dmg;
    const addB = (l: ML.AddLayerObject) => { if (!this.map.getLayer(l.id)) this.map.addLayer(l, before); };
    if (isAoi) {
      addB({ id: `${id}-line`, type: 'line', source: id, paint: { 'line-color': this.theme === 'dark' ? '#e2e8f0' : '#334155', 'line-width': 1.5, 'line-dasharray': [3, 2] } });
      return;
    }
    addB({ id: `${id}-fill`, type: 'fill', source: id, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': color, 'fill-opacity': isEvent ? 0.45 : 0.7 } });
    addB({ id: `${id}-line`, type: 'line', source: id, filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]], paint: { 'line-color': color, 'line-width': isEvent ? 0.8 : 2 } });
    addB({ id: `${id}-pt`, type: 'circle', source: id, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': color, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2, 14, 5], 'circle-stroke-color': '#000', 'circle-stroke-width': 0.5 } });
  }

  /* ---------------- 모드·데이터 ---------------- */
  setMode(mode: Mode) { this.mode = mode; this.popup?.remove(); this.applyMode(); }
  private vis(id: string, on: boolean) { if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }
  private applyMode() {
    const d = this.mode === 'damage', f = this.mode === 'fire';
    ['sat-acts', 'sat-acts-halo'].forEach((id) => this.vis(id, d));
    for (const c of this.cemsLayers) ['fill', 'line', 'pt'].forEach((k) => this.vis(`${c.id}-${k}`, d));
    ['sat-fires', 'sat-fires-glow'].forEach((id) => this.vis(id, f));
    this.vis('sat-eonet', f && this.showEonet);
  }

  setActivations(list: CemsActivation[], selected: string | null) {
    this.acts = { type: 'FeatureCollection', features: list.map((a) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
      properties: { code: a.code, color: catColor(a.categoryKo), open: a.closed ? 0 : 1, sel: a.code === selected ? 1 : 0, name: a.name, cat: a.categoryKo } })) };
    if (this.map.getSource('sat-acts')) (this.map.getSource('sat-acts') as ML.GeoJSONSource).setData(this.acts);
  }
  clearCems() {
    for (const c of this.cemsLayers) {
      for (const k of ['fill', 'line', 'pt']) if (this.map.getLayer(`${c.id}-${k}`)) this.map.removeLayer(`${c.id}-${k}`);
      if (this.map.getSource(c.id)) this.map.removeSource(c.id);
    }
    this.cemsLayers = [];
  }
  addCems(layer: CemsLayer, data: GeoJSON.FeatureCollection) {
    const id = `sat-cems-${this.cemsLayers.length}`;
    this.cemsLayers.push({ id, layer, data });
    if (this.styleReady) this.addCemsLayer(id, layer, data);
    this.applyMode();
  }
  fit(bbox: [number, number, number, number], maxZoom = 12) {
    const [w, s, e, n] = bbox;
    if (![w, s, e, n].every(Number.isFinite)) return;
    if (e - w < 1e-6 && n - s < 1e-6) { this.map.flyTo({ center: [w, s], zoom: Math.min(maxZoom, 10) }); return; }
    this.map.fitBounds([[w, s], [e, n]], { padding: 50, maxZoom, duration: 900 });
  }
  flyTo(lon: number, lat: number, zoom = 8) { this.map.flyTo({ center: [lon, lat], zoom, duration: 900 }); }

  setFires(rows: FireRow[]) {
    this.fires = { type: 'FeatureCollection', features: rows.map((r) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [r[1], r[0]] }, properties: { tm: r[2], frp: r[3], c: r[4], n: r[5] } })) };
    if (this.styleReady && this.map.getSource('sat-fires')) (this.map.getSource('sat-fires') as ML.GeoJSONSource).setData(this.fires);
    this.applyFireTime();
  }
  setEonet(list: EonetFire[], show: boolean) {
    this.showEonet = show;
    this.eonet = { type: 'FeatureCollection', features: list.map((e) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
      properties: { title: e.title, size: e.size, date: e.date ?? 0, link: e.link, rx: e.prescribed ? 1 : 0 } })) };
    if (this.map.getSource('sat-eonet')) (this.map.getSource('sat-eonet') as ML.GeoJSONSource).setData(this.eonet);
    this.applyMode();
  }
  /** 재생 시각(분 단위 epoch)까지의 점만, 나이에 따라 색을 바꿔 표시 */
  setFireTime(tMin: number) { this.tMin = tMin; this.applyFireTime(); }
  private applyFireTime() {
    if (!this.map.getLayer('sat-fires')) return;
    const T = Number.isFinite(this.tMin) ? this.tMin : 1e12;
    const filter: ML.FilterSpecification = ['<=', ['get', 'tm'], T];
    this.map.setFilter('sat-fires', filter);
    this.map.setFilter('sat-fires-glow', ['all', filter, ['>=', ['get', 'tm'], T - 360]]);
    const age = ['-', T, ['get', 'tm']];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.map.setPaintProperty('sat-fires', 'circle-color', ['step', age, AGE_COLOR[0], 361, AGE_COLOR[1], 1441, AGE_COLOR[2], 4321, AGE_COLOR[3]] as any);
  }

  /* ---------------- 누르기 ---------------- */
  private click(e: ML.MapMouseEvent) {
    const m = this.map;
    const layers = ['sat-acts', 'sat-eonet', 'sat-fires', ...this.cemsLayers.flatMap((c) => [`${c.id}-fill`, `${c.id}-pt`, `${c.id}-line`])].filter((id) => m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== 'none');
    const f = m.queryRenderedFeatures(e.point, { layers })[0];
    if (!f) return;
    const p = (f.properties || {}) as Record<string, unknown>;
    const lid = f.layer.id;
    if (lid === 'sat-acts') { this.ev.onPickActivation?.(String(p.code)); return; }
    const box = document.createElement('div');
    box.className = 'sat-pop';
    const line = (b: string, v: string) => { const d = document.createElement('div'); const s = document.createElement('b'); s.textContent = b; d.append(s, document.createTextNode(` ${v}`)); box.append(d); };
    if (lid === 'sat-eonet') {
      line(p.rx ? '계획 소각(RX)' : '산불 사건', String(p.title || ''));
      if (p.size) line('면적', String(p.size));
      if (p.link && /^https:\/\//.test(String(p.link))) { const a = document.createElement('a'); a.href = String(p.link); a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'NASA EONET 원문'; box.append(a); }
    } else if (lid === 'sat-fires') {
      const tm = Number(p.tm) * 60000;
      line('위성 열점', `FRP ${Number(p.frp).toFixed(1)} MW`);
      line('탐지', new Date(tm + 9 * 3600_000).toISOString().slice(5, 16).replace('T', ' ') + ' KST');
      line('신뢰도', ['낮음', '보통', '높음'][Number(p.c)] || '—');
      if (Number.isFinite(this.tMin)) line('재생 시각 기준', AGE_KO[ageClass((this.tMin - Number(p.tm)) / 60)]);
    } else {
      const lvl = damageLevel(p.damage_gra);
      if (lvl >= 0) line('피해 등급', DAMAGE_KO[lvl]);
      if (p.notation) line('구분', String(p.notation));
      if (p.obj_type) line('대상', String(p.obj_type));
      if (p.obj_desc) line('설명', String(p.obj_desc));
      if (p.det_method) line('판독', String(p.det_method));
      if (!box.childElementCount) line('Copernicus EMS', '피해 지도 요소');
    }
    this.popup?.remove();
    this.popup = new this.ml.Popup({ closeButton: true, maxWidth: '280px' }).setLngLat(e.lngLat).setDOMContent(box).addTo(m);
  }
}
