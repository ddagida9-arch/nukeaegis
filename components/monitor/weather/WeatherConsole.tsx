'use client';
// Right-hand "기상 통합 제어 패널" for the situation room. Observation, analysis and forecast values are shown in
// separate, labelled blocks with their observation / issue / valid / collection times.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './weather.module.css';
import type { EarthEngine } from '@/components/earth/engine';
import Icon from '@/components/earth/Icon';
import { api, ApiError } from '@/lib/monitor/client';
import type { Alerts, Current, Forecast, GridBlock, Runs, ScalarField, WindField, WxStatus } from '@/lib/monitor/weatherTypes';
import { css, PRECIP, PRESSURE, SCALES, TEMP, ticks, WIND, type Scale } from './colormaps';
import { WeatherLayer } from './WeatherLayer';

type Tab = 'now' | 'dir' | 'speed' | 'temp' | 'pres' | 'rain' | 'alt' | 'time' | 'warn';
type Lang = 'ko' | 'en';
type ScalarId = 'speed10' | 't2m_c' | 'msl_hpa' | 'tp_mm' | 'gust_ms' | null;
export type WxPoint = { lat: number; lon: number; name?: string };

const T = {
  ko: {
    title: '기상 통합 제어', tabs: { now: '실시간 기상', dir: '풍향', speed: '풍속', temp: '기온', pres: '기압', rain: '강수', alt: '고도', time: '예보시간', warn: '기상특보' },
    obs: '관측', ana: '실황 분석', fc: '예보', observed: '관측 시각', issued: '발표 시각', base: '기준 시각', valid: '대상 시각', collected: '수집 시각', run: '모델 실행',
    station: '관측소', dist: '거리', notAvail: '제공되지 않는 항목', pick: '지도를 누르거나 도시·좌표를 검색하면 그 지점의 기상을 보여줍니다.',
    showMap: '지도에 표시', arrows: '풍향 화살표', flow: '바람 입자 흐름', stations: 'AWS 관측소 기온', legend: '범례',
    needBackend: '기상청·ECMWF 기능은 전체 백엔드에서 동작합니다.', noRun: 'ECMWF 예보장이 아직 수집되지 않았습니다.',
    play: '재생', stop: '정지', step: '예보', modelNote: 'ECMWF 예보장입니다. 관측값으로 표시하지 않습니다.',
    warnNone: '현재 발효 중인 특보가 없습니다.', warnSnapshot: '특보현황 조회 시각', level: '수준', cmd: '명령', region: '구역',
    keyMissing: 'API 키 미설정', ok: '정상', error: '오류', sources: '기상 데이터 소스',
    tempUnit: '°C', speedUnit: 'm/s', precipNote: '예보 시작 시점부터 누적된 강수량입니다.', presNote: '해면기압(hPa)', gust: '최대 돌풍',
    dirNote: '화살표는 바람이 불어가는 방향, 색은 풍속입니다. 확대하면 화살표 간격이 자동으로 촘촘해집니다.',
    altNote: '선택한 고도의 바람이 화살표·입자·풍속 색에 적용됩니다.',
  },
  en: {
    title: 'Weather control', tabs: { now: 'Now', dir: 'Direction', speed: 'Speed', temp: 'Temp', pres: 'Pressure', rain: 'Precip', alt: 'Altitude', time: 'Time', warn: 'Warnings' },
    obs: 'Observation', ana: 'Nowcast analysis', fc: 'Forecast', observed: 'Observed', issued: 'Issued', base: 'Base time', valid: 'Valid', collected: 'Collected', run: 'Model run',
    station: 'Station', dist: 'Distance', notAvail: 'Not available', pick: 'Click the map or search a city / coordinates to see its weather.',
    showMap: 'Show on map', arrows: 'Wind arrows', flow: 'Wind particles', stations: 'AWS station temperature', legend: 'Legend',
    needBackend: 'KMA and ECMWF features need the full backend.', noRun: 'No ECMWF forecast has been collected yet.',
    play: 'Play', stop: 'Stop', step: 'Forecast', modelNote: 'ECMWF forecast fields — never shown as observations.',
    warnNone: 'No warnings in force.', warnSnapshot: 'Snapshot', level: 'Level', cmd: 'Command', region: 'Zone',
    keyMissing: 'API key missing', ok: 'OK', error: 'Error', sources: 'Weather sources',
    tempUnit: '°C', speedUnit: 'm/s', precipNote: 'Accumulated since the start of the forecast run.', presNote: 'Mean sea-level pressure (hPa)', gust: 'Max gust',
    dirNote: 'Arrows point where the wind blows to; colour is speed. Spacing tightens automatically as you zoom in.',
    altNote: 'The selected level drives arrows, particles and the speed colours.',
  },
};

