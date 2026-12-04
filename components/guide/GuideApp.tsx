'use client';
// NUKE AEGIS 2.0 — 안전 지도 (/guide). 2D first (MapLibre + OpenFreeMap), works on the static edition (Cloudflare Pages)
// without any server: region search (17 시·도 built in + address search), 3-step education (지역 → 교육 → 폭발 유형),
// shelters from static JSON, browser-direct public weather / earthquakes, share links, CSV·KML·GeoJSON, screenshot
// mode, comparison screen, PDF·Word reports made in the browser. The 3D globe is a separate page loaded on request.
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Backpack, BellRing, BookOpen, Camera, ChevronLeft, ChevronRight, CloudSun, Columns2, Download, FileText, Globe2,
  GraduationCap, LayoutDashboard, Link2, LocateFixed, Map as MapIcon, Maximize2, Menu, Moon, Rocket, Ruler, Search, Settings, ShieldCheck, Sun, Upload, X,
} from 'lucide-react';
import { ACTIONS, sourceLine } from '@/lib/safety/guidance';
import { IS_STATIC, apiBase, policy } from '@/lib/site/config';
import { MENU_12, MENU_SIM } from '@/lib/site/menu';
import { siteFetch } from '@/lib/site/api';
import type { Place } from '@/components/earth/places';
import DisplaySettings from '@/components/safety/DisplaySettings';
import { fmtDistance, parseLatLon, roundCoord, type LngLat } from '@/lib/guide/geo';
import { matchSido, SIDO, type Region } from '@/lib/guide/regions';
import { decodeState, DEFAULT_STATE, encodeState, LAYERS, type GuideState, type Layer } from '@/lib/guide/share';
import { BURST_DEFS, SEQUENCE, TOPIC_DEFS } from '@/lib/guide/content';
import { decodeKorean, fromRow, nearest, OFFICIAL_LINKS, protectionLabel, rowsFromCsv, sidoFor, type Near, type Shelter, type ShelterIndex, type ShelterRow } from '@/lib/guide/shelters';
import { compass, freshness, loadQuakes, loadWeather, QUAKE_FEED, type QuakeFC, type Weather } from '@/lib/guide/live';
import { download, stamp, toCsv, toGeoJson, toKml, type ExportPoint } from '@/lib/guide/export';
import { BurstDiagram, BuildingDiagram, LevelTag } from './Diagrams';
import Compare from './Compare';
import type { SafetyMap } from './map';
import 'maplibre-gl/dist/maplibre-gl.css';
import s from './guide.module.css';
import AegisMark from '@/components/brand/AegisMark';

type Sel = LngLat & { label: string; source: 'search' | 'click' | 'gps' | 'region' | 'share' };
const RECENT_KEY = 'nuke-aegis-guide-recent';
const THEME_KEY = 'nuke-aegis-guide-theme';
const LAYER_LABEL: Record<Layer, string> = { shelters: '대피시설', admin: '행정구역 경계', quakes: '공공 재난정보: 지진 (USGS, 7일·규모 2.5+)' };

const ICONS = [GraduationCap, Rocket, CloudSun, ShieldCheck, LocateFixed, Backpack, BellRing, Globe2, FileText, LayoutDashboard, Settings, Settings];
const MENU = MENU_12.map((m, i) => ({ ...m, icon: ICONS[i] }));

