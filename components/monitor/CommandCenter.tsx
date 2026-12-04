'use client';
// NUKE AEGIS integrated operations screen (/monitor). One Cesium viewer is shared by every module:
//   재난 상황 (this file) · 기상 (WeatherConsole) · 재난 시나리오 · 방사선·확산 · 대피 경로 · 대피시설.
// left = integrated menu, unified search, all map layers, module controls; right = active module panel;
// bottom = module timeline / legend and the data sources with their connection state and update time.
import { cesiumToken, googleKey } from '@/lib/site/config';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './monitor.module.css';
import { EarthEngine, type Basemap, type Cursor } from '@/components/earth/engine';
import Icon from '@/components/earth/Icon';
import { api, ApiError, getToken, setToken, subscribe } from '@/lib/monitor/client';
import type { AIReport, Anomaly, CountryInfo, GridPoint, Health, MonitorEvent, PointWeather, Shelter, Stats } from '@/lib/monitor/types';
import { CATEGORIES, LOCALE, MDICT, MLANGS, RISK_COLORS, RISK_NAMES, RTL_LANGS, SHELL, baseLang, type MLang } from './i18n';
import { kindLabel, layerLabel, stateLabel } from './shell';
import { MonitorLayer, type PickId } from './monitorLayer';
import WeatherConsole, { type WxPoint } from './weather/WeatherConsole';
import TrendChart from './TrendChart';
import ScenarioApp from '@/components/scenario/ScenarioApp';
import RadiationApp from '@/components/radiation/RadiationApp';
import EvacuationApp from '@/components/evacuation/EvacuationApp';
import ShelterApp from '@/components/shelters/ShelterApp';
import OpsSources from '@/components/ops/OpsSources';
import { opsApi } from '@/lib/ops/client';
import { backoffMs, defaultLayers, isDisconnected, isModule, KIND_COLOR, KIND_KO, LAYERS, MODULES, parseCoord, STATE_COLOR, STATE_KO } from '@/lib/ops/logic';
import type { Embed, OpsCommand } from '@/lib/ops/embed';
import type { ModuleKey, OpsStatus } from '@/lib/ops/types';
import { shelterApi } from '@/lib/shelters/client';
import NavRail, { NAV, type MenuKey } from '@/components/ops/NavRail';
import { LEGEND, LEGEND_EN } from '@/lib/ops/legend';
import type { Shell } from './shell';
import { LocateFixed, LogIn, LogOut, Menu as MenuIcon, PanelLeftOpen, X } from 'lucide-react';
import DisplaySettings, { DisplayControls } from '@/components/safety/DisplaySettings';
import AegisMark from '@/components/brand/AegisMark';

type Layers = { events: boolean; borders: boolean; capitals: boolean; wind: boolean; temp: boolean; shelters: boolean; watch: boolean };
type BM = 'satellite' | 'hybrid' | 'road' | 'night' | 'date';
type Gaz = { countries: [string, string, string | null, string, string | null, string | null, string | null, string | null, number | null, number, number][]; cities: [string, string | null, string, number, number, number, number][] };
type Sel =
  | { kind: 'event'; ev: MonitorEvent & { duplicates?: { id: number | string; source: string; title: string; url: string | null }[] } }
  | { kind: 'place'; lat: number; lon: number; name?: string; country?: CountryInfo | null; wx?: PointWeather | null; shelters?: Shelter[] | null; shelterNote?: string; err?: string };

const WINDOWS = [24, 72, 168, 720] as const;
const KOREA_BOX = { s: 32, n: 44, w: 123, e: 132 };
const inKorea = (lat: number, lon: number) => lat >= 33 && lat <= 39 && lon >= 124.5 && lon <= 131;

function fmtTime(iso: string | null | undefined, lang: MLang, tz: 'UTC' | 'Asia/Seoul' = 'Asia/Seoul') {
  if (!iso) return '—';
  const d = new Date(iso);
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + (tz === 'UTC' ? ' UTC' : ' KST');
}
function ago(iso: string | null | undefined, lang: MLang) {
  if (!iso) return '—';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  const rtf = new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto' });
  if (s < 60) return rtf.format(-Math.round(s), 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}
const compass = (d: number | null | undefined) => (d == null ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8]);