const fmt = (iso: string | null | undefined, tz: 'Asia/Seoul' | 'UTC' = 'Asia/Seoul') =>
  iso ? new Intl.DateTimeFormat('ko-KR', { timeZone: tz, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + (tz === 'UTC' ? 'Z' : '') : '—';
const n1 = (v: number | null | undefined, u = '') => (v == null ? '—' : `${(Math.round(v * 10) / 10).toFixed(1)}${u}`);
const compass = (d: number | null | undefined) => (d == null ? '' : ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][Math.round(d / 45) % 8]);

export default function WeatherConsole({ eng, active, lang, point, className = '', draw = false, fieldOn = true, stationsOn = true }: {
  eng: EarthEngine | null; active: boolean; lang: Lang; point: WxPoint | null; className?: string;
  /** integrated screen: keep the map layers drawn while the panel is hidden */ draw?: boolean;
  /** integrated screen layer switches */ fieldOn?: boolean; stationsOn?: boolean;
}) {
  const t = T[lang];
  const on = active || draw;
  const layer = useRef<WeatherLayer | null>(null);
  const [tab, setTab] = useState<Tab>('now');
  const [runs, setRuns] = useState<Runs | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [level, setLevel] = useState('10m');
  const [scalar, setScalar] = useState<ScalarId>('speed10');
  const [showArrows, setShowArrows] = useState(true);
  const [showFlow, setShowFlow] = useState(false);
  const [showStations, setShowStations] = useState(true);
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [status, setStatus] = useState<WxStatus | null>(null);
  const [cur, setCur] = useState<Current | null>(null);
  const [fc, setFc] = useState<Forecast | null>(null);
  const [err, setErr] = useState('');
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState(0); // bumps on camera moveEnd
  const [loading, setLoading] = useState(false);

  const step = runs?.times[stepIdx]?.step_h;
  const validAt = runs?.times[stepIdx]?.valid_at;

  /* ---------------- layer lifecycle ---------------- */
  useEffect(() => {
    if (!eng || !on) return;
    const L = new WeatherLayer(eng);
    layer.current = L;
    const off = eng.v.camera.moveEnd.addEventListener(() => setView((x) => x + 1));
    return () => {
      off();
      L.clear();
      L.destroy();
      layer.current = null;
      eng.v.scene.requestRenderMode = true;
    };
  }, [eng, on]);

  /* ---------------- data: runs, alerts, status ---------------- */
  const loadMeta = useCallback(async () => {
    try {
      const r = await api.wx.runs();
      setRuns(r);
      setErr('');
      if (r.times.length) {
        const now = Date.now();
        let best = 0;
        r.times.forEach((x, i) => {
          if (Math.abs(Date.parse(x.valid_at) - now) < Math.abs(Date.parse(r.times[best].valid_at) - now)) best = i;
        });
        setStepIdx((cur) => (cur === 0 ? best : Math.min(cur, r.times.length - 1)));
      }
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 503 ? t.needBackend : (e as Error).message);
    }
    api.wx.alerts().then(setAlerts).catch(() => setAlerts(null));
    api.wx.status().then(setStatus).catch(() => setStatus(null));
  }, [t.needBackend]);
  useEffect(() => {
    if (!on) return;
    loadMeta();
    const a = setInterval(() => api.wx.alerts().then(setAlerts).catch(() => {}), 60_000);
    const r = setInterval(loadMeta, 600_000);
    return () => {
      clearInterval(a);
      clearInterval(r);
    };
  }, [on, loadMeta]);

  /* ---------------- data: point ---------------- */
  useEffect(() => {
    if (!active || !point) return;
    setCur(null);
    setFc(null);
    layer.current?.mark(point.lat, point.lon);
    api.wx.current(point.lat, point.lon).then(setCur).catch((e) => setErr((e as Error).message));
    api.wx.forecast(point.lat, point.lon, 48).then(setFc).catch(() => setFc(null));
    setTab('now');
  }, [active, point]);

  /* ---------------- map layers ---------------- */
  const viewBox = useCallback(() => {
    if (!eng) return { bbox: undefined as string | undefined, h: 2e7 };
    const r = eng.v.camera.computeViewRectangle();
    const h = eng.v.camera.positionCartographic.height;
    if (!r || h > 9e6) return { bbox: undefined, h };
    const d = eng.C.Math.toDegrees;
    let w = d(r.west), e = d(r.east);
    if (e < w) [w, e] = [-180, 180]; // view crosses the date line: request everything
    return { bbox: [w, Math.max(-90, d(r.south)), e, Math.min(90, d(r.north))].map((x) => x.toFixed(2)).join(','), h };
  }, [eng]);

  useEffect(() => {
    const L = layer.current;
    if (!on || !L || step == null) return;
    if (!fieldOn) {
      L.setRaster(null, null);
      L.setArrows(null);
      return;
    }
    let cancelled = false;
    const id = setTimeout(async () => {
      setLoading(true);
      const { bbox, h } = viewBox();
      try {
        // raster and arrows are requested together; the raster is applied first (it is the cheaper draw)
        const fieldReq = !scalar ? Promise.resolve(null)
          : scalar === 'speed10' && level !== '10m' ? api.wx.wind({ level, step, bbox, stride: bbox ? 1 : 2 })
          : api.wx.field({ var: scalar, step, bbox, stride: bbox ? 1 : 2 });
        // arrows: density follows the zoom level
        const arrowReq = showArrows ? api.wx.wind({ level, step, bbox, stride: WeatherLayer.strideFor(h) }) : Promise.resolve(null);
        const [f, w] = await Promise.all([fieldReq, arrowReq]);
        if (cancelled) return;
        L.setRaster(f as ScalarField | WindField | null, scalar ? SCALES[scalar] : null);
        L.setArrows(w);
        setErr('');
      } catch (e) {
        if (!cancelled) {
          setErr((e as Error).message);
          L.setRaster(null, null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [on, fieldOn, step, level, scalar, showArrows, view, viewBox]);

  useEffect(() => {
    const L = layer.current;
    if (!on || !L || step == null) return;
    if (!showFlow || !fieldOn) return L.setFlow(null, false);
    let cancelled = false;
    api.wx.wind({ level, step, stride: 2 }).then((w) => !cancelled && L.setFlow(w, true)).catch(() => L.setFlow(null, false));
    return () => {
      cancelled = true;
    };
  }, [on, fieldOn, step, level, showFlow]);

  useEffect(() => {
    const L = layer.current;
    if (!on || !L) return;
    const { bbox, h } = viewBox();
    if (!showStations || !stationsOn || h > 2.5e6 || !bbox) return L.setStations(null, false);
    api.wx.stations(bbox).then((s) => L.setStations(s, true)).catch(() => L.setStations(null, false));
  }, [on, showStations, stationsOn, view, viewBox]);

  // time slider playback
  useEffect(() => {
    if (!playing || !runs?.times.length) return;
    const id = setInterval(() => setStepIdx((i) => (i + 1) % runs.times.length), 2500);
    return () => clearInterval(id);
  }, [playing, runs]);

  const srcRows = useMemo(() => status?.sources ?? [], [status]);

  if (!active) return null;
  const tabs: Tab[] = ['now', 'dir', 'speed', 'temp', 'pres', 'rain', 'alt', 'time', 'warn'];
  const scalarToggle = (id: Exclude<ScalarId, null>) => (
    <label className={styles.check}><input type="checkbox" checked={scalar === id} onChange={(e) => setScalar(e.target.checked ? id : null)} /><span>{t.showMap}</span></label>
  );

  return (
    <aside className={`${className} ${styles.panel}`} aria-label={t.title}>
      <header className={styles.head}>
        <h3><Icon name="wind" size={14} /> {t.title}</h3>
        {runs?.run && validAt && (
          <span className={styles.badge} title={t.modelNote}>{t.step} +{step}h · {fmt(validAt)}</span>
        )}
      </header>
      <nav className={styles.tabs} role="tablist">
        {tabs.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? styles.on : ''} onClick={() => setTab(k)}>
            {t.tabs[k]}{k === 'warn' && alerts?.count ? <i className={styles.count}>{alerts.count}</i> : null}
          </button>
        ))}
      </nav>
      {err && <p className={styles.err}>{err}</p>}
      {loading && <p className={styles.fine}>…</p>}

      <div className={styles.body}>
        {tab === 'now' && <NowTab t={t} point={point} cur={cur} fc={fc} />}

        {tab === 'dir' && (
          <section>
            <label className={styles.check}><input type="checkbox" checked={showArrows} onChange={(e) => setShowArrows(e.target.checked)} /><span>{t.arrows}</span></label>
            <p className={styles.fine}>{t.dirNote}</p>
            <Legend scale={WIND} title={`${t.arrows} · ${t.speedUnit}`} />
          </section>
        )}
        {tab === 'speed' && (
          <section>
            {scalarToggle('speed10')}
            <label className={styles.check}><input type="checkbox" checked={showFlow} onChange={(e) => setShowFlow(e.target.checked)} /><span>{t.flow}</span></label>
            <label className={styles.check}><input type="checkbox" checked={scalar === 'gust_ms'} onChange={(e) => setScalar(e.target.checked ? 'gust_ms' : null)} /><span>{t.gust} (ECMWF 10fg)</span></label>
            <Legend scale={WIND} title={`${level} · ${t.speedUnit}`} />
          </section>
        )}
        {tab === 'temp' && (
          <section>
            {scalarToggle('t2m_c')}
            <label className={styles.check}><input type="checkbox" checked={showStations} onChange={(e) => setShowStations(e.target.checked)} /><span>{t.stations}</span></label>
            <Legend scale={TEMP} title={`2m ${t.tabs.temp} · ${t.tempUnit}`} />
          </section>
        )}
        {tab === 'pres' && (
          <section>
            {scalarToggle('msl_hpa')}
            <p className={styles.fine}>{t.presNote}</p>
            <Legend scale={PRESSURE} title="hPa" />
          </section>
        )}
        {tab === 'rain' && (
          <section>
            {scalarToggle('tp_mm')}
            <p className={styles.fine}>{t.precipNote}</p>
            <Legend scale={PRECIP} title="mm" />
          </section>
        )}
        {tab === 'alt' && (
          <section>
            <div className={styles.levels} role="radiogroup">
              {(runs?.levels ?? [{ id: '10m', name: '지상 10m' }, { id: '850hPa', name: '850hPa' }, { id: '500hPa', name: '500hPa' }, { id: '250hPa', name: '250hPa' }]).map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={level === l.id} className={level === l.id ? styles.on : ''} onClick={() => setLevel(l.id)}>{l.name}</button>
              ))}
            </div>
            <p className={styles.fine}>{t.altNote}</p>
          </section>
        )}
        {tab === 'time' && (
          <section>
            {!runs?.run && <p className={styles.muted}>{err || t.noRun}</p>}
            {runs?.run && (
              <>
                <p className={styles.kv}><span>{t.run}</span><b>{fmt(runs.run.run_at, 'UTC')} ({fmt(runs.run.run_at)} KST)</b></p>
                <p className={styles.kv}><span>{t.valid}</span><b>{fmt(validAt)} KST · +{step}h</b></p>
                <input type="range" min={0} max={Math.max(0, runs.times.length - 1)} value={stepIdx} onChange={(e) => { setPlaying(false); setStepIdx(+e.target.value); }} aria-label={t.tabs.time} />
                <div className={styles.ticks}>{runs.times.map((x, i) => <button key={x.step_h} type="button" className={i === stepIdx ? styles.on : ''} onClick={() => setStepIdx(i)}>+{x.step_h}</button>)}</div>
                <button type="button" className={styles.btn} onClick={() => setPlaying((p) => !p)}><Icon name={playing ? 'pause' : 'play'} size={13} /> {playing ? t.stop : t.play}</button>
                <p className={styles.fine}>{t.modelNote} {runs.license}</p>
              </>
            )}
          </section>
        )}
        {tab === 'warn' && <WarnTab t={t} alerts={alerts} />}


        <details className={styles.src}>
          <summary>{t.sources}</summary>
          {srcRows.map((s) => (
            <p key={s.key}>
              <i className={s.last_status === 'ok' ? styles.dotOk : s.last_status === 'error' ? styles.dotErr : styles.dotOff} />
              <span>{s.name}</span>
              <small>{s.requires_key && !s.has_key && !s.env_key && !(s.key.includes('fcst') || s.key.includes('ncst') ? status?.data_go_kr_key : false) ? t.keyMissing : s.last_status === 'ok' ? fmt(s.last_success_at) : s.last_status ?? '—'}</small>
            </p>
          ))}
        </details>
      </div>
    </aside>
  );
}

function Legend({ scale, title }: { scale: Scale; title: string }) {
  const tk = ticks(scale);
  const grad = `linear-gradient(90deg, ${tk.map((v, i) => `${css(scale, v)} ${(i / (tk.length - 1)) * 100}%`).join(', ')})`;
  return (
    <figure className={styles.legend}>
      <figcaption>{title}</figcaption>
      <div className={styles.bar} style={{ background: grad }} />
      <div className={styles.lbls}>{tk.map((v) => <span key={v}>{v}</span>)}</div>
    </figure>
  );
}

function Block({ kind, title, children, times }: { kind: string; title: string; times: [string, string | null | undefined][]; children: React.ReactNode }) {
  return (
    <div className={`${styles.block} ${styles[kind] ?? ''}`}>
      <div className={styles.bhead}><span className={styles.kind}>{title}</span></div>
      {children}
      <dl className={styles.times}>{times.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{fmt(v)}</dd></div>)}</dl>
    </div>
  );
}

