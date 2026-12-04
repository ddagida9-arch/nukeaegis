'use client';
// Dashboard ① 핵재난 관제 — educational nuclear-detonation visualisation on the 3D globe (design #1 of the master prompt).
// Damage radii, casualties and fallout come from the simulator's published-literature approximation (lib/sim/model.ts);
// population from the installed grid / Korean approximation / none; wind from Open-Meteo model data when reachable.
// Civil-defence education only: one user-chosen point at a time, no comparison or ranking of targets.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloudFog, FileChartColumn, Globe, LocateFixed, Pause, Play, RefreshCcw, Repeat, Route, Settings2, ShieldCheck, Wind, Volume2, VolumeX } from 'lucide-react';
import DashShell, { useDashTheme } from '../DashShell';
import s from '../dash.module.css';
import { useGlobe } from '../useGlobe';
import { WARHEADS, type Warhead } from '@/lib/dash/warheads';
import { forecastParams, omGet, parseForecast, type PointNow } from '@/lib/dash/om';
import { searchPlaces, PlaceSearchResults, type Place } from '@/lib/dash/place';
import { resolvePopulation } from '@/lib/pop/resolve';
import { PLUME_COLORS, SimModel, T_MAX, compass, sToT, tToS, type PopMode, type Scenario } from '@/lib/sim/model';
import type { PopMeta } from '@/lib/pop/grid';
import ReportPurchase from '../ReportPurchase';
import ShareButton from '../ShareButton';
import { num, placeFromUrl, urlParams } from '@/lib/dash/share';
import { SimAudio } from '@/lib/sim/audio';
import { trackSim, type ReportContent } from '@/lib/site/siteApi';
import { IS_STATIC } from '@/lib/site/config';
import type { SimLayer } from '@/components/sim/simLayer';

type Phase = 'idle' | 'descent' | 'flash' | 'run';
const DEF_PLACE: Place = { name: '서울특별시청', lat: 37.5665, lon: 126.978 };
const TICKS: [string, number][] = [['폭발', 0], ['+1h', 1], ['+6h', 6], ['+24h', 24], ['+72h', 72]];
const NAV = [
  { href: '/monitor', icon: Globe, t: '3D 지구본', d: '실시간 글로벌 재난 현황' },
  { href: '/monitor?m=weather', icon: Wind, t: '실시간 기상', d: '관측 · 예보 · 경보' },
  { href: '/monitor?m=radiation', icon: CloudFog, t: '낙진 · 방사선', d: '환경방사선 · 확산 모델' },
  { href: '/monitor?m=evacuation', icon: Route, t: '대피경로', d: '도로망 경로 · 실내 대피' },
  { href: '/monitor?m=shelters', icon: ShieldCheck, t: '핵대피시설', d: '민방위 대피시설 DB' },
  { href: '/monitor?m=scenario', icon: FileChartColumn, t: '분석 보고서', d: 'PDF · Word' },
  { href: '/monitor?menu=settings', icon: Settings2, t: '시스템 설정', d: '언어 · 화면 · 계정' },
];
const nf = new Intl.NumberFormat('ko-KR');
const fKm = (v: number) => `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} km`;
const fKt = (kt: number) => (kt >= 1000 ? `${(kt / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} Mt` : `${kt.toLocaleString('ko-KR', { maximumFractionDigits: 1 })} kt`);
const fDose = (mSv: number) => (mSv >= 1000 ? `${(mSv / 1000).toFixed(1)} Sv` : mSv >= 1 ? `${mSv.toFixed(mSv < 10 ? 1 : 0)} mSv` : `${mSv.toFixed(2)} mSv`);
const DEFAULT_WIND = { from: 270, kmh: 30 };

type Cities = [string, string, string, number, number, number, number][];

