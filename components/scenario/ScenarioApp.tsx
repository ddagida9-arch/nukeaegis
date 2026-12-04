'use client';
// /scenario — nuclear-disaster EDUCATION scenario (civil-defence training).
// Left: scenario settings · centre: Cesium 3D · right: hazard reference information · bottom: timeline.
// Two strictly separate layers:
//   1. VisualLayer — illustrative flash / cloud / ring (never a damage estimate)
//   2. ModelLayers — reviewed external model outputs with provenance (the only source of hazard areas)
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './scenario.module.css';
import { ModuleFrame, useModuleEngine } from '@/components/ops/ModuleFrame';
import type { Embed } from '@/lib/ops/embed';
import { PreviewDialog, ReportMenu, ReportPanel, useReports, type ReportContext } from '@/components/reports/ReportCenter';
import Icon from '@/components/earth/Icon';
import { suggestLocal, type Place } from '@/components/earth/places';
import { api, ApiError } from '@/lib/monitor/client';
import type { Health, Shelter } from '@/lib/monitor/types';
import { scenarioApi } from '@/lib/scenario/client';
import type { CameraMode, ConceptId, ModelOutput, Reference, Scenario, ScenarioSettings, SourceRef } from '@/lib/scenario/types';
import { activeCue, autoRate, flash, fmtT, fmtTick, sliderToTime, sunDate, T_MAX, timeToSlider } from '@/lib/scenario/visual';
import { VisualLayer } from './VisualLayer';
import { KIND_COLOR, KIND_NAME, ModelLayers, type PickedFeature } from './ModelLayers';

type Tab = 'concepts' | 'models' | 'actions' | 'shelter' | 'report';
type Rate = 'auto' | 1 | 10 | 60 | 600;
const VIRTUAL = { lat: 35.805, lon: 126.585, name: '가상도시 (실제 도시 아님)', virtual_city: true };
const inKorea = (lat: number, lon: number) => lat > 33 && lat < 38.7 && lon > 124.5 && lon < 131;
const fmtDate = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(iso)) : '—');

function Refs({ refs, ref_ }: { refs: SourceRef[]; ref_: Reference }) {
  return (
    <p className={styles.refs}>
      출처:{' '}
      {refs.map((r, i) => {
        const key = typeof r === 'string' ? r : r.src;
        const s = ref_.sources[key];
        if (!s) return null;
        return (
          <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" title={typeof r === 'string' ? s.title : `${s.title} — ${r.locator ?? ''}`}>
            {s.org.split(' (')[0]} {s.year}{typeof r !== 'string' && r.locator ? ` · ${r.locator}` : ''}
          </a>
        );
      })}
    </p>
  );
}

