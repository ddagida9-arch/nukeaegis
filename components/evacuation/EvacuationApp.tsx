'use client';
// /evacuation — NUKE AEGIS evacuation guidance. Official instructions first; for nuclear / radiological / chemical
// incidents the screen shows shelter-in-place guidance and NO route unless an official evacuation order is confirmed.
// Location: explicit consent, used only for the request, kept on this device for offline "last confirmed" info.
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import sc from '../scenario/scenario.module.css';
import styles from './evac.module.css';
import Icon from '@/components/earth/Icon';
import { api } from '@/lib/monitor/client';
import type { Alerts as WxAlerts } from '@/lib/monitor/weatherTypes';
import { radApi } from '@/lib/radiation/client';
import type { Alert as RadAlert } from '@/lib/radiation/types';
import { evacApi, type PlanReq } from '@/lib/evacuation/client';
import { clearLast, fmtDist, fmtMin, loadLast, movedEnough, parseLatLon, saveLast, type Saved } from '@/lib/evacuation/geo';
import type { FC, Guidance, Incident, Instruction, PlanResult, Profile, Route } from '@/lib/evacuation/types';
import { scenarioApi } from '@/lib/scenario/client';
import { EvacLayer, type EvacPick } from './EvacLayer';
import { ModuleFrame, useModuleEngine } from '@/components/ops/ModuleFrame';
import type { Embed } from '@/lib/ops/embed';

type Tab = 'routes' | 'shelters' | 'indoor' | 'alerts' | 'contacts' | 'data';
type Loc = { lat: number; lon: number; acc: number | null; src: 'gps' | 'manual' };
const INCIDENTS: [Incident, string][] = [['general', '일반 재난'], ['earthquake', '지진'], ['flood', '홍수·침수'], ['tsunami', '지진해일'], ['fire', '화재·산불'],
  ['landslide', '산사태'], ['chemical', '화학사고'], ['radiological', '방사능 누출'], ['nuclear', '핵폭발·핵공격']];
const PROFILES: [Profile, string, string][] = [['walk', '보행', 'walk'], ['elderly', '고령자 보행', 'walk'], ['wheelchair', '휠체어', 'walk'], ['car', '차량', 'car']];
const KIND_KO: Record<Route['kind'], string> = { primary: '우선 추천 경로', alternative: '대체 경로 (같은 시설)', other_shelter: '다른 대피시설 경로' };
const GUIDE_KEY = 'nuke-aegis-indoor-guidance';
const CONTACTS = [{ name: '119 화재·구조·구급', tel: '119' }, { name: '112 경찰', tel: '112' }, { name: '110 정부 민원 안내', tel: '110' }];
const fmt = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }).format(new Date(iso)) : '—');

