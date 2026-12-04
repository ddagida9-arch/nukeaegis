'use client';

import DisplaySettings from '@/components/safety/DisplaySettings';
import { cesiumToken, googleKey } from '@/lib/site/config';
import { siteFetch } from '@/lib/site/api';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './EarthApp.module.css';
import Icon from './Icon';
import FxLogo from '@/components/ui/FxLogo';
import { DICT, type Lang } from './i18n';
import { EarthEngine, hashToView, viewToHash, type Basemap, type Cursor, type Quality, type View } from './engine';
import { suggestLocal, type Place } from './places';
import { TOURS, type Tour } from './tours';
import type { PlaceInfo } from '@/lib/earth-search/wiki';

type Panel = 'explore' | 'tours' | 'saved' | 'layers' | 'tools' | 'help';
type Saved = { id: string; nameKo: string; nameEn: string; lat: number; lon: number; kind: Place['kind']; view?: View; wiki?: string };

const LS = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};
const searchCache = new Map<string, Place[]>();
const infoCache = new Map<string, PlaceInfo>();
const fmtNum = (n: number, d = 0) => n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
const fmtAlt = (m: number) => (m >= 10_000 ? `${fmtNum(m / 1000)} km` : m >= 1000 ? `${fmtNum(m / 1000, 1)} km` : `${fmtNum(m)} m`);
const fmtDist = (m: number) => (m >= 1000 ? `${fmtNum(m / 1000, 2)} km` : `${fmtNum(m)} m`);
const ll = (lat: number, lon: number) => `${Math.abs(lat).toFixed(5)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(5)}°${lon >= 0 ? 'E' : 'W'}`;

