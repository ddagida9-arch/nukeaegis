'use client';
// /radiation — environmental radiation monitoring + reviewed atmospheric-dispersion model results.
// Left: data & layers · centre: Cesium · right: stations / model info & uncertainty / comparison / alerts / actions
// · bottom: model-time player. Observation (관측), model (모델 예측), sample (샘플) are labelled everywhere.
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import sc from '../scenario/scenario.module.css';
import styles from './radiation.module.css';
import { ModuleFrame, useModuleEngine } from '@/components/ops/ModuleFrame';
import type { Embed } from '@/lib/ops/embed';
import Icon from '@/components/earth/Icon';
import { WeatherLayer } from '@/components/monitor/weather/WeatherLayer';
import { api } from '@/lib/monitor/client';
import type { Health } from '@/lib/monitor/types';
import type { Runs } from '@/lib/monitor/weatherTypes';
import { radApi } from '@/lib/radiation/client';
import type { Alert, Alerts, Compare, Forecast, Measurements, Metadata, Run, Station, Stations, Timeline, Trajectories } from '@/lib/radiation/types';
import { DOSE_BANDS, fmtNum, logTicks, rampCss } from '@/lib/radiation/scale';
import { scenarioApi } from '@/lib/scenario/client';
import type { Reference } from '@/lib/scenario/types';
import { RadiationLayer, type RadPick } from './RadiationLayer';

type Tab = 'stations' | 'model' | 'compare' | 'alerts' | 'actions';
const fmt = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }).format(new Date(iso)) + ' KST' : '—');
const age = (s: number | null) => (s == null ? '—' : s < 3600 ? `${Math.round(s / 60)}분 전` : s < 86400 ? `${Math.round(s / 3600)}시간 전` : `${Math.round(s / 86400)}일 전`);
const SEV: Record<string, string> = { info: '정보', minor: '경미', moderate: '보통', severe: '심각', extreme: '매우 심각' };

function Spark({ m }: { m: Measurements }) {
  const pts = m.items.filter((x) => x.value_nsv_h != null);
  if (pts.length < 2) return <p className={sc.fine}>Sv 단위 관측값이 2개 이상 있어야 그래프를 그립니다.</p>;
  const t0 = Date.parse(pts[0].observed_at), t1 = Date.parse(pts[pts.length - 1].observed_at);
  const vs = pts.map((p) => p.value_nsv_h as number);
  const lo = Math.min(...vs), hi = Math.max(...vs), W = 340, H = 90;
  const x = (t: string) => ((Date.parse(t) - t0) / Math.max(1, t1 - t0)) * (W - 8) + 4;
  const y = (v: number) => H - 6 - ((v - lo) / Math.max(1e-9, hi - lo)) * (H - 14);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={styles.spark} role="img" aria-label="24시간 관측 추이">
      <polyline fill="none" stroke="#0369a1" strokeWidth="1.6" points={pts.map((p) => `${x(p.observed_at)},${y(p.value_nsv_h as number)}`).join(' ')} />
      {pts.filter((p) => p.qc_status !== 'pass').map((p) => <circle key={p.observed_at} cx={x(p.observed_at)} cy={y(p.value_nsv_h as number)} r="3.2" fill={p.qc_status === 'fail' ? '#ef4444' : '#f59e0b'} />)}
      <text x="4" y="11" fontSize="10" fill="#64748b">{fmtNum(hi)} nSv/h</text>
      <text x="4" y={H - 1} fontSize="10" fill="#64748b">{fmtNum(lo)}</text>
    </svg>
  );
}