function gridRow(b: GridBlock, i: number) {
  const it = b.items[i];
  if (!it) return null;
  const g = (c: string) => it.values[c];
  return { t: it.valid_at, temp: g('T1H')?.value ?? g('TMP')?.value, hum: g('REH')?.value, ws: g('WSD')?.value, wd: g('VEC')?.value,
    rain: g('RN1')?.text ?? g('PCP')?.text, pop: g('POP')?.value, sky: g('SKY')?.label, pty: g('PTY')?.label };
}

function NowTab({ t, point, cur, fc }: { t: (typeof T)['ko']; point: WxPoint | null; cur: Current | null; fc: Forecast | null }) {
  if (!point) return <p className={styles.muted}>{t.pick}</p>;
  return (
    <section>
      <h4 className={styles.place}>{point.name ?? `${point.lat.toFixed(3)}, ${point.lon.toFixed(3)}`}<small>{point.lat.toFixed(4)}°, {point.lon.toFixed(4)}°{cur?.location.kma_grid ? ` · 격자 ${cur.location.kma_grid.nx},${cur.location.kma_grid.ny}` : ''}</small></h4>
      {!cur && <p className={styles.muted}>…</p>}
      {cur?.observation && (
        <Block kind="obs" title={`${t.obs} · ${cur.observation.label}`} times={[[t.observed, cur.observation.observed_at], [t.collected, cur.observation.collected_at]]}>
          <p className={styles.fine}>{t.station} {cur.observation.station.name_ko ?? cur.observation.station.stn_id} ({cur.observation.station.stn_id}) · {t.dist} {cur.observation.station.distance_km} km</p>
          <div className={styles.grid}>
            <div><b>{n1(cur.observation.values.temperature_c, '°')}</b><span>기온</span></div>
            <div><b>{n1(cur.observation.values.humidity_pct, '%')}</b><span>습도</span></div>
            <div><b>{n1(cur.observation.values.wind_speed_ms)}</b><span>풍속 m/s {compass(cur.observation.values.wind_dir_deg)}</span></div>
            <div><b>{n1(cur.observation.values.wind_max_1min_ms)}</b><span>1분 최대풍속</span></div>
            <div><b>{n1(cur.observation.values.precip_1h_mm)}</b><span>1시간 강수 mm</span></div>
            <div><b>{n1(cur.observation.values.pressure_sea_hpa)}</b><span>해면기압 hPa</span></div>
          </div>
        </Block>
      )}
      {cur?.analysis && cur.analysis.items[0] && (
        <Block kind="ana" title={`${t.ana} · ${cur.analysis.label}`} times={[[t.base, cur.analysis.base_at], [t.collected, cur.analysis.collected_at]]}>
          <div className={styles.grid}>
            {['T1H', 'REH', 'WSD', 'VEC', 'RN1', 'PTY'].map((c) => {
              const v = cur.analysis!.items[0].values[c];
              return v ? <div key={c}><b>{v.label ?? v.text}{v.unit && !v.label && v.unit !== '코드' ? v.unit.replace('deg', '°') : ''}</b><span>{v.name}</span></div> : null;
            })}
          </div>
        </Block>
      )}
      {cur?.model && (
        <Block kind="fc" title={`${t.fc} · ${cur.model.label}`} times={[[t.run, cur.model.run_at], [t.valid, cur.model.valid_at]]}>
          <div className={styles.grid}>
            <div><b>{n1(cur.model.values.temperature_c, '°')}</b><span>2m 기온</span></div>
            <div><b>{n1(cur.model.values.wind_speed_ms)}</b><span>10m 풍속 {compass(cur.model.values.wind_dir_deg)}</span></div>
            <div><b>{n1(cur.model.values.gust_ms)}</b><span>최대 돌풍</span></div>
            <div><b>{n1(cur.model.values.pressure_sea_hpa)}</b><span>해면기압</span></div>
          </div>
        </Block>
      )}
      {cur && cur.unavailable.length > 0 && (
        <details className={styles.na}><summary>{t.notAvail} ({cur.unavailable.length})</summary>{cur.unavailable.map((u) => <p key={u.item}><b>{u.item}</b> — {u.reason}</p>)}</details>
      )}

      {fc?.kma_ultra && fc.kma_ultra.items.length > 0 && <FcTable title={`${t.fc} · ${fc.kma_ultra.label}`} block={fc.kma_ultra} t={t} />}
      {fc?.kma_short && fc.kma_short.items.length > 0 && <FcTable title={`${t.fc} · ${fc.kma_short.label}`} block={fc.kma_short} t={t} limit={12} />}
      {fc?.ecmwf && fc.ecmwf.items.length > 0 && (
        <div className={`${styles.block} ${styles.fc}`}>
          <div className={styles.bhead}><span className={styles.kind}>{t.fc} · {fc.ecmwf.label}</span></div>
          <div className={styles.scroll}>
            <table>
              <thead><tr><th>{t.valid}</th><th>°C</th><th>m/s</th><th>돌풍</th><th>hPa</th></tr></thead>
              <tbody>{fc.ecmwf.items.slice(0, 12).map((r) => <tr key={r.step_h}><td>{fmt(r.valid_at)}</td><td>{n1(r.temperature_c)}</td><td>{n1(r.wind_speed_ms)} {compass(r.wind_dir_deg)}</td><td>{n1(r.gust_ms)}</td><td>{n1(r.pressure_sea_hpa)}</td></tr>)}</tbody>
            </table>
          </div>
          <dl className={styles.times}><div><dt>{t.run}</dt><dd>{fmt(fc.ecmwf.run_at)}</dd></div></dl>
        </div>
      )}
    </section>
  );
}

