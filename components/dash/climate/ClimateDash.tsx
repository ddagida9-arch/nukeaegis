'use client';
// Dashboard ② 기후위기 — observed vs projected, kept apart:
//   observed  NASA GISTEMP v4 (global temperature), NOAA Mauna Loa CO2, ERA5 reanalysis at the chosen point
//   projected IPCC AR6 SPM (global, by SSP) and CMIP6 HighResMIP via Open-Meteo at the chosen point (to 2049,
//             one high-emission forcing ≈ RCP8.5 — the UI says so when another SSP is selected)
import { useEffect, useMemo, useRef, useState } from 'react';
import { CloudRain, Droplets, Flame, Gauge, Snowflake, Sun, Tornado, Waves, Scale, Pause, Play, MapPin } from 'lucide-react';
import DashShell, { useDashTheme } from '../DashShell';
import s from '../dash.module.css';
import EChart, { chartColors } from '../EChart';
import { useGlobe } from '../useGlobe';
import { CLIMATE_MODELS, dailyByModel, dailyTime, omGet } from '@/lib/dash/om';
import { ar6Warming, ensemble, ensembleDelta, futureWindow, indicators, THRESH, type Ar6, type Indicators } from '@/lib/dash/climateCalc';
import { searchPlaces, PlaceSearchResults, type Place } from '@/lib/dash/place';
import { IS_STATIC } from '@/lib/site/config';
import ReportPurchase from '../ReportPurchase';
import ShareButton from '../ShareButton';
import { num, placeFromUrl, urlParams } from '@/lib/dash/share';
import { trackSim, type ReportContent } from '@/lib/site/siteApi';