export default function ScenarioApp({ embed }: { embed?: Embed } = {}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const vis = useRef<VisualLayer | null>(null);
  const mods = useRef<ModelLayers | null>(null);
  const [warn, setWarn] = useState('');
  const [health, setHealth] = useState<Health | null>(null);
  const [ref_, setRef] = useState<Reference | null>(null);
  const [list, setList] = useState<Scenario[]>([]);
  const [cur, setCur] = useState<Scenario | null>(null);
  const [set, setSet] = useState<ScenarioSettings | null>(null);
  const [ground, setGround] = useState(0);
  const [layers, setLayers] = useState<ModelOutput[]>([]);
  const [layerNote, setLayerNote] = useState<string | null>(null);
  const [shown, setShown] = useState<Set<number>>(new Set());
  const [picked, setPicked] = useState<PickedFeature | null>(null);
  const [tab, setTab] = useState<Tab>('concepts');
  // shell menu "분석 보고서" → report tab
  const cmd = embed?.command;
  useEffect(() => {
    if (cmd?.type === 'scenarioTab') setTab(cmd.tab);
  }, [cmd]);
  const [t, setT] = useState(-15);
  const tRef = useRef(-15);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState<Rate>('auto');
  const [pickMode, setPickMode] = useState(false);
  const [q, setQ] = useState('');
  const [sugg, setSugg] = useState<Place[]>([]);
  const [shelters, setShelters] = useState<{ items: Shelter[]; note?: string } | null>(null);
  const [buildings, setBuildings] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [err, setErr] = useState('');

  /* ---------------- engine (own viewer, or the integrated screen's shared one) ---------------- */
  const onClickRef = useRef<(p: { lat: number; lon: number; id?: unknown }) => void>(() => {});
  const { eng, ready } = useModuleEngine({
    embed, mapRef, view: { lat: 33, lon: 127, height: 9_000_000, heading: 0, pitch: -90 },
    handlers: { onClick: (p) => onClickRef.current(p) },
    init: (e) => {
      if (!e.ionOk) setWarn('Cesium ion 토큰이 없어 실제 지형·3D 건물 없이 표시합니다.');
      vis.current = new VisualLayer(e);
      mods.current = new ModelLayers(e);
    },
    dispose: () => {
      vis.current?.destroy();
      mods.current?.clear();
      vis.current = mods.current = null;
    },
    onError: setErr,
  });
  const active = !embed || embed.active;
  const visOn = !embed || embed.layers.scn_visual !== false;
  // independent model layers by hazard kind (shell layer switches); standalone page shows all
  const kindOn = (id: string) => !embed || embed.layers[id] !== false;
  const blastOn = kindOn('scn_blast'), thermalOn = kindOn('scn_thermal'), falloutOn = kindOn('scn_fallout'), otherOn = kindOn('scn_other');
  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  useEffect(() => {
    if (!ready) return;
    vis.current?.setVisible(visOn);
    mods.current?.setKindVisibility((k) => (k === 'blast' ? blastOn : k === 'thermal' ? thermalOn : k === 'fallout' ? falloutOn : otherOn));
  }, [ready, visOn, blastOn, thermalOn, falloutOn, otherOn]);

  /* ---------------- data ---------------- */
  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
    scenarioApi.reference().then(setRef).catch((x) => setErr((x as Error).message));
    scenarioApi.list().then((r) => {
      setList(r.items);
      if (r.items[0]) choose(r.items[0]);
    }).catch((x) => setErr((x as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = useCallback((s: Scenario) => {
    setCur(s);
    setSet(structuredClone(s.settings));
    setPlaying(false);
    tRef.current = -15;
    setT(-15);
    setPicked(null);
    mods.current?.clear();
    setShown(new Set());
    scenarioApi.layers(s.id).then((r) => {
      setLayers(r.items);
      setLayerNote(r.empty_note_ko);
    }).catch(() => {
      setLayers([]);
      setLayerNote('모델 결과 목록을 불러오지 못했습니다. 지도에는 피해·위험 구역을 표시하지 않습니다.');
    });
  }, []);

  /* ---------------- scene placement ---------------- */
  const night = useMemo(() => {
    if (!set) return false;
    if (set.lighting !== 'auto') return set.lighting === 'night';
    const h = Number(set.local_time.slice(0, 2));
    return h < 6 || h >= 19;
  }, [set]);

  useEffect(() => {
    const e = eng.current;
    if (!ready || !e || !set) return;
    let cancelled = false;
    const { lat, lon } = set.location;
    const place = (h: number) => {
      if (cancelled) return;
      setGround(h);
      vis.current?.setScene(set, h, night);
      vis.current?.update(tRef.current);
      vis.current?.setVisible(visOn);
    };
    if (e.ionOk) {
      Promise.race([
        e.C.sampleTerrainMostDetailed(e.v.terrainProvider, [e.C.Cartographic.fromDegrees(lon, lat)]),
        new Promise<null>((r) => setTimeout(() => r(null), 4000)),
      ]).then((s) => place(s?.[0]?.height && Number.isFinite(s[0].height) ? s[0].height : 0)).catch(() => place(0));
    } else place(0);
    // sun lighting belongs to the scenario: on the integrated screen only while this module is shown
    if (active) e.setLighting(true, sunDate(set.date, set.local_time, lon, set.lighting));
    return () => {
      cancelled = true;
    };
  }, [ready, set, night, active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (embed && ready && !active) eng.current?.setLighting(false, new Date());
  }, [active, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // OSM buildings off inside the virtual city (procedural blocks replace them)
  useEffect(() => {
    if (ready && set && active) eng.current?.setBuildings(buildings && !(visOn && set.location.virtual_city));
    if (embed && ready && !active) eng.current?.setBuildings(true);
  }, [ready, buildings, set, active, visOn]); // eslint-disable-line react-hooks/exhaustive-deps

  // camera when the scenario, location or mode changes
  const camKey = set ? `${cur?.id}|${set.location.lat}|${set.location.lon}|${set.camera}|${set.visual_class}|${ground}` : '';
  useEffect(() => {
    if (ready && set && active) vis.current?.applyCamera(set.camera);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, camKey, active]);

  /* ---------------- playback ---------------- */
  useEffect(() => {
    vis.current?.setAnimating(playing);
    if (!playing) return;
    let raf = 0, last = performance.now(), lastUi = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const r = rate === 'auto' ? autoRate(tRef.current) : rate;
      tRef.current = Math.min(T_MAX, tRef.current + dt * r);
      vis.current?.update(tRef.current);
      if (now - lastUi > 80) {
        lastUi = now;
        setT(tRef.current);
      }
      if (tRef.current >= T_MAX) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate]);

  const seek = (nt: number) => {
    tRef.current = nt;
    setT(nt);
    vis.current?.update(nt);
  };

  /* ---------------- map interaction ---------------- */
  onClickRef.current = ({ lat, lon, id }) => {
    if (pickMode && active) {
      setSet((s) => (s ? { ...s, location: { lat, lon, name: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, virtual_city: false } } : s));
      setPickMode(false);
      return;
    }
    const f = mods.current?.pick(id);
    if (f) {
      if (!active) embed?.activate();
      setPicked(f);
      setTab('models');
    }
  };
  // stop playback when the module is hidden on the integrated screen
  useEffect(() => {
    if (!active) setPlaying(false);
  }, [active]);

  useEffect(() => setSugg(q.trim() ? suggestLocal(q.trim(), 6) : []), [q]);
  const goPlace = (lat: number, lon: number, name: string) => {
    setSet((s) => (s ? { ...s, location: { lat, lon, name, virtual_city: false } } : s));
    setQ('');
    setSugg([]);
  };
  const submitSearch = (ev: React.FormEvent) => {
    ev.preventDefault();
    const m = q.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) return goPlace(+m[1], +m[2], `${(+m[1]).toFixed(4)}, ${(+m[2]).toFixed(4)}`);
    if (sugg[0]) goPlace(sugg[0].lat, sugg[0].lon, sugg[0].nameKo);
  };

  // nearest public shelters (real locations in Korea, full backend)
  useEffect(() => {
    setShelters(null);
    if (!set || set.location.virtual_city || !inKorea(set.location.lat, set.location.lon)) return;
    api.sheltersNearby(set.location.lat, set.location.lon, 2).then((r) => setShelters(r)).catch((x) => setShelters({ items: [], note: x instanceof ApiError && x.status === 503 ? '대피시설 DB는 전체 백엔드에서 제공됩니다.' : (x as Error).message }));
  }, [set]);

  /* ---------------- model layers ---------------- */
  const toggleLayer = async (o: ModelOutput) => {
    const L = mods.current;
    if (!L) return;
    const next = new Set(shown);
    if (L.has(o.id)) {
      L.hide(o.id);
      next.delete(o.id);
    } else {
      try {
        await L.show(o, scenarioApi.geojson);
        next.add(o.id);
        L.flyTo(o);
      } catch (x) {
        setErr(`레이어를 불러오지 못했습니다: ${(x as Error).message}`);
      }
    }
    setShown(next);
  };

  const upd = <K extends keyof ScenarioSettings>(k: K, v: ScenarioSettings[K]) => setSet((s) => (s ? { ...s, [k]: v } : s));
  const cue = ref_ ? activeCue(t, ref_.timeline) : null;
  const phase = cue?.phase ?? 'warning';
  const fl = flash(t) * (reduced ? 0.25 : 0.92);
  const focus = new Set<ConceptId>(set?.focus ?? []);
  const pickedOut = picked ? layers.find((l) => l.id === picked.outputId) : null;

  /* ---------------- reports (PDF / Word) ---------------- */
  const rctx: ReportContext = {
    eng: ready ? eng.current : null,
    scenario: cur ? { id: typeof cur.id === 'number' ? cur.id : null, slug: cur.slug ?? null, title: cur.title_ko, summary: cur.summary_ko } : null,
    settings: set as unknown as ReportContext['settings'], t, ground,
    shownModelOutputs: layers.filter((l) => shown.has(l.id)).map((l) => ({ id: l.id, title: l.title })),
  };
  const reports = useReports(rctx);
  const runSim = () => {
    if (!playing && tRef.current >= T_MAX) seek(-15);
    setPlaying((p) => !p);
  };

  return (
    <ModuleFrame
      embed={embed} rootClass={styles.root} mapRef={mapRef} mapClass={styles.map}
      leftClass={`${styles.panel} ${styles.left}`} leftLabel="시나리오 설정" rightClass={`${styles.panel} ${styles.right}`} rightLabel="피해평가 참고정보"
      bottomClass={`${styles.panel} ${styles.bottom}`} bottomEmbedClass={styles.bottom}
      header={(
      <header className={styles.top}>
        <div className={styles.brand}>
          <span className={styles.logo}><Icon name="shield" size={18} /></span>
          <div><b>NUKE AEGIS</b><small>핵재난 대응 교육 시나리오 · 민방위·시민 보호 교육용 3D 시각화</small></div>
        </div>
        <p className={styles.banner} role="note"><Icon name="warn" size={14} /> 섬광·구름·충격파는 <b>시각 연출</b>이며 피해 범위가 아닙니다. 피해·위험 구역은 검토를 거친 외부 모델 결과만 별도 레이어로 표시합니다.</p>
        <nav className={styles.nav}>
          <a href="/monitor"><Icon name="explore" size={14} /> 통합 상황실</a>
          <a href="/scenario/review"><Icon name="gear" size={14} /> 모델 결과 등록·검토</a>
        </nav>
      </header>
      )}
      left={(<>
        <section>
          <h3>1 · 교육용 시나리오</h3>
          <div className={styles.presets}>
            {list.map((s) => (
              <button key={s.id} type="button" className={cur?.id === s.id ? styles.on : ''} onClick={() => choose(s)}>
                <b>{s.title_ko}</b><small>{s.summary_ko}</small>
              </button>
            ))}
            {!list.length && <p className={styles.muted}>{err || '불러오는 중…'}</p>}
          </div>
        </section>
        {set && (
          <>
            <section>
              <h3>2 · 가상 시나리오 위치</h3>
              <p className={styles.kv}><span>현재</span><b>{set.location.name || `${set.location.lat.toFixed(3)}, ${set.location.lon.toFixed(3)}`}</b></p>
              <form className={styles.search} onSubmit={submitSearch} role="search">
                <Icon name="search" size={14} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="도시 이름 또는 좌표 (35.8, 126.6)" aria-label="위치 검색" />
              </form>
              {sugg.length > 0 && <ul className={styles.sugg}>{sugg.map((p) => <li key={p.id}><button type="button" onClick={() => goPlace(p.lat, p.lon, p.nameKo)}>{p.nameKo}<small>{p.country}</small></button></li>)}</ul>}
              <div className={styles.row}>
                <button type="button" className={`${styles.btn} ${pickMode ? styles.on : ''}`} onClick={() => setPickMode((v) => !v)}><Icon name="pin" size={13} /> {pickMode ? '지도를 클릭하세요' : '지도에서 지정'}</button>
                <button type="button" className={styles.btn} onClick={() => upd('location', { ...VIRTUAL })} disabled={set.location.virtual_city}><Icon name="home" size={13} /> 가상도시</button>
              </div>
              <p className={styles.fine}>위치는 화면 연출과 교육 내용에만 쓰입니다. 피해 계산을 하지 않습니다.</p>
            </section>
            <section>
              <h3>3 · 폭발 유형 (연출)</h3>
              <div className={styles.seg}>
                {(['air', 'surface'] as const).map((b) => <button key={b} type="button" className={set.burst === b ? styles.on : ''} onClick={() => upd('burst', b)}>{b === 'air' ? '공중폭발' : '지표폭발'}</button>)}
              </div>
              <p className={styles.fine}>{set.burst === 'air' ? '공중폭발: 화구가 지면에 닿지 않는 경우. 낙진이 상대적으로 적다는 개념을 다룹니다.' : '지표폭발: 흙·잔해가 구름에 섞여 낙진이 많아지는 개념을 다룹니다.'}</p>
              <h3>4 · 교육용 연출 등급</h3>
              <div className={styles.seg}>
                {(ref_?.visual_classes.classes ?? []).map((c) => <button key={c.id} type="button" className={set.visual_class === c.id ? styles.on : ''} onClick={() => upd('visual_class', c.id)}>{c.label_ko.replace('연출 ', '')}</button>)}
              </div>
              <p className={styles.fine}>{ref_?.visual_classes.note_ko}</p>
            </section>
            <section>
              <h3>5·6 · 시간과 조명</h3>
              <div className={styles.row}>
                <label className={styles.field}>날짜<input type="date" value={set.date ?? new Date().toISOString().slice(0, 10)} onChange={(e) => upd('date', e.target.value)} /></label>
                <label className={styles.field}>현지 시각<input type="time" value={set.local_time} onChange={(e) => upd('local_time', e.target.value || '12:00')} /></label>
              </div>
              <div className={styles.seg}>
                {(['auto', 'day', 'night'] as const).map((l) => <button key={l} type="button" className={set.lighting === l ? styles.on : ''} onClick={() => upd('lighting', l)}>{l === 'auto' ? '시각대로' : l === 'day' ? '주간' : '야간'}</button>)}
              </div>
            </section>
            <section>
              <h3>7 · 지도·카메라</h3>
              <div className={styles.seg}>
                {(['map', 'orbit', 'ground'] as CameraMode[]).map((m) => <button key={m} type="button" className={set.camera === m ? styles.on : ''} onClick={() => upd('camera', m)}>{m === 'map' ? '지도(수직)' : m === 'orbit' ? '3D 조감' : '지상 시점'}</button>)}
              </div>
              <button type="button" className={styles.btn} onClick={() => vis.current?.applyCamera(set.camera)}><Icon name="focus" size={13} /> 시점 다시 맞추기</button>
              <label className={styles.check}><input type="checkbox" checked={buildings} onChange={(e) => setBuildings(e.target.checked)} disabled={set.location.virtual_city} /> 실제 3D 건물 (OSM){set.location.virtual_city ? ' — 가상도시에서는 절차 생성 건물 사용' : ''}</label>
              <label className={styles.field}>구름 이동 방향 (연출) {Math.round(set.wind_to_deg)}°
                <input type="range" min={0} max={359} value={set.wind_to_deg} onChange={(e) => upd('wind_to_deg', +e.target.value)} />
              </label>
            </section>
          </>
        )}
        {warn && <p className={styles.note}>{warn}</p>}
        {health?.mode !== 'full' && <p className={styles.note}>간이 모드: 교육 콘텐츠와 시각 연출은 동작합니다. 모델 결과 레이어·대피시설 DB는 전체 백엔드가 필요합니다.</p>}
      </>)}
      right={(<>
        <ReportMenu r={reports} onRun={runSim} onResults={() => setTab('models')} running={playing} />
        <nav className={styles.tabs} role="tablist">
          {([['concepts', '위험 개념'], ['models', `모델 결과${layers.length ? ` (${layers.length})` : ''}`], ['actions', '행동요령'], ['shelter', '대피·경보'], ['report', '보고서']] as [Tab, string][]).map(([k, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} type="button" className={tab === k ? styles.on : ''} onClick={() => setTab(k)}>{n}</button>
          ))}
        </nav>
        <div className={styles.body}>
          {!ref_ && <p className={styles.muted}>{err || '불러오는 중…'}</p>}
          {ref_ && tab === 'concepts' && (
            <section>
              <p className={styles.disc}>{ref_.disclaimer.ko}</p>
              {ref_.concepts.map((c) => (
                <details key={c.id} className={`${styles.card} ${focus.has(c.id) ? styles.focus : ''}`} open={focus.has(c.id)}>
                  <summary><Icon name={c.icon as 'sun'} size={14} /> {c.title_ko}{focus.has(c.id) && <i>이 시나리오의 학습 목표</i>}</summary>
                  <p>{c.body_ko}</p>
                  <ul>{c.key_points_ko.map((k) => <li key={k}>{k}</li>)}</ul>
                  <Refs refs={c.refs} ref_={ref_} />
                </details>
              ))}
            </section>
          )}
          {ref_ && tab === 'models' && (
            <section>
              <div className={styles.legendSep}>
                <span><i className={styles.swVis} /> 시각 연출 (피해 범위 아님)</span>
                <span><i className={styles.swModel} /> 외부 모델 결과 (빗금)</span>
              </div>
              {layers.length === 0 && <p className={styles.empty}>{layerNote ?? '승인된 모델 결과가 없습니다.'}</p>}
              {layers.map((o) => (
                <div key={o.id} className={styles.mo} style={{ ['--k' as string]: KIND_COLOR[o.layer_kind] }}>
                  <div className={styles.moHead}>
                    <label className={styles.check}><input type="checkbox" checked={shown.has(o.id)} onChange={() => toggleLayer(o)} /> <b>{o.title}</b></label>
                    <span className={styles.kind}>{KIND_NAME[o.layer_kind]}</span>
                  </div>
                  <dl className={styles.prov}>
                    <dt>모델</dt><dd>{o.provenance.model_name} <b>v{o.provenance.model_version}</b></dd>
                    <dt>기관</dt><dd>{o.provenance.organization}</dd>
                    {o.provenance.run_at && <><dt>실행</dt><dd>{o.provenance.run_at}</dd></>}
                    <dt>가정</dt><dd><ul>{o.provenance.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></dd>
                    <dt>불확실성</dt><dd>{o.provenance.uncertainty.description}{o.provenance.uncertainty.range ? ` (${o.provenance.uncertainty.range})` : ''}</dd>
                    <dt>적용 한계</dt><dd><ul>{o.provenance.limitations.map((a) => <li key={a}>{a}</li>)}</ul></dd>
                    {o.provenance.validation && <><dt>검증</dt><dd>{o.provenance.validation}</dd></>}
                    <dt>라이선스</dt><dd>{o.provenance.license}</dd>
                    <dt>검토</dt><dd>{o.review_status === 'approved' ? `승인 · ${fmtDate(o.reviewed_at)}` : o.review_status === 'pending' ? '검토 대기' : '반려'}{o.review_note ? ` — ${o.review_note}` : ''}</dd>
                  </dl>
                  <a href={o.provenance.source_url} target="_blank" rel="noopener noreferrer" className={styles.link}>모델 출처 <Icon name="external" size={11} /></a>
                </div>
              ))}
              {picked && (
                <div className={styles.card}>
                  <b>선택한 피처 — {pickedOut?.title ?? `#${picked.outputId}`}</b>
                  <dl className={styles.prov}>{Object.entries(picked.properties).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{String(v)}</dd></Fragment>)}</dl>
                  <p className={styles.fine}>값은 모델이 제공한 그대로이며, 이 시스템이 계산하지 않습니다.</p>
                </div>
              )}
              <h4>연동 가능한 모델 형식</h4>
              {ref_.model_registry.map((m) => (
                <div key={m.id} className={styles.reg}><b>{m.name}</b><span>{m.status_ko}</span><p>{m.notes_ko}</p>{m.refs.length > 0 && <Refs refs={m.refs} ref_={ref_} />}</div>
              ))}
            </section>
          )}
          {ref_ && tab === 'actions' && (
            <section>
              {ref_.actions.map((a) => (
                <div key={a.phase} className={`${styles.card} ${a.phase === phase ? styles.now : ''}`}>
                  <b>{a.phase === phase && <i className={styles.nowTag}>지금 단계</i>}{a.title_ko}</b>
                  <ol>{a.items_ko.map((x) => <li key={x}>{x}</li>)}</ol>
                  <Refs refs={a.refs} ref_={ref_} />
                </div>
              ))}
            </section>
          )}
          {tab === 'report' && <ReportPanel r={reports} ctx={rctx} />}
          {ref_ && tab === 'shelter' && (
            <section>
              <h4>공식 경보·안내</h4>
              <ul className={styles.links}>{ref_.links.map((l) => <li key={l.url + l.title_ko}><a href={l.url} target="_blank" rel="noopener noreferrer"><Icon name={l.kind === 'video' ? 'play' : 'external'} size={12} /> {l.title_ko}</a></li>)}</ul>
              <h4>가까운 대피시설</h4>
              {set?.location.virtual_city && <p className={styles.muted}>가상도시에는 실제 대피시설이 없습니다. 실제 위치를 지정하면 공공데이터 대피시설을 보여줍니다.</p>}
              {shelters?.note && <p className={styles.fine}>{shelters.note}</p>}
              {shelters?.items.map((s) => (
                <div key={s.id} className={styles.shel}>
                  <b>{s.name}</b><span>{Math.round(s.distance_m)} m · {s.facility_type ?? '시설'}{s.is_underground ? ' · 지하' : ''}</span>
                  <small>{s.protection_label}{!s.protection_verified ? ' (핵 방호성능 미평가)' : ''}</small>
                  <a href={s.directions.kakao} target="_blank" rel="noopener noreferrer">길찾기</a>
                </div>
              ))}
              <p className={styles.fine}>민방위 대피시설 지정이 곧 핵폭발 방호성능을 뜻하지는 않습니다. 평가 근거가 등록된 시설만 방호 등급을 표시합니다.</p>
            </section>
          )}
        </div>
      </>)}
      bottom={(<>
        <div className={styles.ctrl}>
          <button type="button" className={styles.play} onClick={() => setPlaying((p) => !p)} aria-label={playing ? '일시정지' : '재생'}><Icon name={playing ? 'pause' : 'play'} size={16} /></button>
          <button type="button" className={styles.btn} onClick={() => { setPlaying(false); seek(-15); }}><Icon name="reset" size={13} /> 처음</button>
          <select value={String(rate)} onChange={(e) => setRate(e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as Rate))} aria-label="재생 속도">
            <option value="auto">자동 속도</option><option value="1">1×</option><option value="10">10×</option><option value="60">60×</option><option value="600">600×</option>
          </select>
          <b className={styles.clock}>{fmtT(t)}</b>
          <span className={styles.rate}>{rate === 'auto' ? `${autoRate(t)}×` : `${rate}×`}</span>
        </div>
        <div className={styles.track}>
          <input type="range" min={0} max={1000} value={Math.round(timeToSlider(t) * 1000)} onChange={(e) => { setPlaying(false); seek(sliderToTime(+e.target.value / 1000)); }} aria-label="시나리오 시간" />
          <div className={styles.marks}>
            {ref_?.timeline.map((c) => (
              <button key={c.t_s} type="button" style={{ left: `${timeToSlider(c.t_s) * 100}%` }} className={cue?.t_s === c.t_s ? styles.on : ''} title={c.label_ko} onClick={() => { setPlaying(false); seek(c.t_s); }}>
                <i />{fmtTick(c.t_s)}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.cue} aria-live="polite">
          {cue && ref_ && <><b>{cue.label_ko}</b><Refs refs={cue.refs} ref_={ref_} /></>}
          <small>0~10분: 시각 연출 · 10분 이후: 대피 교육 단계(시간 압축)</small>
        </div>
      </>)}
      overlay={<>{visOn && <div className={styles.flash} style={{ opacity: fl }} aria-hidden="true" />}<PreviewDialog r={reports} /></>}
    />
  );
}