export default function CommandCenter() {
  const mapRef = useRef<HTMLDivElement>(null);
  const eng = useRef<EarthEngine | null>(null);
  const layer = useRef<MonitorLayer | null>(null);
  const gaz = useRef<Gaz | null>(null);
  const [ready, setReady] = useState(false);
  const [lang, setLang] = useState<MLang>('ko');
  const t = MDICT[lang];
  const sh = SHELL[lang];
  const rtl = RTL_LANGS.includes(lang);
  const [display, setDisplay] = useState<'desktop' | 'wall'>('desktop');
  const [health, setHealth] = useState<Health | null>(null);
  const [live, setLive] = useState(false);
  const [user, setUser] = useState<{ email?: string; role: string } | null>(null);
  const [showLogin, setShowLogin] = useState(false);

  const [hours, setHours] = useState<number>(168);
  const [minRisk, setMinRisk] = useState(1);
  const [cats, setCats] = useState<Set<string>>(new Set(CATEGORIES));
  const [layers, setLayers] = useState<Layers>({ events: true, borders: true, capitals: true, wind: false, temp: false, shelters: true, watch: true });
  const [bm, setBm] = useState<BM>('hybrid');
  const [imgDate, setImgDate] = useState(() => new Date(Date.now() - 86400_000).toISOString().slice(0, 10));
  const [buildings, setBuildings] = useState(true);

  const [events, setEvents] = useState<MonitorEvent[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [grid, setGrid] = useState<GridPoint[]>([]);
  const [anoms, setAnoms] = useState<Anomaly[]>([]);
  const [report, setReport] = useState<AIReport | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState('');
  const [rad, setRad] = useState<{ connected: boolean; note: string | null; official_links: { name: string; url: string }[] } | null>(null);
  const [seoul, setSeoul] = useState<PointWeather | null>(null);
  const [watch, setWatch] = useState<{ id: number; name: string; lat: number; lon: number; radius_km: number; events_7d: number; max_risk_7d: number }[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);

  const [sel, setSel] = useState<Sel | null>(null);
  /* ---------------- integration: modules, shared layers, connection status ---------------- */
  const [mod, setModState] = useState<ModuleKey>(() => {
    const m = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('m') : null;
    return isModule(m) ? m : 'situation';
  });
  const [visited, setVisited] = useState<Set<ModuleKey>>(() => new Set([mod]));
  const setMod = useCallback((m: ModuleKey) => {
    setModState(m);
    setVisited((v) => (v.has(m) ? v : new Set([...v, m])));
    try {
      const u = new URL(window.location.href);
      if (m === 'situation') u.searchParams.delete('m');
      else u.searchParams.set('m', m);
      window.history.replaceState(null, '', u.toString());
    } catch {
      /* ignore */
    }
  }, []);
  const [opsLayers, setOpsLayers] = useState<Record<string, boolean>>(() => {
    try {
      return { ...defaultLayers(), ...JSON.parse(localStorage.getItem('nuke-aegis-layers') || '{}') };
    } catch {
      return defaultLayers();
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('nuke-aegis-layers', JSON.stringify(opsLayers));
    } catch {
      /* private mode */
    }
  }, [opsLayers]);
  const [ops, setOps] = useState<OpsStatus | null>(null);
  const [down, setDown] = useState<{ since: string; attempt: number; retryAt: number } | null>(null);
  const [lastOk, setLastOk] = useState<string | null>(null);
  const [cmd, setCmd] = useState<OpsCommand | null>(null);
  /* ---------------- navigation chrome: rail, settings, report shortcut, mobile drawer, control panel ---------------- */
  const [railCollapsed, setRailCollapsed] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem('nuke-aegis-rail');
      setRailCollapsed(v ? v === 'collapsed' : window.innerWidth < 1500);
    } catch {
      setRailCollapsed(window.innerWidth < 1500);
    }
  }, []);
  const toggleRail = () => setRailCollapsed((c) => {
    try { localStorage.setItem('nuke-aegis-rail', c ? 'open' : 'collapsed'); } catch { /* storage blocked */ }
    return !c;
  });
  const [menuSel, setMenuSel] = useState<'report' | 'settings' | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [leftSlot, setLeftSlot] = useState<HTMLDivElement | null>(null);
  const [bottomSlot, setBottomSlot] = useState<HTMLDivElement | null>(null);
  const [addr, setAddr] = useState<{ busy: boolean; items: { name: string; sub: string; lat: number; lon: number; bbox?: [number, number, number, number] }[]; err?: string } | null>(null);
  const [shelterHits, setShelterHits] = useState<{ id: number; name: string; address: string; lat: number; lon: number }[]>([]);
  const wxMode = mod === 'weather';
  const [wxPoint, setWxPoint] = useState<WxPoint | null>({ lat: 37.5665, lon: 126.978, name: '서울' });
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Awaited<ReturnType<typeof api.search>> | null>(null);
  const [cursor, setCursor] = useState<Cursor>(null);
  const [camH, setCamH] = useState(0);
  const [measure, setMeasure] = useState<{ mode: 'distance' | 'area' | null; m: number; n: number; area?: number }>({ mode: null, m: 0, n: 0 });
  const [replayT, setReplayT] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const visible = useMemo(() => events.filter((e) => e.risk_level >= minRisk && (cats.has(e.category) || !CATEGORIES.includes(e.category as (typeof CATEGORIES)[number]))), [events, minRisk, cats]);
  const windowMs = hours * 3600_000;

  /* ---------------- engine ---------------- */
  useEffect(() => {
    let disposed = false;
    let e: EarthEngine | null = null;
    EarthEngine.create(mapRef.current!, {
      token: cesiumToken(),
      googleKey: googleKey(),
      basemap: 'hybrid',
      quality: 'auto',
      view: { lat: 31, lon: 127.8, height: 14_000_000, heading: 0, pitch: -90 }, // Korea-centred start
      onView: (v) => setCamH(v.height),
      onCursor: (c) => setCursor(c),
      onMeasure: (m, n, area) => setMeasure((s) => ({ ...s, m, n, area })),
    }).then(async (engine) => {
      if (disposed) return engine.destroy();
      e = engine;
      eng.current = engine;
      const L = new MonitorLayer(engine);
      layer.current = L;
      setReady(true);
      L.loadCountries().catch(() => {});
      try {
        gaz.current = (await (await fetch('/geo/gazetteer.json')).json()) as Gaz;
        const top = gaz.current.cities.filter((c) => c[6] || c[5] >= 2_000_000).map((c) => ({ name: c[1] ?? c[0], lat: c[3], lon: c[4], capital: !!c[6], pop: c[5] }));
        L.setCapitals(true, top);
      } catch {
        /* labels optional */
      }
    });
    const clock = setInterval(() => setNow(new Date()), 1000);
    return () => {
      disposed = true;
      clearInterval(clock);
      layer.current?.destroy();
      e?.destroy();
      eng.current = null;
      layer.current = null;
    };
  }, []);

  /* ---------------- data ---------------- */
  const loadEvents = useCallback(async () => {
    const errs: string[] = [];
    const [ev, st] = await Promise.all([
      api.events({ hours, min_risk: 1 }).catch((e) => (errs.push(`events: ${e.message}`), null)),
      api.stats(hours).catch((e) => (errs.push(`stats: ${e.message}`), null)),
    ]);
    if (ev) {
      setEvents(ev.items);
      (ev.errors ?? []).forEach((x) => errs.push(x));
    }
    if (st) setStats(st);
    setErrors(errs);
    setLastUpdate(new Date().toISOString());
  }, [hours]);

  const loadSide = useCallback(async () => {
    api.anomalies().then((a) => setAnoms(a.items)).catch(() => setAnoms([]));
    api.reports().then((r) => setReport(r.find((x) => !x.error) ?? null)).catch(() => setReport(null));
    api.radiation().then(setRad).catch(() => setRad(null));
    api.point(37.5665, 126.978).then(setSeoul).catch(() => setSeoul(null));
  }, []);

  const loadGrid = useCallback(async () => {
    try {
      const g = await api.grid();
      setGrid(g.items);
    } catch (e) {
      setErrors((x) => [...x, `weather: ${(e as Error).message}`]);
    }
  }, []);

  // server health + connection status, with exponential backoff while the server is unreachable
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null, attempt = 0, stopped = false;
    const tick = async () => {
      try {
        const h = await api.health();
        setHealth(h);
        setDown(null);
        attempt = 0;
        setLastOk(new Date().toISOString());
        opsApi.status().then(setOps).catch(() => {});
        if (!stopped) timer = setTimeout(tick, 60_000);
      } catch {
        const wait = backoffMs(attempt++);
        setDown((d) => ({ since: d?.since ?? new Date().toISOString(), attempt, retryAt: Date.now() + wait }));
        if (!stopped) timer = setTimeout(tick, wait);
      }
    };
    tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/evac-sw.js', { scope: '/monitor' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (getToken()) api.me().then((u) => setUser(u.role === 'anonymous' ? null : u)).catch(() => setToken(null));
    loadSide();
    loadGrid();
  }, [loadSide, loadGrid]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  // push channel (full mode) or polling (lite / fallback)
  useEffect(() => {
    if (!health) return;
    let pending: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => loadEvents(), 1500);
    };
    let stop = () => {};
    if (health.mode === 'full') stop = subscribe((m) => {
      if (m.kind === 'events') soon();
      if (m.kind === 'weather') loadGrid();
      if (m.kind === 'ai_report') api.reports().then((r) => setReport(r[0] ?? null)).catch(() => {});
    }, setLive);
    const poll = setInterval(() => {
      if (!live) loadEvents();
    }, health.mode === 'full' ? 120_000 : 300_000);
    const gridPoll = setInterval(loadGrid, 1800_000);
    return () => {
      stop();
      clearInterval(poll);
      clearInterval(gridPoll);
      if (pending) clearTimeout(pending);
    };
  }, [health, live, loadEvents, loadGrid]);

  useEffect(() => {
    if (!user) return setWatch([]);
    api.watchAreas().then(setWatch).catch(() => setWatch([]));
  }, [user]);

  /* ---------------- scene sync ---------------- */
  useEffect(() => {
    if (!ready) return;
    layer.current?.setEvents(visible, layers.events);
    if (replayT !== null) layer.current?.drawEvents(layers.events, replayT, windowMs);
  }, [ready, visible, layers.events]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ready) layer.current?.setBorders(layers.borders);
  }, [ready, layers.borders]);
  useEffect(() => {
    if (!ready || !gaz.current) return;
    const top = gaz.current.cities.filter((c) => c[6] || c[5] >= 2_000_000).map((c) => ({ name: (lang === 'ko' ? c[1] : null) ?? c[0], lat: c[3], lon: c[4], capital: !!c[6], pop: c[5] }));
    layer.current?.setCapitals(layers.capitals, top);
  }, [ready, layers.capitals, lang]);
  useEffect(() => {
    if (!ready) return;
    layer.current?.setGrid(grid);
    // the Open-Meteo wind/temperature overlay is switched off while the KMA/ECMWF weather console owns the map
    layer.current?.setWind(!wxMode && layers.wind && grid.length > 0);
    layer.current?.setTemperature(!wxMode && layers.temp, grid);
  }, [ready, grid, layers.wind, layers.temp, wxMode]);
  useEffect(() => {
    if (ready) layer.current?.setWatch(watch, layers.watch);
  }, [ready, watch, layers.watch]);
  useEffect(() => {
    const e = eng.current;
    if (!ready || !e) return;
    if (bm === 'night' || bm === 'date') {
      e.setBasemap('satellite');
      e.setOverlay(bm === 'night' ? 'night' : 'gibs', imgDate);
    } else {
      e.setOverlay('none');
      e.setBasemap(bm as Basemap);
    }
  }, [ready, bm, imgDate]);
  useEffect(() => {
    if (ready) eng.current?.setBuildings(buildings);
  }, [ready, buildings]);

  // legacy shelter markers of the situation layer are replaced by the shelters module layer (one source of truth)
  useEffect(() => {
    if (ready) layer.current?.setShelters([]);
  }, [ready]);

  /* ---------------- replay ---------------- */
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const start = Date.now() - windowMs;
    let last = performance.now();
    const tick = (ts: number) => {
      const dt = ts - last;
      last = ts;
      setReplayT((cur) => {
        const next = (cur ?? start) + (windowMs / 20_000) * dt; // whole window in 20 s
        if (next >= Date.now()) {
          setPlaying(false);
          return null;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, windowMs]);
  useEffect(() => {
    if (ready) layer.current?.drawEvents(layers.events, replayT, windowMs);
  }, [ready, replayT]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- selection ---------------- */
  const openEvent = useCallback(async (id: string | number) => {
    const base = events.find((e) => String(e.id) === String(id));
    if (base) setSel({ kind: 'event', ev: base });
    layer.current?.select(id, layers.events, replayT);
    try {
      const full = await api.event(id);
      setSel({ kind: 'event', ev: full });
    } catch {
      /* keep list version */
    }
  }, [events, layers.events, replayT]);

  const openPlace = useCallback(async (lat: number, lon: number, name?: string, iso2?: string) => {
    layer.current?.mark(lat, lon);
    layer.current?.select(null, layers.events, replayT);
    setWxPoint({ lat, lon, name });
    setSel({ kind: 'place', lat, lon, name });
    let code = iso2;
    if (!code && gaz.current) {
      const ccn3 = layer.current?.countryAt(lat, lon);
      code = gaz.current.countries.find((c) => c[2] === ccn3)?.[0];
    }
    // each part updates the card as soon as it arrives
    const patch = (p: Partial<Extract<Sel, { kind: 'place' }>>) => setSel((s) => (s && s.kind === 'place' && s.lat === lat && s.lon === lon ? { ...s, ...p } : s));
    if (code) api.country(code, hours).then((country) => patch({ country })).catch(() => patch({ country: null }));
    api.point(lat, lon).then((wx) => patch({ wx })).catch((e) => patch({ wx: null, err: (e as Error).message }));
    if (inKorea(lat, lon)) api.sheltersNearby(lat, lon, 2).then((sh) => patch({ shelters: sh.items, shelterNote: sh.note })).catch(() => patch({ shelters: null }));
  }, [hours, layers.events, replayT]);

  useEffect(() => {
    if (!ready) return;
    eng.current?.setEvents({
      onView: (v) => setCamH(v.height),
      onCursor: (c) => setCursor(c),
      onMeasure: (m, n, area) => setMeasure((s) => ({ ...s, m, n, area })),
      onClick: ({ lat, lon, id }) => {
        if (modRef.current !== 'situation' && modRef.current !== 'weather') return;   // the active module handles the click
        const p = id as PickId | undefined;
        if (p && typeof p === 'object' && 'kind' in p) {
          if (p.kind === 'event') return void openEvent(p.id);
          if (p.kind === 'city') return void openPlace(p.lat, p.lon, p.name);
          if (p.kind === 'shelter') return void openPlace(lat, lon);
        }
        openPlace(lat, lon);
      },
    });
  }, [ready, openEvent, openPlace]);

  const modRef = useRef<ModuleKey>(mod);
  modRef.current = mod;

  /* ---------------- unified search: coordinates · countries · cities · shelters (as you type) · addresses (on Enter) ---------------- */
  useEffect(() => {
    const v = q.trim();
    setAddr(null);
    if (v.length < 1 || parseCoord(v)) {
      setShelterHits([]);
      return setResults(null);
    }
    const id = setTimeout(() => {
      api.search(v).then(setResults).catch(() => setResults({ countries: [], cities: [] }));
      if (v.length >= 2 && health?.mode === 'full') {
        shelterApi.list({ q: v }, { limit: 5 }).then((r) => setShelterHits(r.items.filter((x) => x.lat != null && x.lon != null)
          .map((x) => ({ id: x.id, name: x.name, address: x.address_road ?? x.address_jibun ?? '', lat: x.lat!, lon: x.lon! })))).catch(() => setShelterHits([]));
      } else setShelterHits([]);
    }, 220);
    return () => clearTimeout(id);
  }, [q, health?.mode]);
  const clearSearch = () => {
    setQ('');
    setResults(null);
    setAddr(null);
    setShelterHits([]);
  };
  const goPoint = (lat: number, lon: number, label: string, range = 60_000) => {
    eng.current?.flyTo({ lat, lon, kind: 'city' }, { range, pitch: -55 });
    clearSearch();
    if (modRef.current === 'situation' || modRef.current === 'weather') openPlace(lat, lon, label);
    else {
      layer.current?.mark(lat, lon);
      setCmd({ type: 'point', lat, lon, label, nonce: Date.now() });
    }
  };
  const goShelter = (h: { id: number; lat: number; lon: number }) => {
    clearSearch();
    setMod('shelters');
    setCmd({ type: 'selectShelter', id: h.id, nonce: Date.now() });
  };
  const searchAddress = async (v: string) => {
    setAddr({ busy: true, items: [] });
    try {
      const r = await fetch(`/api/earth-search?q=${encodeURIComponent(v)}&lang=${baseLang(lang)}`);
      const j = await r.json();
      if (!r.ok) return setAddr({ busy: false, items: [], err: j.message ?? `HTTP ${r.status}` });
      setAddr({ busy: false, items: (j.results ?? []).map((p: { nameKo: string; nameEn: string; country?: string; lat: number; lon: number; bbox?: [number, number, number, number] }) =>
        ({ name: lang === 'ko' ? p.nameKo || p.nameEn : p.nameEn || p.nameKo, sub: p.country ?? '', lat: p.lat, lon: p.lon, bbox: p.bbox })) });
    } catch (e) {
      setAddr({ busy: false, items: [], err: (e as Error).message });
    }
  };
  const goCountry = (c: { iso2: string; lat: number; lon: number; name_en: string; name_ko: string | null; area_km2: number | null }) => {
    const range = Math.min(9e6, Math.max(8e5, Math.sqrt(c.area_km2 ?? 1e5) * 3500));
    eng.current?.flyTo({ lat: c.lat, lon: c.lon, kind: 'country', label: (lang === 'ko' ? c.name_ko : null) ?? c.name_en }, { range, pitch: -70 });
    clearSearch();
    if (modRef.current === 'situation' || modRef.current === 'weather') openPlace(c.lat, c.lon, (lang === 'ko' ? c.name_ko : null) ?? c.name_en, c.iso2);
  };
  const goCity = (c: { lat: number; lon: number; name_en: string; name_ko: string | null; iso2: string }) => {
    eng.current?.flyTo({ lat: c.lat, lon: c.lon, kind: 'city' }, { range: 60_000, pitch: -50 });
    clearSearch();
    if (modRef.current === 'situation' || modRef.current === 'weather') openPlace(c.lat, c.lon, (lang === 'ko' ? c.name_ko : null) ?? c.name_en, c.iso2);
  };
  const submitSearch = (ev: React.FormEvent) => {
    ev.preventDefault();
    // coordinates: decimal or DMS ("37.5665, 126.978", "N37.5 E127", "37°33'59\"N 126°58'41\"E")
    const c = parseCoord(q);
    if (c) return goPoint(c.lat, c.lon, `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}`, 120_000);
    if (results?.cities[0]) goCity(results.cities[0]);
    else if (results?.countries[0]) goCountry(results.countries[0]);
    else if (q.trim().length >= 2) searchAddress(q.trim());   // address / place via the server-side geocoder (rate-limited)
  };

  /* ---------------- actions ---------------- */
  const toggleLayer = (k: keyof Layers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const toggleCat = (c: string) => setCats((s) => {
    const n = new Set(s);
    if (n.has(c)) n.delete(c);
    else n.add(c);
    return n;
  });
  const startMeasure = (mode: 'distance' | 'area') => {
    const e = eng.current;
    if (!e) return;
    if (measure.mode === mode) {
      e.setMeasuring(false);
      return setMeasure({ mode: null, m: 0, n: 0 });
    }
    e.setMeasuring(false);
    e.setMeasureMode(mode);
    e.setMeasuring(true);
    setMeasure({ mode, m: 0, n: 0 });
  };
  const genReport = async () => {
    setAiBusy(true);
    setAiErr('');
    try {
      const r = await api.createReport(48);
      setReport(r);
    } catch (e) {
      setAiErr((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };
  const addWatch = async () => {
    const c = eng.current?.centerLatLon();
    if (!c) return;
    const name = window.prompt(lang === 'ko' ? '관심지역 이름' : 'Watch area name', lang === 'ko' ? '관심지역' : 'Area');
    if (!name) return;
    const r = Math.round(Math.min(2000, Math.max(20, camH / 4000)));
    await api.addWatch({ name, lat: c.lat, lon: c.lon, radius_km: r }).catch(() => {});
    api.watchAreas().then(setWatch).catch(() => {});
  };

  /* ---------------- derived ---------------- */
  const top = useMemo(() => [...visible].filter((e) => !e.duplicate_of).sort((a, b) => b.risk_level - a.risk_level || Date.parse(b.occurred_at) - Date.parse(a.occurred_at)).slice(0, 8), [visible]);
  const globalLevel = useMemo(() => (top[0]?.risk_level ?? 1) as 1 | 2 | 3 | 4 | 5, [top]);
  const levelCounts = useMemo(() => {
    const c = [0, 0, 0, 0, 0, 0];
    visible.forEach((e) => !e.duplicate_of && c[e.risk_level]++);
    return c;
  }, [visible]);
  const koreaEvents = useMemo(() => visible.filter((e) => e.lat != null && e.lon != null && e.lat >= KOREA_BOX.s - 3 && e.lat <= KOREA_BOX.n + 3 && e.lon >= KOREA_BOX.w - 4 && e.lon <= KOREA_BOX.e + 6 && !e.duplicate_of && Date.now() - Date.parse(e.occurred_at) < 7 * 86400_000), [visible]);
  const canOperate = user && (user.role === 'operator' || user.role === 'admin');
  const RN = RISK_NAMES[lang];
  const catName = (c: string) => (t as Record<string, string>)[c] ?? c;
  const srcList = stats?.sources ?? [];

  /* ---------------- integration: module contract, notices ---------------- */
  const sharedEng = ready ? eng.current : null;
  const embedFor = (k: ModuleKey): Embed => ({
    eng: sharedEng, active: mod === k, layers: opsLayers, leftSlot, bottomSlot, rightClass: `${styles.right} ${styles.panel} ${styles.modRight}`,
    activate: () => setMod(k), goto: setMod, command: cmd, moduleKey: k,
  });
  const modStatus = ops?.modules.find((x) => x.key === mod);
  const modNotice = down ? null : modStatus && mod !== 'situation' && isDisconnected(modStatus.state) ? (
    <p className={styles.warnBox} role="status" data-disconnected={mod}>
      <b>실시간 자료 미연결</b> — {MODULES.find((m) => m.key === mod)?.label}: {modStatus.state_ko} (연결된 자료원 {modStatus.connected}/{modStatus.sources}).
      {' '}아래 화면의 빈 값은 &lsquo;자료 없음&rsquo;이며 &lsquo;이상 없음&rsquo;이 아닙니다.
    </p>
  ) : null;

  const activeMenu: MenuKey = menuSel === 'settings' ? 'settings' : menuSel === 'report' && mod === 'scenario' ? 'report' : mod;
  const navStates = Object.fromEntries(MODULES.map((m) => [m.key, down ? 'offline' : ops?.modules.find((x) => x.key === m.key)?.state])) as Partial<Record<ModuleKey, OpsStatus['modules'][number]['state']>>;
  const selectMenu = (k: MenuKey) => {
    setDrawer(false);
    if (k === 'settings') {
      setMenuSel((v) => (v === 'settings' ? null : 'settings'));
      return;
    }
    setLeftOpen(true);
    if (k === 'report') {
      setMenuSel('report');
      setMod('scenario');
      setCmd({ type: 'scenarioTab', tab: 'report', nonce: Date.now() });
      return;
    }
    setMenuSel(null);
    setMod(k);
  };
  const modLabel = activeMenu === 'report' ? sh.m_report : (sh[`m_${mod}` as keyof typeof sh] as string | undefined) ?? MODULES.find((m) => m.key === mod)?.label;

  return (
    <div className={`${styles.root} ${display === 'wall' ? styles.wall : ''} ${railCollapsed ? styles.railMin : ''} ${leftOpen ? '' : styles.leftShut}`} lang={lang} dir={rtl ? 'rtl' : 'ltr'} data-mlang={lang}>
      <div ref={mapRef} className={styles.map} />

      {/* ---------- header (transparent) ---------- */}
      <header className={styles.top}>
        <button type="button" className={styles.burger} onClick={() => setDrawer(true)} aria-label={sh.menuOpen} aria-expanded={drawer} aria-controls="aegis-drawer">
          <MenuIcon size={20} aria-hidden="true" />
        </button>
        <div className={styles.brand}>
          <span className={styles.logo} aria-hidden="true"><FxMark /></span>
          <div><b>NUKE AEGIS</b><small>{sh.sub}</small></div>
        </div>
        <div className={styles.status}>
          <span className={`${styles.mode} ${health?.mode === 'full' ? styles.full : ''}`}>
            <i className={live || health?.mode === 'lite' ? styles.dotOn : styles.dotOff} />
            {health ? (health.mode === 'full' ? t.modeFull : t.modeLite) : t.loading}
          </span>
          <span className={styles.clock}><b>{now.toISOString().slice(11, 19)}</b> {t.utc}</span>
          <span className={styles.clock}><b>{new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now)}</b> {t.kst}</span>
          <span className={styles.upd}>{t.lastUpdate} {lastUpdate ? ago(lastUpdate, lang) : '—'}</span>
          {health?.mode === 'full' && (
            <span className={styles.upd} data-infra title="API · DB · Redis · 수집 워커">
              <i className={!down ? styles.dotOn : styles.dotErr} /> {sh.server} {!down ? sh.ok : sh.down} <i className={ops?.infra.worker?.alive ? styles.dotOn : styles.dotErr} /> {sh.worker} {ops?.infra.worker?.alive ? sh.ok : sh.stopped}
            </span>
          )}
        </div>
        <nav className={styles.nav}>
          <a className={`${styles.btn} ${styles.nowCta}`} href="/now" data-link-now><LocateFixed size={15} aria-hidden="true" /> {sh.nowCta}</a>
          <DisplaySettings />
          <select className={styles.langSel} value={lang} onChange={(e) => setLang(e.target.value as MLang)} aria-label={`${sh.language} · Language`} data-mlang-select>
            {MLANGS.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>)}
          </select>
          {user ? (
            <button type="button" className={styles.btn} onClick={() => { setToken(null); setUser(null); }} title={user.email}><LogOut size={15} aria-hidden="true" /> {t.logout}</button>
          ) : (
            <button type="button" className={styles.btn} onClick={() => setShowLogin(true)} disabled={health?.mode !== 'full'}><LogIn size={15} aria-hidden="true" /> {t.login}</button>
          )}
        </nav>
      </header>

      {/* ---------- navigation rail (desktop) / drawer (mobile) ---------- */}
      <NavRail className={styles.railPos} sh={sh} active={activeMenu} states={navStates} collapsed={railCollapsed} onSelect={selectMenu} onToggle={toggleRail} />
      {drawer && <div className={styles.scrim} onClick={() => setDrawer(false)} aria-hidden="true" />}
      <div id="aegis-drawer" className={`${styles.drawerPos} ${drawer ? styles.drawerOpen : ''}`} role="dialog" aria-modal="true" aria-label={sh.menu} hidden={!drawer}>
        <div className={styles.drawerHead}><b>NUKE AEGIS</b><button type="button" className={styles.iconBtn} onClick={() => setDrawer(false)} aria-label={sh.menuClose}><X size={20} aria-hidden="true" /></button></div>
        <NavRail variant="drawer" sh={sh} active={activeMenu} states={navStates} collapsed={false} onSelect={selectMenu} />
      </div>
      {!leftOpen && menuSel !== 'settings' && (
        <button type="button" className={styles.reopen} onClick={() => setLeftOpen(true)} aria-label={sh.panelOpen} title={sh.panelOpen}><PanelLeftOpen size={18} aria-hidden="true" /> {sh.panel}</button>
      )}
      {menuSel === 'settings' && (
        <aside className={`${styles.settings} ${styles.panel}`} aria-label={sh.m_settings} data-settings>
          <div className={styles.panelHead}>
            <h2>{sh.m_settings}</h2>
            <button type="button" className={styles.iconBtn} onClick={() => setMenuSel(null)} aria-label={sh.settingsClose}><X size={18} aria-hidden="true" /></button>
          </div>
          <section>
            <h3>{t.display}</h3>
            <div className={styles.seg} role="group" aria-label={t.display}>
              <button type="button" className={display === 'desktop' ? styles.on : ''} aria-pressed={display === 'desktop'} onClick={() => setDisplay('desktop')}>{t.desktop}</button>
              <button type="button" className={display === 'wall' ? styles.on : ''} aria-pressed={display === 'wall'} onClick={() => setDisplay('wall')}>{t.wall}</button>
            </div>
            <h3>{sh.language}{lang !== 'en' && lang !== 'en-GB' ? ' · Language' : ''}</h3>
            <div className={styles.langGrid} role="group" aria-label="Language">
              {MLANGS.map((l) => <button key={l.code} type="button" lang={l.code} className={lang === l.code ? styles.on : ''} aria-pressed={lang === l.code} onClick={() => setLang(l.code)}>{l.name}</button>)}
            </div>
            {sh.modOnlyKo && <p className={styles.fine}>{sh.modOnlyKo}</p>}
            <h3>{sh.sidebar}</h3>
            <label className={styles.check}><input type="checkbox" checked={!railCollapsed} onChange={toggleRail} /><span>{sh.sidebarNames}</span></label>
          </section>
          <section>
            <h3>{sh.a11y}</h3>
            <DisplayControls />
          </section>
          <section>
            <h3>{sh.safety}</h3>
            <div className={styles.linkList}>
              <a href="/now">{sh.ln_now} <small lang="ko">가까운 대피시설 · 도보 경로 · 실내 대피 요령 (오프라인 저장)</small></a>
              <a href="/alerts">{sh.ln_alerts} <small lang="ko">지역 선택 · 휴대폰 푸시 · 출처·발송 시각</small></a>
              <a href="/prepare">{sh.ln_prepare} <small lang="ko">72시간 비상용품 · 집결 장소 · 비상연락 카드</small></a>
              <a href="/training">{sh.ln_training} <small lang="ko">튜토리얼 · 퀴즈 · 수료 · 교관 진행</small></a>
            </div>
          </section>
          <section>
            <h3>{sh.other}</h3>
            <div className={styles.linkList}>
              <a href="/">{t.sim} <small lang="ko">지역 검색 → 피해·낙진·대피 교육 시뮬레이션</small></a>
              <a href="/dashboards">통합 대시보드 <small lang="ko">핵재난 · 기후위기 · 탄소배출</small></a>
              <a href="/earth">{t.earth} <small lang="ko">장소 검색 · 투어 · 장소 카드</small></a>
              <a href="/explosion">{sh.ln_explosion} <small lang="ko">공중·지표면 폭발 교육용 3D</small></a>
              {canOperate && <a href="/monitor/admin">{t.admin} <small lang="ko">연결 상태 · API 키 · 사용자 · 자료 승인</small></a>}
              {canOperate && <a href="/monitor/admin/reports">{sh.ln_reports} <small lang="ko">일정 생성 · 보관 · 훈련 결과 비교</small></a>}
            </div>
          </section>
          <section>
            <h3>{sh.account}</h3>
            {user ? (
              <>
                <p className={styles.kv}><span>{sh.signedIn}</span><b>{user.email ?? '—'}</b></p>
                <p className={styles.kv}><span>{sh.role}</span><b>{user.role}</b></p>
                <button type="button" className={styles.btn} onClick={() => { setToken(null); setUser(null); }}><LogOut size={15} aria-hidden="true" /> {t.logout}</button>
              </>
            ) : (
              <button type="button" className={styles.btn} onClick={() => setShowLogin(true)} disabled={health?.mode !== 'full'}><LogIn size={15} aria-hidden="true" /> {t.login}</button>
            )}
          </section>
          <section>
            <p className={styles.fine}>{sh.fine}</p>
          </section>
        </aside>
      )}

      {down && (
        <div className={styles.outage} role="alert" data-outage>
          <Icon name="warn" size={15} /> 서버에 연결할 수 없습니다 ({fmtTime(down.since, lang)}부터). 마지막 정상 확인 {lastOk ? fmtTime(lastOk, lang) : '없음'} — 화면의 자료는 그 시각까지의 정보입니다.
          {' '}{Math.max(0, Math.round((down.retryAt - now.getTime()) / 1000))}초 뒤 다시 연결합니다. 긴급 상황은 재난문자·방송과 119를 이용하세요.
        </div>
      )}
      {/* ---------- left ---------- */}
      <aside className={`${styles.left} ${styles.panel}`} aria-label="제어 패널" hidden={menuSel === 'settings'}>
        <div className={styles.panelHead}>
          <h2>{modLabel}</h2>
          <button type="button" className={styles.iconBtn} onClick={() => setLeftOpen(false)} aria-label="제어 패널 닫기" title="제어 패널 닫기"><X size={18} aria-hidden="true" /></button>
        </div>
        <section>
          <h3>{t.search}</h3>
          <form className={styles.search} onSubmit={submitSearch} role="search">
            <Icon name="search" size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} aria-label={t.search} />
          </form>
          {(results || shelterHits.length > 0 || addr) && (
            <div className={styles.results}>
              {results && results.countries.length + results.cities.length + shelterHits.length === 0 && !addr && <p className={styles.muted}>{t.noResults} — Enter: 주소 검색</p>}
              {results?.countries.map((c) => (
                <button key={'c' + c.iso2} type="button" onClick={() => goCountry(c)}>
                  <span>{(lang === 'ko' ? c.name_ko : null) ?? c.name_en}</span><small>{t.countries} · {c.iso2}{c.capital ? ` · ${t.capital} ${c.capital}` : ''}</small>
                </button>
              ))}
              {results?.cities.map((c) => (
                <button key={`t${c.name_en}${c.lat}`} type="button" onClick={() => goCity(c)}>
                  <span>{(lang === 'ko' ? c.name_ko : null) ?? c.name_en}{c.is_capital && <em> ★</em>}</span>
                  <small>{(lang === 'ko' ? c.country_ko : c.country_en) ?? c.iso2} · {c.population.toLocaleString()}</small>
                </button>
              ))}
              {shelterHits.map((h) => (
                <button key={'s' + h.id} type="button" onClick={() => goShelter(h)}>
                  <span>{h.name}</span><small>대피시설 · {h.address}</small>
                </button>
              ))}
              {addr?.busy && <p className={styles.muted}>주소 검색 중…</p>}
              {addr?.err && <p className={styles.err}>주소 검색: {addr.err}</p>}
              {addr && !addr.busy && !addr.err && addr.items.length === 0 && <p className={styles.muted}>주소 검색 결과가 없습니다.</p>}
              {addr?.items.map((a) => (
                <button key={`a${a.lat}${a.lon}`} type="button" onClick={() => goPoint(a.lat, a.lon, a.name, 8000)}>
                  <span>{a.name}</span><small>주소·장소 · {a.sub} (OpenStreetMap Nominatim)</small>
                </button>
              ))}
            </div>
          )}
          <p className={styles.fine}>국가 · 도시 · 대피시설 · 좌표(37.56, 126.97 / 37°33′N 126°58′E) · Enter로 주소 검색</p>
        </section>
        {modNotice}
        <div ref={setLeftSlot} className={styles.slot} />
        {mod === 'situation' && (
        <section>
          <h3>{t.filters}</h3>
          <h4>{t.window}</h4>
          <div className={styles.seg4}>
            {WINDOWS.map((h) => <button key={h} type="button" className={hours === h ? styles.on : ''} onClick={() => { setHours(h); setReplayT(null); setPlaying(false); }}>{h === 24 ? t.h24 : h === 72 ? t.h72 : h === 168 ? t.d7 : t.d30}</button>)}
          </div>
          <h4>{t.minRisk}</h4>
          <div className={styles.riskPick}>
            {[1, 2, 3, 4, 5].map((r) => (
              <button key={r} type="button" className={minRisk === r ? styles.on : ''} style={{ ['--rc' as string]: RISK_COLORS[r] }} onClick={() => setMinRisk(r)}>{r} {RN[r]}</button>
            ))}
          </div>
          <h4>{t.hazard}</h4>
          <div className={styles.chips}>
            {CATEGORIES.map((c) => <button key={c} type="button" className={cats.has(c) ? styles.on : ''} onClick={() => toggleCat(c)}>{catName(c)}</button>)}
          </div>
        </section>
        )}
        <section>
          <h3>{t.layers}</h3>
          <h4>{lang === 'ko' ? `${MODULES[0].label} · 재난 상황` : sh.m_situation}</h4>
          {([['events', t.lyEvents], ['borders', t.lyBorders], ['capitals', t.lyCapitals], ['wind', t.lyWind], ['temp', t.lyTemp], ['watch', t.lyWatch]] as [keyof Layers, string][]).map(([k, label]) => (
            <label key={k} className={styles.check}><input type="checkbox" checked={layers[k]} onChange={() => toggleLayer(k)} /><span>{label}</span>
              {k === 'events' && <i className={styles.kind} style={{ ['--kc' as string]: KIND_COLOR.official }}>{kindLabel(sh, 'official')}</i>}
              {(k === 'wind' || k === 'temp') && <i className={styles.kind} style={{ ['--kc' as string]: KIND_COLOR.model }}>{lang === 'ko' ? '모델 분석' : kindLabel(sh, 'model')}</i>}</label>
          ))}
          <LegendRow lg={LEGEND.events} id="events" lang={lang} sh={sh} />
          {MODULES.filter((m) => m.key !== 'situation').map((m) => (
            <div key={m.key} className={styles.lyGroup}>
              <h4>{(sh[`m_${m.key}` as keyof Shell] as string) ?? m.label}{!visited.has(m.key) && lang === 'ko' && <small> · 모듈을 열면 불러옵니다</small>}</h4>
              {LAYERS.filter((l) => l.module === m.key).map((l) => {
                const lg = LEGEND[l.id];
                return (
                  <div key={l.id} className={styles.layer}>
                    <label className={styles.check}>
                      <input type="checkbox" checked={opsLayers[l.id] !== false} onChange={(e) => setOpsLayers((o) => ({ ...o, [l.id]: e.target.checked }))} data-layer={l.id} />
                      <span>{layerLabel(sh, l.id, l.label)}</span><i className={styles.kind} style={{ ['--kc' as string]: KIND_COLOR[l.kind] }}>{kindLabel(sh, l.kind)}</i>
                    </label>
                    {lg && <LegendRow lg={lg} id={l.id} lang={lang} sh={sh} />}
                  </div>
                );
              })}
            </div>
          ))}
          <h4>{t.basemap}</h4>
          <div className={styles.seg5}>
            {([['satellite', t.bmSat], ['hybrid', t.bmHybrid], ['road', t.bmRoad], ['night', t.bmNight], ['date', t.bmDate]] as [BM, string][]).map(([k, l]) => (
              <button key={k} type="button" className={bm === k ? styles.on : ''} onClick={() => setBm(k)}>{l}</button>
            ))}
          </div>
          {bm === 'date' && (
            <label className={styles.field}><span>{t.date}</span>
              <input type="date" value={imgDate} max={new Date().toISOString().slice(0, 10)} min="2000-03-01" onChange={(e) => setImgDate(e.target.value)} />
            </label>
          )}
          <label className={styles.check}><input type="checkbox" checked={buildings} onChange={() => setBuildings((b) => !b)} /><span>{t.terrain3d}</span></label>
        </section>
        {mod === 'situation' && (
        <section>
          <h3>{t.tools}</h3>
          <div className={styles.row}>
            <button type="button" className={`${styles.btn} ${measure.mode === 'distance' ? styles.on : ''}`} onClick={() => startMeasure('distance')}><Icon name="ruler" size={14} /> {t.measureDist}</button>
            <button type="button" className={`${styles.btn} ${measure.mode === 'area' ? styles.on : ''}`} onClick={() => startMeasure('area')}><Icon name="target" size={14} /> {t.measureArea}</button>
          </div>
          {measure.mode && (
            <p className={styles.mono}>
              {measure.m >= 1000 ? `${(measure.m / 1000).toFixed(2)} km` : `${measure.m.toFixed(0)} m`}
              {measure.area != null && ` · ${measure.area >= 1e6 ? `${(measure.area / 1e6).toFixed(2)} km²` : `${measure.area.toFixed(0)} m²`}`}
              {' '}<button type="button" className={styles.link} onClick={() => eng.current?.clearMeasure()}>{t.clear}</button>
            </p>
          )}
        </section>
        )}
        {health?.mode === 'lite' && <p className={styles.note}>{t.liteNote}</p>}
      </aside>

      {/* ---------- right ---------- */}
      <WeatherConsole eng={sharedEng} active={wxMode} lang={baseLang(lang)} point={wxPoint} className={`${styles.right} ${styles.panel}`}
        draw={visited.has('weather') && (opsLayers.wx_field !== false || opsLayers.wx_stations !== false)} fieldOn={opsLayers.wx_field !== false} stationsOn={opsLayers.wx_stations !== false} />
      {visited.has('scenario') && <ScenarioApp embed={embedFor('scenario')} />}
      {visited.has('radiation') && <RadiationApp embed={embedFor('radiation')} />}
      {visited.has('evacuation') && <EvacuationApp embed={embedFor('evacuation')} />}
      {visited.has('shelters') && <ShelterApp embed={embedFor('shelters')} />}
      <aside className={`${styles.right} ${styles.panel}`} hidden={mod !== 'situation'} aria-label="재난 상황">
        <section className={styles.riskBox} style={{ ['--rc' as string]: RISK_COLORS[globalLevel] }}>
          <div className={styles.riskHead}>
            <h3>{t.riskIndex}</h3>
            <span className={styles.riskBadge}>{globalLevel} · {RN[globalLevel]}</span>
          </div>
          <div className={styles.levels}>
            {[5, 4, 3, 2, 1].map((r) => (
              <div key={r} style={{ ['--rc' as string]: RISK_COLORS[r] }}><b>{levelCounts[r]}</b><span>{RN[r]}</span></div>
            ))}
          </div>
          <p className={styles.fine}>{t.riskNote}</p>
        </section>

        <section>
          <h3>{t.topEvents}</h3>
          <ul className={styles.evList}>
            {top.map((e) => (
              <li key={String(e.id)}>
                <button type="button" onClick={() => { openEvent(e.id); if (e.lat != null && e.lon != null) eng.current?.flyTo({ lat: e.lat, lon: e.lon, kind: 'place' }, { range: 1_500_000, pitch: -60 }); }}>
                  <i style={{ background: RISK_COLORS[e.risk_level] }} />
                  <span><b>{e.title}</b><small>{catName(e.category)} · {ago(e.occurred_at, lang)} · {e.source_name ?? e.source}{e.verification !== 'verified' ? ` · ${t[e.verification]}` : ''}</small></span>
                </button>
              </li>
            ))}
            {!top.length && <li className={styles.muted}>{events.length ? t.noEvents : t.loading}</li>}
          </ul>
        </section>

        <section>
          <h3>{t.aiTitle}</h3>
          {report ? (
            <div className={styles.ai}>
              <div className={styles.aiHead} style={{ ['--rc' as string]: RISK_COLORS[report.output.overall_level] }}>
                <span className={styles.riskBadge}>{report.output.overall_level} · {RN[report.output.overall_level]}</span>
                <small>{report.model} · {ago(report.created_at, lang)}</small>
              </div>
              <p>{lang === 'ko' ? report.output.summary_ko : report.output.summary_en}</p>
              <ul>
                {report.output.key_points.slice(0, 5).map((k, i) => (
                  <li key={i}><i style={{ background: RISK_COLORS[k.level] }} />{lang === 'ko' ? k.text_ko : k.text_en ?? k.text_ko}
                    {' '}{k.event_ids.map((id) => <button key={id} type="button" className={styles.cite} onClick={() => openEvent(id)}>#{id}</button>)}
                  </li>
                ))}
              </ul>
              {report.output.korea_focus_ko && <p className={styles.korea}><b>🇰🇷</b> {report.output.korea_focus_ko}</p>}
              <p className={styles.fine}>{t.aiSources}: {report.sources.length} · {t.aiNote}</p>
            </div>
          ) : (
            <p className={styles.muted}>{t.aiNone}</p>
          )}
          {canOperate ? (
            <button type="button" className={styles.btnPri} onClick={genReport} disabled={aiBusy}>{aiBusy ? t.loading : t.aiGenerate}</button>
          ) : (
            <p className={styles.fine}>{t.aiNeedLogin}</p>
          )}
          {aiErr && <p className={styles.err}>{t.errorPrefix}: {aiErr}</p>}
          <h4>{t.anomalies}</h4>
          {anoms.filter((a) => a.anomalous).map((a) => <p key={a.category} className={styles.anom}><Icon name="warn" size={13} /> {catName(a.category)} — {a.basis}</p>)}
          {!anoms.some((a) => a.anomalous) && <p className={styles.fine}>{t.noAnomaly}</p>}
        </section>

        <section>
          <h3>{t.nuclear}</h3>
          {rad && !rad.connected && <p className={styles.warnBox}>{t.radNotConnected}. {rad.note}</p>}
          <div className={styles.links}>
            {(rad?.official_links ?? []).map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.name} <Icon name="external" size={11} /></a>)}
          </div>
        </section>

        <section>
          <h3>{t.korea}</h3>
          <p className={styles.kv}><span>{t.koreaEvents}</span><b>{koreaEvents.length}</b></p>
          {koreaEvents.slice(0, 4).map((e) => (
            <button key={String(e.id)} type="button" className={styles.miniEv} onClick={() => openEvent(e.id)}>
              <i style={{ background: RISK_COLORS[e.risk_level] }} />{e.title}
            </button>
          ))}
          {seoul?.current && (
            <p className={styles.kv}>
              <span>{t.koreaWeather}</span>
              <b>{seoul.current.temperature_c?.toFixed(1)}°C · {seoul.current.wind_speed_ms?.toFixed(1)} m/s {compass(seoul.current.wind_dir_deg)}{seoul.air.pm2_5 != null ? ` · PM2.5 ${seoul.air.pm2_5}` : ''}</b>
            </p>
          )}
        </section>

        <section>
          <h3>{t.watch}</h3>
          {user ? (
            <>
              {watch.map((w) => (
                <p key={w.id} className={styles.kv}>
                  <button type="button" className={styles.link} onClick={() => eng.current?.flyTo({ lat: w.lat, lon: w.lon, kind: 'place' }, { range: w.radius_km * 3000 })}>{w.name}</button>
                  <b style={{ color: RISK_COLORS[w.max_risk_7d] }}>{w.events_7d} · {RN[w.max_risk_7d]}</b>
                  <button type="button" className={styles.x} aria-label="delete" onClick={() => api.delWatch(w.id).then(() => api.watchAreas().then(setWatch))}>×</button>
                </p>
              ))}
              <button type="button" className={styles.btn} onClick={addWatch}><Icon name="plus" size={13} /> {t.watchAdd}</button>
            </>
          ) : <p className={styles.fine}>{t.watchNeedLogin}</p>}
        </section>
      </aside>

      {/* ---------- bottom: situation timeline, or the active module's timeline / legend + its data sources ---------- */}
      {mod === 'situation' ? (
        <footer className={`${styles.bottom} ${styles.panel}`}>
          <div className={styles.tl}>
            <div className={styles.tlHead}>
              <h3>{t.timeline}</h3>
              <button type="button" className={styles.btn} onClick={() => { if (playing) { setPlaying(false); setReplayT(null); } else { setReplayT(Date.now() - windowMs); setPlaying(true); } }}>
                <Icon name={playing ? 'pause' : 'play'} size={13} /> {playing ? t.stop : t.replay}
              </button>
              <span className={styles.mono}>{replayT ? fmtTime(new Date(replayT).toISOString(), lang) : 'LIVE'}</span>
            </div>
            <input type="range" min={0} max={1000} value={replayT === null ? 1000 : Math.round(((replayT - (Date.now() - windowMs)) / windowMs) * 1000)}
              onChange={(e) => { setPlaying(false); const v = +e.target.value; setReplayT(v >= 1000 ? null : Date.now() - windowMs + (v / 1000) * windowMs); }} aria-label={t.timeline} />
            <TrendChart stats={stats} lang={lang} title={t.trend} />
          </div>
          <div className={styles.byCountry}>
            <h3>{t.byCountry}</h3>
            {(stats?.by_country ?? []).slice(0, 7).map((c) => (
              <button key={c.iso2} type="button" onClick={() => { const g = gaz.current?.countries.find((x) => x[0] === c.iso2); if (g) goCountry({ iso2: g[0], lat: g[9], lon: g[10], name_en: g[3], name_ko: g[4], area_km2: g[8] }); }}>
                <i style={{ background: RISK_COLORS[c.max_risk] }} /><span>{c.name}</span><b>{c.n}</b>
              </button>
            ))}
          </div>
          <div className={styles.sources}>
            <h3>{t.sources}</h3>
            {srcList.map((s) => (
              <p key={s.key} title={s.last_error ?? ''}>
                <i className={s.last_status === 'ok' ? styles.dotOn : s.last_status === 'error' ? styles.dotErr : styles.dotOff} />
                <span>{s.name}</span>
                <small>{s.last_success_at ? ago(s.last_success_at, lang) : s.last_status ?? '—'}{s.last_latency_ms != null ? ` · ${s.last_latency_ms} ms` : ''}</small>
              </p>
            ))}
            {errors.length > 0 && <p className={styles.err}>{errors[0]}</p>}
          </div>
        </footer>
      ) : (
        <footer className={`${styles.bottom} ${styles.panel} ${styles.modBottom}`}>
          <div ref={setBottomSlot} className={styles.slot} />
          <OpsSources status={ops} module={mod} className={styles.sources} offline={!!down} />
        </footer>
      )}

      {/* ---------- coordinate bar ---------- */}
      <div className={styles.coords}>
        {cursor ? `${t.coords} ${cursor.lat.toFixed(4)}°, ${cursor.lon.toFixed(4)}°${cursor.elev != null ? ` · ${t.alt} ${Math.round(cursor.elev)} m` : ''}` : '—'} · {t.cam} {camH >= 1e5 ? `${(camH / 1000).toFixed(0)} km` : `${Math.round(camH)} m`}
      </div>

      {/* ---------- detail card ---------- */}
      {sel && (mod === 'situation' || mod === 'weather') && (
        <div className={`${styles.card} ${styles.panel}`} role="dialog" aria-label="detail">
          <button type="button" className={styles.close} onClick={() => { setSel(null); layer.current?.mark(null); layer.current?.select(null, layers.events, replayT); }} aria-label={t.close}>×</button>
          {sel.kind === 'event' ? <EventCard ev={sel.ev} t={t} lang={lang} onOpen={openEvent} /> : <PlaceCard sel={sel} t={t} lang={lang} onEvent={openEvent} />}
        </div>
      )}

      <nav className={styles.modbar} aria-label="기능 모듈 (모바일)">
        {NAV.filter((n) => n.key !== 'settings').map((n) => {
          const Ico = n.icon;
          return (
            <button key={n.key} type="button" className={activeMenu === n.key ? styles.on : ''} style={{ ['--mc' as string]: n.color }} aria-current={activeMenu === n.key ? 'page' : undefined}
              onClick={() => { selectMenu(n.key); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              <Ico size={20} strokeWidth={1.8} aria-hidden="true" /><span>{(sh[`m_${n.key}` as keyof Shell] as string) ?? n.label}</span>
            </button>
          );
        })}
      </nav>
      {showLogin && <Login t={t} onClose={() => setShowLogin(false)} onDone={(u) => { setUser(u); setShowLogin(false); }} />}
      {!ready && <div className="fx-loading"><span className="fx-radar" />{t.brand}</div>}
    </div>
  );

  function EventCard({ ev, t, lang, onOpen }: { ev: Extract<Sel, { kind: 'event' }>['ev']; t: typeof MDICT.ko; lang: MLang; onOpen: (id: string | number) => void }) {
    return (
      <>
        <div className={styles.cardHead} style={{ ['--rc' as string]: RISK_COLORS[ev.risk_level] }}>
          <span className={styles.riskBadge}>{ev.risk_level} · {RISK_NAMES[lang][ev.risk_level]}</span>
          <small>{catName(ev.category)}</small>
        </div>
        <h2>{ev.title}</h2>
        {ev.place && ev.place !== ev.title && <p className={styles.muted}>{ev.place}</p>}
        <dl className={styles.dl}>
          <dt>{t.severity}</dt><dd>{ev.severity_text ?? '—'}{ev.depth_km != null ? ` · ${t.depth} ${ev.depth_km.toFixed(0)} km` : ''}</dd>
          <dt>{t.basis}</dt><dd>{ev.risk_basis}</dd>
          <dt>{t.occurred}</dt><dd>{fmtTime(ev.occurred_at, lang)} <small>({fmtTime(ev.occurred_at, lang, 'UTC')})</small></dd>
          <dt>{t.published}</dt><dd>{fmtTime(ev.published_at, lang)}</dd>
          <dt>{t.updated}</dt><dd>{fmtTime(ev.source_updated_at, lang)}</dd>
          <dt>{t.collected}</dt><dd>{fmtTime(ev.collected_at, lang)} · {ago(ev.collected_at, lang)}</dd>
          <dt>{t.source}</dt><dd>{ev.source_name ?? ev.source}{ev.source_reliability != null ? ` · ${t.reliability} ${Math.round(ev.source_reliability * 100)}%` : ''}</dd>
          <dt>{t.verification}</dt><dd className={ev.verification === 'verified' ? styles.ok : styles.warnTxt}>{t[ev.verification]}</dd>
          <dt>{t.valueType}</dt><dd>{t[ev.value_type]}</dd>
          <dt>{t.accuracy}</dt><dd>{ev.location_accuracy_km != null ? `±${ev.location_accuracy_km} km` : '—'} · {ev.lat?.toFixed(3)}, {ev.lon?.toFixed(3)}</dd>
          <dt>License</dt><dd>{ev.license}</dd>
        </dl>
        {ev.duplicates && ev.duplicates.length > 0 && (
          <>
            <h4>{t.duplicates}</h4>
            {ev.duplicates.map((d) => <p key={String(d.id)} className={styles.fine}>{d.source.toUpperCase()} — {d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a> : d.title}</p>)}
          </>
        )}
        {ev.duplicate_of && <p className={styles.fine}><button type="button" className={styles.link} onClick={() => onOpen(ev.duplicate_of!)}>{t.duplicates} → #{String(ev.duplicate_of)}</button></p>}
        {ev.url && <a className={styles.btnPri} href={ev.url} target="_blank" rel="noopener noreferrer">{t.original} <Icon name="external" size={12} /></a>}
        <p className={styles.fine}>{t.riskNote}</p>
      </>
    );
  }

  function PlaceCard({ sel, t, lang, onEvent }: { sel: Extract<Sel, { kind: 'place' }>; t: typeof MDICT.ko; lang: MLang; onEvent: (id: string | number) => void }) {
    const c = sel.country;
    const w = sel.wx?.current;
    return (
      <>
        <h2>{sel.name ?? (c ? (lang === 'ko' ? c.name_ko : null) ?? c.name_en : `${sel.lat.toFixed(3)}, ${sel.lon.toFixed(3)}`)}</h2>
        {c && (
          <dl className={styles.dl}>
            <dt>{t.countries}</dt><dd>{(lang === 'ko' ? c.name_ko : null) ?? c.name_en} ({c.iso2}/{c.iso3})</dd>
            <dt>{t.capital}</dt><dd>{c.capital ?? '—'}</dd>
            <dt>{t.region}</dt><dd>{c.region}{c.subregion ? ` · ${c.subregion}` : ''}</dd>
            <dt>{t.area}</dt><dd>{c.area_km2 ? `${Math.round(c.area_km2).toLocaleString()} km²` : '—'}</dd>
          </dl>
        )}
        <h4>{t.weather} <small className={styles.fine}>{sel.wx?.current_kind}</small></h4>
        {w ? (
          <>
            <div className={styles.wx}>
              <div><b>{w.temperature_c?.toFixed(1)}°C</b><span>{t.temp}</span></div>
              <div><b>{w.wind_speed_ms?.toFixed(1)} m/s</b><span>{t.wind} {compass(w.wind_dir_deg)} {w.wind_dir_deg?.toFixed(0)}°</span></div>
              <div><b>{w.humidity_pct?.toFixed(0)}%</b><span>{t.humidity}</span></div>
              <div><b>{w.precipitation_mm?.toFixed(1)} mm</b><span>{t.precip}</span></div>
              <div><b>{w.pressure_hpa?.toFixed(0)} hPa</b><span>{t.pressure}</span></div>
              <div><b>{w.cloud_pct?.toFixed(0)}%</b><span>{t.cloud}</span></div>
            </div>
            {sel.wx?.air && sel.wx.air.us_aqi != null && <p className={styles.kv}><span>{t.air}</span><b>AQI {sel.wx.air.us_aqi} · PM10 {sel.wx.air.pm10} · PM2.5 {sel.wx.air.pm2_5}</b></p>}
            <h4>{t.forecast24}</h4>
            <div className={styles.fc}>
              {(sel.wx?.forecast ?? []).filter((_, i) => i % 3 === 0).slice(0, 8).map((f) => (
                <div key={f.valid_at}><small>{fmtTime(f.valid_at, lang).slice(-9, -4)}</small><b>{f.temperature_c?.toFixed(0)}°</b><span>{f.wind_speed_ms?.toFixed(0)} m/s</span></div>
              ))}
            </div>
            <p className={styles.fine}>{sel.wx?.source} · {t.collected} {fmtTime(sel.wx?.collected_at ?? null, lang)} · {sel.wx?.forecast_note}</p>
          </>
        ) : <p className={styles.muted}>{sel.err ? `${t.errorPrefix}: ${sel.err}` : t.loading}</p>}

        {inKorea(sel.lat, sel.lon) && (
          <>
            <h4>{t.shelters}</h4>
            {sel.shelters === undefined && <p className={styles.muted}>{t.loading}</p>}
            {sel.shelters && sel.shelters.length === 0 && <p className={styles.muted}>{sel.shelterNote ?? t.shelterNone}</p>}
            {sel.shelters === null && <p className={styles.muted}>{t.shelterNone}</p>}
            {(sel.shelters ?? []).slice(0, 6).map((s) => (
              <div key={s.id} className={styles.shelter}>
                <b>{s.name}</b>
                <small>{s.address_road ?? s.address_jibun} · {t.distance} {(s.distance_m / 1000).toFixed(2)} km · {t.capacity} {s.capacity?.toLocaleString() ?? t.unknown}{t.people} · {s.is_underground == null ? t.unknown : s.is_underground ? t.underground : t.aboveground}</small>
                <span className={s.protection_verified ? styles.ok : styles.warnTxt}>{s.protection_label}</span>
                <span className={styles.row}>
                  <a href={s.directions.kakao} target="_blank" rel="noopener noreferrer">{t.directions} · Kakao</a>
                  <a href={s.directions.naver} target="_blank" rel="noopener noreferrer">Naver</a>
                </span>
              </div>
            ))}
          </>
        )}

        {c && (
          <>
            <h4>{t.countryEvents}</h4>
            {c.events.length === 0 && <p className={styles.muted}>{t.noEvents}</p>}
            {c.events.slice(0, 6).map((e) => (
              <button key={String(e.id)} type="button" className={styles.miniEv} onClick={() => onEvent(e.id)}><i style={{ background: RISK_COLORS[e.risk_level] }} />{e.title}</button>
            ))}
            <p className={styles.fine}>{c.source} ({c.license})</p>
          </>
        )}
      </>
    );
  }
}

function Login({ t, onClose, onDone }: { t: typeof MDICT.ko; onClose: () => void; onDone: (u: { email: string; role: string }) => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.login(email, pw);
      setToken(r.token);
      onDone(r.user);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : String(x));
    }
  };
  return (
    <div className={styles.modalBg} onClick={onClose}>
      <form className={`${styles.modal} ${styles.panel}`} onSubmit={submit} onClick={(e) => e.stopPropagation()}>
        <h2>{t.login}</h2>
        <label className={styles.field}><span>{t.email}</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
        <label className={styles.field}><span>{t.password}</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required /></label>
        {err && <p className={styles.err}>{err}</p>}
        <div className={styles.row}><button type="submit" className={styles.btnPri}>{t.login}</button><button type="button" className={styles.btn} onClick={onClose}>{t.close}</button></div>
      </form>
    </div>
  );
}

/** Colour key + unit + source of one map layer (each swatch has a text label). */
function LegendRow({ lg, id, lang, sh }: { lg: (typeof LEGEND)[string]; id: string; lang: MLang; sh: Shell }) {
  const en = lang !== 'ko' ? LEGEND_EN[id] : undefined;
  const sw = id === 'events' && lang !== 'ko' ? lg.swatches.map((w, i) => ({ ...w, label: `${i + 1} ${RISK_NAMES[lang][i + 1]}` })) : lg.swatches;
  return (
    <div className={styles.legendRow}>
      <ul>
        {sw.map((w) => (
          <li key={w.label}><i className={w.pattern === 'stripe' ? styles.swStripe : w.pattern === 'dash' ? styles.swDash : undefined} style={{ ['--sw' as string]: w.color }} aria-hidden="true" />{w.label}</li>
        ))}
      </ul>
      <small>{sh.unit} {en?.unit ?? lg.unit} · {sh.source} {en?.source ?? lg.source}</small>
    </div>
  );
}

/** Brand mark (the approved NUKE AEGIS mark). */
function FxMark() {
  return <AegisMark size={26} />;
}