function FcTable({ title, block, t, limit = 6 }: { title: string; block: GridBlock; t: (typeof T)['ko']; limit?: number }) {
  const rows = block.items.slice(0, limit).map((_, i) => gridRow(block, i)).filter(Boolean) as NonNullable<ReturnType<typeof gridRow>>[];
  return (
    <div className={`${styles.block} ${styles.fc}`}>
      <div className={styles.bhead}><span className={styles.kind}>{title}</span></div>
      <div className={styles.scroll}>
        <table>
          <thead><tr><th>{t.valid}</th><th>°C</th><th>강수확률</th><th>강수</th><th>m/s</th><th>하늘</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.t}><td>{fmt(r.t)}</td><td>{n1(r.temp)}</td><td>{r.pop == null ? '—' : `${r.pop}%`}</td><td>{r.rain ?? '—'}</td><td>{n1(r.ws)} {compass(r.wd)}</td><td>{r.pty && r.pty !== '없음' ? r.pty : r.sky ?? '—'}</td></tr>)}</tbody>
        </table>
      </div>
      <dl className={styles.times}><div><dt>{t.issued}</dt><dd>{fmt(block.base_at)}</dd></div><div><dt>{t.collected}</dt><dd>{fmt(block.collected_at)}</dd></div></dl>
    </div>
  );
}

