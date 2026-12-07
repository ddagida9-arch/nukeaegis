'use client';
// /globe — NUKE AEGIS 지구본·지도
//   ① 3D 지구본 / ② 2D 지도 : MapLibre GL JS 하나 + OpenFreeMap (단추로 globe ↔ mercator 투영만 바꿈)
//   ③ 3D (CesiumJS)        : Apache 2.0 엔진만, Cesium ion 미사용 (상업적 이용 가능)
//   ④ 한국 정밀 3D         : 브이월드 WebGL 3D API 3.0 (지형·3D 건물, 인증키 필요) — /vworld3d.html 을 iframe으로
// 대피시설·방사선 측정소·원전 같은 GeoJSON 레이어는 네 화면 모두 같은 색·크기로 그립니다 (lib/globe/layers.ts).
// 정적 사이트에서 서버 없이 돌아갑니다. 불러온 파일은 이 브라우저 안에서만 쓰고 어디에도 올리지 않습니다.
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Building2, FileUp, Globe2, KeyRound, LocateFixed, Map as MapIcon, Mountain, X } from 'lucide-react';
import {
  GeoError, KIND_KO, csvToGeoJSON, featureTitle, popupRows, isVworldKey, parseLayerConfig, ringsAround, sanitizeGeoJSON, sheltersToFeatures, styleFor, zoomToHeight, heightToZoom,
  type FC, type LayerKind, type LayerStyle,
} from '@/lib/globe/layers';
import { BASEMAP_KO, GlobeMap, type Basemap, type PickInfo } from './mlView';
import { CESIUM_IMAGERY_KO, CesiumGlobe, type CesiumImagery } from './cesiumView';
import AegisMark from '@/components/brand/AegisMark';
import g from './globe.module.css';

type ViewMode = 'globe' | 'map' | 'cesium' | 'vworld';
const MODES: { k: ViewMode; t: string; d: string; icon: typeof Globe2 }[] = [
  { k: 'globe', t: '3D 지구본', d: 'MapLibre · OpenFreeMap', icon: Globe2 },
  { k: 'map', t: '2D 지도', d: 'MapLibre · OpenFreeMap', icon: MapIcon },
  { k: 'cesium', t: '3D (Cesium)', d: 'Apache 2.0 · ion 미사용', icon: Mountain },
  { k: 'vworld', t: '한국 정밀 3D', d: '브이월드 지형·건물', icon: Building2 },
];
const ENGINE_NOTE: Record<ViewMode, string> = {
  globe: 'MapLibre GL JS(BSD-3) + OpenFreeMap(무료·키 없음, © OpenStreetMap). 지구본 투영 — 끌어서 돌리고, 오른쪽 단추나 Ctrl+끌기로 기울일 수 있습니다.',
  map: '같은 MapLibre 지도를 2D(메르카토르) 투영으로 바꾼 화면입니다. 레이어·위치는 그대로입니다.',
  cesium: 'CesiumJS(Apache 2.0) 엔진만 씁니다. Cesium ion(비상업 무료 요금제) 지형·영상은 부르지 않아 상업적 사이트에서도 비용·제약이 없습니다. 지형은 평평한 타원체입니다.',
  vworld: '국토교통부 브이월드 WebGL 3D 지도(Cesium 기반)로 한국 지형과 3D 건물을 봅니다. 인증키와, 브이월드에 등록한 서비스 URL이 필요합니다.',
};
const KEY_STORE = 'nuke-aegis-vworld-key';

type LayerState = { id: string; name: string; kind: LayerKind; style: LayerStyle; visible: boolean; status: 'idle' | 'load' | 'ok' | 'none' | 'err'; msg?: string; fc?: FC; bbox?: [number, number, number, number] | null; count?: number; source: string; user?: boolean; how?: string };

type Cfg = { vworldApiKey?: string; globe?: { layers?: unknown } };
const cfg = (): Cfg => (typeof window !== 'undefined' ? ((window as unknown as { AEGIS_CONFIG?: Cfg }).AEGIS_CONFIG || {}) : {});