function AlertList({ items, origin }: { items: Alert[]; origin: 'official' | 'system' }) {
  if (!items.length) return <p className={sc.muted}>{origin === 'official' ? '수신된 공식 경보가 없습니다.' : '열려 있는 자동 탐지 알림이 없습니다.'}</p>;
  return (
    <ul className={styles.alerts}>
      {items.map((a) => (
        <li key={a.id} className={`${styles[origin]} ${styles['sev_' + a.severity] ?? ''}`}>
          <div className={styles.aHead}><b>{a.is_sample && <i className={styles.sampleTag}>샘플</i>}{a.title}</b><span>{SEV[a.severity] ?? a.severity}</span></div>
          {a.body && <p>{a.body}</p>}
          {a.instruction && <p className={styles.instr}><Icon name="shield" size={12} /> {a.instruction}</p>}
          <small>{a.issuer ?? '—'} · {fmt(a.issued_at)}{a.expires_at ? ` · 만료 ${fmt(a.expires_at)}` : ''}</small>
          {a.source_url && <a href={a.source_url} target="_blank" rel="noopener noreferrer">원문 <Icon name="external" size={10} /></a>}
        </li>
      ))}
    </ul>
  );
}

export default function RadiationApp({ embed }: { embed?: Embed } = {}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const lay = useRef<RadiationLayer | null>(null);
  const wx = useRef<WeatherLayer | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [err, setErr] = useState('');
  const [st, setSt] = useState<Stations | null>(null);
  const [incSample, setIncSample] = useState(true);
  const [showSt, setShowSt] = useState(true);
  const [sel, setSel] = useState<Station | null>(null);
  const [series, setSeries] = useState<Measurements | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [runId, setRunId] = useState<number | null>(null);
  const [meta, setMeta] = useState<Metadata | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [species, setSpecies] = useState<string | null>(null);
  const [tl, setTl] = useState<Timeline | null>(null);
  const [fi, setFi] = useState(0);
  const [frame, setFrame] = useState<Forecast | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [showSpread, setShowSpread] = useState(false);
  const [decades, setDecades] = useState(3);
  const [traj, setTraj] = useState<Trajectories | null>(null);
  const [trajRun, setTrajRun] = useState<number | null>(null);
  const [showWind, setShowWind] = useState(false);
  const [wxRuns, setWxRuns] = useState<Runs | null>(null);
  const [wxNote, setWxNote] = useState('');
  const [playing, setPlaying] = useState(false);
  const [cmp, setCmp] = useState<Compare | null>(null);
  const [cmpErr, setCmpErr] = useState('');
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [ref_, setRef] = useState<Reference | null>(null);
  const [tab, setTab] = useState<Tab>('stations');

  /* ---------------- engine (own viewer, or the integrated screen's shared one) ---------------- */
  const onClickRef = useRef<(p: { lat: number; lon: number; id?: unknown }) => void>(() => {});
  const { ready } = useModuleEngine({
    embed, mapRef, view: { lat: 33.5, lon: 127.6, height: 1_400_000, heading: 0, pitch: -80 },
    handlers: { onClick: (p) => onClickRef.current(p) },
    init: (e) => {
      lay.current = new RadiationLayer(e);
      wx.current = new WeatherLayer(e);
    },
    dispose: () => {
      lay.current?.destroy();
      wx.current?.clear();
      wx.current?.destroy();
      lay.current = null;
      wx.current = null;
    },
    onError: setErr,
  });
  const active = !embed || embed.active;
  const stLayer = !embed || embed.layers.rad_stations !== false;
  const dispLayer = !embed || embed.layers.rad_dispersion !== false;

  /* ---------------- data ---------------- */
  const loadStations = useCallback(() => radApi.stations(incSample).then(setSt).catch((x) => setErr((x as Error).message)), [incSample]);
  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
    scenarioApi.reference().then(setRef).catch(() => {});
    radApi.runs().then((r) => {
      setRuns(r.items);
      const grid = r.items.find((x) => x.quantity !== 'trajectory');
      const tj = r.items.find((x) => x.quantity === 'trajectory');
      if (grid) setRunId(grid.id);
      if (tj) setTrajRun(tj.id);
    }).catch((x) => setErr((x as Error).message));
    const loadA = () => radApi.alerts().then(setAlerts).catch(() => setAlerts(null));
    loadA();
    const id = setInterval(loadA, 60_000);
    api.wx.runs().then(setWxRuns).catch(() => setWxNote('ECMWF 기상장은 전체 백엔드에서 제공됩니다.'));
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    loadStations();
    const id = setInterval(loadStations, 120_000);
    return () => clearInterval(id);
  }, [loadStations]);

  useEffect(() => {
    if (ready) lay.current?.setStations(showSt && stLayer ? st?.items ?? [] : null, { labels: true, selected: sel?.id });
  }, [ready, st, showSt, sel, stLayer]);

  useEffect(() => {
    if (!sel) return setSeries(null);
    radApi.measurements(sel.id, 24).then(setSeries).catch(() => setSeries(null));
  }, [sel]);

  // run → metadata, default level/species
  useEffect(() => {
    setMeta(null);
    setTl(null);
    setFrame(null);
    setCmp(null);
    if (runId == null) return;
    radApi.metadata(runId).then((m) => {
      setMeta(m);
      setLevel(m.inventory[0]?.level_m ?? null);
      setSpecies(m.inventory[0]?.species ?? null);
      if (m.bbox && ready && active) lay.current?.flyTo(m.bbox);
    }).catch((x) => setErr((x as Error).message));
  }, [runId, ready]);

  useEffect(() => {
    if (runId == null || level == null) return;
    radApi.timeline(runId, level, species ?? undefined).then((t) => {
      setTl(t);
      // start at the frame closest to now
      const now = Date.now();
      let best = 0;
      t.frames.forEach((f, i) => {
        if (Math.abs(Date.parse(f.valid_start) - now) < Math.abs(Date.parse(t.frames[best].valid_start) - now)) best = i;
      });
      setFi(best);
    }).catch((x) => setErr((x as Error).message));
  }, [runId, level, species]);

  const cur = tl?.frames[fi] ?? null;
  useEffect(() => {
    if (!cur || runId == null) return setFrame(null);
    let cancelled = false;
    radApi.forecast(runId, cur.idx).then((f) => !cancelled && setFrame(f)).catch((x) => setErr((x as Error).message));
    return () => {
      cancelled = true;
    };
  }, [runId, cur]);

  useEffect(() => {
    if (ready) lay.current?.setGrid(showGrid && dispLayer ? frame : null, tl?.global_vmax ?? frame?.frame.vmax ?? 1, { spread: showSpread, decades });
  }, [ready, frame, showGrid, showSpread, tl, decades, dispLayer]);

  // trajectories (a separate run)
  useEffect(() => {
    if (trajRun == null) return setTraj(null);
    radApi.trajectories(trajRun).then(setTraj).catch(() => setTraj(null));
  }, [trajRun]);
  useEffect(() => {
    if (ready) lay.current?.setTrajectories(dispLayer ? traj : null);
  }, [ready, traj, dispLayer]);
  useEffect(() => {
    if (ready && cur) lay.current?.setTime((Date.parse(cur.valid_start) + Date.parse(cur.valid_end)) / 2);
  }, [ready, cur, traj]);

  // ECMWF wind arrows at the model frame time (forecast, not observation)
  useEffect(() => {
    const W = wx.current;
    if (!ready || !W) return;
    if (!showWind || !active || !wxRuns?.times.length) return void W.setArrows(null);
    const t = cur ? Date.parse(cur.valid_start) : Date.now();
    const step = wxRuns.times.reduce((a, b) => (Math.abs(Date.parse(b.valid_at) - t) < Math.abs(Date.parse(a.valid_at) - t) ? b : a)).step_h;
    api.wx.wind({ level: '10m', step, bbox: '118,28,138,45', stride: 1 }).then((w) => W.setArrows(w)).catch(() => W.setArrows(null));
  }, [ready, showWind, wxRuns, cur, active]);

  // comparison follows the frame
  useEffect(() => {
    setCmp(null);
    setCmpErr('');
    if (runId == null || !cur || !meta) return;
    if (!meta.comparable_with_stations) return setCmpErr(`이 결과는 ${meta.quantity_ko}(${meta.unit})입니다. 관측소 공간선량률(Sv/h)과는 다른 물리량이므로 직접 비교하지 않습니다.`);
    radApi.compare(runId, cur.valid_start).then(setCmp).catch((x) => setCmpErr((x as Error).message));
  }, [runId, cur, meta]);

  // playback through frames
  useEffect(() => {
    if (!playing || !tl?.count) return;
    const id = setInterval(() => setFi((i) => (i + 1) % tl.count), 1600);
    return () => clearInterval(id);
  }, [playing, tl]);

  // map clicks
  onClickRef.current = ({ id }) => {
    const p = id as RadPick | undefined;
    if (p && typeof p === 'object' && p.kind === 'rad_station') {
      if (!active) embed?.activate();
      const s = st?.items.find((x) => x.id === p.id) ?? null;
      setSel(s);
      setTab('stations');
    }
  };

  const sorted = useMemo(() => [...(st?.items ?? [])].sort((a, b) => (b.value_nsv_h ?? -1) - (a.value_nsv_h ?? -1)), [st]);
  const levels = useMemo(() => [...new Set(meta?.inventory.map((i) => i.level_m) ?? [])], [meta]);
  const speciesL = useMemo(() => [...new Set(meta?.inventory.filter((i) => i.level_m === level).map((i) => i.species) ?? [])], [meta, level]);
  const gridRuns = runs.filter((r) => r.quantity !== 'trajectory');
  const trajRuns = runs.filter((r) => r.quantity === 'trajectory');
  const vmax = tl?.global_vmax ?? 0;
  const latestObs = st?.items.reduce<string | null>((a, s) => (s.observed_at && (!a || s.observed_at > a) ? s.observed_at : a), null);
  const nOfficial = alerts?.official?.length ?? 0, nSystem = alerts?.system?.length ?? 0;

  return (
    <ModuleFrame
      embed={embed} rootClass={sc.root} mapRef={mapRef} mapClass={sc.map}
      leftClass={`${sc.panel} ${sc.left}`} leftLabel="방사선 데이터와 레이어" rightClass={`${sc.panel} ${sc.right}`} rightLabel="방사선 상세 정보"
      bottomClass={`${sc.panel} ${sc.bottom}`} bottomEmbedClass={sc.bottom}
      header={(
      <header className={sc.top}>
        <div className={sc.brand}>
          <span className={sc.logo}><Icon name="target" size={18} /></span>
          <div><b>NUKE AEGIS</b><small>환경방사선 · 대기확산 통합 모니터링 — 관측·모델·샘플 구분</small></div>
        </div>
        <div className={styles.legendTop}>
          <span><i className={styles.kObs} /> 관측값</span>
          <span><i className={styles.kModel} /> 모델 예측 (관측 아님)</span>
          <span><i className={styles.kSample} /> 샘플 (실측 아님)</span>
          <span className={nOfficial ? styles.offOn : ''}><Icon name="warn" size={12} /> 공식 경보 {nOfficial}</span>
          <span><Icon name="gear" size={12} /> 자동 탐지 {nSystem}</span>
        </div>
        <nav className={sc.nav}>
          <a href="/monitor"><Icon name="explore" size={14} /> 통합 상황실</a>
          <a href="/radiation/admin"><Icon name="gear" size={14} /> 자료 등록·검토</a>
        </nav>
      </header>
      )}
      left={(<>
        <section>
          <h3>관측 · 환경방사선 (공간선량률)</h3>
          <label className={sc.check}><input type="checkbox" checked={showSt} onChange={(e) => setShowSt(e.target.checked)} /> 관측소 표시 ({st?.count ?? 0}곳)</label>
          <label className={sc.check}><input type="checkbox" checked={incSample} onChange={(e) => setIncSample(e.target.checked)} /> 샘플 관측소 포함 (보라 테두리)</label>
          <p className={sc.fine}>{st?.quantity_note_ko}</p>
          <div className={styles.bands}>{DOSE_BANDS.map((b) => <span key={b.label}><i style={{ background: b.color }} />{b.label}</span>)}<span><i style={{ background: '#475569' }} />지연·결측</span></div>
          <p className={sc.fine}>nSv/h · 화면 표시용 색 구간이며 법정 기준이나 보호조치 기준이 아닙니다. 최근 관측 {fmt(latestObs)}</p>
        </section>
        <section>
          <h3>모델 · 대기확산 결과</h3>
          {gridRuns.length === 0 && <p className={sc.muted}>{health?.mode === 'full' ? '승인된 확산 결과가 없습니다. 지도에 확산 범위를 그리지 않습니다.' : '확산 결과는 전체 백엔드에서 제공됩니다.'}</p>}
          {gridRuns.length > 0 && (
            <select className={styles.sel} value={runId ?? ''} onChange={(e) => setRunId(e.target.value ? Number(e.target.value) : null)} aria-label="모델 결과">
              <option value="">(표시 안 함)</option>
              {gridRuns.map((r) => <option key={r.id} value={r.id}>{r.is_sample ? '[샘플] ' : ''}{r.title} — {r.model_name} {r.model_version}</option>)}
            </select>
          )}
          {meta && (
            <>
              <p className={styles.qty}><b>{meta.quantity_ko}</b> · {meta.unit}{meta.is_sample && <i className={styles.sampleTag}>샘플</i>}</p>
              {levels.length > 1 && <div className={sc.seg}>{levels.map((l) => <button key={l} type="button" className={l === level ? sc.on : ''} onClick={() => setLevel(l)}>{l === 0 ? '지표' : `${l} m`}</button>)}</div>}
              {speciesL.length > 1 && <div className={sc.seg}>{speciesL.map((s) => <button key={s} type="button" className={s === species ? sc.on : ''} onClick={() => setSpecies(s)}>{s || '—'}</button>)}</div>}
              <label className={sc.check}><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> 격자 표시</label>
              <label className={sc.check}><input type="checkbox" checked={showSpread} onChange={(e) => setShowSpread(e.target.checked)} disabled={!meta.inventory.some((i) => i.has_spread)} /> 불확실성 빗금 {meta.inventory.some((i) => i.has_spread) ? '' : '(파일에 없음)'}</label>
              {vmax > 0 && (
                <label className={sc.field}>표시 하한 {fmtNum(vmax * Math.pow(10, -decades), 2)} {meta.unit} (최대값의 10^-{decades})
                  <input type="range" min={0.5} max={5} step={0.5} value={decades} onChange={(e) => setDecades(+e.target.value)} />
                </label>
              )}
              {vmax > 0 && (
                <figure className={styles.legend}>
                  <figcaption>{meta.quantity_ko} ({meta.unit}) — 로그 눈금 · 하한 미만은 투명</figcaption>
                  <div style={{ background: rampCss() }} />
                  <p>{logTicks(vmax, decades).map((v) => <span key={v}>{fmtNum(v, 2)}</span>)}</p>
                </figure>
              )}
            </>
          )}
          <h4>공기 이동 궤적 (모델)</h4>
          <select className={styles.sel} value={trajRun ?? ''} onChange={(e) => setTrajRun(e.target.value ? Number(e.target.value) : null)} aria-label="궤적">
            <option value="">(표시 안 함)</option>
            {trajRuns.map((r) => <option key={r.id} value={r.id}>{r.is_sample ? '[샘플] ' : ''}{r.title}</option>)}
          </select>
          {traj && <p className={sc.fine}>{traj.note_ko}</p>}
        </section>
        <section>
          <h3>기상장</h3>
          <label className={sc.check}><input type="checkbox" checked={showWind} onChange={(e) => setShowWind(e.target.checked)} disabled={!wxRuns?.times.length} /> 10 m 바람 화살표 — ECMWF 예보 (관측 아님)</label>
          <p className={sc.fine}>{wxNote || (wxRuns?.run ? `모델 실행 ${fmt(wxRuns.run.run_at)} · 확산 프레임 시각에 가장 가까운 예보 시간` : 'ECMWF 예보장이 아직 수집되지 않았습니다.')}</p>
          <a className={sc.link} href="/monitor">기상청 관측·특보는 통합 상황실 기상 패널에서 <Icon name="external" size={10} /></a>
        </section>
        {err && <p className={sc.note}>{err}</p>}
        {health?.mode !== 'full' && <p className={sc.note}>간이 모드입니다. 관측·확산 데이터는 전체 백엔드(PostGIS·워커)가 필요합니다.</p>}
      </>)}
      right={(<>
        <nav className={sc.tabs} role="tablist">
          {([['stations', '관측소'], ['model', '모델·불확실성'], ['compare', '모델↔관측'], ['alerts', `경보 ${nOfficial + nSystem || ''}`], ['actions', '행동요령']] as [Tab, string][]).map(([k, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? sc.on : ''} onClick={() => setTab(k)}>{n}</button>
          ))}
        </nav>
        <div className={sc.body}>
          {tab === 'stations' && (
            <section>
              {sel && (
                <div className={`${sc.card} ${sel.is_sample ? styles.sampleCard : ''}`}>
                  <b>{sel.name}</b> <small className={sc.fine}>{sel.network}:{sel.station_id}</small>
                  <p className={styles.big}>{sel.value == null ? '결측' : `${fmtNum(sel.value)} ${sel.unit}`}<small>{sel.value_nsv_h != null && sel.unit !== 'nSv/h' ? ` = ${fmtNum(sel.value_nsv_h)} nSv/h` : ''}</small></p>
                  <dl className={sc.prov}>
                    <dt>자료 구분</dt><dd>{sel.data_label}</dd>
                    <dt>관측 시각</dt><dd>{fmt(sel.observed_at)} ({age(sel.age_s)}){sel.period_s ? ` · ${sel.period_s / 60}분 평균` : ''}</dd>
                    <dt>수집 시각</dt><dd>{fmt(sel.collected_at)}</dd>
                    <dt>품질검사</dt><dd>{sel.qc_status ?? '—'}{sel.qc_flags?.length ? ` (${sel.qc_flags.join(', ')})` : ''}</dd>
                    <dt>상태</dt><dd>{sel.stale ? '수신 지연·중단' : '정상 수신'}</dd>
                    <dt>출처</dt><dd>{sel.source} · {sel.license}</dd>
                  </dl>
                  {series && <Spark m={series} />}
                  <p className={sc.fine}>점: 품질검사 주의(주황)·실패(빨강). 플래그가 붙은 값도 지우거나 고치지 않고 그대로 보존합니다.</p>
                </div>
              )}
              {!st?.count && <p className={sc.empty}>{health?.mode === 'full' ? '등록된 관측소가 없습니다. 자료 등록 화면에서 기관 제공 CSV를 가져오세요. 값을 만들어 내지 않습니다.' : '관측 데이터는 전체 백엔드에서 제공됩니다.'}</p>}
              <table className={styles.tbl}>
                <thead><tr><th>관측소</th><th>값</th><th>관측</th></tr></thead>
                <tbody>
                  {sorted.map((s) => (
                    <tr key={s.id} onClick={() => setSel(s)} className={sel?.id === s.id ? styles.selRow : ''}>
                      <td><i className={styles.dot} style={{ background: s.stale ? '#475569' : DOSE_BANDS.find((b) => (s.value_nsv_h ?? Infinity) < b.max)?.color }} />{s.is_sample && <i className={styles.sampleTag}>샘플</i>}{s.name}</td>
                      <td>{s.value == null ? '결측' : `${fmtNum(s.value)} ${s.unit}`}{s.qc_status && s.qc_status !== 'pass' ? ' ⚠' : ''}</td>
                      <td>{age(s.age_s)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {tab === 'model' && (
            <section>
              {!meta && <p className={sc.empty}>모델 결과를 선택하세요. 승인된 결과가 없으면 지도에 확산 범위를 그리지 않습니다.</p>}
              {meta && (
                <div className={`${sc.card} ${meta.is_sample ? styles.sampleCard : ''}`}>
                  <b>{meta.title}</b>
                  <p className={styles.modelTag}>{meta.label_ko}</p>
                  <dl className={sc.prov}>
                    <dt>모델</dt><dd>{meta.model_name} v{meta.model_version}</dd>
                    <dt>기관</dt><dd>{meta.organization}</dd>
                    <dt>물리량</dt><dd>{meta.quantity_ko} · {meta.unit}{meta.species.length ? ` · ${meta.species.join(', ')}` : ''}</dd>
                    <dt>실행</dt><dd>{fmt(meta.run_at)}</dd>
                    <dt>유효시간</dt><dd>{fmt(meta.valid_from)} ~ {fmt(meta.valid_to)}</dd>
                    <dt>기상 입력</dt><dd>{Object.entries(meta.met_data).map(([k, v]) => `${k}: ${String(v)}`).join(' · ') || '—'}</dd>
                    <dt>방출 정보</dt><dd>{Object.entries(meta.release_info).map(([k, v]) => `${k}: ${String(v)}`).join(' · ') || '—'}</dd>
                    <dt>가정</dt><dd><ul>{meta.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></dd>
                    <dt>적용 한계</dt><dd><ul>{meta.limitations.map((a) => <li key={a}>{a}</li>)}</ul></dd>
                    <dt>검증</dt><dd>{meta.validation ?? '—'}</dd>
                    <dt>입력 형식</dt><dd>{meta.input_format}</dd>
                    <dt>검토</dt><dd>{meta.review_status}{meta.review_note ? ` — ${meta.review_note}` : ''}</dd>
                  </dl>
                  <div className={styles.unc}>
                    <b>예측 불확실성</b>
                    <p>{meta.uncertainty.description}{meta.uncertainty.range ? ` (${meta.uncertainty.range})` : ''}{meta.uncertainty.confidence ? ` · 신뢰도 ${meta.uncertainty.confidence}` : ''}</p>
                    {meta.uncertainty.spread_note && <p>{meta.uncertainty.spread_note} 지도에서 '불확실성 빗금'을 켜면 상대 불확실성이 큰 곳일수록 빗금이 진해집니다.</p>}
                  </div>
                  <h4>가져오기 품질검사</h4>
                  <p className={sc.fine}>프레임 {String(meta.qc_report.frames)} · NaN/무한대 {String(meta.qc_report.nan_or_inf)} · 음수 {String(meta.qc_report.negative)} · 0만 있는 프레임 {String(meta.qc_report.all_zero_frames)} {meta.qc_report.ok ? '· 통과' : '· 확인 필요'}</p>
                  <a className={sc.link} href={meta.source_url} target="_blank" rel="noopener noreferrer">모델 출처 <Icon name="external" size={11} /></a>
                </div>
              )}
            </section>
          )}
          {tab === 'compare' && (
            <section>
              {cmpErr && <p className={sc.empty}>{cmpErr}</p>}
              {cmp && (
                <>
                  <p className={sc.fine}>프레임 {fmt(cmp.frame.valid_start)}~{fmt(cmp.frame.valid_end)} · 비교 단위 {cmp.unit_compared}{cmp.is_sample ? ' · 샘플끼리 비교' : ''}</p>
                  <div className={styles.metrics}>
                    <div><b>{cmp.metrics.n}</b><span>관측소</span></div>
                    <div><b>{cmp.metrics.FAC2 == null ? '—' : `${Math.round(cmp.metrics.FAC2 * 100)}%`}</b><span>FAC2 (2배 이내)</span></div>
                    <div><b>{cmp.metrics.FB == null ? '—' : cmp.metrics.FB.toFixed(2)}</b><span>FB 분수 편향</span></div>
                    <div><b>{cmp.metrics.NMSE == null ? '—' : cmp.metrics.NMSE.toFixed(2)}</b><span>NMSE</span></div>
                  </div>
                  <table className={styles.tbl}>
                    <thead><tr><th>관측소</th><th>관측</th><th>모델</th><th>모델/관측</th></tr></thead>
                    <tbody>{cmp.pairs.map((p) => (
                      <tr key={p.network + p.station_id}><td>{p.name}</td><td>{fmtNum(p.obs_nsv_h)}</td><td>{fmtNum(p.model_nsv_h)}</td>
                        <td className={p.ratio != null && (p.ratio > 2 || p.ratio < 0.5) ? styles.bad : ''}>{p.ratio == null ? '—' : `×${p.ratio.toFixed(2)}`}</td></tr>
                    ))}</tbody>
                  </table>
                  {cmp.pairs.length === 0 && <p className={sc.muted}>이 시각 전후로 격자 안에 있는 관측소 자료가 없습니다.</p>}
                  {cmp.notes.map((n) => <p key={n} className={sc.fine}>{n}</p>)}
                </>
              )}
              {!cmp && !cmpErr && <p className={sc.muted}>모델 결과를 선택하면 같은 물리량(공간선량률)일 때만 관측과 비교합니다.</p>}
            </section>
          )}
          {tab === 'alerts' && (
            <section>
              <h4 className={styles.offH}><Icon name="warn" size={13} /> 공식 경보 — 발령 기관 원문</h4>
              <AlertList items={alerts?.official ?? []} origin="official" />
              <h4 className={styles.sysH}><Icon name="gear" size={13} /> 시스템 자체 탐지 — 공식 경보 아님</h4>
              <p className={sc.fine}>{alerts?.labels.system}</p>
              <AlertList items={alerts?.system ?? []} origin="system" />
            </section>
          )}
          {tab === 'actions' && ref_ && (
            <section>
              {ref_.actions.filter((a) => ['warning', 'fallout', 'shelter', 'decon'].includes(a.phase)).map((a) => (
                <div key={a.phase} className={sc.card}>
                  <b>{a.title_ko}</b>
                  <ol>{a.items_ko.map((x) => <li key={x}>{x}</li>)}</ol>
                  <p className={sc.refs}>출처: {a.refs.map((r) => ref_.sources[r]).filter(Boolean).map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.org.split(' (')[0]} {s.year}</a>)}</p>
                </div>
              ))}
              <ul className={sc.links}>{ref_.links.map((l) => <li key={l.url + l.title_ko}><a href={l.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={12} /> {l.title_ko}</a></li>)}</ul>
            </section>
          )}
        </div>
      </>)}
      bottom={(<>
        <div className={sc.ctrl}>
          <button type="button" className={sc.play} onClick={() => setPlaying((p) => !p)} disabled={!tl?.count} aria-label={playing ? '일시정지' : '재생'}><Icon name={playing ? 'pause' : 'play'} size={16} /></button>
          <button type="button" className={sc.btn} onClick={() => setFi((i) => Math.max(0, i - 1))} disabled={!tl?.count}><Icon name="prev" size={12} /></button>
          <button type="button" className={sc.btn} onClick={() => setFi((i) => Math.min((tl?.count ?? 1) - 1, i + 1))} disabled={!tl?.count}><Icon name="next" size={12} /></button>
        </div>
        <div className={sc.track}>
          <input type="range" min={0} max={Math.max(0, (tl?.count ?? 1) - 1)} value={fi} onChange={(e) => { setPlaying(false); setFi(+e.target.value); }} disabled={!tl?.count} aria-label="모델 프레임" />
          <div className={styles.ticks}>{tl?.frames.map((f, i) => <span key={f.idx} style={{ left: `${(i / Math.max(1, tl.count - 1)) * 100}%` }} className={i === fi ? styles.tOn : ''} />)}</div>
        </div>
        <div className={sc.cue}>
          {cur ? (
            <>
              <b>모델 예측 유효시간 {fmt(cur.valid_start)}{cur.valid_end !== cur.valid_start ? ` ~ ${fmt(cur.valid_end)}` : ''}</b>
              <small>프레임 {fi + 1}/{tl?.count} · 최대 {fmtNum(cur.vmax)} {tl?.unit}{tl?.is_sample ? ' · 샘플' : ''} · 관측 최신 {fmt(latestObs)}</small>
            </>
          ) : <><b>모델 결과 없음</b><small>관측값만 표시 중 · 관측 최신 {fmt(latestObs)}</small></>}
        </div>
      </>)}
    />
  );
}
