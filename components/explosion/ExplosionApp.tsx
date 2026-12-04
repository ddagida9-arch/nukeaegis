'use client';
// NUKE AEGIS 폭발 시각화 — airburst / surface burst 3D visualization for civil-defence education.
import DisplaySettings from '@/components/safety/DisplaySettings';
import { cesiumToken, googleKey, IS_STATIC } from '@/lib/site/config';
import { siteFetch } from '@/lib/site/api';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SoundBank, DEFAULT_SOUND, loadSoundSettings, saveSoundSettings, type ExplosionSoundId, type SoundSettings as Snd } from '@/lib/sound/bank';
import styles from './explosion.module.css';
import { EarthEngine } from '@/components/earth/engine';
import { suggestLocal, type Place } from '@/components/earth/places';
import { DEFAULT_LOCATION, EFFECT_PRESET, HEIGHT, initialState, playback, relocate, setExplosionType, type ExplosionState, type PlayAction, type PlayStatus } from '@/lib/explosion/logic';
import ExplosionControlPanel from './ExplosionControlPanel';
import Bomb3DModel from './Bomb3DModel';
import ExplosionVisualization from './ExplosionVisualization';
import ExplosionCameraController from './ExplosionCameraController';
import { dict, type Dict } from './i18n';
import Icon from '@/components/earth/Icon';
import FxLogo from '@/components/ui/FxLogo';
import type { CesiumCtx, ExplosionType, Lang, ModelView } from './types';
import { trackSim } from '@/lib/site/siteApi';
import dynamic from 'next/dynamic';

// v5.9.0: read-only weapon information side panel (핵무기 백과사전 data) — does not touch the simulation state
const WeaponInfoPanel = dynamic(() => import('@/components/encyclopedia/WeaponInfoPanel'), { ssr: false });


