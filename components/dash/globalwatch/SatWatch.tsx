'use client';
// GLOBAL WATCH "위성 관측" 탭 — 공개 위성자료 3종을 한 화면에서.
//   ① 재난 피해 지도: Copernicus EMS Rapid Mapping (위성영상 판독으로 만든 침수·피해 범위·건물 피해 등급)
//   ② 산불 확산: NASA FIRMS VIIRS 열점 시간 재생 + 산불 지역 묶음(확산 거리 추정) + NASA EONET 산불 사건
//   ③ 우주기상: NOAA SWPC (SpaceWeather.tsx)
// 모두 무료·공개 자료이며 키가 필요 없습니다 (ZERO COST). 교육·참고용이며 공식 경보가 아닙니다.
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Flame, Map as MapIcon, Pause, Play, RefreshCw, Satellite, SkipBack, Zap } from 'lucide-react';
import {
  AGE_KO, CEMS_ATTRIB, DAMAGE_KO, DEFAULT_KINDS, FIRMS_ATTRIB, FIRMS_REGIONS, clusterFires, dailyCounts, prepareFires, timeRange,
  type CemsActivation, type CemsDetail, type EonetFire, type FireSet, type FirmsRegion, type LayerKind,
} from '@/lib/sat/logic';
import { VIA_KO, ago, fmtKst, getCemsDetail, getCemsLayer, getCemsList, getEonet, getFirms, type Got } from '@/lib/sat/client';
import { AGE_COLOR, CAT_COLOR, DAMAGE_COLOR, SatMap, type Theme } from './satMap';
import SpaceWeather from './SpaceWeather';
import c from './sat.module.css';

export type SatMode = 'damage' | 'fire' | 'space';
const MODES: { k: SatMode; t: string; d: string; icon: typeof MapIcon }[] = [
  { k: 'damage', t: '재난 피해 지도', d: 'Copernicus EMS', icon: MapIcon },
  { k: 'fire', t: '산불 확산', d: 'NASA FIRMS', icon: Flame },
  { k: 'space', t: '우주기상', d: 'NOAA SWPC', icon: Zap },
];
const KIND_KO: Record<LayerKind, string> = { observedEvent: '관측된 재난 범위', builtUp: '건물 피해', transportation: '도로·교통 피해', facilities: '시설 피해', areaOfInterest: '분석 구역 경계', other: '기타' };
type LayerState = { key: string; label: string; state: 'wait' | 'load' | 'ok' | 'err'; n: number };
type Load<T> = { st: 'idle' | 'load' | 'ok' | 'err'; got?: Got<T>; err?: string };

const STATIC_NOTE = '정적판은 사이트를 빌드할 때 받아 둔 자료(스냅샷)를 보여 줍니다. 최신 자료는 사이트를 다시 빌드하면 갱신됩니다.';

function Status({ got, attrib }: { got?: Got<unknown>; attrib: string }) {
  if (!got) return null;
  return <p className={c.fine}>{attrib} · {VIA_KO[got.via]} · {fmtKst(got.fetchedAt)} ({ago(got.fetchedAt)}){got.via === 'snapshot' ? <><br />{STATIC_NOTE}</> : null}</p>;
}

function DailyBars({ rows }: { rows: { day: string; n: number }[] }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <div className={c.bars} role="img" aria-label={`일별 탐지 수: ${rows.map((r) => `${r.day} ${r.n}`).join(', ')}`}>
      {rows.map((r) => (
        <span key={r.day} title={`${r.day} (UTC) · ${r.n.toLocaleString()}개`}>
          <i style={{ height: `${Math.max(4, (r.n / max) * 100)}%` }} /><small>{r.day.slice(5)}</small>
        </span>
      ))}
    </div>
  );
}

