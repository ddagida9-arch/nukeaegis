'use client';

import DisplaySettings from '@/components/safety/DisplaySettings';
import { cesiumToken, googleKey, IS_STATIC, popBase } from '@/lib/site/config';
import { PopGrid, type PopMeta } from '@/lib/pop/grid';
import { countryAt, type CountryPop } from '@/lib/pop/country';
import { siteFetch } from '@/lib/site/api';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './SimApp.module.css';
import { EarthEngine, type Quality } from '@/components/earth/engine';
import { I18N, LANGS, RTL } from '@/lib/sim/i18n';
import { SimAudio } from '@/lib/sim/audio';
import { ALERT_LENGTHS, DEFAULT_SOUND, EXPLOSION_LABELS, loadSoundSettings, saveSoundSettings, type ExplosionSoundId, type SoundSettings } from '@/lib/sound/bank';
import Icon from '@/components/earth/Icon';
import FxLogo from '@/components/ui/FxLogo';
import { trackSim } from '@/lib/site/siteApi';
import {
  CITIES, DISTRICTS, EFFECT_COLORS, EFFECT_KEYS, PLUME_COLORS, SEASON, STAY, STYPES, T_PROMPT, YIELDS,
  SimModel, compass, inKoreaApprox, lvDose, sToT, tToS, type PopMode, type Resources, type Scenario, type ShelterType,
} from '@/lib/sim/model';