export default function ExplosionApp() {
  const mapRef = useRef<HTMLDivElement>(null);
  const eng = useRef<EarthEngine | null>(null);
  const [ctx, setCtx] = useState<CesiumCtx | null>(null);
  const [warn, setWarn] = useState('');
  const [lang, setLang] = useState<Lang>('ko');
  const [infoOpen, setInfoOpen] = useState(false);
  const t = dict(lang);

  // ---- all inputs live in React state and are mirrored into the Cesium scene ----
  const [state, setState] = useState<ExplosionState>(initialState);
  const lastAirHeight = useRef<number>(HEIGHT.def);
  const [placeName, setPlaceName] = useState<{ ko: string; en: string }>(DEFAULT_LOCATION.name);
  const [terrain, setTerrain] = useState<number | null>(null);
  const [view, setView] = useState<ModelView>({ heading: 0, autoRotate: false, track: false });
  const [focusToken, setFocusToken] = useState(0);
  const [locationKey, setLocationKey] = useState('');
  const [pb, setPb] = useState<{ status: PlayStatus; runId: number }>({ status: 'ready', runId: 0 });
  const { status, runId } = pb;
  const [animT, setAnimT] = useState(0);
  const act = useCallback((a: PlayAction) => {
    setPb((cur) => {
      const n = playback(cur, a);
      if (n.fresh || a === 'reset' || a === 'relocate') setAnimT(0);
      setState((s) => ({ ...s, isPlaying: n.status === 'running' }));
      return { status: n.status, runId: n.runId };
    });
  }, []);

  // ---- search ----
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState('');
  const [latText, setLatText] = useState(String(DEFAULT_LOCATION.latitude));
  const [lonText, setLonText] = useState(String(DEFAULT_LOCATION.longitude));

  /* engine */
  useEffect(() => {
    let disposed = false;
    let e: EarthEngine | null = null;
    EarthEngine.create(mapRef.current!, {
      token: cesiumToken(),
      googleKey: googleKey(),
      basemap: 'hybrid',
      quality: 'auto',
      view: { lat: 28, lon: 127.5, height: 18_000_000, heading: 0, pitch: -90 },
      onWarn: (w) => w === 'noToken' && setWarn('noToken'),
    })
      .then((engine) => {
        e = engine;
        if (disposed) return engine.destroy();
        eng.current = engine;
        setCtx({ C: engine.C, viewer: engine.v });
        setLocationKey(`${DEFAULT_LOCATION.latitude},${DEFAULT_LOCATION.longitude}`);
      })
      .catch(() => setWarn('noToken'));
    return () => {
      disposed = true;
      e?.destroy();
      eng.current = null;
    };
  }, []);

  /* terrain height under the chosen point (needed for AGL lines and absolute positions) */
  useEffect(() => {
    const e = eng.current;
    if (!e || !ctx) return;
    let cancelled = false;
    if (!e.ionOk) {
      setTerrain(null);
      return;
    }
    const { C, viewer } = ctx;
    Promise.race([
      C.sampleTerrainMostDetailed(viewer.terrainProvider, [C.Cartographic.fromDegrees(state.longitude, state.latitude)]),
      new Promise<null>((r) => setTimeout(() => r(null), 4000)),
    ])
      .then((s) => {
        const h = s?.[0]?.height;
        if (!cancelled) setTerrain(h !== undefined && Number.isFinite(h) ? h : 0);
      })
      .catch(() => !cancelled && setTerrain(0));
    return () => {
      cancelled = true;
    };
  }, [ctx, state.latitude, state.longitude]);

  /* map click → location (inputs are kept) */
  const moveTo = useCallback((lat: number, lon: number, name?: { ko: string; en: string }) => {
    const next = relocate(initialState(), lat, lon);
    const la = next.latitude, lo = next.longitude;
    setState((s) => relocate(s, lat, lon));
    setLatText(la.toFixed(5));
    setLonText(lo.toFixed(5));
    setPlaceName(name ?? { ko: `${la.toFixed(4)}, ${lo.toFixed(4)}`, en: `${la.toFixed(4)}, ${lo.toFixed(4)}` });
    act('relocate');
    if (alertTimer.current) clearTimeout(alertTimer.current);
    alertTimer.current = null;
    alertHandle.current?.stop(0.3);
    alertHandle.current = null;
    setAlertUntil(0);
    bank.current?.stopAll(0.3);
    bank.current?.resume();
    setLocationKey(`${la},${lo},${Date.now()}`);
  }, [act]);
  useEffect(() => {
    eng.current?.setEvents({ onClick: ({ lat, lon }) => moveTo(lat, lon) });
  }, [ctx, moveTo]);

  /* auto-rotation needs continuous frames */
  useEffect(() => {
    if (!ctx) return;
    ctx.viewer.scene.requestRenderMode = !view.autoRotate && runId === 0;
    ctx.viewer.scene.requestRender();
  }, [ctx, view.autoRotate, runId]);

  /* input handlers */
  const onType = (type: ExplosionType) => setState((s) => setExplosionType(s, type, lastAirHeight.current));
  const onHeight = (m: number) => {
    if (m > 0) lastAirHeight.current = m;
    setState((s) => (s.explosionType === 'surface' ? s : { ...s, airburstHeight: m }));
  };
  const onMass = (kg: number) => setState((s) => ({ ...s, bombMass: kg }));
  const onToggle = (k: 'showBombModel' | 'showHeightLine', v: boolean) => setState((s) => ({ ...s, [k]: v }));

  /* playback */
  /* sound: nuclear-danger siren first, then the explosion (starts only after the user turns it on) */
  const bank = useRef<SoundBank | null>(null);
  const [snd, setSnd] = useState<Snd>(DEFAULT_SOUND);
  const sndRef = useRef(snd);
  sndRef.current = snd;
  const [alertUntil, setAlertUntil] = useState(0);
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertHandle = useRef<{ stop: (f?: number) => void } | null>(null);
  useEffect(() => setSnd(loadSoundSettings()), []);
  const getBank = () => {
    if (!bank.current) bank.current = new SoundBank();
    const c = bank.current.unlock(); // inside a click → allowed by autoplay rules
    if (c) bank.current.setVolume(sndRef.current.volume);
    return c ? bank.current : null;
  };
  const cancelAlert = () => {
    if (alertTimer.current) clearTimeout(alertTimer.current);
    alertTimer.current = null;
    alertHandle.current?.stop(0.3);
    alertHandle.current = null;
    setAlertUntil(0);
  };
  const onSnd = (p: Partial<Snd>) => {
    const next = { ...sndRef.current, ...p };
    setSnd(next);
    saveSoundSettings(next);
    if (p.enabled) getBank()?.preload(['siren', next.explosion]);
    if (p.enabled === false) { cancelAlert(); bank.current?.stopAll(0.3); }
    if (p.volume != null) bank.current?.setVolume(next.volume);
    if (p.explosion && next.enabled) bank.current?.preload([p.explosion]);
  };
  const testing = useRef<string | null>(null);
  const onSndTest = async (k: 'siren' | ExplosionSoundId) => {
    const b = getBank();
    if (!b) return;
    b.stopAll(0.2);
    if (testing.current === k) {
      testing.current = null; // same button again = stop
      return;
    }
    testing.current = k;
    const h = await b.play(k); // whole file
    h?.ended.then(() => {
      if (testing.current === k) testing.current = null;
    });
  };
  const startVisual = () => {
    trackSim('sim_explosion');   // anonymous run counter (server edition)
    act('play');
    const s0 = sndRef.current;
    if (s0.enabled) getBank()?.play(s0.explosion);
  };
  const play = async () => {
    if (alertUntil) return;
    const s0 = sndRef.current;
    if (status === 'paused') { // resume: continue the explosion sound where it was
      bank.current?.resume();
      return act('play');
    }
    bank.current?.stopAll(0.2);
    bank.current?.resume();
    if (s0.enabled && s0.alert && getBank()) {
      const whole = s0.alertSec <= 0;
      const sec = whole ? ((await bank.current!.duration('siren')) ?? 20) : s0.alertSec;
      setAlertUntil(Date.now() + sec * 1000);
      alertHandle.current = await bank.current!.play('siren', whole ? {} : { maxSec: sec, fadeOutSec: Math.min(2, sec / 3) });
      alertTimer.current = setTimeout(() => {
        alertTimer.current = null;
        alertHandle.current = null;
        setAlertUntil(0);
        startVisual();
      }, sec * 1000);
      return;
    }
    startVisual();
  };
  const pause = () => {
    if (alertUntil) return cancelAlert();
    bank.current?.pause();
    act('pause');
  };
  const reset = () => {
    cancelAlert();
    bank.current?.stopAll(0.2);
    bank.current?.resume();
    act('reset');
  };
  useEffect(() => () => { if (alertTimer.current) clearTimeout(alertTimer.current); }, []);

  /* search */
  const runSearch = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const q = query.trim();
    if (q.length < 1) return;
    const local = suggestLocal(q, 6);
    if (q.length < 2) return setResults(local);
    setSearching(true);
    setSearchMsg('');
    try {
      const r = await siteFetch(`/api/earth-search?q=${encodeURIComponent(q)}&lang=${lang}`);
      const j = (await r.json().catch(() => ({}))) as { results?: Place[]; message?: string };
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      const list = [...local, ...(j.results ?? [])].slice(0, 10);
      setResults(list);
      setSearchMsg(list.length ? '' : t.none);
    } catch (e) {
      setResults(local);
      setSearchMsg(local.length ? '' : e instanceof Error ? e.message : t.none);
    } finally {
      setSearching(false);
    }
  };
  const applyLatLon = () => {
    const la = Number(latText), lo = Number(lonText);
    if (Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) moveTo(la, lo);
  };

  const locationPanel = (
    <div className={styles.loc}>
      <form className={styles.search} onSubmit={runSearch} role="search">
        <input
          id="locSearch"
          value={query}
          placeholder={t.searchPh}
          aria-label={t.searchPh}
          maxLength={100}
          onChange={(e) => {
            setQuery(e.target.value);
            setResults(suggestLocal(e.target.value, 6));
            setSearchMsg('');
          }}
        />
        <button type="submit" className={styles.primaryBtn} disabled={searching}>{searching ? '…' : t.search}</button>
      </form>
      {results.length > 0 && (
        <ul className={styles.results}>
          {results.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { setResults([]); setQuery(lang === 'ko' ? p.nameKo : p.nameEn); moveTo(p.lat, p.lon, { ko: p.nameKo.split(',')[0], en: p.nameEn.split(',')[0] }); }}>
                <span>{(lang === 'ko' ? p.nameKo : p.nameEn).split(',')[0]}</span>
                <small>{(lang === 'ko' ? p.nameEn : p.nameKo).split(',')[0]}{p.country ? ` · ${p.country}` : ''}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {searchMsg && <p className={styles.help}>{searchMsg}</p>}
      <div className={styles.place}>
        <b>{placeName[lang]}</b>
        <dl className={styles.kv}>
          <dt>{t.lat}</dt><dd>{state.latitude.toFixed(5)}°</dd>
          <dt>{t.lon}</dt><dd>{state.longitude.toFixed(5)}°</dd>
          <dt>{t.terrain}</dt><dd>{terrain === null ? t.terrainNa : `${Math.round(terrain).toLocaleString(lang)} m`}</dd>
        </dl>
      </div>
      <div className={styles.latlon}>
        <label htmlFor="latIn">{t.lat}<input id="latIn" inputMode="decimal" value={latText} onChange={(e) => setLatText(e.target.value)} /></label>
        <label htmlFor="lonIn">{t.lon}<input id="lonIn" inputMode="decimal" value={lonText} onChange={(e) => setLonText(e.target.value)} /></label>
        <button type="button" className={styles.btn} onClick={applyLatLon}>{t.apply}</button>
      </div>
      <p className={styles.help}>{t.clickHint}</p>
    </div>
  );

  const ground = terrain ?? 0;
  const dur = EFFECT_PRESET[state.explosionType].durationS;

  return (
    <div className={styles.root}>
      {infoOpen && <WeaponInfoPanel onClose={() => setInfoOpen(false)} />}
      <div ref={mapRef} className={styles.map} />
      <div className="fx-overlay" aria-hidden="true" />

      <header className={styles.top}>
        <div className={styles.brand}>
          <FxLogo />
          <div><b>{t.title}</b><small>{t.subtitle}</small></div>
        </div>
        <nav className={styles.nav}>
          <a href="/"><Icon name="blast" size={15} /> {t.navSim}</a>
          <a href="/earth"><Icon name="explore" size={15} /> {t.navEarth}</a>
          {!IS_STATIC && <a href="/monitor"><Icon name="shield" size={15} /> {lang === 'ko' ? '통합 상황실' : 'Situation room'}</a>}
          <a href="/guide"><Icon name="locate" size={15} /> {lang === 'ko' ? '안전 지도' : 'Safety map'}</a>
          <a href="/now"><Icon name="pin" size={15} /> {lang === 'ko' ? '지금 할 일' : 'What to do now'}</a>
          <DisplaySettings />
          <a href="/explosion" aria-current="page"><Icon name="rocket" size={15} /> {t.navViz}</a>
          <a href="/visualization/" data-nav-vis><Icon name="blast" size={15} /> {lang === 'ko' ? '핵폭발 위력 시각화' : 'Explosion visualization'}</a>
        </nav>
        <button type="button" className={styles.btn} onClick={() => setInfoOpen(true)} data-weapon-info><Icon name="shield" size={15} /> {lang === 'ko' ? '핵무기 정보 보기' : 'Weapon info'}</button>
        <button type="button" className={`${styles.btn} ${snd.enabled ? styles.on : ''}`} aria-pressed={snd.enabled} onClick={() => onSnd({ enabled: !snd.enabled })}><Icon name={snd.enabled ? 'sound' : 'mute'} size={15} /> {t.sound}: {snd.enabled ? t.soundOn : t.soundOff}</button>
        <div className={styles.lang} role="group" aria-label="Language">
          {(['ko', 'en'] as Lang[]).map((l) => <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? styles.on : ''} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
        </div>
      </header>

      <aside className={`${styles.left} fx-hud`} aria-label={t.location}>
        <div className={styles.panelTitle}>{t.location}</div>
        {locationPanel}
      </aside>

      <ExplosionControlPanel
        state={state}
        t={t}
        lang={lang}
        view={view}
        terrainHeight={terrain}
        locationSlot={locationPanel}
        onType={onType}
        onHeight={onHeight}
        onMass={onMass}
        onToggle={onToggle}
        onView={(v) => setView((cur) => ({ ...cur, ...v }))}
        snd={snd}
        onSnd={onSnd}
        onSndTest={onSndTest}
      />

      <footer className={`${styles.bottom} fx-hud`}>
        <div className={styles.ctrls}>
          {state.isPlaying ? (
            <button type="button" className={styles.primaryBtn} onClick={pause} disabled={!ctx}><Icon name="pause" size={15} /> {t.pause}</button>
          ) : (
            <button type="button" className={styles.primaryBtn} onClick={play} disabled={!ctx || alertUntil > 0}><Icon name={alertUntil ? 'warn' : 'play'} size={15} /> {alertUntil ? t.alerting : t.play}</button>
          )}
          <button type="button" className={styles.btn} onClick={reset} disabled={!ctx}><Icon name="reset" size={15} /> {t.reset}</button>
          <button type="button" className={styles.btn} onClick={() => setFocusToken((n) => n + 1)} disabled={!ctx}><Icon name="focus" size={15} /> {t.focus}</button>
        </div>
        <div className={styles.progress}>
          <div className={styles.progressBar}><i style={{ width: `${Math.min(100, (animT / dur) * 100)}%` }} /></div>
          <span className={styles.statusText}>{t[status === 'running' ? 'running' : status === 'paused' ? 'paused' : status === 'done' ? 'done' : 'ready']} · {animT.toFixed(1)} / {dur} s</span>
        </div>
        <p className={styles.concept}>{t.concept}</p>
      </footer>

      {/* scene components (render nothing in the DOM) */}
      <Bomb3DModel ctx={ctx} state={state} terrainHeight={ground} view={view} hiddenByEffect={runId > 0 && animT > 0.4} t={t} lang={lang} />
      <ExplosionVisualization
        ctx={ctx}
        state={state}
        terrainHeight={ground}
        runId={runId}
        isPlaying={state.isPlaying}
        onTime={setAnimT}
        onFinished={() => act('finish')}
      />
      <ExplosionCameraController ctx={ctx} state={state} terrainHeight={ground} focusToken={focusToken} locationKey={locationKey} track={view.track} />

      {alertUntil > 0 && <AlertBanner until={alertUntil} t={t} onCancel={cancelAlert} />}
      {warn && <div className={styles.warn} role="alert"><span>{t.noToken}</span><button type="button" onClick={() => setWarn('')} aria-label="close">×</button></div>}
      {!ctx && <div className="fx-loading"><span className="fx-radar" />{t.title}</div>}
    </div>
  );
}

/** Alert strip with a countdown while the siren plays. */
function AlertBanner({ until, t, onCancel }: { until: number; t: Dict; onCancel: () => void }) {
  const [left, setLeft] = useState(Math.ceil((until - Date.now()) / 1000));
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 200);
    return () => clearInterval(id);
  }, [until]);
  return (
    <div className={styles.alertBanner} role="alert" aria-live="assertive">
      <Icon name="warn" size={22} />
      <div>
        <b>{t.alertNow}</b>
        <span>{t.alertSub.replace('{s}', String(left))}</span>
      </div>
      <button type="button" className={styles.btn} onClick={onCancel}>{t.alertCancel}</button>
    </div>
  );
}