export default function SatWatch({ theme, initialMode }: { theme: Theme; initialMode: SatMode }) {
  const [mode, setModeState] = useState<SatMode>(initialMode);
  const mapEl = useRef<HTMLDivElement>(null);
  const sm = useRef<SatMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapFallback, setMapFallback] = useState(false);

  // ① 피해 지도
  const [acts, setActs] = useState<Load<CemsActivation[]>>({ st: 'idle' });
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [cat, setCat] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [detail, setDetail] = useState<Load<CemsDetail>>({ st: 'idle' });
  const [layers, setLayers] = useState<LayerState[]>([]);
  // ② 산불
  const [region, setRegion] = useState<FirmsRegion>('asia');
  const [fires, setFires] = useState<Load<FireSet>>({ st: 'idle' });
  const [hideLow, setHideLow] = useState(true);
  const [eonet, setEonet] = useState<Load<EonetFire[]>>({ st: 'idle' });
  const [showEonet, setShowEonet] = useState(true);
  const [tPlay, setTPlay] = useState<number | null>(null);   // 재생 시각 (ms)
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(6);                     // 1초에 몇 시간

  const setMode = useCallback((m: SatMode) => {
    setModeState(m);
    try { const u = new URL(location.href); u.searchParams.set('tab', 'sat'); u.searchParams.set('sat', m); history.replaceState(null, '', u); } catch { /* */ }
  }, []);

  /* ---------- 지도 ---------- */
  useEffect(() => {
    let dead = false;
    const styles = (window as unknown as { AEGIS_CONFIG?: { mapStyle?: { dark?: string; light?: string } } }).AEGIS_CONFIG?.mapStyle;
    SatMap.create(mapEl.current as HTMLElement, { theme, styles, onPickActivation: (code) => setSel(code), onFallback: () => setMapFallback(true) })
      .then((m) => {
        if (dead) { m.destroy(); return; }
        sm.current = m;
        // 자동 시험(e2e)에서만 지도 상태를 읽을 수 있게
        if (navigator.webdriver) (window as unknown as { __satMap?: SatMap }).__satMap = m; m.map.once('load', () => setMapReady(true)); if (m.map.loaded()) setMapReady(true); })
      .catch(() => setMapFallback(true));
    return () => { dead = true; sm.current?.destroy(); sm.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void sm.current?.setTheme(theme); }, [theme]);
  useEffect(() => {
    if (mode !== 'space') { sm.current?.setMode(mode); setTimeout(() => sm.current?.map.resize(), 0); }
  }, [mode, mapReady]);

  /* ---------- ① 데이터 ---------- */
  const loadActs = useCallback(() => {
    setActs({ st: 'load' });
    getCemsList().then((got) => setActs({ st: 'ok', got })).catch((e) => setActs({ st: 'err', err: String(e?.message || e) }));
  }, []);
  useEffect(() => { if (mode === 'damage' && acts.st === 'idle') loadActs(); }, [mode, acts.st, loadActs]);
  const actList = useMemo(() => (acts.got?.data || []).filter((a) => (!onlyOpen || !a.closed) && (!cat || a.categoryKo === cat)), [acts.got, onlyOpen, cat]);
  const cats = useMemo(() => [...new Set((acts.got?.data || []).map((a) => a.categoryKo))], [acts.got]);
  useEffect(() => { if (mapReady) sm.current?.setActivations(actList, sel); }, [actList, sel, mapReady]);

  useEffect(() => {
    if (!sel || !mapReady) return;
    let dead = false;
    const m = sm.current;
    m?.clearCems(); setLayers([]);
    setDetail({ st: 'load' });
    const a = acts.got?.data.find((x) => x.code === sel);
    if (a) m?.flyTo(a.lon, a.lat, 7);
    getCemsDetail(sel).then(async (got) => {
      if (dead) return;
      setDetail({ st: 'ok', got });
      if (got.data.bbox) m?.fit(got.data.bbox, 12);
      const want = got.data.layers.filter((l) => DEFAULT_KINDS.includes(l.kind)).slice(0, 12);
      const st: LayerState[] = want.map((l) => ({ key: l.url, label: `${KIND_KO[l.kind]} · ${l.aoi} · ${l.product}`, state: 'wait', n: 0 }));
      setLayers(st);
      for (let i = 0; i < want.length; i++) {
        if (dead) return;
        setLayers((s) => s.map((x, j) => (j === i ? { ...x, state: 'load' } : x)));
        try {
          const fc = await getCemsLayer(want[i].url);
          if (dead) return;
          m?.addCems(want[i], fc);
          setLayers((s) => s.map((x, j) => (j === i ? { ...x, state: 'ok', n: fc.features.length } : x)));
        } catch { setLayers((s) => s.map((x, j) => (j === i ? { ...x, state: 'err' } : x))); }
      }
    }).catch((e) => { if (!dead) setDetail({ st: 'err', err: String(e?.message || e) }); });
    return () => { dead = true; };
  }, [sel, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- ② 데이터 ---------- */
  const loadFires = useCallback((r: FirmsRegion) => {
    setFires({ st: 'load' }); setPlaying(false); setTPlay(null);
    getFirms(r).then((got) => setFires({ st: 'ok', got })).catch((e) => setFires({ st: 'err', err: String(e?.message || e) }));
  }, []);
  useEffect(() => { if (mode === 'fire' && fires.st === 'idle') loadFires(region); }, [mode, fires.st, region, loadFires]);
  useEffect(() => {
    if (mode !== 'fire' || eonet.st !== 'idle') return;
    setEonet({ st: 'load' });
    getEonet().then((got) => setEonet({ st: 'ok', got })).catch((e) => setEonet({ st: 'err', err: String(e?.message || e) }));
  }, [mode, eonet.st]);

  const fireRows = useMemo(() => prepareFires(fires.got?.data.rows || [], { minConf: hideLow ? 1 : 0 }), [fires.got, hideLow]);
  const range = useMemo(() => timeRange(fireRows), [fireRows]);
  const daily = useMemo(() => dailyCounts(fireRows), [fireRows]);
  const clusters = useMemo(() => clusterFires(fireRows, FIRMS_REGIONS[region].days > 1 ? 0.1 : 0.15, 5).slice(0, 8), [fireRows, region]);
  const tNow = tPlay ?? range?.[1] ?? null;
  useEffect(() => { if (mapReady) sm.current?.setFires(fireRows); }, [fireRows, mapReady]);
  useEffect(() => { if (mapReady && tNow !== null) sm.current?.setFireTime(Math.floor(tNow / 60000)); }, [tNow, mapReady]);
  useEffect(() => { if (mapReady) sm.current?.setEonet(eonet.got?.data || [], showEonet); }, [eonet.got, showEonet, mapReady]);
  useEffect(() => {
    if (!playing || !range) return;
    let last = performance.now(), raf = 0;
    const tick = (now: number) => {
      const dt = now - last; last = now;
      setTPlay((t) => {
        const n = (t ?? range[0]) + dt * speed * 3600;   // speed 시간/초
        if (n >= range[1]) { setPlaying(false); return range[1]; }
        return n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, range, speed]);
  const visibleCount = useMemo(() => (tNow === null ? 0 : fireRows.filter((r) => r[2] * 60000 <= tNow).length), [fireRows, tNow]);
  const frontCount = useMemo(() => (tNow === null ? 0 : fireRows.filter((r) => r[2] * 60000 <= tNow && tNow - r[2] * 60000 <= 6 * 3600_000).length), [fireRows, tNow]);

  const selAct = acts.got?.data.find((a) => a.code === sel) || null;
  const eonetList = useMemo(() => [...(eonet.got?.data || [])].sort((a, b) => Number(a.prescribed) - Number(b.prescribed)).slice(0, 8), [eonet.got]);

  return (
    <div className={c.wrap} data-sat-mode={mode}>
      <aside className={c.side}>
        <div className={c.modes} role="tablist" aria-label="위성 관측 종류">
          {MODES.map((m) => { const I = m.icon; return (
            <button key={m.k} type="button" role="tab" aria-selected={mode === m.k} onClick={() => setMode(m.k)} data-sat-tab={m.k}>
              <I size={16} aria-hidden="true" /><span><b>{m.t}</b><small>{m.d}</small></span>
            </button>
          ); })}
        </div>

        {mode === 'damage' && (
          <div className={c.panel} data-panel="damage">
            <h2>재난 피해 지도 <small>위성영상 판독 · Copernicus EMS 신속 지도</small></h2>
            <p className={c.lead}>재난이 나면 각국 당국 요청으로 유럽연합 Copernicus가 위성영상(광학·레이더)을 판독해 침수·피해 범위와 건물·도로 피해 등급 지도를 만듭니다. 목록에서 재난을 고르면 지도 위에 겹쳐 보여 줍니다.</p>
            <div className={c.row}>
              <label className={c.check}><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> 진행 중만</label>
              <select className={c.select} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="재난 종류">
                <option value="">모든 종류</option>{cats.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <button type="button" className={c.iconBtn} onClick={loadActs} title="목록 새로 받기" aria-label="목록 새로 받기"><RefreshCw size={14} aria-hidden="true" /></button>
            </div>
            {acts.st === 'load' && <p className={c.fine} role="status">발동 목록을 받는 중…</p>}
            {acts.st === 'err' && <p className={c.err} role="alert">피해 지도 목록을 받지 못했습니다{acts.err?.includes('404') ? ' (이 사이트에 스냅샷이 아직 없습니다)' : ''}. <a href="https://mapping.emergency.copernicus.eu/" target="_blank" rel="noopener">Copernicus EMS에서 직접 보기</a></p>}
            {selAct && (
              <article className={c.detail} data-sat-detail={selAct.code}>
                <header><span className={c.dot} style={{ background: CAT_COLOR[selAct.categoryKo] || '#94a3b8' }} /><b>{selAct.name}</b></header>
                <p className={c.meta}>{selAct.code} · {selAct.categoryKo} · {selAct.countries.join(', ')} · 발생 {fmtKst(selAct.eventTime, true)} · 발동 {fmtKst(selAct.activationTime, true)} · {selAct.closed ? '종료' : <b className={c.live}>진행 중</b>}</p>
                {detail.st === 'load' && <p className={c.fine}>상세를 받는 중…</p>}
                {detail.st === 'err' && <p className={c.err}>상세 지도를 받지 못했습니다. 원문에서 보세요.</p>}
                {detail.got && detail.st === 'ok' && (
                  <>
                    {detail.got.data.images.length > 0 && <p className={c.meta}>판독 위성영상: {[...new Set(detail.got.data.images.map((i) => `${i.sensor}${i.time ? ` (${fmtKst(i.time)})` : ''}`))].slice(0, 4).join(', ')}</p>}
                    {layers.length ? (
                      <ul className={c.layers}>
                        {layers.map((l) => <li key={l.key} data-state={l.state}>{l.label} <small>{l.state === 'ok' ? `${l.n.toLocaleString()}개` : l.state === 'err' ? '받지 못함' : l.state === 'load' ? '받는 중…' : '대기'}</small></li>)}
                      </ul>
                    ) : <p className={c.fine}>아직 공개된 피해 지도 레이어가 없습니다 (판독 진행 중이거나 지도 이미지만 있음).</p>}
                    <div className={c.legend}>
                      <span><i style={{ background: '#3b9dff' }} />침수 범위</span><span><i style={{ background: '#ff6b2c' }} />화재 범위</span>
                      {DAMAGE_KO.map((t, i) => <span key={t}><i style={{ background: DAMAGE_COLOR[i] }} />{t}</span>)}
                      <span><i className={c.dash} />분석 구역</span>
                    </div>
                  </>
                )}
                <p className={c.links}>
                  <a href={`https://mapping.emergency.copernicus.eu/activations/${selAct.code}/`} target="_blank" rel="noopener"><ExternalLink size={13} aria-hidden="true" />Copernicus 원문·PDF 지도</a>
                  {detail.got?.data.reportLink && <a href={detail.got.data.reportLink} target="_blank" rel="noopener"><ExternalLink size={13} aria-hidden="true" />분석 보고서</a>}
                </p>
              </article>
            )}
            <ul className={c.list} aria-label="Copernicus EMS 발동 목록">
              {actList.map((a) => (
                <li key={a.code}>
                  <button type="button" aria-pressed={a.code === sel} onClick={() => setSel(a.code)} data-act={a.code}>
                    <span className={c.dot} style={{ background: CAT_COLOR[a.categoryKo] || '#94a3b8', opacity: a.closed ? 0.55 : 1 }} />
                    <span><b>{a.name}</b><small>{a.code} · {a.categoryKo} · {fmtKst(a.activationTime, true).slice(0, 10)}{a.closed ? '' : ' · 진행 중'}</small></span>
                  </button>
                </li>
              ))}
              {acts.st === 'ok' && !actList.length && <li className={c.fine}>조건에 맞는 발동이 없습니다.</li>}
            </ul>
            <Status got={acts.got} attrib={CEMS_ATTRIB} />
            <p className={c.fine}>지도는 각국이 요청한 재난만 있으며, 판독 시점의 위성영상 기준입니다. 구름·영상 해상도 때문에 실제 피해와 다를 수 있습니다.</p>
          </div>
        )}

        {mode === 'fire' && (
          <div className={c.panel} data-panel="fire">
            <h2>산불 확산 <small>NOAA-20 위성 VIIRS 열점 · NASA FIRMS</small></h2>
            <p className={c.lead}>위성이 하루 두 번(낮·밤) 지나가며 탐지한 뜨거운 지점(열점)을 시간 순서로 재생합니다. 빨간 점이 가장 최근 탐지 = 불이 번지는 앞쪽입니다.</p>
            <div className={c.row}>
              <select className={c.select} value={region} onChange={(e) => { const r = e.target.value as FirmsRegion; setRegion(r); loadFires(r); }} aria-label="지역">
                {Object.entries(FIRMS_REGIONS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <label className={c.check}><input type="checkbox" checked={hideLow} onChange={(e) => setHideLow(e.target.checked)} /> 신뢰도 낮음 제외</label>
              <label className={c.check}><input type="checkbox" checked={showEonet} onChange={(e) => setShowEonet(e.target.checked)} /> 산불 사건(EONET)</label>
            </div>
            {fires.st === 'load' && <p className={c.fine} role="status">위성 열점을 받는 중… (수만 개일 수 있습니다)</p>}
            {fires.st === 'err' && <p className={c.err} role="alert">산불 탐지 자료를 받지 못했습니다{fires.err?.includes('404') ? ' (이 사이트에 스냅샷이 아직 없습니다)' : ''}. <a href="https://firms.modaps.eosdis.nasa.gov/map/" target="_blank" rel="noopener">NASA FIRMS 지도에서 보기</a></p>}
            {fires.st === 'ok' && range && tNow !== null && (
              <>
                <div className={c.play}>
                  <button type="button" className={c.iconBtn} onClick={() => { setTPlay(range[0]); setPlaying(true); }} title="처음부터 재생" aria-label="처음부터 재생"><SkipBack size={15} aria-hidden="true" /></button>
                  <button type="button" className={c.btnPri} onClick={() => { if (!playing && tNow >= range[1]) setTPlay(range[0]); setPlaying((p) => !p); }} data-fire-play>
                    {playing ? <><Pause size={15} aria-hidden="true" />멈춤</> : <><Play size={15} aria-hidden="true" />확산 재생</>}
                  </button>
                  <select className={c.select} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="재생 속도">
                    <option value={2}>1초 = 2시간</option><option value={6}>1초 = 6시간</option><option value={12}>1초 = 12시간</option><option value={24}>1초 = 1일</option>
                  </select>
                </div>
                <input className={c.slider} type="range" min={range[0]} max={range[1]} step={600_000} value={tNow} aria-label="재생 시각"
                  onChange={(e) => { setPlaying(false); setTPlay(Number(e.target.value)); }} data-fire-slider />
                <p className={c.clock} data-fire-time>{fmtKst(tNow, true)} · 표시 {visibleCount.toLocaleString()}개 · 최근 6시간 {frontCount.toLocaleString()}개</p>
                <div className={c.legend}>{AGE_KO.map((t, i) => <span key={t}><i style={{ background: AGE_COLOR[i] }} />{t}</span>)}<span><i className={c.ring} />EONET 산불 사건</span></div>
                <DailyBars rows={daily} />
                <h3 className={c.h3}>큰 산불 지역 <small>열점을 묶어 계산 · 클릭하면 이동</small></h3>
                <ol className={c.list} aria-label="큰 산불 지역">
                  {clusters.map((k, i) => (
                    <li key={k.id}>
                      <button type="button" onClick={() => { sm.current?.fit(k.bbox, 10); setPlaying(false); setTPlay(k.last); }} data-cluster={i}>
                        <span className={c.rank}>{i + 1}</span>
                        <span><b>{k.lat.toFixed(2)}°, {k.lon.toFixed(2)}° · 열점 {k.n.toLocaleString()}개</b>
                          <small>{k.days}일 지속 · {k.growthKm > 0 ? `확산 추정 ${k.growthKm} km · ` : ''}범위 {k.spanKm} km · 최대 FRP {k.frpMax} MW</small></span>
                      </button>
                    </li>
                  ))}
                  {!clusters.length && <li className={c.fine}>묶을 만큼 모인 열점이 없습니다.</li>}
                </ol>
              </>
            )}
            {fires.st === 'ok' && !range && <p className={c.fine}>이 기간·지역에 탐지된 열점이 없습니다.</p>}
            {eonet.st === 'ok' && eonetList.length > 0 && showEonet && (
              <>
                <h3 className={c.h3}>진행 중 산불 사건 <small>NASA EONET · 최근 30일</small></h3>
                <ul className={c.list}>
                  {eonetList.map((e) => (
                    <li key={e.id}><button type="button" onClick={() => sm.current?.flyTo(e.lon, e.lat, 9)}>
                      <span className={c.dot} style={{ background: e.prescribed ? '#94a3b8' : '#fde047' }} />
                      <span><b>{e.title}</b><small>{e.prescribed ? '계획 소각(RX) · ' : ''}{e.size ? `${e.size} · ` : ''}{fmtKst(e.date)}</small></span>
                    </button></li>
                  ))}
                </ul>
              </>
            )}
            <Status got={fires.got} attrib={FIRMS_ATTRIB} />
            <p className={c.fine}>열점은 위성이 지나갈 때만 보이고 구름·연기에 가리면 놓칩니다. 공장 굴뚝·화산 같은 다른 열원도 섞일 수 있습니다. 확산 거리는 첫날 열점 중심에서 가장 늦은 열점까지의 직선거리로 계산한 추정값입니다. 산불 신고는 119.</p>
          </div>
        )}

        {mode === 'space' && (
          <div className={c.panel} data-panel="space">
            <h2>우주기상 <small>NOAA SWPC 실시간</small></h2>
            <p className={c.lead}>태양 폭발과 지자기 폭풍은 전력망·통신·위성항법(GPS)을 멈출 수 있습니다. 오른쪽에서 지금 상태와 3일 예보를 확인하세요.</p>
            <ul className={c.gloss}>
              <li><b>G (지자기 폭풍)</b> 전력망·위성·GPS — Kp 지수 5 이상이면 G1</li>
              <li><b>R (전파 두절)</b> 태양 플레어 X선 — M급 이상이면 R1</li>
              <li><b>S (태양 방사선 폭풍)</b> 고에너지 양성자 — 우주인·극지 항공</li>
            </ul>
            <p className={c.fine}>1–5단계 중 숫자가 클수록 심합니다. 자료는 브라우저가 NOAA에서 직접 받습니다 (10분마다 갱신).</p>
          </div>
        )}
      </aside>

      <main className={c.main}>
        <div className={c.mapBox} hidden={mode === 'space'}>
          <div ref={mapEl} className={c.map} data-sat-map />
          {mapFallback && <p className={c.mapNote}>바탕지도 서비스에 연결하지 못해 내장 저해상도 지도로 표시합니다.</p>}
          <p className={c.badge}><Satellite size={13} aria-hidden="true" />{mode === 'damage' ? 'Copernicus EMS 위성 판독 지도' : 'NASA FIRMS 위성 열점'}</p>
        </div>
        {mode === 'space' && <SpaceWeather active />}
      </main>
    </div>
  );
}