const fmtT = (t: number) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function GuideApp() {
  const [st, setSt] = useState<GuideState>(DEFAULT_STATE);
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState<Sel | null>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<(Place & { level?: string })[]>([]);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [recent, setRecent] = useState<Sel[]>([]);
  const [gpsAsk, setGpsAsk] = useState(false);
  const [idx, setIdx] = useState<ShelterIndex | null>(null);
  const [shStatus, setShStatus] = useState<'loading' | 'missing' | 'ok' | 'error' | 'imported'>('loading');
  const [all, setAll] = useState<Shelter[]>([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [sortBy, setSortBy] = useState<'distance' | 'name'>('distance');
  const [wx, setWx] = useState<{ data: Weather | null; error: string | null; cached: boolean } | null>(null);
  const [quakes, setQuakes] = useState<{ fc: QuakeFC | null; error: string | null; at: number | null }>({ fc: null, error: null, at: null });
  const [mapFallback, setMapFallback] = useState<string | null>(null);
  const [mapErr, setMapErr] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shot, setShot] = useState(false);
  const [compare, setCompare] = useState(false);
  const [measure, setMeasure] = useState(false);
  const [measureM, setMeasureM] = useState<number | null>(null);
  const [nowOpen, setNowOpen] = useState(false);
  const [includeGps, setIncludeGps] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [helper, setHelper] = useState<'none' | 'checking' | 'ok' | 'down'>('none');
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<SafetyMap | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadedSido = useRef(new Map<string, Shelter[]>());
  const pol = useMemo(() => (ready ? policy() : null), [ready]);
  const styles = typeof window !== 'undefined' ? window.AEGIS_CONFIG?.mapStyle : undefined;

  // ---- boot: state from the link (or saved theme), recent searches ----
  useEffect(() => {
    let theme = DEFAULT_STATE.theme;
    try { const t = localStorage.getItem(THEME_KEY); if (t === 'dark' || t === 'light') theme = t; } catch { /* */ }
    const hash = window.location.hash;
    const fromLink = /(^|[#&])v=1/.test(hash);
    const stt = decodeState(hash, { ...DEFAULT_STATE, theme });
    const menuHash = hash.replace('#', '');
    if (menuHash === 'shelters' || menuHash === 'wx' || menuHash === 'report') setTimeout(() => document.getElementById(menuHash)?.scrollIntoView(), 400);
    setSt(stt);
    if (fromLink && /c=/.test(hash)) setSel({ lat: stt.lat, lon: stt.lon, label: '공유된 지역', source: 'share' });
    try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').slice(0, 8)); } catch { /* */ }
    setReady(true);
  }, []);

  // ---- optional Oracle helper API: show its state; public features never depend on it ----
  useEffect(() => {
    if (!ready || !apiBase()) return;
    setHelper('checking');
    fetch(`${apiBase()}/api/health`, { signal: AbortSignal.timeout(6000), cache: 'no-store' }).then((r) => setHelper(r.ok ? 'ok' : 'down')).catch(() => setHelper('down'));
  }, [ready]);

  // ---- map (MapLibre loaded on the client only, in its own chunk) ----
  useEffect(() => {
    if (!ready || !mapEl.current || mapRef.current) return;
    let dead = false;
    import('./map').then(({ SafetyMap: SM }) => SM.create(mapEl.current as HTMLElement, {
      theme: st.theme, center: { lat: st.lat, lon: st.lon }, zoom: st.zoom, layers: st.layers, styles, allowFallback: policy().enableStaticFallback,
      onClick: (p) => pick({ ...p, label: `지도에서 선택 (${p.lat.toFixed(3)}, ${p.lon.toFixed(3)})`, source: 'click' }),
      onMove: (v) => setSt((o) => ({ ...o, lat: v.lat, lon: v.lon, zoom: v.zoom })),
      onFallback: (why) => setMapFallback(why),
      onShelter: (id) => setPopupFor(id),
      onMeasure: (m) => setMeasureM(m),
    })).then((m) => {
      if (dead) { m.destroy(); return; }
      mapRef.current = m;
      if (sel) m.select(sel);
    }).catch((e) => setMapErr(`지도를 열지 못했습니다: ${(e as Error).message}. 이 기기에서 WebGL이 꺼져 있을 수 있습니다 — 아래 목록은 그대로 쓸 수 있습니다.`));
    return () => { dead = true; mapRef.current?.destroy(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => { void mapRef.current?.setTheme(st.theme, styles); try { localStorage.setItem(THEME_KEY, st.theme); } catch { /* */ } }, [st.theme, styles]);
  useEffect(() => { mapRef.current?.setLayers(st.layers); }, [st.layers]);
  useEffect(() => { mapRef.current?.setMeasuring(measure); if (!measure) setMeasureM(null); }, [measure]);
  useEffect(() => { setTimeout(() => mapRef.current?.resize(), 280); }, [collapsed, shot, compare]);

  // the address bar always holds the shareable state (replaceState: no history spam)
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => history.replaceState(null, '', encodeState(st)), 400);
    return () => clearTimeout(t);
  }, [st, ready]);

  // ---- shelters: static index, then the 시·도 files around the selected point ----
  useEffect(() => {
    if (!ready) return;
    fetch('/data/shelters/index.json', { cache: 'no-cache' })
      .then(async (r) => { if (r.status === 404) { setShStatus('missing'); return; } if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = (await r.json()) as ShelterIndex; if (j?.version !== 1) throw new Error('형식 오류'); setIdx(j); setShStatus('ok'); })
      .catch(() => setShStatus('error'));
  }, [ready]);
  useEffect(() => {
    if (!idx || !sel || shStatus !== 'ok') return;
    const codes = sidoFor(sel).filter((c) => idx.files[c]);
    Promise.all(codes.map(async (c) => {
      if (loadedSido.current.has(c)) return;
      const r = await fetch(`/data/shelters/${idx.files[c]}`);
      if (!r.ok) return;
      const j = (await r.json()) as { items: ShelterRow[] };
      loadedSido.current.set(c, (j.items ?? []).map((row, i) => fromRow(row, c, i)));
    })).then(() => setAll([...loadedSido.current.values()].flat())).catch(() => setShStatus('error'));
  }, [idx, sel, shStatus]);
  useEffect(() => { mapRef.current?.setShelters(all); }, [all]);

  const types = useMemo(() => [...new Set(all.map((x) => x.type))].sort(), [all]);
  const near: Near[] = useMemo(() => {
    if (!sel) return [];
    const list = nearest(all.filter((x) => !typeFilter || x.type === typeFilter), sel, 30);
    return sortBy === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko')) : list;
  }, [all, sel, typeFilter, sortBy]);

  const setPopupFor = (id: string) => {
    const x = [...loadedSido.current.values()].flat().find((v) => v.id === id) ?? all.find((v) => v.id === id);
    if (!x) return;
    mapRef.current?.showShelterPopup(x, shelterLines(x));
  };

  // ---- weather (browser → Open-Meteo, coordinates rounded to ≈1 km) ----
  const refreshWx = useCallback((p: LngLat) => {
    const ac = new AbortController();
    loadWeather(p.lat, p.lon, ac.signal).then(setWx).catch(() => { /* aborted */ });
    return ac;
  }, []);
  useEffect(() => {
    if (!sel) return;
    const t = setTimeout(() => refreshWx(sel), 500);
    const iv = setInterval(() => refreshWx(sel), 15 * 60_000);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [sel, refreshWx]);

  // ---- public disaster layer: USGS earthquakes (only while the layer is on) ----
  useEffect(() => {
    if (!st.layers.includes('quakes') || quakes.fc) return;
    const ac = new AbortController();
    loadQuakes(ac.signal).then((fc) => { setQuakes({ fc, error: null, at: Date.now() }); mapRef.current?.setQuakes(fc); })
      .catch((e) => { if ((e as Error).name !== 'AbortError') setQuakes((o) => ({ ...o, error: (e as Error).message })); });
    return () => ac.abort();
  }, [st.layers, quakes.fc]);

  // ---- region selection ----
  function pick(p: Sel, zoom?: number) {
    setSel(p);
    setSt((o) => ({ ...o, lat: p.lat, lon: p.lon, step: o.step === 1 ? 2 : o.step }));
    mapRef.current?.select(p, zoom ?? (p.source === 'click' ? undefined : 13));
    if (p.source === 'search' || p.source === 'region') {
      setRecent((r) => {
        const n = [p, ...r.filter((x) => x.label !== p.label)].slice(0, 8);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(n)); } catch { /* */ }
        return n;
      });
    }
  }
  const pickRegion = (r: Region) => pick({ lat: r.lat, lon: r.lon, label: r.name, source: 'region' }, r.zoom);

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const t = q.trim();
    setSearchMsg(null); setResults([]);
    if (!t) return;
    const ll = parseLatLon(t);
    if (ll) { pick({ ...ll, label: `좌표 ${ll.lat}, ${ll.lon}`, source: 'search' }); return; }
    const sido = matchSido(t);
    if (sido.length === 1 && t.length <= 8) { pickRegion(sido[0]); return; }
    setSearching(true);
    try {
      const r = await siteFetch(`/api/earth-search?q=${encodeURIComponent(t)}&lang=ko`);
      const j = await r.json();
      if (!r.ok) throw new Error(j?.message || `HTTP ${r.status}`);
      const kr = (j.results as Place[]).filter((p) => p.lat >= 32.5 && p.lat <= 39 && p.lon >= 124 && p.lon <= 132.5);
      setResults([...sido.map((x) => ({ id: `sido-${x.code}`, nameKo: x.name, nameEn: x.short, lat: x.lat, lon: x.lon, kind: 'city' as const, source: 'local' as const, level: '시·도' })),
        ...kr.map((p) => ({ ...p, level: p.kind === 'city' ? '시·군·구' : '주소·장소' }))]);
      if (!kr.length && !sido.length) setSearchMsg('국내에서 찾은 결과가 없습니다. 시·군·구 이름이나 도로명 주소로 다시 검색하세요.');
    } catch (err) {
      setSearchMsg(`검색 실패: ${(err as Error).message}. 아래 시·도 버튼이나 지도를 눌러 선택할 수 있습니다.`);
    } finally { setSearching(false); }
  };

  const useGps = () => {
    setGpsAsk(false);
    if (!navigator.geolocation) { setMsg('이 브라우저는 위치 확인을 지원하지 않습니다.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => pick({ lat: pos.coords.latitude, lon: pos.coords.longitude, label: '현재 위치 (이 기기에서만 사용)', source: 'gps' }, 14),
      (err) => setMsg(err.code === 1 ? '위치 권한이 거부되었습니다. 지역을 검색하거나 지도에서 선택하세요.' : '현재 위치를 확인하지 못했습니다.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  // ---- tools ----
  const shareLink = async () => {
    const gps = sel?.source === 'gps' && !includeGps;
    const base = gps ? { ...st, lat: roundCoord(st.lat, 1), lon: roundCoord(st.lon, 1), zoom: Math.min(st.zoom, 9) } : st;
    const url = `${location.origin}${location.pathname}${encodeState(base, { includeCenter: true })}`;
    try { await navigator.clipboard.writeText(url); setMsg(gps ? '공유 링크를 복사했습니다 (현재 위치는 넣지 않고 넓은 지역으로 바꿨습니다).' : '공유 링크를 복사했습니다.'); }
    catch { setMsg(`공유 링크: ${url}`); }
  };

  const exportPoints = (): ExportPoint[] => (near.length ? near : all).map((x) => ({ name: x.name, lat: x.lat, lon: x.lon, props: {
    주소: x.address, 시설유형: x.type, 공개수용인원: x.capacity, 공개면적_m2: x.area, 관리기관: x.manager, 최종갱신일: x.updated,
    방호성능: x.verified ?? '검증 자료 없음', 출처: idx?.source.org ?? '사용자 불러오기', ...('distance' in x ? { 거리_m: Math.round((x as Near).distance) } : {}) } }));
  const doExport = (kind: 'csv' | 'kml' | 'geojson') => {
    const pts = exportPoints();
    if (!pts.length) { setMsg('내보낼 대피시설이 없습니다. 지역을 먼저 선택하세요.'); return; }
    const note = `NUKE AEGIS 대피시설 목록 · 출처 ${idx ? `${idx.source.org} 「${idx.source.title}」 ${idx.source.license} (기준 ${idx.source.published_at ?? '미상'})` : '사용자가 불러온 파일'} · 내보낸 날 ${stamp()} · 방호성능은 공식 검증 자료가 있는 시설만 표시`;
    if (kind === 'csv') download(`nuke-aegis-shelters-${stamp()}.csv`, toCsv(pts.map((p) => ({ 시설명: p.name, 위도: p.lat, 경도: p.lon, ...p.props }))), 'text/csv;charset=utf-8');
    if (kind === 'kml') download(`nuke-aegis-shelters-${stamp()}.kml`, toKml('NUKE AEGIS 대피시설', pts, note), 'application/vnd.google-earth.kml+xml');
    if (kind === 'geojson') download(`nuke-aegis-shelters-${stamp()}.geojson`, toGeoJson(pts, { title: 'NUKE AEGIS 대피시설', note }), 'application/geo+json');
  };
  const exportMeta = () => download(`nuke-aegis-edu-metadata-${stamp()}.json`, JSON.stringify({
    title: 'NUKE AEGIS 교육자료 메타데이터', exported: new Date().toISOString(),
    topics: TOPIC_DEFS.map((t) => ({ key: t.key, title: t.title, refs: [...new Set(t.cards.flatMap((c) => c.refs))].map(sourceLine) })),
    bursts: BURST_DEFS.map((b) => ({ key: b.key, title: b.title, refs: b.refs.map(sourceLine) })),
    actions: ACTIONS.map((a) => ({ phase: a.phase, title: a.title_ko, refs: a.refs.map(sourceLine) })),
    weather: wx?.data ? { provider: wx.data.provider, observed: new Date(wx.data.observedAt).toISOString(), fetched: new Date(wx.data.fetchedAt).toISOString() } : null,
  }, null, 1), 'application/json');
  const exportWx = () => wx?.data && download(`nuke-aegis-weather-${stamp()}.csv`, toCsv([{ 관측시각: new Date(wx.data.observedAt).toISOString(), 수집시각: new Date(wx.data.fetchedAt).toISOString(), 위도: wx.data.lat, 경도: wx.data.lon,
    기온_C: wx.data.temp, 습도_pct: wx.data.humidity, 풍향_deg: wx.data.windDir, 풍속_ms: wx.data.windSpeed, 강수_mm: wx.data.precip, 기압_hPa: wx.data.pressure, 제공: wx.data.provider }]), 'text/csv;charset=utf-8');

  const importCsv = async (f: File) => {
    try {
      if (f.size > 30_000_000) throw new Error('파일이 너무 큽니다 (30 MB 이하)');
      const { rows, skipped, excluded, crs } = rowsFromCsv(decodeKorean(await f.arrayBuffer()));
      if (!rows.length) throw new Error('읽을 수 있는 시설이 없습니다');
      loadedSido.current = new Map([['user', rows.map((r, i) => fromRow(r, 'user', i))]]);
      setAll(loadedSido.current.get('user') ?? []);
      setShStatus('imported');
      setMsg(`${rows.length.toLocaleString('ko-KR')}개 시설을 이 브라우저에만 불러왔습니다${crs === 'EPSG:5174' ? ' (EPSG:5174 좌표를 위경도로 변환)' : ''}${excluded ? ` · 폐업·해제 ${excluded.toLocaleString('ko-KR')}건 제외` : ''}${skipped ? ` · 좌표 오류 ${skipped.toLocaleString('ko-KR')}건 제외` : ''}. 서버로 보내지 않습니다.`);
    } catch (e) { setMsg(`불러오지 못했습니다: ${(e as Error).message}`); }
  };

  const legend = () => [
    '● 대피시설 (일반 민방위 · 방호성능 검증 자료 없음)', ...(st.layers.includes('quakes') ? ['● 지진 (USGS, 최근 7일 규모 2.5+)'] : []), ...(sel ? [`● 선택 지역: ${sel.source === 'gps' ? '현재 위치(비공개)' : sel.label}`] : []),
  ];
  const savePng = () => {
    const m = mapRef.current;
    if (!m) return;
    const footer = [`NUKE AEGIS · ${fmtT(Date.now())} 저장`, idx ? `대피시설: ${idx.source.org} (기준 ${idx.source.published_at ?? '미상'})` : '대피시설: 공식 데이터 미구축', '교육·훈련용 — 공식 재난 안내를 대체하지 않습니다'];
    download(`nuke-aegis-map-${stamp()}.png`, dataUrlBlob(m.screenshot({ legend: legend(), footer })));
  };

  const makeReport = async (kind: 'pdf' | 'docx') => {
    setBusy(kind); setMsg(null);
    try {
      const { buildPdf, buildDocx } = await import('@/lib/guide/report');
      const input = {
        region: sel ? (sel.source === 'gps' ? '현재 위치 주변 (좌표 비공개)' : sel.label) : '', topic: st.topic, burst: st.burst, shelters: near.slice(0, 10),
        shelterSource: idx?.source ?? null, shelterStatus: shelterStatusText(), weather: wx?.data ?? null,
        mapImage: mapRef.current?.reportImage() ?? null, mapAttribution: mapRef.current?.attribution() ?? '',
      };
      const blob = kind === 'pdf' ? await buildPdf(input) : await buildDocx(input);
      download(`nuke-aegis-report-${stamp()}.${kind}`, blob);
      setMsg(`${kind === 'pdf' ? 'PDF' : 'Word'} 보고서를 이 브라우저에서 만들었습니다 (서버 전송 없음).`);
    } catch (e) { setMsg(`보고서를 만들지 못했습니다: ${(e as Error).message}`); } finally { setBusy(null); }
  };

  const shelterStatusText = () => shStatus === 'missing' ? '이 사이트에는 아직 공식 대피시설 데이터가 구축되지 않았습니다. 국민재난안전포털·안전디딤돌 앱에서 확인하세요.'
    : shStatus === 'error' ? '대피시설 데이터를 불러오지 못했습니다.' : shStatus === 'imported' ? '사용자가 이 브라우저에 불러온 파일 기준입니다.'
      : !sel ? '지역을 선택하면 가까운 대피시설을 보여 줍니다.' : `선택 지역에서 가까운 순 ${near.length}곳 (불러온 시·도 범위 기준).`;

  const toggleLayer = (l: Layer) => setSt((o) => ({ ...o, layers: o.layers.includes(l) ? o.layers.filter((x) => x !== l) : [...o.layers, l] }));
  const globeHref = `/earth/#@${st.lat.toFixed(5)},${st.lon.toFixed(5)},${Math.round(40_000_000 / 2 ** st.zoom)}a,0h,-60t`;
  const topic = TOPIC_DEFS.find((t) => t.key === st.topic) ?? TOPIC_DEFS[0];
  const burst = BURST_DEFS.find((b) => b.key === st.burst) ?? BURST_DEFS[0];
  const wxFresh = wx?.data ? freshness(wx.data) : null;

  return (
    <div className={s.root} data-theme={st.theme} data-shot={shot || undefined} data-collapsed={collapsed || undefined}>
      <a href="#guide-main" className={s.skip}>본문으로 건너뛰기</a>
      <header className={s.top}>
        <button type="button" className={`${s.iconBtn} ${s.mobileOnly}`} aria-label="메뉴 열기" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={20} /></button>
        <Link href="/dashboards/" className={s.brand}>
          <AegisMark size={26} variant={st.theme === 'dark' ? 'onDark' : 'color'} />
          <span>NUKE AEGIS <b>2.0</b><span className="sr-only"> — 전체 메뉴</span></span>
        </Link>
        <span className={s.badge} title="유료 API·외부 AI가 꺼져 있습니다">{pol?.zeroCostMode === false ? '유료 기능 허용됨' : 'ZERO COST'}</span>
        <span className={s.grow} />
        <button type="button" className={s.nowBtn} onClick={() => setNowOpen(true)} data-now><AlertTriangle size={18} aria-hidden="true" />지금 할 일</button>
        <button type="button" className={s.iconBtn} onClick={() => setSt((o) => ({ ...o, theme: o.theme === 'dark' ? 'light' : 'dark' }))} aria-label={st.theme === 'dark' ? '라이트 모드' : '다크 모드'} title={st.theme === 'dark' ? '라이트 모드' : '다크 모드'}>
          {st.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <span className={s.ds}><DisplaySettings /></span>
      </header>

      <nav className={`${s.side} ${menuOpen ? s.sideOpen : ''}`} aria-label="NUKE AEGIS 메뉴">
        <div className={s.sideHead}>
          <button type="button" className={`${s.iconBtn} ${s.desktopOnly}`} onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'} aria-expanded={!collapsed}>{collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button>
          <button type="button" className={`${s.iconBtn} ${s.mobileOnly}`} onClick={() => setMenuOpen(false)} aria-label="메뉴 닫기"><X size={18} /></button>
        </div>
        <ul>
          {MENU.filter((m) => !(IS_STATIC && m.server)).map((m) => {
            const I = m.icon;
            const inner = <><I size={18} aria-hidden="true" /><span className={s.menuN}>{m.n}</span><span className={s.menuL}>{m.label}</span></>;
            return <li key={m.n}>{m.href === '#settings'
              ? <a href="#settings" onClick={(e) => { e.preventDefault(); setMenuOpen(false); document.getElementById('settings')?.scrollIntoView({ behavior: 'smooth' }); }} title={m.label}>{inner}</a>
              : <a href={m.href} title={m.label} onClick={() => setMenuOpen(false)}>{inner}</a>}</li>;
          })}
        </ul>
        <p className={s.menuGroup}>시뮬레이션 · 대시보드</p>
        <ul data-menu-sim>
          {MENU_SIM.map((m) => (
            <li key={m.href}><a href={m.href} title={`${m.label} — ${m.note}`} onClick={() => setMenuOpen(false)}>
              <Globe2 size={18} aria-hidden="true" /><span className={s.menuN}>{m.href === '/dashboards/' ? '≡' : m.href === '/globalwatch/' ? 'GW' : '3D'}</span><span className={s.menuL}>{m.label}</span>
            </a></li>
          ))}
        </ul>
      </nav>
      {menuOpen && <div className={s.scrim} onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <main className={s.main} id="guide-main">
        {compare ? <Compare onClose={() => setCompare(false)} /> : <>
          <section className={s.mapWrap} aria-label="2D 안전 지도">
            <div ref={mapEl} className={s.map} data-map />
            {mapErr && <p className={s.mapErr} role="alert">{mapErr}</p>}
            {mapFallback && !shot && <p className={s.mapNote} role="status" data-fallback>대체 지도로 표시 중 ({mapFallback}). 지명·도로가 없는 저해상도 지도입니다.</p>}
            {shot && <div className={s.shotLegend} aria-label="범례">{legend().map((l) => <div key={l}>{l}</div>)}<div className={s.fine}>지도 {mapRef.current?.attribution()} · {fmtT(Date.now())}</div></div>}
            {shot && <div className={s.shotBar}><button type="button" className={s.btnPri} onClick={savePng}><Download size={16} aria-hidden="true" />PNG 저장</button><button type="button" className={s.btn} onClick={() => setShot(false)}>스크린샷 모드 끝내기</button></div>}
            {measure && <p className={s.measure} role="status">거리 재기: 지도에서 두 지점을 누르세요 {measureM != null && <b>· {fmtDistance(measureM)}</b>} <span className={s.fine}>(일반 지리정보 측정 도구)</span></p>}
          </section>

          <section className={s.panel} aria-label="단계별 안내">
            <div className={s.eduBanner}><LevelTag level="info" text="교육용 가상 시나리오" /> 교육 카드·도식은 일반적 현상 설명입니다. <LevelTag level="safe" text="실제 공개 데이터" /> 대피시설·기상·지진은 공식·공개 자료입니다.</div>
            <div className={s.steps} role="tablist" aria-label="3단계">
              {([[1, '지역 선택'], [2, '교육 시나리오'], [3, '폭발 유형']] as const).map(([n, l]) => (
                <button key={n} type="button" role="tab" aria-selected={st.step === n} onClick={() => setSt((o) => ({ ...o, step: n }))}><span>STEP 0{n}</span>{l}</button>
              ))}
            </div>

            {st.step === 1 && <div className={s.step} data-step="1">
              <form onSubmit={search} className={s.searchRow} role="search">
                <label htmlFor="g-q" className={s.sr}>지역 검색</label>
                <input id="g-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="시·군·구, 읍·면·동, 도로명 주소 (예: 수원시 팔달구)" maxLength={100} autoComplete="off" />
                <button type="submit" className={s.btnPri} disabled={searching}><Search size={16} aria-hidden="true" />{searching ? '검색 중' : '검색'}</button>
              </form>
              <p className={s.fine}>입력하는 동안에는 외부로 보내지 않고, 검색을 누를 때만 주소 검색(OpenStreetMap Nominatim)을 씁니다.</p>
              {searchMsg && <p className={s.warn} role="status">{searchMsg}</p>}
              {results.length > 0 && <ul className={s.results} data-results>{results.map((p) => (
                <li key={p.id}><button type="button" onClick={() => { pick({ lat: p.lat, lon: p.lon, label: p.nameKo, source: 'search' }); setResults([]); }}><b>{p.nameKo}</b><small>{p.level}</small></button></li>
              ))}</ul>}
              <h3 className={s.h3}>시·도</h3>
              <div className={s.chips}>{SIDO.map((r) => <button key={r.code} type="button" className={s.chip} onClick={() => pickRegion(r)}>{r.short}</button>)}</div>
              <div className={s.row}>
                <button type="button" className={s.btn} onClick={() => setGpsAsk(true)}><LocateFixed size={16} aria-hidden="true" />현재 위치 확인</button>
                <span className={s.fine}>또는 지도를 눌러 위치를 고르세요.</span>
              </div>
              {gpsAsk && <div className={s.consent} role="dialog" aria-label="위치 확인 동의">
                <p>현재 위치는 이 기기에서만 쓰고 서버에 저장하지 않습니다. 기상정보를 보여 주기 위해 약 1 km 단위로 반올림한 좌표만 Open-Meteo에 보냅니다. 공유 링크에는 기본적으로 넣지 않습니다.</p>
                <div className={s.row}><button type="button" className={s.btnPri} onClick={useGps}>동의하고 위치 확인</button><button type="button" className={s.btn} onClick={() => setGpsAsk(false)}>취소</button></div>
              </div>}
              {recent.length > 0 && <>
                <h3 className={s.h3}>최근 검색 (이 브라우저에만 저장)</h3>
                <div className={s.chips}>{recent.map((r) => <button key={r.label} type="button" className={s.chip} onClick={() => pick(r)}>{r.label}</button>)}
                  <button type="button" className={s.chipGhost} onClick={() => { setRecent([]); try { localStorage.removeItem(RECENT_KEY); } catch { /* */ } }}>기록 지우기</button></div>
              </>}
            </div>}

            {st.step === 2 && <div className={s.step} data-step="2">
              <div className={s.topicGrid}>{TOPIC_DEFS.map((t) => (
                <button key={t.key} type="button" aria-pressed={st.topic === t.key} className={s.topicBtn} onClick={() => setSt((o) => ({ ...o, topic: t.key }))}><b>{t.title}</b><small>{t.short}</small></button>
              ))}</div>
              <h3 className={s.h3}>{topic.title}</h3>
              {topic.cards.map((c) => <article key={c.title} className={s.card} style={{ ['--lv' as string]: `var(--lv-${c.level})` }}>
                <h4><LevelTag level={c.level} /> {c.title}</h4>
                <ul>{c.body.map((b) => <li key={b}>{b}</li>)}</ul>
                <p className={s.src}>출처: {c.refs.map(sourceLine).join(' · ')}</p>
              </article>)}
              {st.topic === 'indoor' && <BuildingDiagram />}
              {(st.topic === 'longstay' || st.topic === 'fallout') && <ol className={s.timeline} aria-label="재난 발생 이후 행동 순서">
                {SEQUENCE.map((x) => <li key={x.at}><span className={s.tlAt}>{x.at}</span><LevelTag level={x.level} text={x.text} /></li>)}</ol>}
              <button type="button" className={s.btnPri} onClick={() => setSt((o) => ({ ...o, step: 3 }))}>다음: 폭발 유형 <ChevronRight size={16} aria-hidden="true" /></button>
            </div>}

            {st.step === 3 && <div className={s.step} data-step="3">
              <div className={s.chips} role="radiogroup" aria-label="폭발 유형">{BURST_DEFS.map((b) => (
                <button key={b.key} type="button" role="radio" aria-checked={st.burst === b.key} className={s.chip} onClick={() => setSt((o) => ({ ...o, burst: b.key }))}>{b.title} <small>{b.en}</small></button>
              ))}</div>
              <BurstDiagram burst={st.burst} />
              <ul className={s.points}>{burst.points.map((p) => <li key={p.text}><LevelTag level={p.level} /> {p.text}</li>)}</ul>
              <h3 className={s.h3}>대응 시 고려사항</h3>
              <ol>{burst.respond.map((r) => <li key={r}>{r}</li>)}</ol>
              <p className={s.src}>출처: {burst.refs.map(sourceLine).join(' · ')} · 상세 과학정보는 <Link href="/science/">미사일 과학정보</Link></p>
              {sel && <p className={s.fine}>선택한 지역 <b>{sel.source === 'gps' ? '현재 위치 주변' : sel.label}</b>에는 피해 예측을 하지 않고, 아래의 대피시설·공식 안내·행동요령만 보여 줍니다.</p>}
            </div>}

            <section id="shelters" className={s.block} aria-labelledby="sh-h">
              <h2 id="sh-h"><ShieldCheck size={18} aria-hidden="true" />전국 대피시설</h2>
              <p className={s.fine} data-shelter-status={shStatus}>{shelterStatusText()}</p>
              {(shStatus === 'missing' || shStatus === 'error') && <ul className={s.links}>{OFFICIAL_LINKS.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a></li>)}</ul>}
              {idx && <p className={s.src}>출처: {idx.source.org} 「{idx.source.title}」 · {idx.source.license} · 데이터 기준 {idx.source.published_at ?? '미상'} · 수집 {idx.source.fetched_at} · 전국 {idx.count.toLocaleString('ko-KR')}곳</p>}
              <div className={s.row}>
                {types.length > 1 && <label className={s.field}>시설 유형<select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}><option value="">전체</option>{types.map((t) => <option key={t}>{t}</option>)}</select></label>}
                {near.length > 0 && <label className={s.field}>정렬<select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'distance' | 'name')}><option value="distance">거리순</option><option value="name">이름순</option></select></label>}
                <button type="button" className={s.btn} onClick={() => fileRef.current?.click()}><Upload size={16} aria-hidden="true" />공식 CSV 불러오기</button>
                <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ''; }} />
              </div>
              {near.length > 0 && <ul className={s.shList} data-shelters>{near.slice(0, 10).map((x) => {
                const pr = protectionLabel(x);
                return <li key={x.id}>
                  <button type="button" className={s.shName} onClick={() => { mapRef.current?.flyTo(x, 16); mapRef.current?.showShelterPopup(x, shelterLines(x)); }}>{x.name}</button>
                  <span className={s.dist}>{fmtDistance(x.distance)}</span>
                  <div className={s.fine}>{x.type} · {x.address}{x.capacity != null ? ` · 공개 수용인원 ${x.capacity.toLocaleString('ko-KR')}명` : ''}{x.area != null ? ` · 면적 ${x.area.toLocaleString('ko-KR')}㎡` : ''}</div>
                  <div className={s.fine}>{x.manager && `관리 ${x.manager} · `}최종 갱신 {x.updated || '미상'}</div>
                  <LevelTag level={pr.level} text={pr.text} />
                  <div className={s.row}><a href={`https://map.kakao.com/link/to/${encodeURIComponent(x.name)},${x.lat},${x.lon}`} target="_blank" rel="noopener noreferrer">카카오맵 길찾기</a>
                    <a href={`https://www.openstreetmap.org/directions?route=%3B${x.lat}%2C${x.lon}`} target="_blank" rel="noopener noreferrer">OpenStreetMap 길찾기</a></div>
                </li>;
              })}</ul>}
              {near.length > 0 && <p className={s.fine}>실시간 수용 현황은 공개되지 않아 표시하지 않습니다. 길찾기 링크는 출발지 없이 목적지만 보냅니다.</p>}
            </section>

            <section id="wx" className={s.block} aria-labelledby="wx-h">
              <h2 id="wx-h"><CloudSun size={18} aria-hidden="true" />실시간 기상정보</h2>
              {!sel ? <p className={s.fine}>지역을 선택하면 그 지점의 현재 기상을 보여 줍니다.</p> : !wx ? <p className={s.fine}>불러오는 중…</p> : <>
                {wx.error && <p className={s.warn} role="status">{wx.error}{wx.cached ? ' — 마지막으로 정상 수집한 값을 보여 줍니다.' : ''}</p>}
                {wx.data && <>
                  <p data-wx-fresh={wxFresh}><LevelTag level={wxFresh === 'live' ? 'safe' : 'caution'} text={wxFresh === 'live' ? '최신' : '지연 — 실시간 아님'} /></p>
                  <dl className={s.wxGrid}>
                    <div><dt>기온</dt><dd>{wx.data.temp ?? '—'} ℃</dd></div><div><dt>습도</dt><dd>{wx.data.humidity ?? '—'} %</dd></div>
                    <div><dt>풍향</dt><dd>{compass(wx.data.windDir)} ({wx.data.windDir ?? '—'}°)</dd></div><div><dt>풍속</dt><dd>{wx.data.windSpeed ?? '—'} m/s</dd></div>
                    <div><dt>강수량</dt><dd>{wx.data.precip ?? '—'} mm</dd></div><div><dt>기압</dt><dd>{wx.data.pressure ?? '—'} hPa</dd></div>
                  </dl>
                  <p className={s.src}>관측 {fmtT(wx.data.observedAt)} · 수집 {fmtT(wx.data.fetchedAt)} · 제공 <a href={wx.data.providerUrl} target="_blank" rel="noopener noreferrer">{wx.data.provider}</a> (격자 모델 값, 관측소 실측 아님)</p>
                </>}
                <p className={s.fine}>기상특보: 이 화면은 특보를 받지 않습니다 — <a href="https://www.weather.go.kr/w/weather/warning/status.do" target="_blank" rel="noopener noreferrer">기상청 날씨누리 특보</a>에서 확인하세요. 기상정보는 일반 재난 대비용이며 낙진 예측에 쓰지 않습니다.</p>
                <div className={s.row}><button type="button" className={s.btn} onClick={() => sel && refreshWx(sel)}>새로 고침</button>{wx.data && <button type="button" className={s.btn} onClick={exportWx}>기상 CSV</button>}</div>
              </>}
            </section>

            <section className={s.block} aria-labelledby="ly-h">
              <h2 id="ly-h"><MapIcon size={18} aria-hidden="true" />지도 레이어 · 도구</h2>
              <div className={s.checks}>{LAYERS.map((l) => <label key={l}><input type="checkbox" checked={st.layers.includes(l)} onChange={() => toggleLayer(l)} />{LAYER_LABEL[l]}</label>)}</div>
              {st.layers.includes('quakes') && <p className={s.src}>{quakes.error ? `지진 정보 수신 실패: ${quakes.error}` : quakes.at ? `USGS 수집 ${fmtT(quakes.at)} · 피드 생성 ${quakes.fc?.metadata?.generated ? fmtT(quakes.fc.metadata.generated) : '미상'} · ${quakes.fc?.features.length ?? 0}건` : '불러오는 중…'} · <a href={QUAKE_FEED} target="_blank" rel="noopener noreferrer">원본</a></p>}
              <div className={s.toolGrid}>
                <button type="button" className={s.btn} onClick={shareLink}><Link2 size={16} aria-hidden="true" />공유 링크</button>
                <button type="button" className={s.btn} onClick={() => { setShot(true); setMenuOpen(false); }}><Camera size={16} aria-hidden="true" />스크린샷 모드</button>
                <button type="button" className={s.btn} onClick={() => setCompare(true)}><Columns2 size={16} aria-hidden="true" />비교 화면</button>
                <button type="button" className={s.btn} aria-pressed={measure} onClick={() => setMeasure((m) => !m)}><Ruler size={16} aria-hidden="true" />거리 재기</button>
                <button type="button" className={s.btn} onClick={() => mapEl.current?.parentElement?.requestFullscreen?.()}><Maximize2 size={16} aria-hidden="true" />전체 화면</button>
                <a className={s.btn} href={globeHref} data-globe><Globe2 size={16} aria-hidden="true" />3D 지구본 (선택 시 로딩)</a>
              </div>
              {sel?.source === 'gps' && <label className={s.fine}><input type="checkbox" checked={includeGps} onChange={(e) => setIncludeGps(e.target.checked)} /> 공유 링크에 현재 위치 포함 (기본: 넣지 않음)</label>}
            </section>

            <section id="report" className={s.block} aria-labelledby="rp-h">
              <h2 id="rp-h"><BookOpen size={18} aria-hidden="true" />교육자료 및 보고서</h2>
              <p className={s.fine}>보고서와 파일은 이 브라우저에서 만들어지며 서버로 보내지 않습니다.</p>
              <div className={s.toolGrid}>
                <button type="button" className={s.btnPri} onClick={() => makeReport('pdf')} disabled={!!busy} data-report="pdf"><FileText size={16} aria-hidden="true" />{busy === 'pdf' ? '만드는 중…' : 'PDF 보고서'}</button>
                <button type="button" className={s.btnPri} onClick={() => makeReport('docx')} disabled={!!busy} data-report="docx"><FileText size={16} aria-hidden="true" />{busy === 'docx' ? '만드는 중…' : 'Word 보고서'}</button>
                <button type="button" className={s.btn} onClick={() => doExport('csv')} data-export="csv"><Download size={16} aria-hidden="true" />대피시설 CSV</button>
                <button type="button" className={s.btn} onClick={() => doExport('kml')} data-export="kml"><Download size={16} aria-hidden="true" />KML</button>
                <button type="button" className={s.btn} onClick={() => doExport('geojson')} data-export="geojson"><Download size={16} aria-hidden="true" />GeoJSON</button>
                <button type="button" className={s.btn} onClick={exportMeta}><Download size={16} aria-hidden="true" />교육자료 메타데이터</button>
              </div>
            </section>

            <section id="settings" className={s.block} aria-labelledby="set-h">
              <h2 id="set-h"><Settings size={18} aria-hidden="true" />시스템 설정</h2>
              <p className={s.fine}>표시 설정(큰 글씨·고대비·쉬운 한국어·저사양)은 머리말의 접근성 버튼에서 바꿉니다. 운영 정책: {pol ? (pol.zeroCostMode ? 'ZERO COST MODE — 유료 API·Google 실사 3D·외부 AI 꺼짐' : '관리자가 일부 유료 기능을 허용함') : '—'}{helper === 'none' ? ' · 보조 서버 없음(정적 데이터만)' : ` · 보조 서버 ${helper === 'ok' ? '정상' : helper === 'checking' ? '확인 중' : '응답 없음 — 공개 기능은 정적 데이터로 계속 작동합니다'}`}</p>
            </section>
          </section>
        </>}
        {msg && <p className={s.toast} role="status" onClick={() => setMsg(null)}>{msg}</p>}
      </main>

      {nowOpen && <div className={s.drawer} role="dialog" aria-modal="true" aria-labelledby="now-h">
        <div className={s.drawerBox}>
          <div className={s.compareHead}><h2 id="now-h">지금 할 일</h2><button type="button" className={s.iconBtn} onClick={() => setNowOpen(false)} aria-label="닫기"><X size={18} /></button></div>
          <p className={s.warn}>실제 상황에서는 정부·지자체의 공식 재난문자와 방송 안내가 우선합니다. 이 안내는 AI 판단이 아니라 공식 지침을 옮긴 것입니다.</p>
          {ACTIONS.map((a) => <article key={a.phase} className={s.card}><h4>{a.title_ko}</h4><ul>{a.items_ko.map((i) => <li key={i}>{i}</li>)}</ul><p className={s.src}>{a.refs.map(sourceLine).join(' · ')}</p></article>)}
          <div className={s.row}><Link className={s.btnPri} href="/now/">내 위치 기준 &lsquo;지금 할 일&rsquo; 카드</Link><Link className={s.btn} href="/prepare/">SAFE 72 생존배낭</Link></div>
        </div>
      </div>}

      <nav className={s.bottomNav} aria-label="빠른 메뉴">
        <button type="button" onClick={() => { setCompare(false); setSt((o) => ({ ...o, step: 1 })); }}><MapIcon size={18} aria-hidden="true" />지도</button>
        <button type="button" onClick={() => { setCompare(false); setSt((o) => ({ ...o, step: 2 })); }}><GraduationCap size={18} aria-hidden="true" />교육</button>
        <button type="button" onClick={() => document.getElementById('shelters')?.scrollIntoView({ behavior: 'smooth' })}><ShieldCheck size={18} aria-hidden="true" />대피소</button>
        <button type="button" onClick={() => setNowOpen(true)}><AlertTriangle size={18} aria-hidden="true" />지금 할 일</button>
        <button type="button" onClick={() => setMenuOpen(true)}><Menu size={18} aria-hidden="true" />메뉴</button>
      </nav>
      <footer className={s.foot}>NUKE AEGIS는 교육·훈련용 공익 플랫폼입니다. 실제 비상 시에는 정부·지자체의 공식 재난문자와 방송 안내를 따르세요. 긴급 신고 119 · 112. 지도 © OpenStreetMap contributors · OpenFreeMap.</footer>
    </div>
  );
}

function shelterLines(x: Shelter): string[] {
  return [x.type, x.address, ...(x.capacity != null ? [`공개 수용인원 ${x.capacity.toLocaleString('ko-KR')}명`] : []), ...(x.area != null ? [`면적 ${x.area.toLocaleString('ko-KR')}㎡`] : []),
    `최종 갱신 ${x.updated || '미상'}`, protectionLabel(x).text];
}

function dataUrlBlob(u: string): Blob {
  const [h, b] = u.split(',');
  const bin = atob(b);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: h.match(/data:([^;]+)/)?.[1] ?? 'image/png' });
}