export default function NuclearDash() {
  const { theme, toggle } = useDashTheme('light');
  const mapEl = useRef<HTMLDivElement>(null);
  // a shared link (?w=&lat=&lon=&name=&air=1&y=) reopens the same scenario
  const [init] = useState(() => { const q = urlParams(); return { q, place: placeFromUrl(q) }; });
  const [place, setPlace] = useState<Place>(init.place ?? DEF_PLACE);
  const [whId, setWhId] = useState<Warhead['id']>(() => (WARHEADS.some((w) => w.id === init.q.get('w')) ? init.q.get('w') as Warhead['id'] : 'littleboy'));
  const [assumed, setAssumed] = useState(() => { const y = num(init.q.get('y'), 0.1, 1000); return y != null ? String(y) : ''; });
  const [air, setAir] = useState(init.q.get('air') === '1');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Place[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [wx, setWx] = useState<{ st: 'loading' | 'ok' | 'err'; v?: PointNow; err?: string }>({ st: 'loading' });
  const [pop, setPop] = useState<{ mode: PopMode; meta: PopMeta | null } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [tSec, setTSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(false);
  const [rev, setRev] = useState(0);
  const [range, setRange] = useState<{ dead: [number, number]; inj: [number, number] } | null>(null);
  const [cities, setCities] = useState<Cities | null>(null);
  const [events, setEvents] = useState<{ st: string; items: { id: string | number; title: string; category: string; occurred_at: string; source: string }[] }>({ st: IS_STATIC ? 'static' : 'loading', items: [] });
  const model = useRef<SimModel | null>(null);
  const geo = useRef<ConstructorParameters<typeof SimModel>[1]>(null);
  const layer = useRef<SimLayer | null>(null);
  const T = useRef({ t: 0, s: 0, playing: false, det: false, speed: 1, loop: false });
  // sound: off by default (autoplay policy + master prompt), turned on only by the user's click
  const audio = useRef<SimAudio | null>(null);
  const [sound, setSound] = useState(false);
  const toggleSound = () => { audio.current ??= new SimAudio(); const on = !sound; audio.current.enable(on); setSound(on); };
  const [descentPos, setDescentPos] = useState<{ x: number; y0: number; y1: number; p: number } | null>(null);

  const wh = WARHEADS.find((w) => w.id === whId)!;
  const assumedKt = Number(assumed);
  const yieldKt = wh.yieldKt ?? (assumed && assumedKt >= 0.1 && assumedKt <= 1000 ? assumedKt : null);
  const { eng, ready, warn, cursor } = useGlobe(mapEl, { onClick: (p) => { if (phase === 'idle') choose({ name: `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`, lat: p.lat, lon: p.lon }); } });

  /* weather at the chosen point (model values) */
  useEffect(() => {
    let off = false;
    setWx({ st: 'loading' });
    omGet('forecast', forecastParams(place.lat, place.lon)).then((d) => { if (!off) setWx({ st: 'ok', v: parseForecast(d) }); }).catch((e) => { if (!off) setWx({ st: 'err', err: (e as Error).message }); });
    return () => { off = true; };
  }, [place]);
  useEffect(() => { fetch('/geo/gazetteer.json').then((r) => r.json()).then((j) => setCities(j.cities)).catch(() => setCities([])); }, []);
  useEffect(() => {
    if (IS_STATIC) return;
    import('@/lib/monitor/client').then(({ api }) => api.events({ hours: 168, min_risk: 2 }))
      .then((r) => setEvents({ st: 'ok', items: r.items.slice(0, 6).map((e) => ({ id: e.id, title: e.title, category: e.category, occurred_at: e.occurred_at, source: e.source_name ?? e.source })) }))
      .catch(() => setEvents({ st: 'err', items: [] }));
  }, []);

  const wind = useMemo(() => {
    const v = wx.v;
    if (v?.wind850?.dir_deg != null && v.wind850.speed_ms != null) return { from: Math.round(v.wind850.dir_deg), kmh: Math.max(5, Math.min(120, v.wind850.speed_ms * 3.6)), src: 'Open-Meteo 850 hPa 예보 (모델)' };
    if (v?.wind_dir_deg != null && v.wind_speed_ms != null) return { from: Math.round(v.wind_dir_deg), kmh: Math.max(5, Math.min(120, v.wind_speed_ms * 3.6)), src: 'Open-Meteo 지상 10 m 예보 (모델)' };
    return { ...DEFAULT_WIND, src: '가정값 (기상 자료 미연결)' };
  }, [wx]);

  /* build / rebuild the model and the globe layer whenever inputs change (not during a run) */
  const rebuild = useCallback(async () => {
    const e = eng.current;
    if (!e || yieldKt == null) return;
    const sc: Scenario = { lat: place.lat, lng: place.lon, Y: yieldKt, air, windFrom: wind.from, wind: wind.kmh };
    geo.current ??= (await import('@/lib/sim/geo-data.json')).default as unknown as ConstructorParameters<typeof SimModel>[1];
    const p = await resolvePopulation(place.lat, place.lon);
    setPop({ mode: p.mode, meta: p.meta });
    if (!model.current) model.current = new SimModel(sc, geo.current, { src: p.src, mode: p.mode });
    else { model.current.setPopulation(p.src, p.mode); model.current.setScenario(sc); }
    const m = model.current;
    m.shelters = [];                     // the dashboard never shows the simulator's sample shelters
    m.analyze();
    // casualty range from the documented yield uncertainty (same model, yield ± u)
    if (wh.uncertaintyPct) {
      const u = wh.uncertaintyPct / 100;
      const lo = new SimModel({ ...sc, Y: yieldKt * (1 - u) }, geo.current, { src: p.src, mode: p.mode }), hi = new SimModel({ ...sc, Y: yieldKt * (1 + u) }, geo.current, { src: p.src, mode: p.mode });
      setRange({ dead: [lo.A.dead, hi.A.dead], inj: [lo.A.inj, hi.A.inj] });
    } else setRange(null);
    const { SimLayer } = await import('@/components/sim/simLayer');
    if (!layer.current) layer.current = new SimLayer(e, m, (k) => ({ fb: '화구', p20: '20 psi', p5: '5 psi 건물 붕괴', th: '3도 화상', rad: '초기 방사선 500 rem', p1: '1 psi 유리 파손', obs: '관측 지점' } as Record<string, string>)[k] ?? k);
    await layer.current.build();
    layer.current.update(T.current.t, T.current.det, true);
    setRev((r) => r + 1);
  }, [eng, place, yieldKt, air, wind, wh.uncertaintyPct]);
  useEffect(() => { if (ready && phase === 'idle') void rebuild(); }, [ready, rebuild, phase]);
  useEffect(() => { if (ready) void eng.current?.flyTo({ lat: place.lat, lon: place.lon, kind: 'place' }, { range: 260_000, pitch: -55 }); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (p: Place) => { setPlace(p); setHits([]); setQ(''); reset(); void eng.current?.flyTo({ lat: p.lat, lon: p.lon, kind: 'place' }, { range: 220_000, pitch: -60 }); };
  const search = async (ev: React.FormEvent) => {
    ev.preventDefault();
    try { const r = await searchPlaces(q); if (r.length === 1) choose(r[0]); else { setHits(r); if (!r.length) setMsg('검색 결과가 없습니다.'); } } catch (e) { setMsg((e as Error).message); }
  };

  /* ---------- run: descent → flash → effects over time ---------- */
  const start = async () => {
    const e = eng.current, m = model.current;
    if (!e || !m || yieldKt == null) return;
    trackSim('sim_nuclear');   // anonymous count only (no inputs or results leave the browser)
    T.current = { ...T.current, t: 0, s: 0, det: false, playing: false };
    layer.current?.update(0, false, true);
    await e.flyTo({ lat: place.lat, lon: place.lon, kind: 'place' }, { range: Math.max(m.E.p1, 3) * 3200, pitch: -38, heading: 15 });
    const C = e.C, scene = e.v.scene;
    // screen point of ground zero (falls back to the view centre, where flyTo just put it)
    const w = C.SceneTransforms.worldToWindowCoordinates(scene, C.Cartesian3.fromDegrees(place.lon, place.lat, 0)) ?? (mapEl.current ? { x: mapEl.current.clientWidth / 2, y: mapEl.current.clientHeight / 2 } : null);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (w && !reduced) {
      setPhase('descent');
      const t0 = performance.now();
      await new Promise<void>((res) => {
        const step = (now: number) => {
          const p = Math.min(1, (now - t0) / 2200);
          setDescentPos({ x: w.x, y0: -40, y1: w.y, p: p * p });
          if (p < 1) requestAnimationFrame(step); else res();
        };
        requestAnimationFrame(step);
      });
      setPhase('flash');
      if (sound && audio.current) void audio.current.explosion('nuclear', null, 5);
      setDescentPos((d) => d && { ...d, p: 1 });
      await new Promise((r) => setTimeout(r, 450));
    }
    if (reduced && sound && audio.current) void audio.current.explosion('nuclear', null, 5);
    setDescentPos(null);
    T.current = { ...T.current, det: true, playing: true };
    setPhase('run'); setPlaying(true);
  };
  const reset = () => {
    audio.current?.cancelSequence();
    T.current = { ...T.current, t: 0, s: 0, det: false, playing: false };
    setPlaying(false); setPhase('idle'); setTSec(0); setDescentPos(null);
    layer.current?.update(0, false, true);
  };
  const scrub = (v: number) => {
    const t = sToT(v);
    T.current = { ...T.current, s: v, t, det: true };
    if (phase !== 'run') setPhase('run');
    setTSec(t);
    layer.current?.update(t, true);
  };
  useEffect(() => { T.current.speed = speed; T.current.loop = loop; }, [speed, loop]);
  useEffect(() => {
    let raf = 0, last = performance.now(), lastUi = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const R = T.current;
      if (R.playing && R.det) {
        R.s = Math.min(1000, R.s + dt * 55 * R.speed);
        R.t = sToT(R.s);
        layer.current?.update(R.t, true);
        if (R.s >= 1000) { if (R.loop) { R.s = 0; R.t = 0; } else { R.playing = false; setPlaying(false); } }
        if (now - lastUi > 120) { lastUi = now; setTSec(R.t); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* ---------- derived numbers ---------- */
  const m = model.current;
  const A = m?.A;
  const hrs = tSec / 3600;
  const popNone = pop?.mode === 'none';
  const derived = useMemo(() => {
    if (!m || !A) return null;
    // downwind distance where the 72 h outdoor dose reaches 100 mSv (ground burst only)
    let reach100: number | null = null;
    if (!m.sc.air) {
      for (let d = 0.5; d <= m.H; d += 0.5) {
        const x = d * m.DW.dx, z = d * m.DW.dz;
        if (SimModel.doseInt(m.fallH1(x, z), m.fallArr(x, z), 0, 72) * 10 >= 100) reach100 = d;
      }
    }
    // cumulative 72 h outdoor dose at cities inside the analysis square
    const near = (cities ?? []).map(([en, ko, , la, lo, popN]) => ({ name: ko || en, pop: popN, ...m.toXZ(la, lo) }))
      .filter((c) => Math.abs(c.x) < m.H && Math.abs(c.z) < m.H)
      .map((c) => ({ ...c, dose: m.sc.air ? 0 : SimModel.doseInt(m.fallH1(c.x, c.z), m.fallArr(c.x, c.z), 0, 72) * 10, dist: Math.hypot(c.x, c.z) }))
      .filter((c) => c.dose >= 0.01).sort((a, b) => b.dose - a.dose).slice(0, 5);
    return { reach100, near };
  }, [m, A, cities, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const rateNow = (x: number, z: number) => (m && phase === 'run' && !m.sc.air ? m.rateAt(x, z, hrs) * 10 : 0);
  const maxRate = useMemo(() => {
    if (!m || phase !== 'run' || m.sc.air || hrs <= 0) return null;
    let best = 0, at = 0;
    for (let d = 0.5; d <= m.H; d += 1) { const r = rateNow(d * m.DW.dx, d * m.DW.dz); if (r > best) { best = r; at = d; } }
    return best > 0 ? { rate: best, at } : null;
  }, [m, phase, hrs]); // eslint-disable-line react-hooks/exhaustive-deps

  const popLine = pop?.mode === 'grid' && pop.meta ? `${pop.meta.source.name} ${pop.meta.source.epoch} 격자 인구` : pop?.mode === 'approx' ? '국내 30개 도시 근사 분포 (실제 격자 아님)' : '인구 자료 없음 — 인구·사상자 미계산';
  const fP = (n: number) => (popNone ? '—' : nf.format(Math.round(n)));
  const wv = wx.v;
  const buildReport = (): ReportContent | null => {
    if (!m || !A || yieldKt == null) return null;
    const rows: [string, string][] = [
      ['추정 사망', fP(A.dead) + (range && !popNone ? ` (위력 불확실성 범위 ${fP(range.dead[0])}–${fP(range.dead[1])})` : '')],
      ['추정 부상', fP(A.inj) + (range && !popNone ? ` (${fP(range.inj[0])}–${fP(range.inj[1])})` : '')],
      ['영향 인구 (1 psi 반경)', fP(A.pop1)],
      ['화구 반경', fKm(m.E.fb)], ['20 psi 반경', fKm(m.E.p20)], ['5 psi 반경 (대부분 건물 붕괴)', fKm(m.E.p5)],
      ['3도 화상 반경', fKm(m.E.th)], ['초기 방사선 500 rem', fKm(m.E.rad)], ['1 psi 반경 (유리 파손)', `${fKm(m.E.p1)} · ${(Math.PI * m.E.p1 * m.E.p1).toFixed(0)} km²`],
    ];
    const fall: [string, string][] = m.sc.air ? [['국지 낙진', '공중 폭발 — 국지 낙진이 거의 없는 조건으로 계산']] : [
      ['낙진 100 mSv 도달 거리 (72시간 실외, 풍하)', derived?.reach100 ? fKm(derived.reach100) : '0.5 km 미만'],
      ...((derived?.near ?? []).map((c) => [`${c.name} (${fKm(c.dist)})`, `${fDose(c.dose)} (72시간 실외 누적)`] as [string, string])),
    ];
    return {
      kind: 'nuclear', title: `${wh.name} ${fKt(yieldKt)} ${air ? '공중' : '지표'} 폭발 — ${place.name}`,
      subtitle: `교육용 핵재난 시뮬레이션 · ${place.lat.toFixed(4)}, ${place.lon.toFixed(4)}`,
      generated_at: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
      sections: [
        { heading: '시나리오', rows: [['핵탄두', `${wh.name} (${wh.nameEn})`], ['위력', `${fKt(yieldKt)} · ${wh.yieldKt != null ? (wh.uncertaintyPct ? `공개 추정 ±${wh.uncertaintyPct}%` : '공개 기록') : '사용자 가정값 (공식 수치 아님)'}`],
          ['위력 신뢰도', wh.reliability], ['폭발 방식', air ? '공중 폭발 (표준 고도 가정)' : '지표 폭발'], ['위치', `${place.name} (${place.lat.toFixed(4)}, ${place.lon.toFixed(4)})`],
          ['바람', `${wind.from}° (${compass(wind.from)}에서) ${wind.kmh.toFixed(0)} km/h — ${wind.src}`]] },
        { heading: '피해 추정', rows, notes: [`인구: ${popLine}`] },
        { heading: '방사성 낙진', rows: fall, notes: ['건물 안 대피 시 피폭이 크게 줄어듭니다.'] },
        ...(wv ? [{ heading: '기상 (모델 현재값)', rows: [['기온', wv.temperature_c != null ? `${wv.temperature_c.toFixed(1)}°C` : '—'], ['10 m 바람', `${wv.wind_speed_ms?.toFixed(1) ?? '—'} m/s · ${wv.wind_dir_deg ?? '—'}°`],
          ['850 hPa 바람', wv.wind850 ? `${wv.wind850.speed_ms?.toFixed(1)} m/s · ${wv.wind850.dir_deg}°` : '자료 없음'], ['기준 시각', `${wv.time} UTC`]] as [string, string][] }] : []),
      ],
      sources: [...wh.sources.map((x) => `${x.name} ${x.url}`), 'Glasstone & Dolan, The Effects of Nuclear Weapons (1977) 계열 스케일링 근사식', 'Open-Meteo (CC BY 4.0) 예보 모델 값'],
      caveats: ['교육·민방위 훈련용 근사 모델이며 검증된 피해 예측 모델이 아닙니다.', '실제 공격 예측·표적 분석 자료가 아니며, 실제 상황에서는 정부 공식 발표를 따르세요.',
        ...(wh.yieldKt == null ? ['화산-31의 위력은 공개적으로 검증되지 않았습니다. 이 보고서의 위력은 사용자가 입력한 가정값입니다.'] : [])],
    };
  };

  return (
    <DashShell active="nuclear" theme={theme} onTheme={toggle} subtitle="글로벌 핵재난 통합 관제 · 교육·훈련용">
      <div className={s.body}>
        {/* ---------- left ---------- */}
        <aside className={s.left} aria-label="핵탄두와 시나리오">
          <section className={s.panel}>
            <h2>핵탄두 선택 <small>교육용 공개 정보</small></h2>
            <div className={s.cards}>
              {WARHEADS.map((w) => (
                <button key={w.id} type="button" className={s.card} aria-pressed={w.id === whId} onClick={() => { setWhId(w.id); reset(); }} data-warhead={w.id}>
                  <img src={w.img} alt="" />
                  <b>{w.name}</b>
                  <small>{w.yieldKt != null ? fKt(w.yieldKt) : '위력 미검증'}</small>
                </button>
              ))}
            </div>
          </section>
          <section className={s.panel} data-warhead-info={wh.id}>
            <h3>{wh.name} <small>{wh.nameEn}</small> <span className={`${s.badge} ${wh.reliability === '미검증' ? s.badgeWarn : s.badgeSafe}`}>{wh.reliability}</span></h3>
            <ul className={s.list} style={{ fontSize: 12.5 }}>{wh.facts.map((f) => <li key={f}>· {f}</li>)}</ul>
            <p className={s.fine}><b>위력</b> {wh.yieldText}</p>
            {wh.yieldKt == null && (
              <label style={{ display: 'grid', gap: 4, marginTop: 8, fontSize: 12.5 }}>
                <span className={s.warnTxt}>시뮬레이션용 가정 위력 (kt, 0.1–1000) — 공식 수치가 아닙니다</span>
                <input className={s.inp} inputMode="decimal" value={assumed} onChange={(e) => { setAssumed(e.target.value.replace(/[^\d.]/g, '')); reset(); }} placeholder="예: 10" data-assumed-yield />
              </label>
            )}
            <p className={s.fine}>출처: {wh.sources.map((x) => <a key={x.url} href={x.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>{x.name}</a>)} · 이미지는 첨부 일러스트(실물 사진 아님)</p>
          </section>
          <section className={s.panel}>
            <h3>시연 위치 · 폭발 방식</h3>
            <form onSubmit={search} style={{ display: 'flex', gap: 6 }}>
              <input className={s.inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder="도시·주소 또는 37.56, 126.97" aria-label="시연 위치 검색" disabled={phase !== 'idle'} />
              <button type="submit" className={s.btn} disabled={phase !== 'idle'}>검색</button>
            </form>
            <PlaceSearchResults items={hits} onPick={choose} cls={s.list} />
            <p className={s.fine}><LocateFixed size={12} aria-hidden="true" /> {place.name} ({place.lat.toFixed(4)}, {place.lon.toFixed(4)}) · 지구본을 눌러도 바꿀 수 있습니다</p>
            <div className={s.seg} role="group" aria-label="폭발 방식" style={{ marginTop: 8 }}>
              <button type="button" aria-pressed={!air} onClick={() => { setAir(false); reset(); }}>지표 폭발 (낙진 큼)</button>
              <button type="button" aria-pressed={air} onClick={() => { setAir(true); reset(); }}>공중 폭발 (표준 고도 가정)</button>
            </div>
            <p className={s.fine}>공중 폭발은 모델의 표준 공중폭발 고도 가정을 씁니다(높이를 따로 입력하지 않음). 공중 폭발은 국지 낙진이 거의 없습니다.</p>
            <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
              <button type="button" className={s.btnDanger} style={{ flex: 1 }} onClick={start} disabled={!ready || yieldKt == null || phase === 'descent' || phase === 'flash'} data-start>
                교육용 시뮬레이션 시작
              </button>
              <button type="button" className={s.iconBtn} onClick={reset} aria-label="초기화" title="초기화"><RefreshCcw size={16} aria-hidden="true" /></button>
              <ShareButton params={() => ({ w: whId, lat: place.lat.toFixed(4), lon: place.lon.toFixed(4), name: place.name, air, y: wh.yieldKt == null ? assumed : null })} />
              <button type="button" className={s.iconBtn} onClick={toggleSound} aria-pressed={sound} aria-label={sound ? '소리 끄기' : '소리 켜기'} title={sound ? '소리 끄기' : '소리 켜기 (기본 음소거)'} data-sound>
                {sound ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
              </button>
            </div>
            {yieldKt == null && <p className={s.fine}>화산-31은 가정 위력을 입력해야 실행됩니다.</p>}
            {msg && <p className={s.fine} role="status">{msg}</p>}
          </section>
          {!IS_STATIC && <nav className={s.panel} aria-label="통합 상황실 메뉴">
            <h3>통합 상황실 <small>세부 기능</small></h3>
            <div className={s.menu}>{NAV.map((n) => { const I = n.icon; return <a key={n.href} href={n.href}><I size={18} aria-hidden="true" /><span>{n.t}<small>{n.d}</small></span></a>; })}</div>
          </nav>}
        </aside>

        {/* ---------- globe ---------- */}
        <section className={s.center} aria-label="3D 지구본" data-phase={phase}>
          <div ref={mapEl} className={s.map} />
          <div className={s.mapTag}>
            <span className={`${s.badge} ${s.badgeNuke}`}>교육용 시각화 · 실제 무기 운용·투하 궤적 아님</span>
            {warn === 'noToken' && <span className={`${s.badge} ${s.badgeWarn}`}>지도 토큰 없음 — 저해상도 지도</span>}
          </div>
          {phase === 'descent' && descentPos && (
            <img src={wh.img} alt="" className={s.descent} style={{ left: descentPos.x, top: descentPos.y0 + (descentPos.y1 - descentPos.y0) * descentPos.p, width: wh.id === 'tsar' ? 180 : 130 }} />
          )}
          {phase === 'flash' && descentPos && <div className={s.flash} style={{ ['--fx' as string]: `${descentPos.x}px`, ['--fy' as string]: `${descentPos.y1}px` }} />}
          <div className={s.coord}>{cursor ? `위도 ${cursor.lat.toFixed(4)}° 경도 ${cursor.lon.toFixed(4)}°` : '—'}</div>
        </section>

        {/* ---------- right ---------- */}
        <aside className={s.right} aria-label="기상·낙진·피해 분석" tabIndex={0}>
          <section className={s.panel} data-weather={wx.st}>
            <h3>{place.name} 날씨 <small>모델 현재값 (관측소 실측 아님)</small></h3>
            {wx.st === 'ok' && wv ? (
              <>
                <div className={s.big}>{wv.temperature_c != null ? `${wv.temperature_c.toFixed(1)}°C` : '—'}</div>
                <dl className={s.kv}>
                  <dt>풍속 · 풍향 (10 m)</dt><dd>{wv.wind_speed_ms?.toFixed(1) ?? '—'} m/s · {wv.wind_dir_deg != null ? `${compass(wv.wind_dir_deg)} ${wv.wind_dir_deg}°` : '—'}</dd>
                  <dt>습도</dt><dd>{wv.humidity_pct ?? '—'} %</dd>
                  <dt>기압 · 강수</dt><dd>{wv.pressure_hpa?.toFixed(0) ?? '—'} hPa · {wv.precipitation_mm ?? '—'} mm</dd>
                </dl>
                <p className={s.fine}>Open-Meteo (CC BY 4.0) · 기준 {wv.time} UTC</p>
              </>
            ) : wx.st === 'loading' ? <p className={s.muted}>불러오는 중…</p> : <div className={s.unavail}><b>DATA UNAVAILABLE</b> — 기상 자료에 연결할 수 없습니다 ({wx.err}). 낙진 계산은 가정 바람(서풍 30 km/h)으로 합니다.</div>}
          </section>

          <section className={s.panel}>
            <h3>방사성 낙진 확산 <small>교육용 근사 모델 · 실시간 예측 아님</small></h3>
            <div className={s.big} style={{ fontSize: 24 }}>{phase === 'run' ? `+${hrs < 1 ? `${Math.round(hrs * 60)}분` : `${hrs.toFixed(hrs < 10 ? 1 : 0)}시간`}` : '폭발 전'}</div>
            {m?.sc.air ? <p className={s.muted}>공중 폭발: 국지 낙진이 거의 생기지 않는 조건으로 계산합니다.</p> : maxRate ? (
              <p style={{ margin: '4px 0' }}>풍하 {fKm(maxRate.at)} 지점 최대 선량률 <b className={s.nukeTxt}>{fDose(maxRate.rate)}/h</b></p>
            ) : <p className={s.muted}>시뮬레이션을 시작하면 시간에 따라 표시합니다.</p>}
            <div className={s.legend} aria-label="선량률 범례 (mSv/h)">{PLUME_COLORS.map(([v, c]) => <span key={v}><i style={{ background: `rgb(${c.join(',')})` }} />≥{nf.format(v)}</span>)}<span>mSv/h</span></div>
            <p className={s.fine}>바람: {wind.from}° ({compass(wind.from)}에서) {wind.kmh.toFixed(0)} km/h — {wind.src}</p>
          </section>

          <section className={s.panel} data-wind850={wv?.wind850 ? 'ok' : 'none'}>
            <h3>기상 데이터 (850 hPa) <small>낙진 이동 높이의 바람</small></h3>
            {wv?.wind850 ? (
              <dl className={s.kv}>
                <dt>풍속</dt><dd>{wv.wind850.speed_ms?.toFixed(1)} m/s</dd>
                <dt>풍향</dt><dd>{wv.wind850.dir_deg != null ? `${compass(wv.wind850.dir_deg)} (${wv.wind850.dir_deg}°)` : '—'}</dd>
                <dt>예보 유효시각</dt><dd>{wv.wind850.time} UTC</dd>
              </dl>
            ) : <div className={s.unavail}><b>DATA UNAVAILABLE</b> — 850 hPa 바람 예보를 받지 못했습니다.</div>}
          </section>

          <section className={s.panel}>
            <h3>주요 도시 예상 피폭량 <small>72시간 누적 · 실외 · 모델</small></h3>
            {m?.sc.air ? <p className={s.muted}>공중 폭발 — 국지 낙진 피폭 계산 대상 아님</p> : derived?.near.length ? (
              <ul className={s.list}>{derived.near.map((c) => (
                <li key={c.name} className={s.rankRow} style={{ gridTemplateColumns: 'minmax(0,1fr) 70px 70px' }}>
                  <span style={{ textAlign: 'left', color: 'inherit' }}>{c.name}</span><small>{fKm(c.dist)}</small><em className={c.dose >= 100 ? s.nukeTxt : c.dose >= 1 ? s.warnTxt : ''}>{fDose(c.dose)}</em>
                </li>))}</ul>
            ) : <p className={s.muted}>분석 범위({m ? fKm(m.H) : '—'}) 안에 0.01 mSv 이상인 도시가 없습니다.</p>}
            <p className={s.fine}>건물 안 대피 시 크게 줄어듭니다. 실제 상황에서는 공식 발표를 따르세요.</p>
          </section>

          <section className={s.panel} data-damage>
            <h3>피해 분석 <small>{yieldKt != null ? fKt(yieldKt) : '—'} · {air ? '공중' : '지표'}</small></h3>
            {m && A ? (
              <>
                <dl className={s.kv}>
                  <dt>추정 사망</dt><dd data-dead>{fP(A.dead)}{range && !popNone ? <small className={s.muted}> ({fP(range.dead[0])}–{fP(range.dead[1])})</small> : null}</dd>
                  <dt>추정 부상</dt><dd>{fP(A.inj)}{range && !popNone ? <small className={s.muted}> ({fP(range.inj[0])}–{fP(range.inj[1])})</small> : null}</dd>
                  <dt>화구</dt><dd>{fKm(m.E.fb)}</dd>
                  <dt>20 psi</dt><dd>{fKm(m.E.p20)}</dd>
                  <dt>초기 방사선 500 rem</dt><dd>{fKm(m.E.rad)}</dd>
                  <dt>1 psi (유리 파손)</dt><dd>{fKm(m.E.p1)} · {(Math.PI * m.E.p1 * m.E.p1).toFixed(0)} km²</dd>
                </dl>
                <p className={s.fine}>모델: 공개 문헌 근사식(Glasstone & Dolan 계열 스케일링) · 인구: {popLine}{range ? ` · 괄호는 위력 불확실성 ±${wh.uncertaintyPct}% 범위` : ''} · 피해 추정은 교육용이며 검증된 피해 모델이 아닙니다.</p>
              </>
            ) : <p className={s.muted}>{yieldKt == null ? '위력을 정하면 계산합니다.' : '계산 중…'}</p>}
          </section>

          <ReportPurchase build={buildReport} label="피해·낙진·기상 분석" />

          <section className={s.panel}>
            <h3>전 세계 재난 사건 <small>최근 7일 · USGS·GDACS 등</small></h3>
            {events.st === 'ok' && events.items.length ? (
              <ul className={s.list}>{events.items.map((e) => <li key={e.id} style={{ fontSize: 12.5 }}>{e.title} <small className={s.muted}>· {e.source}</small></li>)}</ul>
            ) : events.st === 'loading' ? <p className={s.muted}>불러오는 중…</p> : <div className={s.unavail}><b>DATA UNAVAILABLE</b> — {events.st === 'static' ? '정적판에는 재난 수집 서버가 없습니다.' : '재난 사건 서버에 연결할 수 없습니다.'}</div>}
          </section>
        </aside>

        {/* ---------- bottom: timeline + KPI ---------- */}
        <div className={s.bottom}>
          <section className={s.panel} aria-label="시뮬레이션 타임라인">
            <div className={s.timeline}>
              <button type="button" className={s.iconBtn} onClick={() => { if (phase !== 'run') return void start(); T.current.playing = !T.current.playing; setPlaying(T.current.playing); }} aria-label={playing ? '일시정지' : '재생'} disabled={yieldKt == null} data-play>
                {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <input type="range" min={0} max={1000} value={Math.round(tToS(tSec))} onChange={(e) => scrub(+e.target.value)} aria-label="폭발 후 경과 시간" style={{ width: '100%' }} disabled={yieldKt == null} />
                <div className={s.ticks} style={{ position: 'relative', height: 14 }}>{TICKS.map(([l, h]) => <span key={l} style={{ position: 'absolute', left: `${(tToS(h * 3600) / 1000) * 100}%`, transform: 'translateX(-50%)' }}>{l}</span>)}</div>
              </div>
              <select className={s.sel} value={speed} onChange={(e) => setSpeed(+e.target.value)} aria-label="재생 속도">{[0.5, 1, 2, 4].map((v) => <option key={v} value={v}>{v}×</option>)}</select>
              <button type="button" className={s.iconBtn} aria-pressed={loop} onClick={() => setLoop((v) => !v)} aria-label="반복" title="반복" style={loop ? { borderColor: 'var(--d-active)' } : undefined}><Repeat size={16} aria-hidden="true" /></button>
            </div>
          </section>
          <div className={s.kpis}>
            <div className={s.kpi}><span>폭발 위력</span><b className={s.nukeTxt}>{yieldKt != null ? fKt(yieldKt) : '—'}</b><small>{wh.yieldKt != null ? (wh.uncertaintyPct ? `±${wh.uncertaintyPct}% (공개 추정)` : '공개 기록') : '사용자 가정값'}</small></div>
            <div className={s.kpi}><span>직접 피해 반경 (5 psi)</span><b>{m ? fKm(m.E.p5) : '—'}</b><small>대부분 건물 붕괴</small></div>
            <div className={s.kpi}><span>열복사 반경 (3도 화상)</span><b className={s.warnTxt}>{m ? fKm(m.E.th) : '—'}</b><small>노출 피부 기준</small></div>
            <div className={s.kpi}><span>낙진 100 mSv 도달</span><b style={{ color: 'var(--d-fall)' }}>{m ? (m.sc.air ? '—' : derived?.reach100 ? fKm(derived.reach100) : `< 0.5 km`) : '—'}</b><small>72시간 실외 누적 · 풍하 방향</small></div>
            <div className={s.kpi}><span>영향 인구 (1 psi 반경)</span><b>{A ? fP(A.pop1) : '—'}</b><small>{popLine}</small></div>
          </div>
          <p className={s.fine} style={{ margin: 0 }}>{`분석 시각 ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · 시뮬레이션 결과는 이 브라우저에서만 계산되며 서버에 저장되지 않습니다 · 최대 ${T_MAX / 3600}시간`}</p>
        </div>
      </div>
    </DashShell>
  );
}