type Place = { ko: string; en: string; lat: number; lng: number };
type Tab = 'tScen' | 'tDmg' | 'tFall' | 'tShel' | 't72' | 'tAI';
const TABS: Tab[] = ['tScen', 'tDmg', 'tFall', 'tShel', 't72', 'tAI'];
const SEARCH: Place[] = [...CITIES.map((c) => ({ ko: c.ko, en: c.en, lat: c.lat, lng: c.lng })), ...DISTRICTS];
const DEFAULT: Omit<Scenario, 'lat' | 'lng'> = { Y: 250, air: false, windFrom: 270, wind: 30 };
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function SimApp() {
  const mapRef = useRef<HTMLDivElement>(null);
  const eng = useRef<EarthEngine | null>(null);
  const model = useRef<SimModel | null>(null);
  const layer = useRef<import('./simLayer').SimLayer | null>(null);
  const audio = useRef(new SimAudio());
  const geo = useRef<ConstructorParameters<typeof SimModel>[1]>(null);

  const [lang, setLang] = useState('ko');
  const [ready, setReady] = useState(false);
  const [warn, setWarn] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [sc, setSc] = useState<Omit<Scenario, 'lat' | 'lng'>>(DEFAULT);
  const [rev, setRev] = useState(0); // bump when the model changes
  const popGrid = useRef<PopGrid | null>(null);
  const [popMeta, setPopMeta] = useState<PopMeta | null>(null);
  const [country, setCountry] = useState<CountryPop | null>(null);
  const [popBusy, setPopBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('tScen');
  const [sound, setSound] = useState(false);
  const [snd, setSnd] = useState<SoundSettings>(DEFAULT_SOUND);
  const sndRef = useRef(snd);
  sndRef.current = snd;
  const [alertUntil, setAlertUntil] = useState(0);
  const [quality, setQuality] = useState<Quality>('auto');
  const [photo, setPhoto] = useState(false);
  const [query, setQuery] = useState('');
  const [suggest, setSuggest] = useState<Place[]>([]);
  const [det, setDet] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(3);
  const [tSec, setTSec] = useState(0);
  const [selSh, setSelSh] = useState(-1);
  const [flash, setFlash] = useState(false);
  const timeRef = useRef({ t: 0, s: 0, det: false, playing: false, speed: 3 });

  /* ---------- i18n ---------- */
  const t = useCallback(
    (k: string, v?: Record<string, string | number>) => {
      let s = I18N[lang]?.[k] ?? I18N.en[k] ?? k;
      if (v) for (const p in v) s = s.split(`{${p}}`).join(String(v[p]));
      return s;
    },
    [lang],
  );
  const nf = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const fN = (n: number) => (isFinite(n) ? nf.format(Math.round(n)) : '∞');
  const fK = (n: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 }).format(n);
  const fKm = (r: number) => `${fK(r)} ${t('km')}`;
  const fDur = (h: number) => (!isFinite(h) ? `72+ ${t('hr')}` : h < 1 / 60 ? `${fN(h * 3600)} ${t('sec')}` : h < 1 ? `${fN(h * 60)} ${t('min')}` : `${fK(h)} ${t('hr')}`);
  const fDose = (rem: number) => (rem * 10 >= 1000 ? `${fK(rem / 100)} Sv` : `${fK(rem * 10)} mSv`);
  const pName = (p: Place) => (lang === 'ko' ? p.ko : p.en);
  const shName = useCallback((ty: ShelterType, i: number) => `${t(ty)} #${i}`, [t]);

  /* ---------- engine ---------- */
  useEffect(() => {
    let disposed = false;
    let e: EarthEngine | null = null;
    try {
      const l = localStorage.getItem('kns-lang');
      if (l && I18N[l]) setLang(l);
    } catch { /* ignore */ }
    (async () => {
      const g = (await import('@/lib/sim/geo-data.json')).default as unknown as ConstructorParameters<typeof SimModel>[1];
      geo.current = g;
      e = await EarthEngine.create(mapRef.current!, {
        token: cesiumToken(),
        googleKey: googleKey(),
        basemap: 'hybrid',
        quality: 'auto',
        view: { lat: 30, lon: 128.5, height: 19_000_000, heading: 0, pitch: -90 },
        onWarn: (w) => setWarn(w),
      });
      if (disposed) return e.destroy();
      eng.current = e;
      setReady(true);
    })().catch(() => setWarn('ionError'));
    return () => {
      disposed = true;
      layer.current?.destroy();
      e?.destroy();
      eng.current = null;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('kns-lang', lang); } catch { /* ignore */ }
    model.current?.renameShelters(shName);
    setRev((r) => r + 1);
  }, [lang, shName]);

  // map clicks: shelter → 72-hour tab, otherwise move the observer
  useEffect(() => {
    const e = eng.current;
    if (!e) return;
    e.setEvents({
      onClick: ({ lat, lon, id }) => {
        const m = model.current;
        if (!m) return;
        const sh = (id as { shelter?: number } | undefined)?.shelter;
        if (typeof sh === 'number') {
          setSelSh(sh);
          if (layer.current) { layer.current.sel = sh; layer.current.colorShelters(); }
          setTab('t72');
          return;
        }
        const p = m.toXZ(lat, lon);
        if (Math.abs(p.x) > m.H || Math.abs(p.z) > m.H) return;
        m.setObserver(p.x, p.z);
        e.v.scene.requestRender();
        setRev((r) => r + 1);
      },
    });
  }, [ready]);

  /* ---------- scenario ---------- */
  const applyScenario = useCallback(
    async (p: Place, next: Omit<Scenario, 'lat' | 'lng'>, opts: { fly?: boolean; keepObserver?: boolean } = {}) => {
      const e = eng.current;
      if (!e) return;
      const full: Scenario = { ...next, lat: p.lat, lng: p.lng };
      // population source: installed grid (real counts) > built-in Korean city approximation > none (no numbers)
      const g = (popGrid.current ??= new PopGrid(popBase()));
      setPopBusy(true);
      const meta = await g.init();
      setPopMeta(meta);
      let mode: PopMode = 'none';
      if (meta && g.covers(p.lat, p.lng)) {
        mode = 'grid';
        // one batch for the whole analysis square (fallout reaches up to 300 km); only tiles with people exist
        await g.ensure(p.lat, p.lng, 300).catch(() => { mode = inKoreaApprox(p.lat, p.lng) ? 'approx' : 'none'; });
      } else if (inKoreaApprox(p.lat, p.lng)) mode = 'approx';
      const src = mode === 'grid' ? g : null;
      if (!model.current) model.current = new SimModel(full, geo.current, { src, mode });
      else {
        const prevObs = model.current.obs;
        model.current.setPopulation(src, mode);
        model.current.setScenario(full);
        if (opts.keepObserver) model.current.setObserver(prevObs.x, prevObs.z);
      }
      setPopBusy(false);
      countryAt(p.lat, p.lng).then(setCountry, () => setCountry(null));
      model.current.renameShelters(shName);
      const { SimLayer } = await import('./simLayer');
      if (!layer.current) layer.current = new SimLayer(e, model.current, (k) => t(k));
      await layer.current.build();
      layer.current.update(timeRef.current.t, timeRef.current.det, true);
      setRev((r) => r + 1);
      if (opts.fly) {
        const R = Math.max(model.current.E.p1, 3);
        await e.flyTo({ lat: p.lat, lon: p.lng, kind: 'place' }, { range: R * 2600, pitch: -42, heading: 20 });
      }
    },
    [shName, t],
  );

  const pick = (p: Place) => {
    setPlace(p);
    setQuery('');
    setSuggest([]);
    resetTime();
    setSelSh(-1);
    audio.current.stopDrone();
    if (model.current) model.current.obs = { x: 3.5, z: -0.8 };
    applyScenario(p, sc, { fly: true });
  };
  const updateSc = (patch: Partial<typeof sc>) => {
    const next = { ...sc, ...patch };
    setSc(next);
    if (place) applyScenario(place, next, { keepObserver: true });
  };
  // debounce slider-driven scenario rebuilds
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const updateScSoon = (patch: Partial<typeof sc>) => {
    const next = { ...sc, ...patch };
    setSc(next);
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => place && applyScenario(place, next, { keepObserver: true }), 220);
  };

  /* ---------- time / playback ---------- */
  function resetTime() {
    timeRef.current = { ...timeRef.current, t: 0, s: 0, det: false, playing: false };
    setDet(false);
    setPlaying(false);
    setTSec(0);
    audio.current.geiger(0);
    audio.current.cancelSequence();
    setAlertUntil(0);
    layer.current?.update(0, false, true);
  }
  const detonate = async () => {
    if (!model.current) return;
    trackSim('sim_nuclear');   // anonymous run counter (server edition)
    resetTime();
    const cfg = sndRef.current;
    const go = () => {
      timeRef.current = { ...timeRef.current, t: 0, s: 0, det: true, playing: true };
      setDet(true);
      setPlaying(true);
      setFlash(true);
      setTimeout(() => setFlash(false), 60);
      if (!sound) audio.current.flash(); // with sound on, the recorded explosion is heard alone (no synth noise on top)
      // explosion sound right with the flash (default); 'distance' mode plays it at blast arrival instead
      if (sound && cfg.timing === 'immediate') audio.current.explosion(cfg.explosion, null, model.current?.A.O.psi ?? 5);
      setTab('tDmg');
    };
    // 1) nuclear danger siren  2) then the explosion
    if (sound && cfg.alert) {
      setAlertUntil(Date.now() + (await audio.current.sirenSeconds(cfg.alertSec)) * 1000);
      const done = await audio.current.alert(cfg.alertSec);
      setAlertUntil(0);
      if (!done) return; // cancelled (reset, new place, sound off)
    }
    go();
  };
  const cancelAlert = () => {
    audio.current.cancelSequence();
    setAlertUntil(0);
  };
  const updateSnd = (patch: Partial<SoundSettings>) => {
    const next = { ...snd, ...patch };
    setSnd(next);
    saveSoundSettings(next);
    if (patch.volume != null) audio.current.setVolume(next.volume);
  };
  useEffect(() => {
    const s = loadSoundSettings();
    setSnd(s);
    audio.current.setVolume(s.volume);
  }, []);
  const geigerCps = useCallback(() => {
    const m = model.current;
    if (!m) return 0;
    const h = timeRef.current.t / 3600, O = m.A.O;
    if (m.sc.air || h < O.fa) return 0;
    const rate = (O.R1 * Math.pow(h, -1.2) * 10) / STAY[m.stay].pf;
    return Math.min(40, 3 * Math.log10(1 + rate * 100));
  }, []);

  useEffect(() => {
    let raf = 0, last = performance.now(), lastUi = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const T = timeRef.current, m = model.current;
      if (T.playing && T.det && m) {
        const prev = T.t;
        if (T.t < T_PROMPT) { T.t = Math.min(T_PROMPT + 0.01, T.t + dt * T.speed); T.s = tToS(T.t); }
        else { T.s = Math.min(1000, T.s + (dt * 15 * T.speed) / 3); T.t = sToT(T.s); }
        const O = m.A.O;
        if (prev < O.ta && T.t >= O.ta && sndRef.current.timing === 'distance') audio.current.explosion(sndRef.current.explosion, O.r, O.psi);
        if (prev < 3600 * O.fa && T.t >= 3600 * O.fa) audio.current.geiger(geigerCps());
        if (T.s >= 1000) { T.playing = false; setPlaying(false); audio.current.geiger(0); }
        layer.current?.update(T.t, T.det);
        if (now - lastUi > 90) { lastUi = now; setTSec(T.t); }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [geigerCps]);

  const togglePlay = () => {
    if (!timeRef.current.det) return detonate();
    const T = timeRef.current;
    if (T.s >= 1000) { T.s = 0; T.t = 0; }
    T.playing = !T.playing;
    setPlaying(T.playing);
    audio.current.geiger(T.playing ? geigerCps() : 0);
  };
  const scrub = (s: number) => {
    const T = timeRef.current;
    T.det = true;
    T.s = s;
    T.t = sToT(s);
    setDet(true);
    setTSec(T.t);
    layer.current?.update(T.t, true);
  };

  /* ---------- search ---------- */
  const localMatches = (q: string) => {
    const v = q.trim().toLowerCase();
    if (!v) return [];
    const m = v.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if (m) return [{ ko: `${(+m[1]).toFixed(4)}, ${(+m[2]).toFixed(4)}`, en: `${(+m[1]).toFixed(4)}, ${(+m[2]).toFixed(4)}`, lat: +m[1], lng: +m[2] }];
    return SEARCH.filter((p) => p.ko.toLowerCase().includes(v) || p.en.toLowerCase().includes(v)).slice(0, 8);
  };
  const onQuery = (v: string) => {
    setQuery(v);
    setSuggest(localMatches(v));
  };
  const submitSearch = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const local = localMatches(query);
    if (local.length) return pick(local[0]);
    if (query.trim().length < 2) return;
    try {
      const r = await siteFetch(`/api/earth-search?q=${encodeURIComponent(query.trim())}&lang=${lang === 'ko' ? 'ko' : 'en'}`);
      const j = (await r.json()) as { results?: { nameKo: string; nameEn: string; lat: number; lon: number }[]; message?: string };
      if (!r.ok) throw new Error(j.message || 'search');
      const list = (j.results ?? []).map((x) => ({ ko: x.nameKo.split(',')[0], en: x.nameEn.split(',')[0], lat: x.lat, lng: x.lon }));
      if (list.length === 1) pick(list[0]);
      else setSuggest(list);
    } catch (e) {
      setWarn(e instanceof Error ? e.message : 'search');
    }
  };
  const setGzHere = () => {
    const c = eng.current?.centerLatLon();
    if (c) pick({ ko: `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}`, en: `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}`, lat: c.lat, lng: c.lon });
  };

  /* ---------- sound ---------- */
  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    audio.current.enable(on);
    if (on) audio.current.setVolume(snd.volume);
    if (!on) setAlertUntil(0);
  };

  /* ---------- derived ---------- */
  const m = model.current;
  const A = m?.A;
  /** population-derived number, or a dash when no population data covers this place */
  const fP = (n: number) => (m?.popMode === 'none' ? '—' : fN(n));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rings = useMemo(() => (m && A ? m.ringPop() : null), [m, A, rev]);
  void rev;
  const dir = RTL[lang] ? 'rtl' : 'ltr';
  const lvChip = (l: number) => <span className={`${styles.pill} ${styles['l' + l]}`}>{t('lv' + l)}</span>;

  /* ---------- panels ---------- */
  function Scenario() {
    return (
      <>
        <div className={styles.sec}>
          <h3>{t('city')}</h3>
          <div className={styles.note}><Icon name="target" size={14} /> {place ? pName(place) : '—'}</div>
          <button type="button" className={styles.btn} onClick={setGzHere} disabled={!ready}>{t('locHere')}</button>
        </div>
        <div className={styles.sec}>
          <h3>{t('yield')}: <span className={styles.accent}>{fK(sc.Y)} kt</span></h3>
          <div className={styles.chips}>
            {YIELDS.map(([v, r]) => (
              <button key={v} type="button" className={`${styles.chip} ${sc.Y === v ? styles.on : ''}`} title={r ? t(r) : ''} onClick={() => updateSc({ Y: v })}>
                {v >= 1000 ? `${v / 1000} Mt` : `${v} kt`}
              </button>
            ))}
          </div>
          <input type="range" min={0} max={1000} id="yieldR" aria-label={t('yield')} value={Math.round((Math.log10(sc.Y / 0.1) / Math.log10(50000)) * 1000)} onChange={(e) => updateScSoon({ Y: +(0.1 * Math.pow(50000, +e.target.value / 1000)).toPrecision(2) })} />
          <div className={styles.note}>{YIELDS.filter((y) => y[1]).map((y) => `${y[0]} kt — ${t(y[1]!)}`).join(' · ')}</div>
        </div>
        <div className={styles.sec}>
          <h3>{t('burst')}</h3>
          <div className={styles.seg}>
            <button type="button" className={!sc.air ? styles.on : ''} onClick={() => updateSc({ air: false })}>{t('surf')}</button>
            <button type="button" className={sc.air ? styles.on : ''} onClick={() => updateSc({ air: true })}>{t('air')}</button>
          </div>
        </div>
        <div className={styles.sec}>
          <h3>{t('wind')}</h3>
          <label className={styles.field} htmlFor="windD"><span>{t('from')}</span><b>{sc.windFrom}° {compass(sc.windFrom)}</b></label>
          <input type="range" id="windD" min={0} max={359} value={sc.windFrom} onChange={(e) => updateScSoon({ windFrom: +e.target.value })} />
          <label className={styles.field} htmlFor="windS"><span>{t('spd')}</span><b>{sc.wind} km/h</b></label>
          <input type="range" id="windS" min={5} max={80} value={sc.wind} onChange={(e) => updateScSoon({ wind: +e.target.value })} />
          <div className={styles.note}>{t('season')}</div>
          <div className={styles.chips}>
            {Object.entries(SEASON).map(([k, [d, w]]) => (
              <button key={k} type="button" className={styles.chip} onClick={() => updateSc({ windFrom: d, wind: w })}>{t(k)} {d}° · {w}</button>
            ))}
          </div>
        </div>
        <div className={styles.sec}>
          <h3>{t('stay')}</h3>
          <select id="staySel" value={m?.stay ?? 2} onChange={(e) => { m?.setStay(+e.target.value); setRev((r) => r + 1); }}>
            {STAY.map((s, i) => <option key={s.k} value={i}>{t(s.k)} · {t('pfx')} {s.pf}</option>)}
          </select>
          <div className={styles.note}>{t('clk')}</div>
        </div>
        <div className={styles.sec}>
          <h3>{t('sat')}</h3>
          <div className={styles.seg}>
            {(['auto', 'high', 'saver'] as Quality[]).map((q) => (
              <button key={q} type="button" className={quality === q ? styles.on : ''} onClick={() => { setQuality(q); eng.current?.setQuality(q); }}>{t(q === 'high' ? 'hq' : q)}</button>
            ))}
          </div>
          <label className={styles.switch}>
            <input type="checkbox" checked={photo} onChange={async (e) => { const ok = await eng.current?.setPhoto(e.target.checked); setPhoto(!!ok && e.target.checked); }} />
            <span>{t('photo3d')}</span>
          </label>
          <div className={styles.note}>{t('bdmg')}</div>
        </div>
        <div className={styles.sec}>
          <h3><Icon name="sound" size={14} /> {t('sndSet')}</h3>
          {!sound && <div className={styles.note}>{t('sndOffHint')}</div>}
          <label className={styles.switch}>
            <input type="checkbox" checked={snd.alert} onChange={(e) => updateSnd({ alert: e.target.checked })} />
            <span>{t('sndAlert')}</span>
          </label>
          <div className={styles.note}>{t('sndAlertLen')}</div>
          <div className={styles.seg}>
            {ALERT_LENGTHS.map((n) => (
              <button key={n} type="button" disabled={!snd.alert} className={snd.alertSec === n ? styles.on : ''} onClick={() => updateSnd({ alertSec: n })}>{n === 0 ? t('sndFull') : `${n} ${t('sec')}`}</button>
            ))}
          </div>
          <label className={styles.field} htmlFor="sndExp"><span>{t('sndExp')}</span></label>
          <select id="sndExp" value={snd.explosion} onChange={(e) => updateSnd({ explosion: e.target.value as ExplosionSoundId })}>
            {(Object.keys(EXPLOSION_LABELS) as ExplosionSoundId[]).map((k) => <option key={k} value={k}>{lang === 'ko' ? EXPLOSION_LABELS[k].ko : EXPLOSION_LABELS[k].en} · {EXPLOSION_LABELS[k].sec} {t('sec')}</option>)}
          </select>
          <div className={styles.note}>{t('sndTiming')}</div>
          <div className={styles.seg}>
            <button type="button" className={snd.timing === 'immediate' ? styles.on : ''} onClick={() => updateSnd({ timing: 'immediate' })}>{t('sndImm')}</button>
            <button type="button" className={snd.timing === 'distance' ? styles.on : ''} onClick={() => updateSnd({ timing: 'distance' })}>{t('sndDist')}</button>
          </div>
          <label className={styles.field} htmlFor="sndVol"><span>{t('sndVol')}</span><b>{Math.round(snd.volume * 100)}%</b></label>
          <input type="range" id="sndVol" min={0} max={100} value={Math.round(snd.volume * 100)} onChange={(e) => updateSnd({ volume: +e.target.value / 100 })} />
          <div className={styles.chips}>
            <button type="button" className={styles.chip} disabled={!sound} onClick={() => audio.current.test('siren')}><Icon name="warn" size={13} /> {t('sndTestA')}</button>
            <button type="button" className={styles.chip} disabled={!sound} onClick={() => audio.current.test(snd.explosion)}><Icon name="blast" size={13} /> {t('sndTestE')}</button>
          </div>
        </div>
        <button type="button" className={`${styles.btn} ${styles.primary} ${styles.big}`} onClick={detonate} disabled={!place || alertUntil > 0}><Icon name="blast" size={18} /> {t('det')}</button>
        <details className={styles.details}><summary>{t('method')}</summary><p>{t('methodTxt')}</p></details>
      </>
    );
  }
  function Damage() {
    if (!m || !A) return null;
    return (
      <>
        <div className={styles.big2}>
          <div className={`${styles.stat} ${styles.red}`}><b data-pop-dead>{fP(A.dead)}</b><span>{t('dead')}</span></div>
          <div className={`${styles.stat} ${styles.org}`}><b>{fP(A.inj)}</b><span>{t('inj')}</span></div>
        </div>
        <dl className={styles.kv}><dt>{t('pop')}</dt><dd data-pop-p1>{fP(A.pop1)}</dd><dt>{t('yield')}</dt><dd>{fK(sc.Y)} kt · {sc.air ? t('air').split(' (')[0] : t('surf').split(' (')[0]}</dd></dl>
        <PopSource />
        <div className={styles.sec}>
          {EFFECT_KEYS.map((k) => (
            <div key={k} className={styles.eff}>
              <i style={{ background: EFFECT_COLORS[k] }} />
              <b>{t(k)}</b>
              <em>{fKm(m.E[k])}</em>
              <small>{t('d' + k[0].toUpperCase() + k.slice(1))} · {fK(Math.PI * m.E[k] * m.E[k])} km²{rings && m.popMode !== 'none' ? <> · {t('ringPop')} <span data-ring-pop={k}>{fN(rings.find((r) => r.k === k)?.pop ?? 0)}</span></> : null}</small>
            </div>
          ))}
        </div>
      </>
    );
  }
  /** Where the population numbers come from (or why there are none). */
  function PopSource() {
    if (!m) return null;
    const meta = popMeta, mode = m.popMode, partial = mode === 'grid' && rings?.some((r) => r.partial);
    return (
      <div className={styles.note} data-pop-mode={mode}>
        <b>{t('popSrc')}:</b>{' '}
        {popBusy ? t('popLoading')
          : mode === 'grid' && meta ? <>{t('popGrid')} — {meta.source.name}, {meta.source.epoch} ({meta.source.producer}, {meta.source.licence}) · {t('popResident')}{partial ? <> · {t('popPartial')}</> : null}</>
          : mode === 'approx' ? <>{t('approx')} · {t('popApproxKr')}</>
          : t('popNone')}
        {country && (
          <span data-pop-country={country.iso3}><br />{lang === 'ko' ? country.nameKo : country.nameEn} · {t('popCountry')} {country.pop != null ? `${fN(country.pop)} (${country.year}, World Bank)` : '—'} <small>{t('popBorder')}</small></span>
        )}
      </div>
    );
  }
  function ObsTable() {
    if (!m || !A) return null;
    const O = A.O;
    return (
      <div className={styles.sec}>
        <h3>{t('obs')} · {fKm(O.r)}</h3>
        <dl className={styles.kv}><dt>{t('fa')}</dt><dd>{O.R1 >= 0.05 && !sc.air ? fDur(O.fa) : '—'}</dd><dt>H+1 {t('rate')}</dt><dd>{fK(O.R1 * 10)} mSv/h</dd></dl>
        <div className={styles.tableWrap}>
          <table>
            <thead><tr><th>{t('stay')}</th><th className={styles.n}>{t('pfx')}</th><th className={styles.n}>{t('d72')}</th><th /></tr></thead>
            <tbody>
              {STAY.map((s, i) => (
                <tr key={s.k} className={i === m.stay ? styles.rowOn : ''}><td>{t(s.k)}</td><td className={styles.n}>{s.pf}</td><td className={styles.n}>{fDose(O.doseBy[i])}</td><td>{lvChip(lvDose(O.doseBy[i]))}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {O.best ? <div className={styles.rec}><span className={`${styles.pr} ${styles.p3}`}>{t('best')}</span><span>{O.best.s.name} · {t('walk')} {fN(O.best.walkH * 60)} {t('min')} · {t('pfx')} {O.best.pf}</span></div> : <div className={styles.note}>{t('none')}</div>}
      </div>
    );
  }
  function Fallout() {
    if (!m || !A) return null;
    if (sc.air) return <><div className={styles.note}>{t('noFall')}</div><ObsTable /></>;
    return (
      <>
        <dl className={styles.kv}><dt>{t('from')}</dt><dd>{sc.windFrom}° {compass(sc.windFrom)}</dd><dt>{t('spd')}</dt><dd>{sc.wind} km/h</dd></dl>
        <div className={styles.big2}>
          <div className={`${styles.stat} ${styles.red}`}><b>{fP(A.fNo)}</b><span>{t('fNo')}</span></div>
          <div className={`${styles.stat} ${styles.grn}`}><b>{fP(A.fYes)}</b><span>{t('fYes')}</span></div>
        </div>
        <div className={`${styles.stat} ${styles.amb}`}><b>{fP(Math.max(0, A.fNo - A.fYes))}</b><span>{t('fSave')}</span></div>
        <div className={styles.sec}><h3>{t('legend')}</h3><div className={styles.legend}>{PLUME_COLORS.map(([v, c]) => <span key={v}><i style={{ background: `rgb(${c.join(',')})` }} />≥{fN(v)}</span>)}</div></div>
        <ObsTable />
      </>
    );
  }
  function Shelters() {
    if (!m || !A) return null;
    const cov = A.need > 0 ? (A.placed / A.need) * 100 : 100;
    return (
      <>
        <div className={styles.big2}>
          <div className={styles.stat}><b>{fN(m.shelters.length)}</b><span>{t('shN')}</span></div>
          <div className={styles.stat}><b>{fN(A.capTot)}</b><span>{t('cap')}</span></div>
          <div className={`${styles.stat} ${styles.amb}`}><b>{fP(A.need)}</b><span>{t('need')}</span></div>
          <div className={`${styles.stat} ${cov >= 90 ? styles.grn : styles.red}`}><b>{m.popMode === 'none' ? '—' : `${fK(cov)}%`}</b><span>{t('cov')}</span></div>
        </div>
        <dl className={styles.kv}><dt>{t('usable')}</dt><dd>{A.cnt[0]}</dd><dt>{t('damaged')}</dt><dd>{A.cnt[1]}</dd><dt>{t('lost')}</dt><dd>{A.cnt[2]}</dd><dt>{t('unsh')}</dt><dd>{fP(A.unsh)}</dd><dt>{t('over')}</dt><dd>{A.overN}</dd></dl>
        <div className={styles.note}>{m.imported ? 'CSV' : t('sample')}</div>
        <div className={styles.sec}>
          <h3>{t('obs')} · 3 {t('km')}</h3>
          <div className={styles.tableWrap}>
            <table>
              <thead><tr><th>{t('shN')}</th><th className={styles.n}>{t('cap')}</th><th className={styles.n}>km</th><th /></tr></thead>
              <tbody>
                {A.O.near.length ? A.O.near.map((n) => (
                  <tr key={n.i} className={n.i === selSh ? styles.rowOn : ''} onClick={() => { setSelSh(n.i); if (layer.current) { layer.current.sel = n.i; layer.current.colorShelters(); } setTab('t72'); }} style={{ cursor: 'pointer' }}>
                    <td>{n.s.name}</td><td className={styles.n}>{fN(n.s.cap)}</td><td className={styles.n}>{fK(n.d)}</td><td><span className={`${styles.pill} ${styles[['l0', 'l2', 'l4'][n.s.st]]}`}>{t(['usable', 'damaged', 'lost'][n.s.st])}</span></td>
                  </tr>
                )) : <tr><td colSpan={4} className={styles.note}>{t('none')}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className={styles.sec}>
          <h3>{t('csv')}</h3>
          <input type="file" id="csvFile" accept=".csv,text/csv" onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f || !m) return;
            const rd = new FileReader();
            rd.onload = () => {
              const buf = rd.result as ArrayBuffer;
              let txt = new TextDecoder('utf-8').decode(buf);
              if (txt.includes('�')) { try { txt = new TextDecoder('euc-kr').decode(buf); } catch { /* keep utf-8 */ } }
              const n = m.importCSV(txt, (ty) => t(ty));
              if (n) { layer.current?.buildShelters(); setSelSh(-1); setRev((r) => r + 1); }
            };
            rd.readAsArrayBuffer(f);
          }} />
          <div className={styles.note}>{t('csvHelp')}</div>
        </div>
      </>
    );
  }
  function Infra() {
    if (!m || !A || !m.shelters.length) return <div className={styles.note}>{t('none')}</div>;
    const idx = selSh >= 0 && m.shelters[selSh] ? selSh : A.O.near[0]?.i ?? 0;
    const s = m.shelters[idx];
    if (!s.res) s.res = SimModel.defaultRes(s);
    const r = s.res, v = SimModel.eval72(r, s.type);
    const opts = [...A.O.near.map((n) => n.i), idx].filter((x, i, a) => a.indexOf(x) === i);
    const bar = (lbl: string, h: number) => (
      <div className={styles.res}><span>{t(lbl)}</span><div className={styles.bar}><i style={{ width: `${Math.min(100, (h / 72) * 100)}%`, background: h >= 72 ? 'var(--ok)' : h >= 24 ? 'var(--warn)' : 'var(--bad)' }} /></div><em>{fDur(h)}</em></div>
    );
    const set = (k: keyof Resources, val: number) => { r[k] = Math.max(0, val || 0); setRev((x) => x + 1); };
    return (
      <>
        <div className={styles.sec}>
          <h3>{t('sel')}</h3>
          <select id="shSel" value={idx} onChange={(e) => { setSelSh(+e.target.value); if (layer.current) { layer.current.sel = +e.target.value; layer.current.colorShelters(); } }}>
            {opts.map((i) => <option key={i} value={i}>{m.shelters[i].name} · {t('cap')} {fN(m.shelters[i].cap)}</option>)}
          </select>
          <div className={styles.row}><span className={`${styles.pill} ${styles[['l0', 'l2', 'l4'][s.st]]}`}>{t(['usable', 'damaged', 'lost'][s.st])}</span><span className={styles.note}>{t('pfx')} {STYPES[s.type].pf} · {t('std')} 0.825 m²/{t('ppl')}</span></div>
        </div>
        <div className={styles.big2}>
          <div className={`${styles.stat} ${v.life >= 72 ? styles.grn : v.life >= 24 ? styles.amb : styles.red}`}><b>{fDur(Math.min(v.life, 999))}</b><span>{t('hours')}</span></div>
          <div className={styles.stat}><b className={styles.small}>{t(v.bott[0])}</b><span>{t('bott')}</span></div>
        </div>
        <div className={styles.sec}>
          {bar('water', v.water)}{bar('air2', v.air)}{bar('power', v.power)}{bar('food', v.food)}
          <div className={styles.res}><span>{t('space')}</span><div className={styles.bar}><i style={{ width: `${Math.min(100, v.space * 100)}%`, background: v.space >= 1 ? 'var(--ok)' : 'var(--bad)' }} /></div><em>{fK(r.area / Math.max(1, r.occ))} m²</em></div>
          <div className={styles.res}><span>{t('sanit')}</span><div className={styles.bar}><i style={{ width: `${Math.min(100, (50 / v.sanit) * 100)}%`, background: v.sanit <= 50 ? 'var(--ok)' : 'var(--warn)' }} /></div><em>{isFinite(v.sanit) ? fN(v.sanit) : '—'}:1</em></div>
        </div>
        <div className={styles.sec}>
          {(['area', 'occ', 'water', 'food', 'vent', 'fuel', 'burn', 'toil', 'med'] as (keyof Resources)[]).map((k) => (
            <label key={k} className={styles.field} htmlFor={`r_${k}`}><span>{t(k)}</span><input id={`r_${k}`} type="number" min={0} step={k === 'burn' ? 0.1 : 1} value={Math.round(r[k] * 10) / 10} onChange={(e) => set(k, +e.target.value)} /></label>
          ))}
          {(['radio', 'door'] as (keyof Resources)[]).map((k) => (
            <label key={k} className={styles.field} htmlFor={`r_${k}`}><span>{t(k)}</span><select id={`r_${k}`} value={r[k] ? 1 : 0} onChange={(e) => set(k, +e.target.value)}><option value={1}>{t('yes')}</option><option value={0}>{t('no')}</option></select></label>
          ))}
        </div>
        <div className={styles.note}>{t('sample')}</div>
      </>
    );
  }
  function Decisions() {
    if (!m || !A) return null;
    const O = A.O, C: [number, string][] = [], Op: [number, string][] = [], G: [number, string][] = [];
    const inPlume = !sc.air && O.R1 >= 1;
    if (O.psi >= 0.5 && !det) C.push([1, t('a1', { t: fN(O.ta) })]);
    if (O.psi >= 5) C.push([1, t('a7')]);
    if (inPlume) {
      C.push([1, t('a2', { t: fDur(O.fa) })]);
      if (O.best && O.best.walkH + 0.17 < O.fa) C.push([2, t('a3', { s: O.best.s.name, m: fN(O.best.walkH * 60), x: fN(Math.max(2, Math.round(O.best.pf / STAY[m.stay].pf))) })]);
      else C.push([2, t('a4')]);
      C.push([2, t('a6')]);
    } else C.push([3, t('a5')]);
    const s = m.shelters[selSh >= 0 ? selSh : O.near[0]?.i ?? -1];
    if (s) {
      if (!s.res) s.res = SimModel.defaultRes(s);
      const v = SimModel.eval72(s.res, s.type);
      Op.push([s.occ > s.eff ? 1 : 3, t('a8', { s: s.name, o: fN(s.occ || 0), c: fN(s.eff) })]);
      if (v.life < 72) Op.push([v.life < 24 ? 1 : 2, t('a9', { s: s.name, b: t(v.bott[0]), h: fK(v.bott[1]) })]);
    }
    if (!sc.air) Op.push([2, t('a10')]);
    if (A.cnt[2]) G.push([1, t('a14', { n: A.cnt[2] })]);
    if (A.overN) G.push([1, t('a11', { n: A.overN })]);
    if (A.unsh > 100) G.push([1, t('a12', { n: fN(A.unsh), d: `${compass(sc.windFrom + 90)}/${compass(sc.windFrom + 270)}` })]);
    if (!sc.air) {
      const R1 = m.fallH1(m.DW.dx * 5, m.DW.dz * 5);
      G.push([2, t('a13', { h: fN(Math.min(72, Math.max(6, R1 > 0 ? Math.pow(R1, 1 / 1.2) : 0))) })]);
    }
    const blk = (k: string, arr: [number, string][]) => (
      <div className={styles.sec} key={k}>
        <h3>{t(k)}</h3>
        {arr.length ? arr.map(([p, txt], i) => <div key={i} className={styles.rec}><span className={`${styles.pr} ${styles['p' + p]}`}>P{p}</span><span>{txt}</span></div>) : <div className={styles.note}>—</div>}
      </div>
    );
    return <>{blk('roleC', C)}{blk('roleO', Op)}{blk('roleG', G)}<div className={styles.note}><Icon name="gear" size={14} /> Rule engine · {t('disc')}</div></>;
  }

  const O = A?.O;
  const clock = det ? (tSec < 3600 ? `T+${String(Math.floor(tSec / 60)).padStart(2, '0')}:${String(Math.floor(tSec % 60)).padStart(2, '0')}` : `T+${fK(tSec / 3600)} ${t('hr')}`) : 'T−00:00';
  const PANELS: Record<Tab, () => React.ReactNode> = { tScen: Scenario, tDmg: Damage, tFall: Fallout, tShel: Shelters, t72: Infra, tAI: Decisions };

  return (
    <div className={styles.root} dir={dir}>
      <div ref={mapRef} className={styles.map} />
      <div className="fx-overlay" aria-hidden="true" />
      {alertUntil > 0 && <AlertBanner until={alertUntil} title={t('alertNow')} sub={(s) => t('alertSub', { s })} cancel={t('alertCancel')} onCancel={cancelAlert} />}
      <div className={`${styles.flash} ${flash ? styles.flashOn : ''}`} style={reduced() ? { ['--flash' as string]: 0.25 } : undefined} />

      <header className={styles.top}>
        <div className={styles.brand}><FxLogo /><div><b>NUKE AEGIS</b><small>{t('app')} · {t('tag')}</small></div></div>
        <div className={styles.tools}>
          <a className={styles.btn} href="/earth"><Icon name="explore" size={16} /> {t('earth')}</a>
          <a className={styles.btn} href="/guide" data-link-guide><Icon name="locate" size={16} /> {lang === 'ko' ? '2D 안전 지도' : 'Safety map'}</a>
          <a className={styles.btn} href="/dashboards" data-link-dash><Icon name="layers" size={16} /> {lang === 'ko' ? '대시보드' : 'Dashboards'}</a>
          {!IS_STATIC && <a className={styles.btn} href="/monitor"><Icon name="shield" size={16} /> {lang === 'ko' ? '통합 상황실' : 'Situation room'}</a>}
          <a className={styles.btn} href="/now" data-link-now><Icon name="pin" size={16} /> {lang === 'ko' ? '지금 할 일' : 'What to do now'}</a>
          <DisplaySettings />
          <a className={styles.btn} href="/explosion"><Icon name="rocket" size={16} /> 3.0</a>
          {place && <button type="button" className={styles.btn} onClick={() => { setPlace(null); resetTime(); layer.current?.clear(); eng.current?.home(); }}><Icon name="home" size={16} /> {t('globe')}</button>}
          <button type="button" className={`${styles.btn} ${sound ? styles.on : ''}`} aria-pressed={sound} onClick={toggleSound} aria-label={`${t('sound')}: ${sound ? t('on') : t('off')}`}><Icon name={sound ? 'sound' : 'mute'} size={16} /> <span className={styles.lbl}>{t('sound')}: {sound ? t('on') : t('off')}</span></button>
          <select aria-label={t('lang')} value={lang} onChange={(e) => setLang(e.target.value)}>{LANGS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        </div>
      </header>

      {!place && (
        <section className={styles.intro}>
          <h1>NUKE AEGIS</h1>
          <p style={{ margin: '-0.2em 0 0.5em', fontWeight: 600, letterSpacing: '0.04em', opacity: 0.9 }}>{t('app')}</p>
          <p>{t('intro')}</p>
          <form className={styles.search} onSubmit={submitSearch} role="search">
            <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder={t('searchPh')} aria-label={t('searchPh')} disabled={!ready} />
            <button type="submit" className={`${styles.btn} ${styles.primary}`} disabled={!ready} aria-label={t('searchPh')}><Icon name="search" size={18} /></button>
            {suggest.length > 0 && (
              <div className={styles.sugg}>
                {suggest.map((p, i) => <button key={i} type="button" onClick={() => pick(p)}><span>{pName(p)}</span><small>{p.lat.toFixed(3)}, {p.lng.toFixed(3)}</small></button>)}
              </div>
            )}
          </form>
          <div className={styles.disc}>{t('disc')}</div>
        </section>
      )}

      {place && m && A && O && (
        <>
          <aside className={`${styles.obs} fx-hud`}>
            <h4><span>{t('obs')}</span>{lvChip(O.lv)}</h4>
            <dl className={styles.kv}>
              <dt>{t('dist')}</dt><dd>{fKm(O.r)}</dd>
              <dt>{t('arr')}</dt><dd>{fK(O.ta)} {t('sec')}</dd>
              <dt>{t('op')}</dt><dd>{fK(O.psi)} psi</dd>
              <dt>{t('tq')}</dt><dd>{fK(O.q)} cal/cm²</dd>
              <dt>{t('ir')}</dt><dd>{fDose(O.ir)}</dd>
              <dt>{t('d72')}</dt><dd>{fDose(O.dose)}</dd>
            </dl>
            <div className={styles.hint}>{t(STAY[m.stay].k)} · {t('clk')}</div>
          </aside>

          <aside className={`${styles.panel} fx-hud`}>
            <nav className={styles.tabs} role="tablist">
              {TABS.map((k) => <button key={k} role="tab" type="button" aria-selected={tab === k} className={tab === k ? styles.act : ''} onClick={() => setTab(k)}>{t(k)}</button>)}
            </nav>
            <div className={styles.pbody}>
              <form className={styles.search} onSubmit={submitSearch} role="search">
                <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder={t('searchPh')} aria-label={t('searchPh')} />
                {suggest.length > 0 && <div className={`${styles.sugg} ${styles.down}`}>{suggest.map((p, i) => <button key={i} type="button" onClick={() => pick(p)}><span>{pName(p)}</span></button>)}</div>}
              </form>
              {PANELS[tab]()}
            </div>
          </aside>

          <footer className={`${styles.tl} fx-hud`}>
            <div className={styles.clock}>{clock}<small>{det ? (tSec < T_PROMPT ? t('phaseA') : t('phaseB')) : t('before')}</small></div>
            <div className={styles.track}>
              <input type="range" min={0} max={1000} value={Math.round(tToS(tSec))} onChange={(e) => scrub(+e.target.value)} aria-label="Timeline" />
              <div className={styles.ph}><span>T+0</span><span>2 min</span><span>1 h</span><span>24 h</span><span>72 h</span></div>
            </div>
            <div className={styles.tlBtns}>
              <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={togglePlay}>{playing ? <><Icon name="pause" size={15} /> {t('pause')}</> : <><Icon name="play" size={15} /> {t('play')}</>}</button>
              <select aria-label={t('speed')} value={speed} onChange={(e) => { setSpeed(+e.target.value); timeRef.current.speed = +e.target.value; }}><option value={1}>1×</option><option value={3}>3×</option><option value={10}>10×</option></select>
            </div>
          </footer>
        </>
      )}

      {warn && (
        <div className={styles.warn} role="alert"><span>{t(warn)}</span><button type="button" onClick={() => setWarn('')} aria-label="close">×</button></div>
      )}
      {!ready && <div className="fx-loading"><span className="fx-radar" />NUKE AEGIS</div>}
    </div>
  );
}

/** Full-width alert strip with a countdown while the siren plays. */
function AlertBanner({ until, title, sub, cancel, onCancel }: { until: number; title: string; sub: (s: number) => string; cancel: string; onCancel: () => void }) {
  const [left, setLeft] = useState(Math.ceil((until - Date.now()) / 1000));
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 200);
    return () => clearInterval(id);
  }, [until]);
  return (
    <div className={styles.alertBanner} role="alert" aria-live="assertive">
      <Icon name="warn" size={22} />
      <div>
        <b>{title}</b>
        <span>{sub(left)}</span>
      </div>
      <button type="button" className={styles.btn} onClick={onCancel}>{cancel}</button>
    </div>
  );
}