function WarnTab({ t, alerts }: { t: (typeof T)['ko']; alerts: Alerts | null }) {
  if (!alerts) return <p className={styles.muted}>{t.needBackend}</p>;
  return (
    <section>
      <p className={styles.kv}><span>{t.warnSnapshot}</span><b>{fmt(alerts.snapshot_at)}</b></p>
      {!alerts.connected && (alerts.last_error || !alerts.snapshot_at) && <p className={styles.err}>{alerts.last_error ?? t.keyMissing}</p>}
      {alerts.connected && alerts.count === 0 && <p className={styles.muted}>{t.warnNone}</p>}
      <ul className={styles.warns}>
        {alerts.items.map((a) => (
          <li key={a.external_id}>
            <b>{a.wrn_name ?? a.wrn}</b>
            <span>{a.reg_ko ?? a.reg_id}{a.reg_up_ko ? ` · ${a.reg_up_ko}` : ''}</span>
            <small>{t.issued} {fmt(a.issued_at)} · {t.valid} {fmt(a.effective_at)} · {t.level} {a.lvl} · {t.cmd} {a.cmd}</small>
          </li>
        ))}
      </ul>
      {alerts.notes.map((n) => <p key={n} className={styles.fine}>{n}</p>)}
      <a className={styles.link} href={alerts.official_url} target="_blank" rel="noopener noreferrer">기상청 특보 현황 <Icon name="external" size={11} /></a>
    </section>
  );
}