export default function EvacuationApp({ embed }: { embed?: Embed } = {}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const lay = useRef<EvacLayer | null>(null);
  const watch = useRef<number | null>(null);
  const lastPlanAt = useRef<{ lat: number; lon: number } | null>(null);
  const [consent, setConsent] = useState(false);
  const [askConsent, setAskConsent] = useState(false);
  const [loc, setLoc] = useState<Loc | null>(null);
  const [locErr, setLocErr] = useState('');
  const [pickMode, setPickMode] = useState(false);
  const [coordQ, setCoordQ] = useState('');
  const [incident, setIncident] = useState<Incident>('general');
  const [instruction, setInstruction] = useState<Instruction>('unknown');
  const [profile, setProfile] = useState<Profile>('walk');
  const [res, setRes] = useState<PlanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [online, setOnline] = useState(true);
  const [saved, setSaved] = useState<Saved<PlanResult> | null>(null);
  const [usingSaved, setUsingSaved] = useState(false);
  const [guide, setGuide] = useState<Guidance | null>(null);
  const [tab, setTab] = useState<Tab>('routes');
  const [showAlt, setShowAlt] = useState(true);
  const [anim, setAnim] = useState(true);
  const [big, setBig] = useState(false);
  const [overlays, setOverlays] = useState<{ closures: FC | null; hazards: FC | null }>({ closures: null, hazards: null });
  const [alerts, setAlerts] = useState<{ rad: RadAlert[]; wx: WxAlerts | null; ok: boolean }>({ rad: [], wx: null, ok: true });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  /* ---------------- engine (own viewer, or the integrated screen's shared one), offline support ---------------- */
  const onClickRef = useRef<(p: { lat: number; lon: number; id?: unknown }) => void>(() => {});
  const { eng, ready } = useModuleEngine({
    embed, mapRef, view: { lat: 36.3, lon: 127.8, height: 900_000, heading: 0, pitch: -90 },
    handlers: { onClick: (p) => onClickRef.current(p) },
    init: (e) => {
      lay.current = new EvacLayer(e);
    },
    dispose: () => {
      lay.current?.destroy();
      lay.current = null;
    },
    onError: setErr,
  });
  const active = !embed || embed.active;
  const showRoutes = !embed || embed.layers.evac_routes !== false;
  const showOverlays = !embed || embed.layers.evac_overlays !== false;
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    setSaved(loadLast<PlanResult>());
    try {
      const g = localStorage.getItem(GUIDE_KEY);
      if (g) setGuide(JSON.parse(g));
    } catch {
      /* ignore */
    }
    scenarioApi.reference().then((r) => {
      const g: Guidance = { title_ko: '안전한 실내 대피', actions: r.actions.filter((a) => ['warning', 'flash', 'after_blast', 'fallout', 'shelter', 'decon'].includes(a.phase)),
        sources: r.sources };
      setGuide(g);
      try {
        localStorage.setItem(GUIDE_KEY, JSON.stringify(g));
      } catch {
        /* ignore */
      }
    }).catch(() => {});
    // offline support: the integrated screen registers the same worker for /monitor
    if (!embed && 'serviceWorker' in navigator) navigator.serviceWorker.register('/evac-sw.js', { scope: '/evacuation' }).catch(() => {});
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- official alerts ---------------- */
  const loadAlerts = useCallback(() => {
    Promise.allSettled([radApi.alerts(), api.wx.alerts()]).then(([r, w]) => {
      setAlerts({ rad: r.status === 'fulfilled' ? r.value.official ?? [] : [], wx: w.status === 'fulfilled' ? w.value : null, ok: r.status === 'fulfilled' || w.status === 'fulfilled' });
    });
  }, []);
  useEffect(() => {
    loadAlerts();
    const id = setInterval(loadAlerts, 60_000);
    return () => clearInterval(id);
  }, [loadAlerts]);

  /* ---------------- location ---------------- */
  const startGps = useCallback(() => {
    if (!('geolocation' in navigator)) return setLocErr('이 기기에서는 위치 확인을 지원하지 않습니다. 지도에서 직접 지정하세요.');
    setLocErr('');
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = navigator.geolocation.watchPosition(
      (p) => setLoc({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, src: 'gps' }),
      (e) => setLocErr(e.code === e.PERMISSION_DENIED ? '위치 권한이 거부되었습니다. 지도에서 직접 위치를 지정할 수 있습니다.' : '현재 위치를 확인하지 못했습니다. 지도에서 직접 지정하세요.'),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );
  }, []);
  const requestLocation = () => (consent ? startGps() : setAskConsent(true));
  const agree = () => {
    setConsent(true);
    setAskConsent(false);
    startGps();
  };
  const revoke = () => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setConsent(false);
    setLoc(null);
    setRes(null);
    clearLast();
    setSaved(null);
    lay.current?.setMe(null);
    lay.current?.setRoutes([], {});
    lay.current?.setShelters([], null);
  };

  useEffect(() => {
    if (!ready) return;
    lay.current?.setMe(loc, loc?.acc);
    if (loc && !res) eng.current?.flyTo({ lat: loc.lat, lon: loc.lon, kind: 'city' }, { range: 3500, pitch: -55 });
  }, [ready, loc]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- planning ---------------- */
  const plan = useCallback(async (opts: { profile?: Profile; recalc?: boolean; shelter?: number | null } = {}) => {
    if (!loc || !consent) return requestLocation();
    const p = opts.profile ?? profile;
    const body: PlanReq = { origin: { lat: loc.lat, lon: loc.lon }, profile: p, incident, official_instruction: instruction, shelter_id: opts.shelter ?? null, consent: true };
    setBusy(true);
    setErr('');
    try {
      const out = opts.recalc && res?.routes[0]
        ? await evacApi.recalc({ ...body, shelter_id: opts.shelter ?? res.routes[0].shelter_id, previous_edge_ids: res.routes[0].edge_ids })
        : await evacApi.routes(body);
      setRes(out);
      setUsingSaved(false);
      setUpdatedAt(new Date().toISOString());
      lastPlanAt.current = { lat: loc.lat, lon: loc.lon };
      saveLast(out);
      setSaved(loadLast<PlanResult>());
      setTab(out.policy.routes_allowed ? 'routes' : 'indoor');
      const pts: [number, number][] = [[loc.lon, loc.lat], ...out.routes.flatMap((r) => r.geometry.coordinates)];
      if (out.routes.length) lay.current?.frame(pts);
      const d = 0.03;
      const bbox = [loc.lon - d * 3, loc.lat - d * 2, loc.lon + d * 3, loc.lat + d * 2].map((x) => x.toFixed(4)).join(',');
      Promise.all([evacApi.closures(bbox).catch(() => null), evacApi.hazards(bbox).catch(() => null)]).then(([closures, hazards]) => setOverlays({ closures, hazards }));
    } catch (e) {
      setErr(`서버에 연결하지 못했습니다 (${(e as Error).message}). 마지막으로 확인한 정보와 실내 대피 안내를 표시합니다.`);
      const last = loadLast<PlanResult>();
      if (last) {
        setRes(last.data);
        setUsingSaved(true);
      }
      setTab('indoor');
    } finally {
      setBusy(false);
    }
  }, [loc, consent, profile, incident, instruction, res]); // eslint-disable-line react-hooks/exhaustive-deps

  // automatic recalculation: on movement ≥ 50 m (GPS) and every 60 s while a route is shown
  useEffect(() => {
    if (!res?.policy.routes_allowed || !loc || loc.src !== 'gps' || busy) return;
    if (movedEnough(lastPlanAt.current, loc, 50)) plan({ recalc: true });
  }, [loc]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!res?.policy.routes_allowed) return;
    const id = setInterval(() => online && plan({ recalc: true }), 60_000);
    return () => clearInterval(id);
  }, [res?.policy.routes_allowed, online, plan]);

  useEffect(() => {
    if (!ready) return;
    const routes = showRoutes && res?.policy.routes_allowed ? res.routes : [];
    lay.current?.setRoutes(routes, { alternative: showAlt, other_shelter: showAlt });
    lay.current?.setShelters(showRoutes && res?.policy.routes_allowed ? res.shelters : [], routes[0]?.shelter_id ?? null);
    lay.current?.animate(routes[0] ?? null, anim && active);
  }, [ready, res, showAlt, anim, showRoutes, active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ready) lay.current?.setOverlays(showOverlays ? overlays.closures : null, showOverlays ? overlays.hazards : null);
  }, [ready, overlays, showOverlays]);

  onClickRef.current = ({ lat, lon, id }) => {
    if (pickMode && active) {
      setConsent(true);
      setLoc({ lat, lon, acc: null, src: 'manual' });
      setPickMode(false);
      return;
    }
    const p: EvacPick | null = lay.current?.pick(id) ?? null;
    if (p?.kind === 'evac_shelter') {
      if (!active) embed?.activate();
      plan({ shelter: p.id });
    }
  };
  // unified search on the integrated screen can hand over a point as the origin (only after consent / explicit choice)
  const cmd = embed?.command;
  useEffect(() => {
    if (cmd?.type === 'point' && embed?.active) {
      setConsent(true);
      setLoc({ lat: cmd.lat, lon: cmd.lon, acc: null, src: 'manual' });
    }
  }, [cmd]); // eslint-disable-line react-hooks/exhaustive-deps

  const setManual = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseLatLon(coordQ);
    if (!p) return setLocErr('좌표 형식: 위도, 경도 (예: 37.5665, 126.9780)');
    setConsent(true);
    setLoc({ ...p, acc: null, src: 'manual' });
    setCoordQ('');
  };

  const sip = res && !res.policy.routes_allowed;
  const shelterById = (id: number) => res?.shelters.find((s) => s.id === id);
  const highU = res?.uncertainty?.filter((u) => u.level === 'high') ?? [];
  const wxItems = alerts.wx?.items ?? [];

  return (
    <ModuleFrame
      embed={embed} rootClass={sc.root} extraClass={big ? styles.big : ''} mapRef={mapRef} mapClass={sc.map}
      leftClass={`${sc.panel} ${sc.left}`} leftLabel="대피 기능" rightClass={`${sc.panel} ${sc.right}`} rightLabel="대피 안내 결과"
      bottomClass={`${sc.panel} ${styles.foot}`} bottomEmbedClass={styles.foot}
      header={(
      <header className={sc.top}>
        <div className={sc.brand}>
          <span className={sc.logo}><Icon name="pin" size={18} /></span>
          <div><b>NUKE AEGIS</b><small>AI 대피 경로 안내 — 공식 재난 지침 우선</small></div>
        </div>
        <p className={`${sc.banner} ${styles.banner}`} role="note"><Icon name="warn" size={14} /> 재난문자·방송 등 <b>공식 지시가 이 안내보다 우선</b>합니다. 핵·방사선 상황에서는 공식 대피 지시가 없으면 이동 경로를 안내하지 않습니다.</p>
        <nav className={sc.nav}>
          <span className={online ? styles.on : styles.offline}>{online ? '● 온라인' : '● 오프라인'}</span>
          <button type="button" className={sc.btn} onClick={() => setBig((b) => !b)} aria-pressed={big}>가 큰 글씨</button>
          <a href="/monitor"><Icon name="explore" size={14} /> 통합 상황실</a>
        </nav>
      </header>
      )}
      left={(<>
        <section>
          <div className={styles.actions}>
            <button type="button" onClick={requestLocation}><Icon name="locate" size={18} />현재 위치 확인</button>
            <button type="button" onClick={() => { plan(); setTab('shelters'); }} disabled={!loc || busy}><Icon name="home" size={18} />가까운 대피시설</button>
            <button type="button" className={styles.indoor} onClick={() => setTab('indoor')}><Icon name="shield" size={18} />안전한 실내 대피</button>
            <button type="button" onClick={() => { setProfile('walk'); plan({ profile: 'walk' }); }} disabled={!loc || busy}><Icon name="pin" size={18} />보행 경로</button>
            <button type="button" onClick={() => { setProfile('car'); plan({ profile: 'car' }); }} disabled={!loc || busy}><Icon name="next" size={18} />차량 경로</button>
            <button type="button" onClick={() => { setShowAlt(true); setTab('routes'); }} disabled={!res?.routes.length}><Icon name="link" size={18} />대체 경로</button>
            <button type="button" onClick={() => setTab('alerts')}><Icon name="warn" size={18} />공식 재난경보{alerts.rad.length + wxItems.length ? ` (${alerts.rad.length + wxItems.length})` : ''}</button>
            <button type="button" className={styles.sos} onClick={() => setTab('contacts')}><Icon name="help" size={18} />긴급 연락처</button>
          </div>
        </section>
        <section>
          <h3>위치</h3>
          <p className={sc.kv}><span>현재</span><b>{loc ? `${loc.lat.toFixed(5)}, ${loc.lon.toFixed(5)} ${loc.src === 'gps' ? `(GPS ±${Math.round(loc.acc ?? 0)} m)` : '(직접 지정)'}` : '확인 전'}</b></p>
          <div className={sc.row}>
            <button type="button" className={`${sc.btn} ${pickMode ? sc.on : ''}`} onClick={() => setPickMode((v) => !v)}><Icon name="pin" size={13} /> {pickMode ? '지도를 누르세요' : '지도에서 지정'}</button>
            {consent && <button type="button" className={sc.btn} onClick={revoke}>위치 사용 중지·삭제</button>}
          </div>
          <form className={sc.search} onSubmit={setManual}><Icon name="search" size={14} /><input value={coordQ} onChange={(e) => setCoordQ(e.target.value)} placeholder="위도, 경도 직접 입력" aria-label="좌표 직접 입력" /></form>
          {locErr && <p className={styles.warnTxt} role="alert">{locErr}</p>}
        </section>
        <section>
          <h3>상황</h3>
          <label className={sc.field}>재난 종류
            <select className={styles.sel} value={incident} onChange={(e) => setIncident(e.target.value as Incident)}>{INCIDENTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          </label>
          <label className={sc.field}>공식 지시 (재난문자·방송)
            <select className={styles.sel} value={instruction} onChange={(e) => setInstruction(e.target.value as Instruction)}>
              <option value="unknown">확인 안 됨</option><option value="shelter_in_place">실내 대피 지시를 받았습니다</option><option value="evacuate">대피(이동) 지시를 받았습니다</option>
            </select>
          </label>
          <h3>이동 방법</h3>
          <div className={sc.seg}>{PROFILES.map(([k, n]) => <button key={k} type="button" className={profile === k ? sc.on : ''} onClick={() => setProfile(k)}>{n}</button>)}</div>
          <button type="button" className={styles.go} onClick={() => plan()} disabled={!loc || busy}>{busy ? '계산 중…' : '대피 안내 받기'}</button>
          <label className={sc.check}><input type="checkbox" checked={anim} onChange={(e) => setAnim(e.target.checked)} /> 경로 안내 애니메이션</label>
          <label className={sc.check}><input type="checkbox" checked={showAlt} onChange={(e) => setShowAlt(e.target.checked)} /> 대체 경로 표시</label>
        </section>
      </>)}
      right={(<>
        <nav className={`${sc.tabs} ${styles.tabs}`} role="tablist">
          {([['routes', '경로'], ['shelters', '대피시설'], ['indoor', '실내 대피'], ['alerts', '공식 경보'], ['contacts', '연락처'], ['data', '자료·불확실성']] as [Tab, string][]).map(([k, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? sc.on : ''} onClick={() => setTab(k)}>{n}</button>
          ))}
        </nav>
        <div className={sc.body} aria-live="polite">
          {(usingSaved || !online) && saved && <p className={styles.savedBanner}>통신 장애 — 마지막 확인 정보 ({fmt(saved.savedAt)})를 보여줍니다. 지금 상황과 다를 수 있습니다.</p>}
          {err && <p className={styles.warnTxt} role="alert">{err}</p>}
          {sip && (
            <div className={styles.sip}>
              <b><Icon name="shield" size={18} /> 지금은 이동하지 말고 실내에 머무르세요</b>
              <ul>{res!.policy.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <p>{res!.policy.note_ko}</p>
              <button type="button" onClick={() => setTab('indoor')}>실내 대피 행동요령 보기</button>
            </div>
          )}
          {tab === 'routes' && !sip && (
            <section>
              {!res && <p className={sc.muted}>[현재 위치 확인] 후 [대피 안내 받기]를 누르세요. 위치는 계산에만 쓰이고 서버에 저장하지 않습니다.</p>}
              {res?.error && <p className={styles.warnTxt} role="alert">{res.error.message}</p>}
              {res?.rerouted && <p className={styles.warnTxt}>{res.rerouted}</p>}
              {res?.previous_route?.note && <p className={styles.warnTxt} role="alert">재계산: {res.previous_route.note}</p>}
              {res?.policy.warnings?.map((w) => <p key={w} className={styles.warnTxt}>{w}</p>)}
              {highU.length > 0 && <div className={styles.uncHi}>{highU.map((u) => <p key={u.item}><b>{u.item}</b> — {u.text}</p>)}</div>}
              {res?.routes.filter((r) => showAlt || r.kind === 'primary').map((r) => {
                const s = shelterById(r.shelter_id);
                return (
                  <div key={r.kind} className={`${styles.route} ${styles[r.kind]}`}>
                    <div className={styles.rHead}><b>{KIND_KO[r.kind]}</b><span>{fmtMin(r.time_s)} · {fmtDist(r.distance_m)}</span></div>
                    <p className={styles.dest}>→ {s?.name ?? `시설 #${r.shelter_id}`}{s?.remaining != null ? ` · 남은 수용 ${s.remaining.toLocaleString()}명` : ''}</p>
                    <ul className={styles.facts}>
                      {r.main_roads.length > 0 && <li>경유: {r.main_roads.join(' → ')}</li>}
                      {(r.connector_m.origin > 30 || r.connector_m.shelter > 30) && <li>도로망 밖 연결 구간 {r.connector_m.origin + r.connector_m.shelter} m (점선)</li>}
                      {r.bridges + r.tunnels > 0 && <li>교량 {r.bridges} · 터널 {r.tunnels}</li>}
                      {r.steps > 0 && <li>계단 {r.steps}곳</li>}
                      {r.hazards_crossed.map((h) => <li key={h.id} className={styles.bad}>주의 구간: {h.title}</li>)}
                      {s?.notes.map((n) => <li key={n} className={styles.note}>{n}</li>)}
                    </ul>
                  </div>
                );
              })}
              {res?.explanation && res.routes.length > 0 && (
                <div className={sc.card}><b>추천 이유</b><ul>{res.explanation.lines.map((l) => <li key={l}>{l}</li>)}</ul><p className={sc.fine}>설명은 계산 결과만으로 만든 문장입니다 ({res.explanation.source === 'rule' ? '규칙 기반' : 'AI'}). 경로는 {res.engine === 'pgrouting' ? 'pgRouting A*' : 'A* (서버 내장)'}로 계산했습니다.</p></div>
              )}
              {updatedAt && <p className={sc.fine}>계산 {fmt(updatedAt)} · 위치가 50 m 이상 바뀌거나 1분마다 다시 계산합니다.</p>}
            </section>
          )}
          {tab === 'shelters' && (
            <section>
              {sip && <p className={sc.muted}>실내 대피 상황에서는 대피시설로의 이동을 안내하지 않습니다.</p>}
              {!sip && !res?.shelters.length && <p className={sc.muted}>{res ? '주변에서 대피시설 자료를 찾지 못했습니다.' : '위치를 확인하면 주변 대피시설을 보여줍니다.'}</p>}
              {!sip && res?.shelters.map((s) => (
                <div key={s.id} className={`${styles.shel} ${!s.available || s.reachable === false ? styles.unavail : ''}`}>
                  <div className={styles.rHead}><b>{s.name}</b><span>{s.time_s != null ? `${fmtMin(s.time_s)} (도로망)` : `직선 ${fmtDist(s.straight_m)}`}</span></div>
                  <p className={sc.fine}>{s.facility_type ?? '대피시설'}{s.is_underground ? ' · 지하' : ''} · 정원 {s.capacity_effective?.toLocaleString() ?? '정보 없음'}{s.remaining != null ? ` · 남은 ${s.remaining.toLocaleString()}` : ''} · 상태 {s.operating ?? '미확인'}{s.status_updated_at ? ` (${fmt(s.status_updated_at)})` : ''}</p>
                  {s.unavailable_reasons.length > 0 && <p className={styles.bad}>이용 불가: {s.unavailable_reasons.join(', ')}</p>}
                  {s.notes.length > 0 && <p className={sc.fine}>{s.notes.join(' · ')}</p>}
                  {s.available && s.reachable !== false && <button type="button" className={sc.btn} onClick={() => plan({ shelter: s.id })}>이 시설로 경로 보기</button>}
                </div>
              ))}
            </section>
          )}
          {tab === 'indoor' && (
            <section>
              <div className={styles.sip}>
                <b><Icon name="shield" size={16} /> 들어가기 · 머물기 · 청취하기</b>
                <p>튼튼한 건물(벽돌·콘크리트) 안으로 들어가 지하나 건물 중앙, 창문에서 먼 곳에 머무르고, 재난문자·라디오로 공식 안내를 계속 들으세요.</p>
              </div>
              {(guide?.actions ?? []).map((a) => (
                <div key={a.phase} className={sc.card}><b>{a.title_ko}</b><ol>{a.items_ko.map((x) => <li key={x}>{x}</li>)}</ol>
                  <p className={sc.refs}>출처: {a.refs.map((r) => guide!.sources[r]).filter(Boolean).map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.org.split(' (')[0]} {s.year}</a>)}</p></div>
              ))}
              {!guide && <p className={sc.muted}>행동요령을 불러오는 중입니다. 오프라인이면 마지막으로 저장된 안내가 표시됩니다.</p>}
              <p className={sc.fine}>이 안내는 기기에 저장되어 통신이 끊겨도 볼 수 있습니다.</p>
            </section>
          )}
          {tab === 'alerts' && (
            <section>
              {!alerts.ok && <p className={styles.warnTxt}>공식 경보를 불러오지 못했습니다. 재난문자·방송을 확인하세요.</p>}
              <h4>방사선·원자력 공식 경보</h4>
              {alerts.rad.length === 0 && <p className={sc.muted}>수신된 공식 경보가 없습니다.</p>}
              {alerts.rad.map((a) => <div key={a.id} className={styles.alert}><b>{a.title}</b><p>{a.instruction ?? a.body}</p><small>{a.issuer} · {fmt(a.issued_at)}</small></div>)}
              <h4>기상청 특보</h4>
              {wxItems.length === 0 && <p className={sc.muted}>{alerts.wx ? '발효 중인 특보가 없습니다.' : '기상특보 정보는 전체 백엔드에서 제공됩니다.'}</p>}
              {wxItems.slice(0, 20).map((a) => <div key={a.external_id} className={styles.alert}><b>{a.wrn_name ?? a.wrn}</b><p>{a.reg_ko}</p><small>발표 {fmt(a.issued_at)}</small></div>)}
              <p className={sc.fine}>휴대전화 재난문자(긴급재난문자)와 TV·라디오 재난방송이 가장 빠른 공식 경로입니다.</p>
              <a className={sc.link} href="https://www.safekorea.go.kr/" target="_blank" rel="noopener noreferrer">국민재난안전포털 <Icon name="external" size={11} /></a>
            </section>
          )}
          {tab === 'contacts' && (
            <section>
              {CONTACTS.map((c) => <a key={c.tel} className={styles.tel} href={`tel:${c.tel}`}><Icon name="help" size={18} /> {c.name}</a>)}
              <p className={sc.fine}>통화가 어려우면 119 문자신고(휴대전화 문자로 119)를 이용할 수 있습니다.</p>
              <a className={sc.link} href="https://www.safekorea.go.kr/" target="_blank" rel="noopener noreferrer">국민재난안전포털 <Icon name="external" size={11} /></a>
            </section>
          )}
          {tab === 'data' && (
            <section>
              {!res && <p className={sc.muted}>안내를 받으면 사용한 자료의 시각과 불확실성을 보여줍니다.</p>}
              {res?.uncertainty?.map((u) => <p key={u.item} className={styles['u_' + u.level]}><b>{u.item}</b> — {u.text}</p>)}
              {res && (
                <dl className={sc.prov}>
                  <dt>도로망</dt><dd>{res.freshness.road_network ? `${res.freshness.road_network.source} · 자료 ${fmt(res.freshness.road_network.data_timestamp)} · 가져옴 ${fmt(res.freshness.road_network.imported_at)} · ${res.freshness.road_network.license}` : '없음'}</dd>
                  <dt>통제정보</dt><dd>현재 {res.freshness.closures.active}건 (공식 {res.freshness.closures.official}) · 최종 갱신 {fmt(res.freshness.closures.last_update)}</dd>
                  <dt>위험지역</dt><dd>현재 {res.freshness.hazards.active}건 (검증 {res.freshness.hazards.verified}) · 최종 갱신 {fmt(res.freshness.hazards.last_update)}</dd>
                  <dt>대피시설</dt><dd>자료 기준 {res.freshness.shelters.data_date ?? '—'} · 수집 {fmt(res.freshness.shelters.collected_at)} · 운영상태 갱신 {fmt(res.freshness.shelters.status_last_update)}</dd>
                  <dt>교통 혼잡</dt><dd>{res.freshness.congestion.note}</dd>
                  <dt>개인정보</dt><dd>{res.privacy} 마지막 결과는 오프라인 안내용으로 이 기기에만 저장됩니다 (위치 사용 중지 시 삭제).</dd>
                </dl>
              )}
            </section>
          )}
        </div>
      </>)}
      bottom={(<>
        <span>{res ? (sip ? '실내 대피 안내 중 — 이동 경로 없음' : res.routes.length ? `${KIND_KO.primary}: ${fmtMin(res.routes[0].time_s)} · ${fmtDist(res.routes[0].distance_m)}` : '경로 없음') : '위치 확인 전'}</span>
        <span className={styles.legend}><i className={styles.lgP} />우선 <i className={styles.lgA} />대체 <i className={styles.lgO} />다른 시설 <i className={styles.lgC} />통제 <i className={styles.lgH} />위험지역</span>
        <span>{updatedAt ? `마지막 확인 ${fmt(updatedAt)}` : saved ? `저장된 정보 ${fmt(saved.savedAt)}` : ''}</span>
      </>)}
      overlay={askConsent && (
        <div className={styles.modalBg} role="dialog" aria-modal="true" aria-labelledby="consent-t">
          <div className={styles.modal}>
            <h2 id="consent-t">위치정보 이용 동의</h2>
            <ul>
              <li>현재 위치는 주변 대피시설과 경로를 계산하는 데에만 사용합니다.</li>
              <li>서버에 위치를 저장하거나 기록하지 않습니다. 접속 기록에서도 좌표를 지웁니다.</li>
              <li>통신이 끊겼을 때 보여주기 위해 마지막 결과를 <b>이 기기에만</b> 저장합니다. [위치 사용 중지·삭제]로 언제든 지울 수 있습니다.</li>
              <li>동의하지 않아도 지도에서 위치를 직접 지정하거나 실내 대피 안내를 볼 수 있습니다.</li>
            </ul>
            <div className={sc.row}>
              <button type="button" className={styles.go} onClick={agree}>동의하고 위치 확인</button>
              <button type="button" className={sc.btn} onClick={() => setAskConsent(false)}>동의하지 않음</button>
            </div>
          </div>
        </div>
      )}
    />
  );
}