type Hazard = 'heat' | 'flood' | 'drought' | 'wildfire' | 'typhoon' | 'sea' | 'cold' | 'air' | 'compare';
const HAZARDS: { k: Hazard; t: string; icon: typeof Sun }[] = [
  { k: 'heat', t: '폭염', icon: Sun }, { k: 'flood', t: '홍수 · 호우', icon: CloudRain }, { k: 'drought', t: '가뭄', icon: Droplets },
  { k: 'wildfire', t: '산불', icon: Flame }, { k: 'typhoon', t: '태풍', icon: Tornado }, { k: 'sea', t: '해수면 상승', icon: Waves },
  { k: 'cold', t: '한파', icon: Snowflake }, { k: 'air', t: '대기오염', icon: Gauge }, { k: 'compare', t: '기후 시나리오 비교', icon: Scale },
];
const SSPS = ['SSP1-1.9', 'SSP1-2.6', 'SSP2-4.5', 'SSP3-7.0', 'SSP5-8.5'];
const DEF: Place = { name: '서울특별시', lat: 37.5665, lon: 126.978 };
type ClimateJson = { built: string; observed: { gistemp: { name: string; unit: string; url: string; data: [number, number][] }; co2_mlo: { name: string; unit: string; url: string; data: [number, number][]; latest_month: [string, number] } }; ar6: Ar6 & { source: string; gsat: { unit: string; note: string }; gmsl_2100: { unit: string; note: string } } };
type Local = { st: 'idle' | 'loading' | 'ok' | 'err'; err?: string; base?: Indicators[]; fut?: Indicators[]; obs?: Indicators | null; win?: { start: number; end: number } };
const f1 = (v: number | null | undefined, d = 1) => (v == null ? '—' : v.toFixed(d));
const sign = (v: number | null | undefined, d = 1) => (v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(d)}`);

async function loadModels(lat: number, lon: number, start: string, end: string) {
  const vars = ['temperature_2m_max', 'temperature_2m_min', 'temperature_2m_mean', 'precipitation_sum'];
  const d = await omGet('climate', { latitude: lat.toFixed(3), longitude: lon.toFixed(3), start_date: start, end_date: end, models: CLIMATE_MODELS.join(','), daily: vars.join(',') }, 40000);
  const time = dailyTime(d), by = dailyByModel(d, vars, CLIMATE_MODELS);
  return CLIMATE_MODELS.filter((m) => by[m]).map((m) => indicators({ time, tmax: by[m].temperature_2m_max, tmin: by[m].temperature_2m_min, tmean: by[m].temperature_2m_mean, prec: by[m].precipitation_sum }));
}
async function loadObserved(lat: number, lon: number) {
  const d = await omGet('archive', { latitude: lat.toFixed(3), longitude: lon.toFixed(3), start_date: '1995-01-01', end_date: '2014-12-31', daily: 'temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum', timezone: 'GMT' }, 40000);
  const dl = (d.daily ?? {}) as Record<string, (number | null)[]>;
  return indicators({ time: dailyTime(d), tmax: dl.temperature_2m_max, tmin: dl.temperature_2m_min, tmean: dl.temperature_2m_mean, prec: dl.precipitation_sum });
}

export default function ClimateDash() {
  const { theme, toggle } = useDashTheme('light');
  const col = chartColors(theme);
  const mapEl = useRef<HTMLDivElement>(null);
  const [init] = useState(() => { const q = urlParams(); return { q, place: placeFromUrl(q) }; });   // shared link (?lat=&lon=&ssp=&year=&hz=)
  const [hz, setHz] = useState<Hazard>(() => (HAZARDS.some((h) => h.k === init.q.get('hz')) ? init.q.get('hz') as Hazard : 'heat'));
  const [ssp, setSsp] = useState(() => (SSPS.includes(init.q.get('ssp') ?? '') ? init.q.get('ssp')! : 'SSP2-4.5'));
  const [year, setYear] = useState(() => num(init.q.get('year'), 2026, 2100) ?? 2045);
  const [playing, setPlaying] = useState(false);
  const [place, setPlace] = useState<Place>(init.place ?? DEF);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Place[]>([]);
  const [cj, setCj] = useState<ClimateJson | null>(null);
  const [local, setLocal] = useState<Local>({ st: 'idle' });
  const [air, setAir] = useState<{ st: string; v?: Record<string, number | string | null>; err?: string }>({ st: 'idle' });
  const [ev, setEv] = useState<{ st: string; items: { id: string | number; title: string; occurred_at: string; lat: number | null; lon: number | null; source: string }[] }>({ st: 'idle', items: [] });
  const marker = useRef<unknown>(null);
  const { eng, ready, warn, cursor } = useGlobe(mapEl, { onClick: (p) => choose({ name: `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`, lat: p.lat, lon: p.lon }) });

  useEffect(() => { fetch('/data/climate.json').then((r) => r.json()).then(setCj).catch(() => setCj(null)); }, []);
  useEffect(() => { if (ready && init.place) void eng.current?.flyTo({ lat: init.place.lat, lon: init.place.lon, kind: 'place' }, { range: 1_800_000, pitch: -70 }); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (p: Place) => { setPlace(p); setHits([]); setQ(''); void eng.current?.flyTo({ lat: p.lat, lon: p.lon, kind: 'place' }, { range: 1_800_000, pitch: -70 }); };

  /* marker for the chosen place */
  useEffect(() => {
    const e = eng.current;
    if (!e || !ready) return;
    const C = e.C;
    if (marker.current) e.v.entities.remove(marker.current as never);
    marker.current = e.v.entities.add({ position: C.Cartesian3.fromDegrees(place.lon, place.lat), point: { pixelSize: 12, color: C.Color.fromCssColorString('#0b5cd6'), outlineColor: C.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY }, label: { text: place.name, font: '13px sans-serif', pixelOffset: new C.Cartesian2(0, -20), fillColor: C.Color.WHITE, showBackground: true, backgroundColor: C.Color.fromCssColorString('rgba(11,26,51,0.75)'), disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    e.v.scene.requestRender();
  }, [place, ready, eng]);

  /* local projections: model baseline 1995–2014 + ERA5 observed once per place; future window per year */
  const baseKey = `${place.lat.toFixed(3)},${place.lon.toFixed(3)}`;
  const [base, setBase] = useState<{ key: string; st: string; err?: string; base?: Indicators[]; obs?: Indicators | null }>({ key: '', st: 'idle' });
  useEffect(() => {
    let off = false;
    setBase({ key: baseKey, st: 'loading' });
    Promise.all([loadModels(place.lat, place.lon, '1995-01-01', '2014-12-31'), loadObserved(place.lat, place.lon).catch(() => null)])
      .then(([b, o]) => { if (!off) setBase({ key: baseKey, st: b.length ? 'ok' : 'err', base: b, obs: o, err: b.length ? undefined : '모델 자료 없음' }); })
      .catch((e) => { if (!off) setBase({ key: baseKey, st: 'err', err: (e as Error).message }); });
    return () => { off = true; };
  }, [baseKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const win = futureWindow(year);
    if (!win) { setLocal({ st: 'idle' }); return; }
    if (base.st !== 'ok') { setLocal({ st: base.st === 'err' ? 'err' : 'loading', err: base.err }); return; }
    let off = false;
    setLocal({ st: 'loading' });
    const t = setTimeout(() => {
      loadModels(place.lat, place.lon, `${win.start}-01-01`, `${win.end}-12-31`)
        .then((fut) => { if (!off) setLocal({ st: 'ok', base: base.base, fut, obs: base.obs, win }); })
        .catch((e) => { if (!off) setLocal({ st: 'err', err: (e as Error).message }); });
    }, 350);
    return () => { off = true; clearTimeout(t); };
  }, [year, base]); // eslint-disable-line react-hooks/exhaustive-deps

  /* air quality (current, CAMS model) and hazard events (server edition) */
  useEffect(() => {
    if (hz !== 'air') return;
    let off = false;
    setAir({ st: 'loading' });
    omGet('air', { latitude: place.lat.toFixed(3), longitude: place.lon.toFixed(3), current: 'pm10,pm2_5,ozone,nitrogen_dioxide,us_aqi', timezone: 'GMT' })
      .then((d) => { if (!off) setAir({ st: 'ok', v: (d.current ?? {}) as Record<string, number | string | null> }); })
      .catch((e) => { if (!off) setAir({ st: 'err', err: (e as Error).message }); });
    return () => { off = true; };
  }, [hz, place]);
  useEffect(() => {
    if (hz !== 'wildfire' && hz !== 'typhoon') return;
    if (IS_STATIC) { setEv({ st: 'static', items: [] }); return; }
    let off = false;
    setEv({ st: 'loading', items: [] });
    import('@/lib/monitor/client').then(({ api }) => api.events({ hours: 720, category: [hz === 'wildfire' ? 'wildfire' : 'tropical_cyclone'] }))
      .then((r) => { if (!off) setEv({ st: 'ok', items: r.items.slice(0, 12).map((e) => ({ id: e.id, title: e.title, occurred_at: e.occurred_at, lat: e.lat, lon: e.lon, source: e.source_name ?? e.source })) }); })
      .catch(() => { if (!off) setEv({ st: 'err', items: [] }); });
    return () => { off = true; };
  }, [hz]);

  /* year playback */
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setYear((y) => { if (y >= 2100) { setPlaying(false); return 2100; } return y + 1; }), 900);
    return () => clearInterval(t);
  }, [playing]);

  /* ---------- derived ---------- */
  const L = local.st === 'ok' && local.base && local.fut ? local : null;
  const d = useMemo(() => {
    if (!L) return null;
    const b = L.base!, fu = L.fut!;
    const pick = (k: keyof Indicators) => [b.map((x) => x[k] as number | null), fu.map((x) => x[k] as number | null)] as const;
    const del = (k: keyof Indicators, rel = false) => { const [x, y] = pick(k); return ensembleDelta(x, y, rel); };
    const ens = (arr: Indicators[], k: keyof Indicators) => ensemble(arr.map((x) => x[k] as number | null));
    return {
      dT: del('tmean'), heat: { b: ens(b, 'heat'), f: ens(fu, 'heat') }, tropical: { b: ens(b, 'tropical'), f: ens(fu, 'tropical') }, cold: { b: ens(b, 'cold'), f: ens(fu, 'cold') },
      heavy: { b: ens(b, 'heavy'), f: ens(fu, 'heavy') }, dry: { b: ens(b, 'dryRun'), f: ens(fu, 'dryRun') }, dP: del('precip', true),
      months: Array.from({ length: 12 }, (_, i) => [ensemble(b.map((x) => x.heatByMonth?.[i] ?? null))?.mean ?? 0, ensemble(fu.map((x) => x.heatByMonth?.[i] ?? null))?.mean ?? 0]),
    };
  }, [L]);
  const warm = cj ? ar6Warming(cj.ar6, ssp, year) : null;
  useEffect(() => { if (base.st === 'ok') trackSim('sim_climate'); }, [base.st, base.key]);   // count only
  const winTxt = local.win ? `${local.win.start}–${local.win.end}` : '';
  const localNote = year > 2049 ? `${year}년 지점 전망 없음 — Open-Meteo CMIP6 자료는 2049년까지입니다. 전지구 값(IPCC AR6)만 표시합니다.` : null;
  const sspNote = ssp !== 'SSP5-8.5' && year <= 2049 ? `지점 전망은 고배출(RCP8.5에 가까운) HighResMIP 모델만 제공됩니다 — 선택한 ${ssp}와 다른 시나리오입니다.` : null;

  const ux = (opt: Record<string, unknown>) => ({ textStyle: { color: col.text }, grid: { left: 40, right: 12, top: 46, bottom: 24 }, tooltip: { trigger: 'axis' }, ...opt });
  const monthChart = d ? ux({
    legend: { top: 0, textStyle: { color: col.text, fontSize: 11 } },
    xAxis: { type: 'category', data: Array.from({ length: 12 }, (_, i) => `${i + 1}월`), axisLabel: { color: col.text }, axisLine: { lineStyle: { color: col.line } } },
    yAxis: { type: 'value', name: '일', axisLabel: { color: col.text }, splitLine: { lineStyle: { color: col.line } } },
    series: [
      ...(local.obs?.heatByMonth ? [{ name: '관측 ERA5 1995–2014', type: 'bar', data: local.obs.heatByMonth.map((v) => +v.toFixed(2)), itemStyle: { color: col.b } }] : []),
      { name: '모델 과거 1995–2014', type: 'bar', data: d.months.map((m) => +m[0].toFixed(2)), itemStyle: { color: col.a, opacity: 0.45 } },
      { name: `모델 전망 ${winTxt}`, type: 'bar', data: d.months.map((m) => +m[1].toFixed(2)), itemStyle: { color: col.d } },
    ],
  }) : null;
  const gisChart = cj ? ux({
    xAxis: { type: 'category', data: cj.observed.gistemp.data.filter(([y]) => y >= 1950).map(([y]) => y), axisLabel: { color: col.text }, axisLine: { lineStyle: { color: col.line } } },
    yAxis: { type: 'value', name: '°C', axisLabel: { color: col.text }, splitLine: { lineStyle: { color: col.line } } },
    series: [{ name: '전지구 기온 편차 (1951–1980 대비)', type: 'bar', data: cj.observed.gistemp.data.filter(([y]) => y >= 1950).map(([, v]) => ({ value: v, itemStyle: { color: v >= 0 ? col.d : col.a } })) }],
  }) : null;
  const sspChart = cj ? ux({
    grid: { left: 36, right: 12, top: 56, bottom: 24 },
    legend: { top: 0, textStyle: { color: col.text, fontSize: 11 } },
    xAxis: { type: 'category', data: SSPS, axisLabel: { color: col.text, fontSize: 10 }, axisLine: { lineStyle: { color: col.line } } },
    yAxis: { type: 'value', name: '°C', axisLabel: { color: col.text }, splitLine: { lineStyle: { color: col.line } } },
    series: [
      { name: '2041–2060 (최적 추정)', type: 'bar', data: SSPS.map((k) => ({ value: cj.ar6.gsat.ssp[k]['2041-2060'] as number, itemStyle: { color: col.c, opacity: k === ssp ? 1 : 0.55 } })) },
      { name: '2081–2100 (최적 추정)', type: 'bar', data: SSPS.map((k) => ({ value: (cj.ar6.gsat.ssp[k]['2081-2100'] as number[])[0], itemStyle: { color: col.d, opacity: k === ssp ? 1 : 0.55 } })) },
      { name: '2081–2100 범위 (5–95%)', type: 'line', data: SSPS.map((k) => (cj.ar6.gsat.ssp[k]['2081-2100'] as number[])[2]), lineStyle: { opacity: 0 }, symbol: 'triangle', symbolSize: 7, itemStyle: { color: col.text } },
    ],
  }) : null;

  const buildReport = (): ReportContent | null => {
    if (!cj) return null;
    const sections: ReportContent['sections'] = [
      { heading: '분석 조건', rows: [['지점', `${place.name} (${place.lat.toFixed(4)}, ${place.lon.toFixed(4)})`], ['시나리오', ssp], ['목표 연도', String(year)]] },
      { heading: '전지구 전망 (IPCC AR6)', rows: [
        ['기온 상승 (1850–1900 대비)', warm ? `+${warm.best.toFixed(1)}°C · ${warm.period}${warm.lo != null ? ` · 범위 ${warm.lo}–${warm.hi}°C` : ''}` : `${year}년은 IPCC 표의 기간 밖 (보간하지 않음)`],
        ...SSPS.map((k) => { const v = cj.ar6.gmsl_2100.ssp[k]; return [`해수면 2100 · ${k}`, `${v[0]} m (${v[1]}–${v[2]} m)`] as [string, string]; }),
      ], notes: [cj.ar6.source] },
      { heading: '관측 (전지구)', rows: [
        ['기온 편차 (NASA GISTEMP, 1951–1980 대비)', `+${cj.observed.gistemp.data.at(-1)![1].toFixed(2)}°C (${cj.observed.gistemp.data.at(-1)![0]}년)`],
        ['CO₂ 농도 (NOAA 마우나로아)', `${cj.observed.co2_mlo.latest_month[1]} ppm (${cj.observed.co2_mlo.latest_month[0]})`]] },
    ];
    if (d) sections.push({ heading: `지점 전망 ${winTxt} vs 1995–2014 (CMIP6 HighResMIP ${CLIMATE_MODELS.length}개 모델)`, rows: [
      ['연평균 기온 변화', `${sign(d.dT?.mean)}°C (모델 범위 ${sign(d.dT?.min)}~${sign(d.dT?.max)})`],
      [`폭염일 (일 최고 ≥${THRESH.heat}°C)`, `${f1(d.heat.b?.mean)} → ${f1(d.heat.f?.mean)}일/년`],
      [`열대야 (일 최저 ≥${THRESH.tropical}°C)`, `${f1(d.tropical.b?.mean)} → ${f1(d.tropical.f?.mean)}일/년`],
      [`한파일 (일 최저 ≤${THRESH.cold}°C)`, `${f1(d.cold.b?.mean)} → ${f1(d.cold.f?.mean)}일/년`],
      [`호우일 (일 강수 ≥${THRESH.heavy} mm)`, `${f1(d.heavy.b?.mean, 2)} → ${f1(d.heavy.f?.mean, 2)}일/년`],
      ['가장 긴 무강수 연속일', `${f1(d.dry.b?.mean)} → ${f1(d.dry.f?.mean)}일`],
      ['연 강수량 변화', `${sign(d.dP?.mean, 0)}% (모델 범위 ${sign(d.dP?.min, 0)}~${sign(d.dP?.max, 0)}%)`],
      ...(local.obs ? [['ERA5 관측 폭염일 1995–2014', `${f1(local.obs.heat)}일/년`] as [string, string]] : []),
    ], notes: sspNote ? [sspNote] : [] });
    else sections.push({ heading: '지점 전망', rows: [['상태', localNote ?? '지점 기후 자료를 받지 못했습니다 (DATA UNAVAILABLE)']] });
    return {
      kind: 'climate', title: `${place.name} 기후위기 분석 — ${ssp}, ${year}년`, subtitle: '관측과 전망을 구분한 교육용 기후 분석',
      generated_at: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', sections,
      sources: ['IPCC AR6 WGI Summary for Policymakers (2021)', 'NASA GISTEMP v4', 'NOAA GML Mauna Loa CO₂', 'Open-Meteo Climate API (CMIP6 HighResMIP, CC BY 4.0)', 'Open-Meteo Historical (ERA5, CC BY 4.0)'],
      caveats: ['지점 전망은 2049년까지이며 고배출(RCP8.5에 가까운) 강제력 모델 하나뿐입니다.', 'IPCC 값은 발표된 기간에만 쓰며 연도 사이를 보간하지 않습니다.', '해수면은 전지구 평균이며 지점 값이 아닙니다.'],
    };
  };
  const metric = (label: string, value: string, sub: string, cls = '') => (
    <div className={s.kpi}><span>{label}</span><b className={cls}>{value}</b><small>{sub}</small></div>
  );

  return (
    <DashShell active="climate" theme={theme} onTheme={toggle} subtitle="Global Climate Intelligence · 관측과 전망 구분">
      <div className={s.body}>
        <aside className={s.left} aria-label="기후재난과 시나리오">
          <section className={s.panel}>
            <h2>기후재난 메뉴 <small>지점·전지구</small></h2>
            <div className={s.menu} role="group" aria-label="기후재난">
              {HAZARDS.map((h) => { const I = h.icon; return <button key={h.k} type="button" aria-pressed={hz === h.k} onClick={() => setHz(h.k)} data-hazard={h.k}><I size={18} aria-hidden="true" />{h.t}</button>; })}
            </div>
          </section>
          <section className={s.panel}>
            <h3>시나리오 설정</h3>
            <label style={{ display: 'grid', gap: 4, fontSize: 12.5 }}>온실가스 시나리오 (IPCC AR6 SSP)
              <select className={s.sel} value={ssp} onChange={(e) => setSsp(e.target.value)} data-ssp>{SSPS.map((k) => <option key={k}>{k}</option>)}</select>
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12.5, marginTop: 10 }}>분석 연도 <b style={{ fontSize: 22 }}>{year}</b>
              <input type="range" min={2026} max={2100} value={year} onChange={(e) => setYear(+e.target.value)} aria-label="분석 연도" data-year />
            </label>
            <div className={s.ticks}><span>2026</span><span>2050</span><span>2100</span></div>
            <p className={s.fine}>전지구 기온 전망은 IPCC가 발표한 기간(2041–2060, 2081–2100)의 값만 씁니다. 그 사이 연도는 보간하지 않습니다.</p>
          </section>
          <section className={s.panel}>
            <h3>위치 <small>지구본을 눌러도 됩니다</small></h3>
            <form onSubmit={async (e) => { e.preventDefault(); try { const r = await searchPlaces(q); if (r.length === 1) choose(r[0]); else setHits(r); } catch { setHits([]); } }} style={{ display: 'flex', gap: 6 }}>
              <input className={s.inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder="도시, 국가 또는 위도, 경도" aria-label="위치 검색" />
              <button type="submit" className={s.btn}>검색</button>
            </form>
            <PlaceSearchResults items={hits} onPick={choose} cls={s.list} />
          </section>
        </aside>

        <section className={s.center} aria-label="3D 지구본">
          <div ref={mapEl} className={s.map} />
          <div className={s.mapTag}>{warn === 'noToken' && <span className={`${s.badge} ${s.badgeWarn}`}>지도 토큰 없음 — 저해상도 지도</span>}</div>
          <div className={s.mapNote}>지구본 색은 위성 영상입니다. 기후 위험을 칠한 지도가 아닙니다 — 지점을 눌러 그곳의 자료를 봅니다.</div>
          <div className={s.coord}>{cursor ? `위도 ${cursor.lat.toFixed(4)}° 경도 ${cursor.lon.toFixed(4)}°` : '—'}</div>
        </section>

        <aside className={s.right} aria-label="지점 분석">
          <section className={s.panel}>
            <h2><span><MapPin size={16} aria-hidden="true" /> {place.name}</span><small>{place.lat.toFixed(4)}°, {place.lon.toFixed(4)}°</small></h2>
            {localNote && <div className={s.unavail} data-local-note><b>범위 밖</b> — {localNote}</div>}
            {sspNote && <p className={`${s.fine} ${s.warnTxt}`} data-ssp-note>{sspNote}</p>}
            {!localNote && (local.st === 'loading' || base.st === 'loading') && <p className={s.muted}>CMIP6 모델 자료를 불러오는 중…</p>}
            {!localNote && local.st === 'err' && <div className={s.unavail} data-local-unavailable><b>DATA UNAVAILABLE</b> — 지점 기후 자료(Open-Meteo)에 연결할 수 없습니다: {local.err}</div>}
            {d && (
              <div className={s.grid2} data-local-ok>
                <div><small className={s.muted}>연평균 기온 변화</small><div className={s.big} style={{ fontSize: 24 }}>{sign(d.dT?.mean)}°C</div><small className={s.muted}>모델 범위 {sign(d.dT?.min)}~{sign(d.dT?.max)}</small></div>
                <div><small className={s.muted}>폭염일 (≥{THRESH.heat}°C)</small><div className={s.big} style={{ fontSize: 24 }}>{f1(d.heat.f?.mean)}일</div><small className={s.muted}>과거 {f1(d.heat.b?.mean)}일/년</small></div>
                <div><small className={s.muted}>연 강수량 변화</small><div className={s.big} style={{ fontSize: 24 }}>{sign(d.dP?.mean, 0)}%</div><small className={s.muted}>모델 범위 {sign(d.dP?.min, 0)}~{sign(d.dP?.max, 0)}%</small></div>
                <div><small className={s.muted}>전지구 해수면 (2100)</small><div className={s.big} style={{ fontSize: 24 }}>+{cj?.ar6.gmsl_2100.ssp[ssp][0] ?? '—'} m</div><small className={s.muted}>{ssp} · IPCC AR6 (지점값 아님)</small></div>
              </div>
            )}
            {d && <p className={s.fine}>모델 전망 {winTxt} vs 모델 과거 1995–2014 · CMIP6 HighResMIP {CLIMATE_MODELS.length}개 모델 평균(범위=모델 간 최소–최대) · Open-Meteo Climate API (CC BY 4.0)</p>}
          </section>

          {hz === 'heat' && monthChart && (
            <section className={s.panel}><h3>월별 폭염일수 <small>일/년, 일 최고 ≥{THRESH.heat}°C</small></h3><EChart option={monthChart} className={s.chart} label="월별 폭염일수 비교 차트" />
              <p className={s.fine}>열대야(일 최저 ≥{THRESH.tropical}°C): 과거 {f1(d!.tropical.b?.mean)}일 → 전망 {f1(d!.tropical.f?.mean)}일/년{local.obs ? ` · ERA5 관측 폭염 ${f1(local.obs.heat)}일/년` : ''}</p></section>
          )}
          {hz === 'cold' && d && (
            <section className={s.panel}><h3>한파 <small>일 최저 ≤{THRESH.cold}°C</small></h3>
              <dl className={s.kv}><dt>모델 과거 1995–2014</dt><dd>{f1(d.cold.b?.mean)}일/년</dd><dt>모델 전망 {winTxt}</dt><dd>{f1(d.cold.f?.mean)}일/년</dd>{local.obs && <><dt>ERA5 관측 1995–2014</dt><dd>{f1(local.obs.cold)}일/년</dd></>}</dl></section>
          )}
          {hz === 'flood' && d && (
            <section className={s.panel}><h3>호우 <small>일 강수 ≥{THRESH.heavy} mm</small></h3>
              <dl className={s.kv}><dt>모델 과거</dt><dd>{f1(d.heavy.b?.mean, 2)}일/년</dd><dt>모델 전망 {winTxt}</dt><dd>{f1(d.heavy.f?.mean, 2)}일/년</dd><dt>연 강수량 변화</dt><dd>{sign(d.dP?.mean, 0)}%</dd>{local.obs && <><dt>ERA5 관측 호우일</dt><dd>{f1(local.obs.heavy, 2)}일/년</dd></>}</dl>
              <p className={s.fine}>하천 범람·침수 지도는 연결되어 있지 않습니다. 강수 지표만 보여 줍니다.</p></section>
          )}
          {hz === 'drought' && d && (
            <section className={s.panel}><h3>가뭄 지표 <small>가장 긴 무강수(&lt;1 mm) 연속일</small></h3>
              <dl className={s.kv}><dt>모델 과거</dt><dd>{f1(d.dry.b?.mean)}일</dd><dt>모델 전망 {winTxt}</dt><dd>{f1(d.dry.f?.mean)}일</dd><dt>연 강수량 변화</dt><dd>{sign(d.dP?.mean, 0)}%</dd></dl>
              <p className={s.fine}>토양수분·가뭄지수(SPEI 등)는 연결되어 있지 않습니다.</p></section>
          )}
          {hz === 'sea' && cj && (
            <section className={s.panel} data-sea><h3>전지구 평균 해수면 상승 <small>2100년, {cj.ar6.gmsl_2100.unit}</small></h3>
              <ul className={s.list}>{SSPS.map((k) => { const v = cj.ar6.gmsl_2100.ssp[k]; return (
                <li key={k} className={s.rankRow} style={{ gridTemplateColumns: '72px minmax(0,1fr) 128px' }}><span style={{ textAlign: 'left', fontWeight: k === ssp ? 700 : 400, color: 'inherit' }}>{k}</span>
                  <div className={s.bar}><i style={{ left: `${(v[1] / 1.1) * 100}%`, width: `${((v[2] - v[1]) / 1.1) * 100}%`, background: k === ssp ? 'var(--d-active)' : 'var(--d-text2)' }} /></div><em>{v[0]} m ({v[1]}–{v[2]})</em></li>); })}</ul>
              <p className={s.fine}>{cj.ar6.gmsl_2100.note} · {cj.ar6.source}. 지역별 해수면 전망(NASA AR6 도구)은 연결되어 있지 않습니다.</p></section>
          )}
          {hz === 'air' && (
            <section className={s.panel} data-air={air.st}><h3>대기질 현재 <small>CAMS 모델 값 (관측소 실측 아님)</small></h3>
              {air.st === 'ok' && air.v ? (
                <dl className={s.kv}><dt>PM2.5</dt><dd>{air.v.pm2_5 ?? '—'} µg/m³</dd><dt>PM10</dt><dd>{air.v.pm10 ?? '—'} µg/m³</dd><dt>오존</dt><dd>{air.v.ozone ?? '—'} µg/m³</dd><dt>이산화질소</dt><dd>{air.v.nitrogen_dioxide ?? '—'} µg/m³</dd><dt>US AQI</dt><dd>{air.v.us_aqi ?? '—'}</dd><dt>기준 시각</dt><dd>{String(air.v.time ?? '—')} UTC</dd></dl>
              ) : air.st === 'loading' ? <p className={s.muted}>불러오는 중…</p> : <div className={s.unavail}><b>DATA UNAVAILABLE</b> — 대기질 자료에 연결할 수 없습니다 {air.err ? `(${air.err})` : ''}</div>}
              <p className={s.fine}>Open-Meteo Air Quality (Copernicus CAMS, CC BY 4.0). 미래 대기오염 전망은 제공하지 않습니다.</p></section>
          )}
          {(hz === 'wildfire' || hz === 'typhoon') && (
            <section className={s.panel} data-events={ev.st}><h3>{hz === 'wildfire' ? '산불 탐지 (NASA FIRMS)' : '열대저기압 (GDACS)'} <small>최근 30일 · 관측·발표</small></h3>
              {ev.st === 'ok' && ev.items.length ? <ul className={s.list}>{ev.items.map((e) => <li key={e.id} style={{ fontSize: 12.5 }}>{e.title} <small className={s.muted}>· {e.source} · {e.occurred_at.slice(0, 10)}</small></li>)}</ul>
                : ev.st === 'loading' ? <p className={s.muted}>불러오는 중…</p>
                : <div className={s.unavail}><b>DATA UNAVAILABLE</b> — {ev.st === 'static' ? '정적판에는 재난 수집 서버가 없습니다.' : ev.st === 'ok' ? '최근 30일 사건이 수집되지 않았습니다 (자료원 미연결 또는 사건 없음 — 통합 상황실 관리자 화면에서 연결 상태 확인).' : '재난 사건 서버에 연결할 수 없습니다.'}</div>}
              <p className={s.fine}>{hz === 'wildfire' ? '미래 산불 위험(화재기상지수) 전망은 연결되어 있지 않습니다.' : '태풍 빈도·강도의 지점별 미래 전망은 연결되어 있지 않습니다.'}</p></section>
          )}

          <section className={s.panel} data-ar6>
            <h3>전지구 기온 전망 <small>IPCC AR6 · {ssp}</small></h3>
            {warm ? <><div className={s.big} data-ar6-value>+{warm.best.toFixed(1)}°C</div><p className={s.muted} style={{ margin: 0 }}>{warm.period} 평균, 1850–1900 대비{warm.lo != null ? ` · 매우 가능성 높은 범위 ${warm.lo}–${warm.hi}°C` : ' · 범위는 이 앱에 미수록'}</p></>
              : <div className={s.unavail}><b>기간 밖</b> — {year}년은 IPCC SPM 표의 기간(2041–2060, 2081–2100)에 들지 않아 값을 표시하지 않습니다 (보간 안 함).</div>}
            {sspChart && <EChart option={sspChart} className={s.chart} label="SSP 시나리오별 전지구 기온 상승 비교" />}
            <p className={s.fine}>{cj?.ar6.source}</p>
          </section>
          <ReportPurchase build={buildReport} label="지점 전망·IPCC·관측 요약" />
        </aside>

        <div className={s.bottom}>
          <section className={s.panel}>
            <div className={s.timeline}>
              <button type="button" className={s.iconBtn} onClick={() => setPlaying((p) => !p)} aria-label={playing ? '일시정지' : '연도 재생'}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}</button>
              <span style={{ fontWeight: 800, fontSize: 18, minWidth: 48 }}>{year}</span>
              <input type="range" min={2026} max={2100} value={year} onChange={(e) => setYear(+e.target.value)} aria-label="연도" />
              <button type="button" className={s.btn} onClick={() => setYear(2026)}>현재 시점</button>
              <ShareButton params={() => ({ lat: place.lat.toFixed(4), lon: place.lon.toFixed(4), name: place.name, ssp, year, hz })} />
            </div>
          </section>
          <div className={s.kpis}>
            {metric('관측 전지구 기온 편차', cj ? `+${cj.observed.gistemp.data.at(-1)![1].toFixed(2)}°C` : '—', cj ? `${cj.observed.gistemp.data.at(-1)![0]}년 · NASA GISTEMP (1951–1980 대비)` : '', s.nukeTxt)}
            {metric('관측 CO₂ 농도', cj ? `${cj.observed.co2_mlo.latest_month[1]} ppm` : '—', cj ? `${cj.observed.co2_mlo.latest_month[0]} 월평균 · NOAA 마우나로아` : '')}
            {metric('전망 기온 상승', warm ? `+${warm.best.toFixed(1)}°C` : '—', warm ? `${ssp} · ${warm.period}` : `${ssp} · ${year}년 기간 밖`, s.warnTxt)}
            {metric('지점 폭염일 전망', d ? `${f1(d.heat.f?.mean)}일` : '—', d ? `${winTxt} · 과거 ${f1(d.heat.b?.mean)}일` : localNote ? '2049년 이후 없음' : '자료 대기')}
            {metric('전지구 해수면 2100', cj ? `+${cj.ar6.gmsl_2100.ssp[ssp][0]} m` : '—', `${ssp} 중앙값 · 1995–2014 대비`)}
          </div>
          {gisChart && hz === 'compare' && <section className={s.panel}><h3>관측 전지구 기온 편차 <small>NASA GISTEMP v4 · 1950–{cj!.observed.gistemp.data.at(-1)![0]}</small></h3><EChart option={gisChart} className={s.chart} label="관측 전지구 기온 편차 차트" /></section>}
        </div>
      </div>
    </DashShell>
  );
}