function readHash(): { mode?: ViewMode; lon?: number; lat?: number; zoom?: number } {
  try {
    const p = new URLSearchParams(location.hash.slice(1));
    const m = p.get('v') as ViewMode | null;
    const [lon, lat, zoom] = (p.get('c') || '').split(',').map(Number);
    return { mode: m && MODES.some((x) => x.k === m) ? m : undefined, ...(Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lon, lat, zoom: Number.isFinite(zoom) ? zoom : undefined } : {}) };
  } catch { return {}; }
}
const bboxOfFc = (fc: FC) => sanitizeGeoJSON(fc).bbox;

export default function GlobeApp() {
  const [mode, setMode] = useState<ViewMode>('globe');
  const [ready, setReady] = useState(false);
  const mlEl = useRef<HTMLDivElement>(null);
  const csEl = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const ml = useRef<GlobeMap | null>(null);
  const cs = useRef<CesiumGlobe | null>(null);
  const [csState, setCsState] = useState<'idle' | 'load' | 'ok' | 'err'>('idle');
  const [basemap, setBasemap] = useState<Basemap>('liberty');
  const [imagery, setImagery] = useState<CesiumImagery>('gibs');
  const [fallback, setFallback] = useState('');
  const [layers, setLayers] = useState<LayerState[]>([]);
  const [pick, setPick] = useState<PickInfo | null>(null);
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const [vwKey, setVwKey] = useState('');
  const [vwKeyFrom, setVwKeyFrom] = useState<'browser' | 'config' | ''>('');
  const [keyInput, setKeyInput] = useState('');
  const [vwState, setVwState] = useState<'idle' | 'load' | 'ready' | 'nokey' | 'error'>('idle');
  const [panel, setPanel] = useState(true);
  const view = useRef({ lon: 127.0, lat: 37.5, zoom: 1.5 });

  /* ---------- 처음: 주소·키·레이어 목록 ---------- */
  useEffect(() => {
    const h = readHash();
    if (h.lon !== undefined) view.current = { lon: h.lon, lat: h.lat as number, zoom: h.zoom ?? 5 };
    let k = '', from: 'browser' | 'config' | '' = '';
    try { k = localStorage.getItem(KEY_STORE) || ''; if (k) from = 'browser'; } catch { /* */ }
    if (!k && isVworldKey(cfg().vworldApiKey)) { k = String(cfg().vworldApiKey).trim(); from = 'config'; }
    if (isVworldKey(k)) { setVwKey(k.trim()); setVwKeyFrom(from); }
    const base: LayerState[] = [
      { id: 'nuclear', name: '원자력발전소 (5개 부지)', kind: 'nuclear', style: styleFor('nuclear'), visible: true, status: 'idle', source: '/data/geo/nuclear-plants-kr.geojson' },
      { id: 'nuclear30', name: '원전 30 km 참고 반경', kind: 'ring', style: styleFor('ring'), visible: false, status: 'idle', source: 'derived:nuclear:30' },
      { id: 'radiation', name: '환경방사선 측정소', kind: 'radiation', style: styleFor('radiation'), visible: true, status: 'idle', source: '/data/geo/radiation-stations.geojson',
        how: '공식 측정소 목록(CSV)을 받아 npm run data:geojson -- 파일.csv --kind radiation 으로 /data/geo/radiation-stations.geojson 을 만들면 표시됩니다.' },
      { id: 'shelters', name: '민방위 대피시설 (전국)', kind: 'shelter', style: styleFor('shelter'), visible: false, status: 'idle', source: 'shelters',
        how: '공공데이터포털 민방위 대피시설 CSV로 npm run data:shelters 를 실행하면 표시됩니다 (안전 지도와 같은 자료).' },
      ...parseLayerConfig(cfg().globe?.layers).map((c): LayerState => ({ id: c.id, name: c.name, kind: c.kind, style: styleFor(c.kind, c.color), visible: c.visible !== false, status: 'idle', source: c.url })),
    ];
    setLayers(base);
    setMode(h.mode || 'globe');
  }, []);

  /* ---------- 레이어 받기 (켜질 때 한 번) ---------- */
  const loadLayer = useCallback(async (l: LayerState): Promise<Partial<LayerState>> => {
    try {
      if (l.source === 'shelters') {
        const r = await fetch('/data/shelters/index.json', { cache: 'no-cache' });
        if (!r.ok) return { status: 'none', msg: '이 사이트에 대피시설 자료가 아직 없습니다.' };
        const idx = (await r.json()) as { files?: Record<string, string>; source?: { org?: string; published_at?: string } };
        const files = Object.values(idx.files || {}).filter((f) => /^[\w-]+\.json$/.test(f));
        const rows = (await Promise.all(files.map((f) => fetch(`/data/shelters/${f}`).then((x) => (x.ok ? x.json() : { items: [] })).then((j: { items?: unknown[] }) => j.items || []).catch(() => [])))).flat();
        const fc: FC = { type: 'FeatureCollection', features: sheltersToFeatures(rows) };
        if (!fc.features.length) return { status: 'none', msg: '대피시설 자료가 비어 있습니다.' };
        return { status: 'ok', fc, count: fc.features.length, bbox: bboxOfFc(fc), msg: idx.source?.org ? `출처: ${idx.source.org}${idx.source.published_at ? ` (${idx.source.published_at})` : ''}` : undefined };
      }
      if (l.source.startsWith('derived:')) return {};   // 아래에서 원본 레이어를 따라 만듦
      const r = await fetch(l.source, { cache: 'no-cache' });
      if (r.status === 404) return { status: 'none', msg: '자료 파일이 아직 없습니다.' };
      if (!r.ok) return { status: 'err', msg: `받지 못했습니다 (HTTP ${r.status})` };
      const c = sanitizeGeoJSON(await r.json());
      return { status: 'ok', fc: c.fc, count: c.fc.features.length, bbox: c.bbox, msg: c.dropped ? `잘못된 도형 ${c.dropped}개 제외` : undefined };
    } catch (e) {
      return { status: 'err', msg: e instanceof GeoError ? e.message : '자료를 읽지 못했습니다.' };
    }
  }, []);
  useEffect(() => {
    const todo = layers.filter((l) => l.status === 'idle' && (l.visible || l.id === 'nuclear') && !l.source.startsWith('derived:'));
    if (!todo.length) return;
    setLayers((ls) => ls.map((l) => (todo.some((t) => t.id === l.id) ? { ...l, status: 'load' } : l)));
    todo.forEach((t) => void loadLayer(t).then((p) => setLayers((ls) => ls.map((l) => (l.id === t.id ? { ...l, ...p } : l)))));
  }, [layers, loadLayer]);
  // 원전 30 km 반경은 원전 레이어에서 계산
  useEffect(() => {
    const src = layers.find((l) => l.id === 'nuclear'), ring = layers.find((l) => l.id === 'nuclear30');
    if (!src?.fc || !ring || ring.fc) return;
    const fc = ringsAround(src.fc, 30);
    setLayers((ls) => ls.map((l) => (l.id === 'nuclear30' ? { ...l, fc, status: 'ok', count: fc.features.length, bbox: bboxOfFc(fc) } : l)));
  }, [layers]);

  const drawable = useMemo(() => layers.filter((l) => l.fc).map((l) => ({ id: l.id, name: l.name, fc: l.fc as FC, style: l.style, visible: l.visible })), [layers]);

  /* ---------- MapLibre (지구본·2D) ---------- */
  useEffect(() => {
    if (!mlEl.current || ml.current) return;
    let dead = false;
    GlobeMap.create(mlEl.current, {
      projection: 'globe', basemap: 'liberty', vworldKey: '', view: view.current,
      onPick: setPick, onFallback: (why) => setFallback(why), onMove: (v) => { view.current = { lon: v.lon, lat: v.lat, zoom: v.zoom }; },
    }).then((m) => {
      if (dead) { m.destroy(); return; }
      ml.current = m; setReady(true);
      if (navigator.webdriver) (window as unknown as { __globe?: unknown }).__globe = { ml: m, cs: () => cs.current };
    }).catch(() => setErr('지도를 시작하지 못했습니다. 이 브라우저가 WebGL을 지원하는지 확인해 주세요.'));
    return () => { dead = true; ml.current?.destroy(); ml.current = null; };
  }, []);
  useEffect(() => { if (ready) ml.current?.setLayers(drawable); }, [drawable, ready]);
  useEffect(() => { if (ready && (mode === 'globe' || mode === 'map')) { ml.current?.setProjection(mode === 'globe' ? 'globe' : 'mercator'); setTimeout(() => ml.current?.resize(), 0); } }, [mode, ready]);

  /* ---------- Cesium (필요할 때만 불러옴) ---------- */
  useEffect(() => {
    if (mode !== 'cesium' || cs.current || csState === 'load' || !csEl.current) return;
    setCsState('load');
    CesiumGlobe.create(csEl.current, { imagery, vworldKey: vwKey, onPick: setPick }).then((c) => {
      cs.current = c; setCsState('ok');
      const v = view.current;
      c.setView({ lon: v.lon, lat: v.lat, height: zoomToHeight(v.zoom, v.lat) });
      c.setLayers(drawable);
    }).catch(() => setCsState('err'));
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (csState === 'ok') cs.current?.setLayers(drawable); }, [drawable, csState]);
  useEffect(() => () => { cs.current?.destroy(); cs.current = null; }, []);

  /* ---------- 브이월드 3D (iframe) ---------- */
  const postLayers = useCallback(() => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    const slim = drawable.map((l) => ({ id: l.id, name: l.name, style: l.style, visible: l.visible, fc: { features: l.fc.features.slice(0, 20000).map((f) => ({ geometry: f.geometry, title: featureTitle(f.properties), rows: popupRows(f.properties, 6) })) } }));
    w.postMessage({ type: 'aegis-layers', layers: slim }, location.origin);
  }, [drawable]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'aegis-vworld') { setVwState(e.data.state); if (e.data.state === 'ready') postLayers(); }
      if (e.data.type === 'aegis-vworld-view' && Number.isFinite(e.data.lon) && Number.isFinite(e.data.lat)) view.current = { lon: e.data.lon, lat: e.data.lat, zoom: heightToZoom(e.data.h, e.data.lat) };
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [postLayers]);
  useEffect(() => { if (vwState === 'ready') postLayers(); }, [drawable, vwState, postLayers]);
  const [frameSrc, setFrameSrc] = useState('');

  /* ---------- 화면 바꾸기: 보던 곳을 이어서 ---------- */
  const switchMode = useCallback((m: ViewMode) => {
    if (m === mode) return;
    // 지금 화면의 위치를 읽어 둠
    if ((mode === 'globe' || mode === 'map') && ml.current) { const v = ml.current.getView(); view.current = { lon: v.lon, lat: v.lat, zoom: v.zoom }; }
    if (mode === 'cesium' && cs.current) { const v = cs.current.getView(); view.current = { lon: v.lon, lat: v.lat, zoom: heightToZoom(v.height, v.lat) }; }
    if (mode === 'vworld') frame.current?.contentWindow?.postMessage({ type: 'aegis-get-view' }, location.origin);
    const v = view.current;
    if ((m === 'globe' || m === 'map') && ml.current) ml.current.setView({ lon: v.lon, lat: v.lat, zoom: v.zoom });
    if (m === 'cesium' && cs.current) cs.current.setView({ lon: v.lon, lat: v.lat, height: zoomToHeight(v.zoom, v.lat) });
    if (m === 'vworld') {
      // 브이월드는 한국 안에서만 의미가 있음 → 밖이면 서울로
      const inKorea = v.lon > 124 && v.lon < 132 && v.lat > 33 && v.lat < 39;
      const lon = inKorea ? v.lon : 126.978, lat = inKorea ? v.lat : 37.566;
      const h = Math.min(60000, Math.max(800, zoomToHeight(Math.max(v.zoom, 11), lat)));
      setVwState('load');
      setFrameSrc(`/vworld3d.html?lon=${lon.toFixed(5)}&lat=${lat.toFixed(5)}&h=${Math.round(h)}`);
    }
    setMode(m); setPick(null);
    try { history.replaceState(null, '', `#v=${m}&c=${v.lon.toFixed(4)},${v.lat.toFixed(4)},${v.zoom.toFixed(1)}`); } catch { /* */ }
  }, [mode]);
  useEffect(() => { if (mode === 'vworld' && !frameSrc) { setVwState('load'); setFrameSrc('/vworld3d.html'); } }, [mode, frameSrc]);

  /* ---------- 레이어 조작 ---------- */
  const toggle = (id: string) => setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
  const goTo = (l: LayerState) => {
    if (!l.bbox) return;
    if (mode === 'cesium') cs.current?.fit(l.bbox);
    else if (mode === 'vworld') { const [w, s, e, n] = l.bbox; frame.current?.contentWindow?.postMessage({ type: 'aegis-fly', lon: (w + e) / 2, lat: (s + n) / 2, h: Math.max(3000, (n - s) * 111000 * 1.6) }, location.origin); }
    else ml.current?.fit(l.bbox);
  };
  const remove = (id: string) => setLayers((ls) => ls.filter((l) => l.id !== id));
  const addFiles = useCallback(async (files: FileList | File[]) => {
    setErr('');
    for (const file of Array.from(files).slice(0, 5)) {
      if (file.size > 30 * 1024 * 1024) { setErr(`${file.name}: 30 MB보다 큰 파일은 열 수 없습니다.`); continue; }
      try {
        const buf = await file.arrayBuffer();
        let text = new TextDecoder('utf-8').decode(buf);
        if (text.includes('�')) text = new TextDecoder('euc-kr').decode(buf);   // 공공데이터 CSV는 EUC-KR이 많음
        const c = /\.csv$|\.tsv$|\.txt$/i.test(file.name) ? csvToGeoJSON(text) : sanitizeGeoJSON(JSON.parse(text));
        const id = `file${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
        const kind: LayerKind = /방사|radia|측정소|station/i.test(file.name) ? 'radiation' : /대피|shelter/i.test(file.name) ? 'shelter' : 'custom';
        const l: LayerState = { id, name: file.name.slice(0, 60), kind, style: styleFor(kind), visible: true, status: 'ok', fc: c.fc, count: c.fc.features.length, bbox: c.bbox, source: 'file', user: true,
          msg: [c.dropped ? `잘못된 도형 ${c.dropped}개 제외` : '', c.truncated ? '처음 50,000개만 표시' : ''].filter(Boolean).join(' · ') || undefined };
        setLayers((ls) => [...ls, l]);
        setTimeout(() => goTo(l), 50);
      } catch (e) {
        setErr(`${file.name}: ${e instanceof GeoError ? e.message : e instanceof SyntaxError ? 'JSON 형식이 올바르지 않습니다.' : '읽지 못했습니다.'}`);
      }
    }
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- 바탕지도·키 ---------- */
  const changeBasemap = (b: Basemap) => { setBasemap(b); void ml.current?.setBasemap(b, vwKey); };
  const changeImagery = (k: CesiumImagery) => { setImagery(k); void cs.current?.setImagery(k, vwKey); };
  const saveKey = () => {
    const k = keyInput.trim();
    if (!isVworldKey(k)) { setErr('브이월드 인증키 형식이 아닙니다 (영문·숫자·하이픈 16–64자).'); return; }
    try { localStorage.setItem(KEY_STORE, k); } catch { /* */ }
    setVwKey(k); setVwKeyFrom('browser'); setKeyInput(''); setErr('');
    if (mode === 'vworld') { setVwState('load'); setFrameSrc((s) => s + (s.includes('?') ? '&' : '?') + 'r=' + Date.now()); }
  };
  const clearKey = () => {
    try { localStorage.removeItem(KEY_STORE); } catch { /* */ }
    const k = isVworldKey(cfg().vworldApiKey) ? String(cfg().vworldApiKey).trim() : '';
    setVwKey(k); setVwKeyFrom(k ? 'config' : '');
    if (basemap.startsWith('vw') && !k) changeBasemap('liberty');
  };

  const isML = mode === 'globe' || mode === 'map';
  return (
    <div className={g.app} data-view={mode}>
      <header className={g.top}>
        <a className={g.brand} href="/dashboards/"><AegisMark size={28} variant="onDark" /><span><b>NUKE AEGIS</b><small>지구본 · 지도</small></span></a>
        <div className={g.modes} role="tablist" aria-label="화면 종류">
          {MODES.map((m) => { const I = m.icon; return (
            <button key={m.k} type="button" role="tab" aria-selected={mode === m.k} onClick={() => switchMode(m.k)} data-view-btn={m.k}>
              <I size={16} aria-hidden="true" /><span><b>{m.t}</b><small>{m.d}</small></span>
            </button>
          ); })}
        </div>
        {isML && (
          <button type="button" className={g.toggle} onClick={() => switchMode(mode === 'globe' ? 'map' : 'globe')} data-toggle>
            {mode === 'globe' ? <><MapIcon size={15} aria-hidden="true" />2D 지도로</> : <><Globe2 size={15} aria-hidden="true" />3D 지구본으로</>}
          </button>
        )}
        <span className={g.spacer} />
        <button type="button" className={g.iconBtn} onClick={() => setPanel((p) => !p)} aria-expanded={panel} aria-controls="globe-panel">레이어</button>
        <a className={g.link} href="/dashboards/">대시보드</a>
      </header>

      <div className={g.body}>
        <aside id="globe-panel" className={g.panel} hidden={!panel}>
          <p className={g.note}>{ENGINE_NOTE[mode]}</p>
          {isML && (
            <label className={g.field}><span>바탕지도</span>
              <select value={basemap} onChange={(e) => changeBasemap(e.target.value as Basemap)} data-basemap>
                {(Object.keys(BASEMAP_KO) as Basemap[]).filter((b) => vwKey || !b.startsWith('vw')).map((b) => <option key={b} value={b}>{BASEMAP_KO[b]}</option>)}
              </select>
            </label>
          )}
          {mode === 'cesium' && (
            <label className={g.field}><span>바탕 영상</span>
              <select value={imagery} onChange={(e) => changeImagery(e.target.value as CesiumImagery)} data-imagery>
                {(Object.keys(CESIUM_IMAGERY_KO) as CesiumImagery[]).filter((k) => vwKey || k !== 'vw').map((k) => <option key={k} value={k}>{CESIUM_IMAGERY_KO[k]}</option>)}
              </select>
            </label>
          )}
          {fallback && isML && basemap !== 'vw-sat' && basemap !== 'vw-base' && <p className={g.warn}>OpenFreeMap에 연결하지 못해 내장 저해상도 지도로 보여 줍니다 ({fallback}).</p>}

          <h2 className={g.h2}>레이어 <small>네 화면 모두 같은 모양</small></h2>
          <ul className={g.layers}>
            {layers.map((l) => (
              <li key={l.id} data-layer={l.id} data-status={l.status}>
                <label>
                  <input type="checkbox" checked={l.visible} onChange={() => toggle(l.id)} />
                  <i className={g.swatch} style={{ background: l.style.color, borderColor: l.style.stroke }} aria-hidden="true" />
                  <span><b>{l.name}</b><small>{KIND_KO[l.kind]}{l.status === 'ok' ? ` · ${l.count?.toLocaleString()}개` : l.status === 'load' ? ' · 받는 중…' : l.status === 'none' ? ' · 자료 없음' : l.status === 'err' ? ' · 오류' : ''}</small></span>
                </label>
                {l.status === 'ok' && l.bbox && <button type="button" className={g.mini} onClick={() => goTo(l)} title="이 레이어로 이동" aria-label={`${l.name}로 이동`}><LocateFixed size={14} aria-hidden="true" /></button>}
                {l.user && <button type="button" className={g.mini} onClick={() => remove(l.id)} title="목록에서 빼기" aria-label={`${l.name} 빼기`}><X size={14} aria-hidden="true" /></button>}
                {l.msg && <p className={g.small}>{l.msg}</p>}
                {l.status === 'none' && l.how && <p className={g.small}>{l.how}</p>}
              </li>
            ))}
          </ul>
          <label className={g.file} onDragOver={(e) => e.preventDefault()}>
            <FileUp size={16} aria-hidden="true" /><span><b>GeoJSON·CSV 파일 불러오기</b><small>측정소·대피소 목록 등 (이 브라우저 안에서만 사용, 어디에도 올리지 않음)</small></span>
            <input type="file" accept=".geojson,.json,.csv,.tsv,.txt" multiple onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ''; }} data-file />
          </label>
          {err && <p className={g.err} role="alert">{err}</p>}

          <h2 className={g.h2}><KeyRound size={15} aria-hidden="true" /> 브이월드 인증키</h2>
          {vwKey ? (
            <p className={g.small} data-vwkey="set">설정됨 ({vwKeyFrom === 'browser' ? '이 브라우저에 저장' : 'aegis-config.js'}) · 끝자리 …{vwKey.slice(-4)}
              {vwKeyFrom === 'browser' && <button type="button" className={g.linkBtn} onClick={clearKey}>지우기</button>}</p>
          ) : (
            <p className={g.small} data-vwkey="none">없음 — 한국 정밀 3D와 브이월드 위성·기본지도를 쓰려면 필요합니다.</p>
          )}
          <div className={g.keyRow}>
            <input type="password" autoComplete="off" spellCheck={false} placeholder="발급받은 키 붙여넣기" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} aria-label="브이월드 인증키" />
            <button type="button" className={g.iconBtn} onClick={saveKey}>저장</button>
          </div>
          <p className={g.small}>키는 이 브라우저에만 저장됩니다. 모든 방문자에게 적용하려면 운영자가 aegis-config.js의 vworldApiKey에 넣으세요. 발급: <a href="https://www.vworld.kr/" target="_blank" rel="noopener">vworld.kr</a> 회원가입 → 오픈API → 인증키 발급 (서비스 URL에 이 사이트 주소 등록).</p>
        </aside>

        <main className={g.stage}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files); }}>
          <div ref={mlEl} className={g.canvas} hidden={!isML} data-ml />
          <div ref={csEl} className={g.canvas} hidden={mode !== 'cesium'} data-cesium />
          {mode === 'cesium' && csState === 'load' && <p className={g.overlay} role="status">CesiumJS 3D를 불러오는 중…</p>}
          {mode === 'cesium' && csState === 'err' && <p className={g.overlay} role="alert">CesiumJS를 시작하지 못했습니다 (WebGL 확인).</p>}
          {frameSrc && <iframe ref={frame} className={g.canvas} hidden={mode !== 'vworld'} src={frameSrc} title="한국 정밀 3D (브이월드)" data-vworld onLoad={() => postLayers()} />}
          {mode === 'vworld' && vwState === 'load' && <p className={g.overlay} role="status">브이월드 3D를 불러오는 중…</p>}
          {pick && mode === 'cesium' && (
            <div className={g.pick} role="dialog" aria-label="선택한 지점">
              <button type="button" onClick={() => setPick(null)} aria-label="닫기"><X size={14} aria-hidden="true" /></button>
              <b>{pick.title}</b><small>{pick.layer}</small>
              {pick.rows.map(([k, v]) => <div key={k}><span>{k}</span> {v}</div>)}
            </div>
          )}
          {drag && <div className={g.drop}><FileUp size={28} aria-hidden="true" />GeoJSON·CSV 파일을 놓으세요</div>}
          <p className={g.badge}><Box size={12} aria-hidden="true" />{mode === 'globe' ? '3D 지구본' : mode === 'map' ? '2D 지도' : mode === 'cesium' ? 'CesiumJS 3D' : '브이월드 3D'}</p>
        </main>
      </div>
    </div>
  );
}