export default function EarthApp({ initialLang = 'ko', height = '100dvh' }: { initialLang?: Lang; height?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const eng = useRef<EarthEngine | null>(null);

  const [lang, setLang] = useState<Lang>(initialLang);
  const t = DICT[lang];
  const [ready, setReady] = useState(false);
  const [warn, setWarn] = useState<keyof typeof DICT.ko | null>(null);
  const [toast, setToast] = useState('');
  const [view, setViewState] = useState<View | null>(null);
  const [cursor, setCursor] = useState<Cursor>(null);

  const [panel, setPanel] = useState<Panel | null>(null);
  const [query, setQuery] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState(-1);
  const [results, setResults] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [recent, setRecent] = useState<Place[]>([]);
  const [saved, setSaved] = useState<Saved[]>([]);

  const [place, setPlace] = useState<Place | null>(null);
  const [info, setInfo] = useState<PlaceInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);

  const [basemap, setBasemap] = useState<Basemap>('hybrid');
  const [quality, setQuality] = useState<Quality>('auto');
  const [photoOn, setPhotoOn] = useState(false);
  const [buildingsOn, setBuildingsOn] = useState(true);
  const [sunOn, setSunOn] = useState(false);
  const [sunHour, setSunHour] = useState(() => new Date().getHours());
  const [measuring, setMeasuring] = useState(false);
  const [measure, setMeasure] = useState({ m: 0, n: 0 });
  const [orbiting, setOrbiting] = useState(false);
  const [tour, setTour] = useState<{ tour: Tour; idx: number; playing: boolean } | null>(null);
  const tourRun = useRef(0);

  const nameOf = useCallback((p: { nameKo: string; nameEn: string }) => (lang === 'ko' ? p.nameKo : p.nameEn), [lang]);
  const altOf = (p: { nameKo: string; nameEn: string }) => (lang === 'ko' ? p.nameEn : p.nameKo);
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(''), 2600);
  };

  /* ---------- engine lifecycle ---------- */
  useEffect(() => {
    setRecent(LS.get('gee.recent', []));
    setSaved(LS.get('gee.saved', []));
    const prefs = LS.get<{ basemap?: Basemap; quality?: Quality; lang?: Lang }>('gee.prefs', {});
    if (prefs.lang) setLang(prefs.lang);
    const bm = prefs.basemap ?? 'hybrid';
    const q = prefs.quality ?? 'auto';
    setBasemap(bm);
    setQuality(q);
    let disposed = false;
    let e: EarthEngine | null = null;
    EarthEngine.create(mapRef.current!, {
      token: cesiumToken(),
      googleKey: googleKey(),
      basemap: bm,
      quality: q,
      view: hashToView(window.location.hash),
      onView: (v) => setViewState(v),
      onCursor: (c) => setCursor(c),
      onMeasure: (m, n) => setMeasure({ m, n }),
      onWarn: (w) => setWarn(w),
    })
      .then((engine) => {
        e = engine;
        if (disposed) return engine.destroy();
        eng.current = engine;
        setReady(true);
        setViewState(engine.getView());
      })
      .catch(() => setWarn('ionError'));
    return () => {
      disposed = true;
      e?.destroy();
      eng.current = null;
    };
  }, []);

  useEffect(() => {
    LS.set('gee.prefs', { basemap, quality, lang });
  }, [basemap, quality, lang]);

  // keep the address bar in sync with the view (shareable like earth.google.com/@lat,lon,…)
  useEffect(() => {
    if (!view || !ready) return;
    const id = window.setTimeout(() => history.replaceState(null, '', viewToHash(view)), 500);
    return () => clearTimeout(id);
  }, [view, ready]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  /* ---------- place selection ---------- */
  const loadInfo = useCallback(
    async (p: { lat: number; lon: number; kind: Place['kind'] }, title: string) => {
      const radius = p.kind === 'place' ? 3000 : 10000;
      const key = `${lang}:${p.lat.toFixed(3)},${p.lon.toFixed(3)}:${title}`;
      const hit = infoCache.get(key);
      if (hit) return setInfo(hit);
      setInfo(null);
      setInfoLoading(true);
      try {
        const r = await siteFetch(`/api/place-info?lat=${p.lat}&lon=${p.lon}&lang=${lang}&radius=${radius}&title=${encodeURIComponent(title)}`);
        if (r.ok) {
          const j = (await r.json()) as PlaceInfo;
          infoCache.set(key, j);
          setInfo(j);
        } else setInfo({ lang, summary: null, nearby: [] });
      } catch {
        setInfo({ lang, summary: null, nearby: [] });
      } finally {
        setInfoLoading(false);
      }
    },
    [lang],
  );

  const pushRecent = (p: Place) => {
    setRecent((r) => {
      const next = [p, ...r.filter((x) => !(Math.abs(x.lat - p.lat) < 1e-4 && Math.abs(x.lon - p.lon) < 1e-4))].slice(0, 8);
      LS.set('gee.recent', next);
      return next;
    });
  };

  const selectPlace = useCallback(
    async (p: Place, cam?: { range?: number; pitch?: number; heading?: number }) => {
      const e = eng.current;
      setPlace(p);
      setResults(null);
      setSuggestOpen(false);
      setPanel((cur) => (cur === 'tours' ? cur : 'explore'));
      setOrbiting(false);
      if (p.source !== 'local' || p.kind !== 'country') pushRecent(p);
      loadInfo(p, p.wiki ?? (p.kind === 'place' || p.source === 'local' ? nameOf(p).split(',')[0] : ''));
      if (e) await e.flyTo({ lat: p.lat, lon: p.lon, kind: p.kind, bbox: p.bbox, label: nameOf(p).split(',')[0] }, cam);
    },
    [loadInfo, nameOf],
  );

  /* ---------- search ---------- */
  const suggestions = useMemo(() => (query.trim() ? suggestLocal(query, 6) : []), [query]);

  async function runSearch(ev?: React.FormEvent) {
    ev?.preventDefault();
    const q = query.trim();
    if (q.length < 2 || searching || cooldown > 0) return;
    setSuggestOpen(false);
    setPanel('explore');
    const key = `${photoOn ? 'g' : 'o'}:${lang}:${q.toLowerCase()}`;
    const hit = searchCache.get(key);
    if (hit) {
      setResults(hit);
      setSearchMsg(hit.length ? '' : t.none);
      return;
    }
    setSearching(true);
    setSearchMsg('');
    try {
      let list: Place[];
      if (photoOn && eng.current) {
        // Google Photorealistic 3D Tiles may only be used with the Google geocoder
        const g = await eng.current.googleGeocode(q);
        list = g.map((r, i) => {
          const span = r.bbox ? Math.max(r.bbox[1] - r.bbox[0], r.bbox[3] - r.bbox[2]) : 0;
          return { id: `g-${i}-${r.lat.toFixed(4)}`, nameKo: r.name, nameEn: r.name, lat: r.lat, lon: r.lon, bbox: r.bbox, kind: span > 3 ? 'country' : span > 0.05 ? 'city' : 'place', source: 'google' };
        });
      } else {
        const r = await siteFetch(`/api/earth-search?q=${encodeURIComponent(q)}&lang=${lang}`);
        const j = (await r.json().catch(() => ({}))) as { results?: Place[]; message?: string; retryAfter?: number };
        if (r.status === 429) setCooldown(Number(j.retryAfter) || 10);
        if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
        list = j.results ?? [];
      }
      searchCache.set(key, list);
      setResults(list);
      setSearchMsg(list.length ? '' : t.none);
      if (list.length === 1) selectPlace(list[0]);
    } catch (err) {
      const local = suggestLocal(q, 8);
      setResults(local);
      setSearchMsg(err instanceof Error ? err.message : t.none);
    } finally {
      setSearching(false);
    }
  }

  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    const list = query.trim() ? suggestions : recent;
    if (!suggestOpen || !list.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusIdx((i) => (i + 1) % list.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusIdx((i) => (i - 1 + list.length) % list.length);
    } else if (e.key === 'Enter' && focusIdx >= 0) {
      e.preventDefault();
      setQuery(nameOf(list[focusIdx]));
      selectPlace(list[focusIdx]);
    } else if (e.key === 'Escape') setSuggestOpen(false);
  }

  /* ---------- saved ---------- */
  const isSaved = place ? saved.some((s) => Math.abs(s.lat - place.lat) < 1e-4 && Math.abs(s.lon - place.lon) < 1e-4) : false;
  const toggleSave = () => {
    if (!place) return;
    setSaved((cur) => {
      const exists = cur.find((s) => Math.abs(s.lat - place.lat) < 1e-4 && Math.abs(s.lon - place.lon) < 1e-4);
      const next = exists ? cur.filter((s) => s !== exists) : [{ id: `s-${Date.now()}`, nameKo: place.nameKo, nameEn: place.nameEn, lat: place.lat, lon: place.lon, kind: place.kind, view: eng.current?.getView(), wiki: place.wiki }, ...cur].slice(0, 100);
      LS.set('gee.saved', next);
      return next;
    });
  };
  const saveView = () => {
    const e = eng.current;
    if (!e) return;
    const v = e.getView();
    const c = e.centerLatLon() ?? { lat: v.lat, lon: v.lon };
    const name = place ? nameOf(place).split(',')[0] : ll(c.lat, c.lon);
    setSaved((cur) => {
      const next = [{ id: `s-${Date.now()}`, nameKo: name, nameEn: name, lat: c.lat, lon: c.lon, kind: 'place' as const, view: v }, ...cur].slice(0, 100);
      LS.set('gee.saved', next);
      return next;
    });
  };
  const openSaved = (s: Saved) => {
    const p: Place = { id: s.id, nameKo: s.nameKo, nameEn: s.nameEn, lat: s.lat, lon: s.lon, kind: s.kind, source: 'local', wiki: s.wiki };
    setPlace(p);
    setPanel('explore');
    loadInfo(p, s.wiki ?? nameOf(s).split(',')[0]);
    if (s.view) eng.current?.setView(s.view, 3);
    else selectPlace(p);
  };

  /* ---------- tours ---------- */
  const playTour = useCallback(
    async (tr: Tour, start = 0) => {
      const run = ++tourRun.current;
      for (let i = start; i < tr.stops.length; i++) {
        if (tourRun.current !== run) return;
        const s = tr.stops[i];
        setTour({ tour: tr, idx: i, playing: true });
        const p: Place = { id: `t-${tr.id}-${i}`, nameKo: s.ko, nameEn: s.en, country: lang === 'ko' ? s.country.ko : s.country.en, lat: s.lat, lon: s.lon, kind: 'place', source: 'local', wiki: s.wiki[lang] };
        setPlace(p);
        loadInfo(p, s.wiki[lang]);
        await eng.current?.flyTo({ lat: s.lat, lon: s.lon, kind: 'place', label: lang === 'ko' ? s.ko : s.en }, { range: s.range, pitch: s.pitch, heading: s.heading });
        if (tourRun.current !== run) return;
        eng.current?.startOrbit();
        setOrbiting(true);
        await new Promise((r) => setTimeout(r, 9000));
        eng.current?.stopOrbit();
        setOrbiting(false);
      }
      if (tourRun.current === run) setTour((cur) => (cur ? { ...cur, playing: false } : cur));
    },
    [lang, loadInfo],
  );
  const stopTour = () => {
    tourRun.current++;
    eng.current?.stopOrbit();
    setOrbiting(false);
    setTour((cur) => (cur ? { ...cur, playing: false } : cur));
  };

  /* ---------- tools & controls ---------- */
  const toggleOrbit = () => {
    const e = eng.current;
    if (!e) return;
    if (e.orbiting) {
      e.stopOrbit();
      setOrbiting(false);
    } else setOrbiting(e.startOrbit());
  };
  const toggleMeasure = () => {
    const on = !measuring;
    setMeasuring(on);
    eng.current?.setMeasuring(on);
  };
  const shot = async () => {
    const e = eng.current;
    if (!e) return;
    const url = await e.screenshot();
    const a = document.createElement('a');
    a.href = url;
    a.download = `earth-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`;
    a.click();
  };
  const copyLink = async () => {
    const v = eng.current?.getView();
    const url = `${location.origin}${location.pathname}${v ? viewToHash(v) : ''}`;
    try {
      await navigator.clipboard.writeText(url);
      flash(t.copied);
    } catch {
      window.prompt(t.share, url);
    }
  };
  const fullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el.requestFullscreen?.().catch(() => {});
  };
  const myLocation = async () => {
    const r = await eng.current?.myLocation();
    if (r) {
      const p: Place = { id: 'me', nameKo: '내 위치', nameEn: 'My location', lat: r.lat, lon: r.lon, kind: 'place', source: 'local' };
      setPlace(p);
      setPanel('explore');
      loadInfo(p, '');
    }
  };
  const centerInfo = () => {
    const c = eng.current?.centerLatLon();
    if (!c) return;
    const p: Place = { id: `c-${c.lat}`, nameKo: ll(c.lat, c.lon), nameEn: ll(c.lat, c.lon), lat: c.lat, lon: c.lon, kind: 'place', source: 'local' };
    setPlace(p);
    setPanel('explore');
    loadInfo(p, '');
  };

  useEffect(() => {
    eng.current?.setBuildings(buildingsOn);
  }, [buildingsOn, ready]);
  useEffect(() => {
    const d = new Date();
    d.setHours(sunHour, 0, 0, 0);
    eng.current?.setLighting(sunOn, d);
  }, [sunOn, sunHour, ready]);

  // keyboard shortcuts (ignored while typing)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const e = eng.current;
      if (!e) return;
      const k = ev.key.toLowerCase();
      if (k === '/') {
        ev.preventDefault();
        inputRef.current?.focus();
      } else if (k === 'n') e.northUp();
      else if (k === 't') e.toggleTilt();
      else if (k === '+' || k === '=') e.zoom(0.5);
      else if (k === '-') e.zoom(-1);
      else if (k === 'h') e.home();
      else if (k === 'o') toggleOrbit();
      else if (k === 'm') toggleMeasure();
      else if (k === 'escape') {
        setPanel(null);
        if (measuring) toggleMeasure();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const listForDropdown = query.trim() ? suggestions : recent;
  const railItems: [Panel, string, string][] = [
    ['explore', 'explore', t.explore],
    ['tours', 'tours', t.tours],
    ['saved', 'saved', t.saved],
    ['layers', 'layers', t.layers],
    ['tools', 'tools', t.tools],
    ['help', 'help', t.help],
  ];

  /* ---------- render ---------- */
  return (
    <div ref={rootRef} className={styles.root} style={{ height }}>
      <div ref={mapRef} className={styles.map} />
      <div className="fx-overlay" aria-hidden="true" />

      {/* top: brand + search */}
      <header className={styles.top}>
        <a className={styles.brand} href="/dashboards" style={{ color: 'inherit', textDecoration: 'none' }} title="NUKE AEGIS 전체 메뉴" data-link-hub>
          <FxLogo size={28} />
          <b>{t.brand}</b>
        </a>
        <form className={styles.search} role="search" onSubmit={runSearch}>
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            value={query}
            maxLength={100}
            placeholder={t.searchPh}
            aria-label={t.searchPh}
            aria-autocomplete="list"
            aria-expanded={suggestOpen && listForDropdown.length > 0}
            onChange={(e) => {
              setQuery(e.target.value);
              setSuggestOpen(true);
              setFocusIdx(-1);
            }}
            onFocus={() => setSuggestOpen(true)}
            onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
            onKeyDown={onSearchKey}
          />
          {query && (
            <button type="button" className={styles.iconBtn} aria-label={t.clear} onClick={() => { setQuery(''); setResults(null); inputRef.current?.focus(); }}>
              <Icon name="close" size={16} />
            </button>
          )}
          <button type="submit" className={styles.searchBtn} disabled={searching || cooldown > 0 || query.trim().length < 2}>
            {searching ? '…' : cooldown > 0 ? `${cooldown}s` : t.search}
          </button>
          {suggestOpen && listForDropdown.length > 0 && (
            <ul className={styles.dropdown} role="listbox" aria-label={query.trim() ? t.quick : t.recent}>
              <li className={styles.ddHead}>{query.trim() ? t.quick : t.recent}</li>
              {listForDropdown.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === focusIdx}>
                  <button type="button" className={i === focusIdx ? styles.focus : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => { setQuery(nameOf(p)); selectPlace(p); }}>
                    <Icon name={query.trim() ? 'pin' : 'orbit'} size={16} />
                    <span className={styles.ddText}>
                      <span>{nameOf(p).split(',')[0]}</span>
                      <small>{altOf(p).split(',')[0]}{p.country ? ` · ${p.country}` : ''}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
        <div className={styles.lang} role="group" aria-label="Language">
          {(['ko', 'en'] as Lang[]).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? styles.on : ''} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <DisplaySettings />
      </header>

      {/* left rail (bottom bar on phones) */}
      <nav className={`${styles.rail} fx-hud`} aria-label="Menu">
        {railItems.map(([id, icon, label]) => (
          <button key={id} type="button" className={panel === id ? styles.on : ''} aria-pressed={panel === id} onClick={() => setPanel(panel === id ? null : id)} title={label}>
            <Icon name={icon} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* side panel / bottom sheet */}
      {panel && (
        <aside className={`${styles.panel} fx-hud`} aria-label={railItems.find((r) => r[0] === panel)?.[2]}>
          <div className={styles.panelHead}>
            <h2>{railItems.find((r) => r[0] === panel)?.[2]}</h2>
            <button type="button" className={styles.iconBtn} aria-label={t.close} onClick={() => setPanel(null)}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className={styles.panelBody}>
            {panel === 'explore' && (
              <>
                {results && (
                  <section className={styles.sec}>
                    <h3>{t.worldwide}</h3>
                    {searchMsg && <p className={styles.note}>{searchMsg}</p>}
                    <ul className={styles.list}>
                      {results.map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => selectPlace(p)}>
                            <Icon name="pin" size={16} />
                            <span className={styles.ddText}>
                              <span>{nameOf(p).split(',')[0]}</span>
                              <small>{p.source === 'google' ? p.nameEn : `${altOf(p).split(',')[0]}${p.country ? ` · ${p.country}` : ''}`}</small>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {place ? (
                  <PlaceCard
                    t={t}
                    place={place}
                    name={nameOf(place)}
                    alt={altOf(place)}
                    info={info}
                    loading={infoLoading}
                    saved={isSaved}
                    orbiting={orbiting}
                    onSave={toggleSave}
                    onOrbit={toggleOrbit}
                    onShare={copyLink}
                    onNearby={(n) => selectPlace({ id: `w-${n.title}`, nameKo: n.title, nameEn: n.title, lat: n.lat, lon: n.lon, kind: 'place', source: 'local', wiki: n.title }, { range: 600, pitch: -30 })}
                  />
                ) : (
                  !results && (
                    <section className={styles.sec}>
                      <p className={styles.note}>{t.searchPh}</p>
                      <button type="button" className={styles.btn} onClick={centerInfo} disabled={!ready}>
                        <Icon name="pin" size={16} /> {t.hereInfo}
                      </button>
                    </section>
                  )
                )}
              </>
            )}

            {panel === 'tours' && (
              <>
                {TOURS.map((tr) => (
                  <section key={tr.id} className={styles.sec}>
                    <div className={styles.rowBetween}>
                      <h3>{lang === 'ko' ? tr.ko : tr.en}</h3>
                      {tour?.tour.id === tr.id && tour.playing ? (
                        <button type="button" className={styles.btn} onClick={stopTour}>
                          <Icon name="pause" size={14} /> {t.stop}
                        </button>
                      ) : (
                        <button type="button" className={`${styles.btn} ${styles.primary}`} disabled={!ready} onClick={() => playTour(tr, 0)}>
                          <Icon name="play" size={14} /> {t.play}
                        </button>
                      )}
                    </div>
                    <ol className={styles.tourList}>
                      {tr.stops.map((s, i) => (
                        <li key={s.en} className={tour?.tour.id === tr.id && tour.idx === i ? styles.current : ''}>
                          <button type="button" disabled={!ready} onClick={() => { stopTour(); playTour(tr, i).then(() => {}); }}>
                            <span>{lang === 'ko' ? s.ko : s.en}</span>
                            <small>{lang === 'ko' ? s.country.ko : s.country.en}</small>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
                {place && tour && (
                  <PlaceCard t={t} place={place} name={nameOf(place)} alt={altOf(place)} info={info} loading={infoLoading} saved={isSaved} orbiting={orbiting} onSave={toggleSave} onOrbit={toggleOrbit} onShare={copyLink} onNearby={() => {}} compact />
                )}
              </>
            )}

            {panel === 'saved' && (
              <section className={styles.sec}>
                <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={saveView} disabled={!ready}>
                  <Icon name="saved" size={16} /> {t.saveView}
                </button>
                {saved.length === 0 ? (
                  <p className={styles.note}>{t.savedEmpty}</p>
                ) : (
                  <ul className={styles.list}>
                    {saved.map((s) => (
                      <li key={s.id} className={styles.savedRow}>
                        <button type="button" onClick={() => openSaved(s)}>
                          <Icon name="saved" size={16} filled />
                          <span className={styles.ddText}>
                            <span>{nameOf(s).split(',')[0]}</span>
                            <small>{ll(s.lat, s.lon)}</small>
                          </span>
                        </button>
                        <button type="button" className={styles.iconBtn} aria-label={t.remove} onClick={() => setSaved((cur) => { const next = cur.filter((x) => x.id !== s.id); LS.set('gee.saved', next); return next; })}>
                          <Icon name="close" size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {panel === 'layers' && (
              <>
                <section className={styles.sec}>
                  <h3>{t.basemap}</h3>
                  <div className={styles.cards}>
                    {(['satellite', 'hybrid', 'road'] as Basemap[]).map((b) => (
                      <button key={b} type="button" className={`${styles.styleCard} ${styles['bm_' + b]} ${basemap === b && !photoOn ? styles.on : ''}`} disabled={!ready} onClick={() => { setBasemap(b); eng.current?.setBasemap(b); }}>
                        <span>{t[b]}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section className={styles.sec}>
                  <label className={styles.switch}>
                    <input type="checkbox" checked={photoOn} disabled={!ready} onChange={async (e) => { const ok = await eng.current?.setPhoto(e.target.checked); setPhotoOn(!!ok && e.target.checked); searchCache.clear(); }} />
                    <span>{t.photo3d}</span>
                  </label>
                  <p className={styles.note}>{t.photo3dHint}</p>
                  <label className={styles.switch}>
                    <input type="checkbox" checked={buildingsOn} disabled={!ready || photoOn} onChange={(e) => setBuildingsOn(e.target.checked)} />
                    <span>{t.buildings}</span>
                  </label>
                </section>
                <section className={styles.sec}>
                  <h3>{t.quality}</h3>
                  <div className={styles.seg}>
                    {(['auto', 'high', 'saver'] as Quality[]).map((q) => (
                      <button key={q} type="button" className={quality === q ? styles.on : ''} disabled={!ready} onClick={() => { setQuality(q); eng.current?.setQuality(q); }}>
                        {q === 'auto' ? t.qAuto : q === 'high' ? t.qHigh : t.qSaver}
                      </button>
                    ))}
                  </div>
                  <p className={styles.note}>{t.qualityHint}</p>
                </section>
                <section className={styles.sec}>
                  <label className={styles.switch}>
                    <input type="checkbox" checked={sunOn} disabled={!ready} onChange={(e) => setSunOn(e.target.checked)} />
                    <span>{t.sun}</span>
                  </label>
                  {sunOn && (
                    <label className={styles.range}>
                      <span>{t.time} {String(sunHour).padStart(2, '0')}:00</span>
                      <input type="range" min={0} max={23} value={sunHour} onChange={(e) => setSunHour(Number(e.target.value))} />
                    </label>
                  )}
                </section>
              </>
            )}

            {panel === 'tools' && (
              <section className={styles.sec}>
                <button type="button" className={`${styles.btn} ${measuring ? styles.primary : ''}`} onClick={toggleMeasure} disabled={!ready}>
                  <Icon name="ruler" size={16} /> {t.measure}
                </button>
                {measuring && (
                  <div className={styles.measureBox}>
                    <p className={styles.note}>{t.measureHint}</p>
                    <div className={styles.big}>{t.distance}: {fmtDist(measure.m)}</div>
                    <button type="button" className={styles.btn} onClick={() => eng.current?.clearMeasure()}>{t.measureClear}</button>
                  </div>
                )}
                <button type="button" className={styles.btn} onClick={toggleOrbit} disabled={!ready}>
                  <Icon name="orbit" size={16} /> {orbiting ? t.stopOrbit : t.orbit}
                </button>
                <button type="button" className={styles.btn} onClick={centerInfo} disabled={!ready}>
                  <Icon name="pin" size={16} /> {t.hereInfo}
                </button>
                <button type="button" className={styles.btn} onClick={copyLink} disabled={!ready}>
                  <Icon name="link" size={16} /> {t.share}
                </button>
                <button type="button" className={styles.btn} onClick={shot} disabled={!ready}>
                  <Icon name="camera" size={16} /> {t.screenshot}
                </button>
                <button type="button" className={styles.btn} onClick={fullscreen}>
                  <Icon name="full" size={16} /> {t.fullscreen}
                </button>
              </section>
            )}

            {panel === 'help' && (
              <section className={styles.sec}>
                <dl className={styles.help}>
                  {t.helpItems.map(([h, d]) => (
                    <div key={h}>
                      <dt>{h}</dt>
                      <dd>{d}</dd>
                    </div>
                  ))}
                </dl>
                <p className={styles.note}>{t.attribution}</p>
              </section>
            )}
          </div>
        </aside>
      )}

      {/* map controls */}
      <div className={styles.controls}>
        <button type="button" onClick={myLocation} disabled={!ready} aria-label={t.myLoc} title={t.myLoc}><Icon name="locate" /></button>
        <button type="button" onClick={() => eng.current?.toggleTilt()} disabled={!ready} aria-label={t.tilt} title={`${t.tilt} (T)`}><Icon name="tilt" /></button>
        <button type="button" className={styles.compass} onClick={() => eng.current?.northUp()} disabled={!ready} aria-label={t.north} title={`${t.north} (N)`}>
          <span style={{ transform: `rotate(${-(view?.heading ?? 0)}deg)` }}>
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 2l3.5 10h-7z" fill="#ff5a5f" /><path d="M12 22l-3.5-10h7z" fill="#cfd8e3" /></svg>
          </span>
        </button>
        <div className={styles.zoom}>
          <button type="button" onClick={() => eng.current?.zoom(0.5)} disabled={!ready} aria-label={t.zoomIn} title={`${t.zoomIn} (+)`}><Icon name="plus" /></button>
          <button type="button" onClick={() => eng.current?.zoom(-1)} disabled={!ready} aria-label={t.zoomOut} title={`${t.zoomOut} (−)`}><Icon name="minus" /></button>
        </div>
        <button type="button" onClick={() => eng.current?.home()} disabled={!ready} aria-label={t.home} title={`${t.home} (H)`}><Icon name="home" /></button>
      </div>

      {/* status bar */}
      <footer className={styles.status}>
        {view && <span>{t.alt} {fmtAlt(view.height)}</span>}
        {cursor && (
          <span className={styles.hideSm}>
            {ll(cursor.lat, cursor.lon)}
            {cursor.elev !== null ? ` · ${t.elev} ${fmtNum(cursor.elev)} m` : ''}
          </span>
        )}
        {measuring && <span>{t.distance} {fmtDist(measure.m)}</span>}
      </footer>

      {warn && (
        <div className={styles.warn} role="alert">
          <span>{t[warn] as string}</span>
          <button type="button" className={styles.iconBtn} aria-label={t.close} onClick={() => setWarn(null)}><Icon name="close" size={14} /></button>
        </div>
      )}
      {toast && <div className={styles.toast} role="status">{toast}</div>}
      {!ready && <div className="fx-loading"><span className="fx-radar" />NUKE AEGIS</div>}
    </div>
  );
}

function PlaceCard({
  t,
  place,
  name,
  alt,
  info,
  loading,
  saved,
  orbiting,
  onSave,
  onOrbit,
  onShare,
  onNearby,
  compact,
}: {
  t: (typeof DICT)['ko'];
  place: Place;
  name: string;
  alt: string;
  info: PlaceInfo | null;
  loading: boolean;
  saved: boolean;
  orbiting: boolean;
  onSave: () => void;
  onOrbit: () => void;
  onShare: () => void;
  onNearby: (n: PlaceInfo['nearby'][number]) => void;
  compact?: boolean;
}) {
  const s = info?.summary;
  const title = name.split(',')[0];
  return (
    <article className={styles.card}>
      {s?.thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.hero} src={s.thumb} alt={s.title} loading="lazy" referrerPolicy="no-referrer" />
      )}
      <div className={styles.cardBody}>
        <h3 className={styles.cardTitle}>{title}</h3>
        {alt && alt.split(',')[0] !== title && <div className={styles.alt}>{alt.split(',')[0]}</div>}
        <div className={styles.meta}>
          {place.country ? `${place.country} · ` : ''}
          {Math.abs(place.lat).toFixed(4)}°{place.lat >= 0 ? 'N' : 'S'}, {Math.abs(place.lon).toFixed(4)}°{place.lon >= 0 ? 'E' : 'W'}
        </div>
        <div className={styles.cardActions}>
          <button type="button" className={styles.chip} onClick={onSave} aria-pressed={saved}>
            <Icon name="saved" size={15} filled={saved} /> {saved ? t.unsave : t.save}
          </button>
          <button type="button" className={styles.chip} onClick={onOrbit} aria-pressed={orbiting}>
            <Icon name="orbit" size={15} /> {orbiting ? t.stopOrbit : t.orbit}
          </button>
          <button type="button" className={styles.chip} onClick={onShare}>
            <Icon name="link" size={15} /> {t.share}
          </button>
        </div>
        {loading && <p className={styles.note}>{t.loadingInfo}</p>}
        {s && (
          <>
            {s.description && <p className={styles.desc}>{s.description}</p>}
            <p className={styles.extract}>{s.extract}</p>
            <a className={styles.wikiLink} href={s.url} target="_blank" rel="noopener noreferrer">
              {t.wiki} <Icon name="external" size={13} />
            </a>
          </>
        )}
        {!loading && info && !s && !info.nearby.length && <p className={styles.note}>{t.noInfo}</p>}
      </div>
      {!compact && info && info.nearby.length > 0 && (
        <div className={styles.nearby}>
          <h4>{t.nearby}</h4>
          <ul>
            {info.nearby.map((n) => (
              <li key={n.title}>
                <button type="button" onClick={() => onNearby(n)}>
                  {n.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={n.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className={styles.noThumb}><Icon name="pin" size={18} /></span>
                  )}
                  <span className={styles.nbText}>
                    <b>{n.title}</b>
                    <small>{n.dist !== undefined ? fmtDist(n.dist) : ''}{n.description ? ` · ${n.description}` : ''}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
