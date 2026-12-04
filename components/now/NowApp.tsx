'use client';
// 지금 내 위치에서 할 일 — one card: official decision (실내 대피 / 대피), the 3 nearest shelters, the walking route
// (only when routes are allowed: an official evacuation order), the indoor action guide and emergency numbers.
// Location: used once for the calculation (server does not store it). The finished card is saved on this device only,
// so it opens without a connection (service worker caches the page; localStorage keeps the card).
import { nearestStatic } from '@/lib/guide/staticShelters';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Building2, Footprints, LocateFixed, MapPin, Phone, RefreshCcw, ShieldAlert, Trash2, WifiOff } from 'lucide-react';
import SafetyShell from '@/components/safety/SafetyShell';
import ReadAloud from '@/components/safety/ReadAloud';
import s from '@/components/safety/safety.module.css';
import { usePrefs } from '@/lib/prefs/usePrefs';
import { IS_STATIC } from '@/lib/site/config';
import { evacApi } from '@/lib/evacuation/client';
import { shelterApi } from '@/lib/shelters/client';
import type { Incident, Instruction, PlanResult } from '@/lib/evacuation/types';
import { EASY, indoorActions, SOURCES, sourceLine } from '@/lib/safety/guidance';

const KEY = 'nuke-aegis-now-card';
type Near = { id: number; name: string; address: string; lat: number; lon: number; distance_m: number | null; time_s: number | null; capacity: string;
  status: string; protection: string; available: boolean | null; reasons: string[] };
type Card = {
  saved_at: string; origin: { lat: number; lon: number; acc: number | null }; incident: Incident; instruction: Instruction;
  mode: 'shelter_in_place' | 'evacuate' | 'guide_only'; reasons: string[]; warnings: string[];
  alerts: { title: string; issuer: string | null; issued_at: string; instruction: string | null }[];
  shelters: Near[]; shelters_note: string | null;
  route: { shelter_id: number; distance_m: number; time_s: number; roads: string[]; line: [number, number][] } | null; route_note: string | null;
  contacts: { name: string; tel?: string; url?: string }[]; data_time: string | null; uncertainty: string[];
};
const CONTACTS = [{ name: '119 (화재·구조·구급)', tel: '119' }, { name: '112 (경찰)', tel: '112' }, { name: '110 (정부 민원 안내)', tel: '110' },
  { name: '국민재난안전포털', url: 'https://www.safekorea.go.kr/' }];

const km = (m: number | null) => (m == null ? '—' : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
const mins = (s: number | null) => (s == null ? '—' : `${Math.max(1, Math.round(s / 60))}분`);
const kst = (iso: string | null) => (iso ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—');
const walkS = (m: number) => m / 1.2;   // display-only estimate for straight-line distance (no route): 1.2 m/s, labelled as straight line

function loadCard(): Card | null {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}

export default function NowApp() {
  const [p] = usePrefs();
  const [card, setCard] = useState<Card | null>(null);
  const [fromStore, setFromStore] = useState(false);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [incident, setIncident] = useState<Incident>('nuclear');
  const [consent, setConsent] = useState(false);
  const [manual, setManual] = useState('');

  useEffect(() => {
    const c = loadCard();
    if (c) { setCard(c); setFromStore(true); setIncident(c.incident); }
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const build = useCallback(async (lat: number, lon: number, acc: number | null, instruction: Instruction) => {
    setErr(null);
    const base: Card = { saved_at: new Date().toISOString(), origin: { lat, lon, acc }, incident, instruction, mode: 'guide_only', reasons: [], warnings: [], alerts: [],
      shelters: [], shelters_note: null, route: null, route_note: null, contacts: CONTACTS, data_time: null, uncertainty: [] };
    if (IS_STATIC) {
      base.route_note = '경로 안내는 서버판에서만 제공합니다. 아래 거리는 직선거리입니다.';
      setBusy('가까운 대피시설을 찾고 있습니다…');
      const near = await nearestStatic(lat, lon, 3, 5000);
      if (!near) base.shelters_note = '이 사이트(정적판)에는 대피시설 자료가 없습니다. 가까운 대피시설은 국민재난안전포털이나 안전디딤돌 앱에서 확인하세요.';
      else {
        base.data_time = near.index.source.published_at ?? near.index.source.fetched_at;
        base.shelters = near.items.map((h, i) => ({ id: i, name: h.name, address: h.address, lat: h.lat, lon: h.lon, distance_m: h.distance, time_s: null,
          capacity: h.capacity != null ? `${h.capacity.toLocaleString()}명` : '정보 없음', status: '운영 정보 없음', protection: '일반 민방위 대피시설 (핵방호 등급 아님)', available: null, reasons: [] }));
        if (!base.shelters.length) base.shelters_note = '반경 5 km 안에 등록된 대피시설이 없습니다 (자료가 없는 것이며 시설이 없다는 확인은 아닙니다).';
      }
      return base;
    }
    setBusy('공식 지시와 가까운 대피시설을 확인하고 있습니다…');
    const plan: PlanResult = await evacApi.routes({ origin: { lat, lon }, profile: 'walk', incident, official_instruction: instruction, consent: true });
    const pol = plan.policy;
    base.mode = pol.mode;
    base.reasons = pol.reasons ?? [];
    base.warnings = pol.warnings ?? [];
    base.alerts = (pol.official_alerts ?? []).map((a) => ({ title: a.title, issuer: a.issuer, issued_at: a.issued_at, instruction: a.instruction }));
    base.contacts = plan.emergency_contacts?.length ? plan.emergency_contacts : CONTACTS;
    base.data_time = plan.freshness?.generated_at ?? null;
    base.uncertainty = (plan.uncertainty ?? []).filter((u) => u.level === 'high').map((u) => `${u.item}: ${u.text}`);
    if (plan.shelters?.length) {
      base.shelters = plan.shelters.slice(0, 3).map((h) => ({
        id: h.id, name: h.name, address: h.address_road ?? '', lat: h.lat, lon: h.lon, distance_m: h.straight_m, time_s: h.time_s ?? null,
        capacity: h.capacity != null ? `${h.capacity.toLocaleString()}명` : '정보 없음', status: h.operating ?? '운영 정보 없음',
        protection: h.protection_verified ? h.protection_class : '일반 민방위 대피시설 (핵방호 등급 아님)', available: h.available, reasons: h.unavailable_reasons ?? [],
      }));
    } else {
      // shelter-in-place: the routing API returns no shelters on purpose; list the nearest ones for when an order comes
      const near = await shelterApi.nearby(lat, lon, 3).catch(() => null);
      base.shelters = (near?.items ?? []).slice(0, 3).map((h) => ({
        id: h.id, name: h.name, address: h.address_road ?? h.address_jibun ?? '', lat: h.lat ?? lat, lon: h.lon ?? lon, distance_m: h.distance_m ?? null, time_s: null,
        capacity: h.capacity_info?.published?.display ?? (h.capacity != null ? `${h.capacity}명` : '정보 없음'), status: h.operating?.label ?? '운영 정보 없음',
        protection: h.grade?.code === 'A' || h.grade?.code === 'B' ? h.grade.label : '일반 민방위 대피시설 (핵방호 등급 아님)', available: null, reasons: [],
      }));
      if (!base.shelters.length) base.shelters_note = '반경 3 km 안에 등록된 대피시설이 없습니다 (자료가 없는 것이며 시설이 없다는 확인은 아닙니다).';
    }
    const r = plan.routes?.find((x) => x.kind === 'primary');
    if (r) base.route = { shelter_id: r.shelter_id, distance_m: r.distance_m, time_s: r.time_s, roads: r.main_roads ?? [], line: r.geometry.coordinates };
    else base.route_note = pol.mode === 'shelter_in_place' ? '지금은 실내 대피가 우선이라 이동 경로를 안내하지 않습니다. 공식 대피 지시(재난문자·방송)를 받은 경우에만 경로를 보세요.'
      : plan.error?.message ?? '경로를 계산하지 못했습니다.';
    return base;
  }, [incident]);

  const run = useCallback(async (getPos: () => Promise<{ lat: number; lon: number; acc: number | null }>, instruction: Instruction) => {
    try {
      setBusy('위치를 확인하고 있습니다…');
      const pos = await getPos();
      const c = await build(pos.lat, pos.lon, pos.acc, instruction);
      setCard(c);
      setFromStore(false);
      try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* storage blocked: card still shown */ }
    } catch (e) {
      const m = (e as GeolocationPositionError).code === 1 ? '위치 사용이 거부되었습니다. 브라우저 설정에서 허용하거나 좌표를 직접 입력하세요.'
        : (e as Error).message || '확인하지 못했습니다.';
      setErr(m);
    } finally {
      setBusy(null);
    }
  }, [build]);

  const gps = () => new Promise<{ lat: number; lon: number; acc: number | null }>((ok, no) => {
    if (!navigator.geolocation) return no(new Error('이 브라우저는 위치 확인을 지원하지 않습니다. 좌표를 입력하세요.'));
    navigator.geolocation.getCurrentPosition((g) => ok({ lat: g.coords.latitude, lon: g.coords.longitude, acc: g.coords.accuracy ?? null }), no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
  const typed = () => {
    const m = manual.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) return Promise.reject(new Error('좌표 형식: 위도, 경도 (예: 37.5665, 126.9780)'));
    return Promise.resolve({ lat: +m[1], lon: +m[2], acc: null });
  };
  const again = (instruction: Instruction) => card && run(() => Promise.resolve(card.origin), instruction);
  const clear = () => { try { localStorage.removeItem(KEY); } catch { /* */ } setCard(null); setFromStore(false); };

  const easy = p.easy;
  const guide = indoorActions();
  const speech = useMemo(() => () => {
    if (!card) return '';
    const head = card.mode === 'evacuate' ? '공식 대피 지시에 따라 대피하세요.' : '지금은 건물 안에 머무르세요.';
    const steps = guide.map((a) => (easy ? EASY[a.phase]?.items.join(' ') : a.items_ko.join(' '))).join(' ');
    const sh = card.shelters.map((h, i) => `${i + 1}번 대피시설, ${h.name}, ${km(h.distance_m)}.`).join(' ');
    return `${head} ${steps} 가까운 대피시설. ${sh} 긴급 신고는 119, 112.`;
  }, [card, easy, guide]);

  return (
    <SafetyShell page="now">
      <div>
        <h1 className={s.h1}>지금 내 위치에서 할 일</h1>
        <p className={s.lead}>{easy ? '내 위치를 알려 주면, 지금 할 일과 가까운 대피소를 한 장으로 보여 줘요. 인터넷이 끊겨도 다시 볼 수 있어요.'
          : '위치를 허용하면 공식 지시에 맞는 행동, 가까운 대피시설 3곳, 도보 경로, 실내 대피 요령을 한 장의 카드로 보여 줍니다. 카드는 이 기기에 저장되어 인터넷이 끊겨도 열립니다.'}</p>
      </div>

      {!online && <p className={s.note} role="status"><WifiOff size={16} aria-hidden="true" /> 인터넷에 연결되어 있지 않습니다. {card ? '저장된 카드를 보여 줍니다.' : '저장된 카드가 없습니다. 아래 행동요령은 항상 볼 수 있습니다.'}</p>}

      {!card || !fromStore ? null : (
        <p className={s.fine} data-now-saved>이 기기에 저장된 카드 · 저장 {kst(card.saved_at)} — 상황이 바뀌었을 수 있습니다. 인터넷이 되면 다시 계산하세요.</p>
      )}

      {(!card || busy || err) && (
        <section className={`${s.card} ${s.noPrint}`} aria-label="위치 확인">
          <h2><LocateFixed size={20} aria-hidden="true" /> 위치 확인</h2>
          <div className={s.grid2}>
            <label className={s.field}>상황
              <select value={incident} onChange={(e) => setIncident(e.target.value as Incident)} data-now-incident>
                <option value="nuclear">핵·방사능 사고</option><option value="radiological">방사선 누출</option><option value="chemical">화학 사고</option>
                <option value="earthquake">지진</option><option value="flood">홍수</option><option value="fire">화재</option><option value="general">기타 재난</option>
              </select>
            </label>
          </div>
          <label className={s.check}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-now-consent />
            <span>{easy ? '내 위치를 이번 계산에만 써도 돼요. (서버에 남지 않아요)' : '위치를 이번 계산에만 사용하는 데 동의합니다. 서버는 위치를 저장하지 않고, 결과 카드는 이 기기에만 저장됩니다.'}</span></label>
          <div className={s.row}>
            <button type="button" className={s.btnPri} disabled={!consent || !!busy} onClick={() => run(gps, 'unknown')} data-now-gps><LocateFixed size={18} aria-hidden="true" /> 현재 위치로 확인</button>
          </div>
          <div className={s.row}>
            <label className={s.field} style={{ flex: '1 1 14rem' }}>또는 좌표 입력
              <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="37.5665, 126.9780" inputMode="decimal" data-now-coord /></label>
            <button type="button" className={s.btn} disabled={!consent || !!busy || !manual.trim()} onClick={() => run(typed, 'unknown')} style={{ alignSelf: 'end' }}>이 좌표로 확인</button>
          </div>
          {busy && <p className={s.muted} role="status" aria-live="polite">{busy}</p>}
          {err && <p className={s.err} role="alert">{err}</p>}
        </section>
      )}

      {card && (
        <>
          <section className={s.card} aria-label="지금 할 일" data-now-card={card.mode}>
            <div className={s.row} style={{ justifyContent: 'space-between' }}>
              <h2><ShieldAlert size={20} aria-hidden="true" /> 지금 할 일</h2>
              <span className={s.stamp}>계산 {kst(card.saved_at)}</span>
            </div>
            {card.mode === 'evacuate' ? (
              <p className={s.big} style={{ color: 'var(--accent-amber)' }}>{easy ? '대피하라는 공식 지시를 따르세요.' : '공식 대피 지시에 따라 지정 대피소로 이동하세요.'}</p>
            ) : (
              <p className={s.big} style={{ color: 'var(--accent-cyan)' }}>{easy ? '지금은 건물 안에 있으세요.' : '지금은 튼튼한 건물 안에 머무르세요.'}</p>
            )}
            {card.mode !== 'guide_only' && !easy && card.reasons.map((r) => <p key={r} className={s.muted}>{r}</p>)}
            {card.warnings.map((w) => <p key={w} className={s.note}>{w}</p>)}
            {card.alerts.length > 0 && (
              <div className={s.note}><b>발효 중인 공식 경보 {card.alerts.length}건</b>
                <ul>{card.alerts.map((a) => <li key={a.title + a.issued_at}>{a.title} — {a.issuer ?? '발령기관 미상'} · {kst(a.issued_at)}{a.instruction ? ` · ${a.instruction}` : ''}</li>)}</ul></div>
            )}
            <div className={`${s.row} ${s.noPrint}`}>
              <ReadAloud text={speech} />
              {card.mode === 'shelter_in_place' && !IS_STATIC && (
                <button type="button" className={s.btnWarn} disabled={!!busy || !online} onClick={() => again('evacuate')} data-now-evacuate>공식 대피 지시를 받았습니다</button>
              )}
              {card.mode === 'evacuate' && card.instruction === 'evacuate' && (
                <button type="button" className={s.btn} disabled={!!busy || !online} onClick={() => again('unknown')}>대피 지시가 아니었어요</button>
              )}
            </div>
          </section>

          <section className={s.card} aria-label="실내 대피 행동요령">
            <h2><Building2 size={20} aria-hidden="true" /> {easy ? '건물 안에서 할 일' : '실내 대피 행동요령'}</h2>
            <ol>
              {guide.map((a) => (
                <li key={a.phase}><b>{easy ? EASY[a.phase]?.title ?? a.title_ko : a.title_ko}</b>
                  <ul>{(easy ? EASY[a.phase]?.items ?? a.items_ko : a.items_ko).map((t) => <li key={t}>{t}</li>)}</ul></li>
              ))}
            </ol>
            <p className={s.fine}>출처: {[...new Set(guide.flatMap((a) => a.refs))].filter((k) => SOURCES[k]).map(sourceLine).join(' · ')}</p>
          </section>

          <section className={s.card} aria-label="가까운 대피시설">
            <h2><MapPin size={20} aria-hidden="true" /> 가까운 대피시설 {card.shelters.length ? `${card.shelters.length}곳` : ''}</h2>
            {card.mode === 'shelter_in_place' && card.shelters.length > 0 && <p className={s.muted}>{easy ? '대피하라는 지시가 나오면 갈 수 있는 곳이에요.' : '공식 대피 지시가 나오면 이동할 수 있는 가까운 시설입니다 (직선거리).'}</p>}
            {card.shelters_note && <p className={s.note}>{card.shelters_note}</p>}
            <p className={`${s.fine} ${s.noPrint}`}><a href="/card" data-now-to-card>이 대피시설과 가족 연락처를 한 장으로 — 내 비상 카드 만들기</a></p>
            <ol className={s.list} data-now-shelters>
              {card.shelters.map((h, i) => (
                <li key={h.id}>
                  <b>{i + 1}. {h.name}</b>
                  <span className={s.muted}>{h.address || '주소 정보 없음'}</span>
                  <span>{card.route?.shelter_id === h.id ? `도보 경로 ${km(card.route.distance_m)} · 약 ${mins(card.route.time_s)}` : `직선거리 ${km(h.distance_m)}${h.distance_m != null ? ` · 걸어서 약 ${mins(walkS(h.distance_m))} 이상` : ''}`}</span>
                  <span className={s.fine}>수용 {h.capacity} · {h.status} · {h.protection}{h.available === false ? ` · 이용 어려움: ${h.reasons.join(', ')}` : ''}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className={s.card} aria-label="도보 경로">
            <h2><Footprints size={20} aria-hidden="true" /> 도보 경로</h2>
            {card.route ? (
              <>
                <RouteSketch origin={card.origin} line={card.route.line} shelters={card.shelters} target={card.route.shelter_id} />
                <p>{km(card.route.distance_m)} · 걸어서 약 {mins(card.route.time_s)}{card.route.roads.length ? ` · ${card.route.roads.slice(0, 3).join(' → ')}` : ''}</p>
                <p className={s.fine}>지도 없이 그린 약도입니다 (위가 북쪽). 현장 표지판과 안내 요원의 지시가 우선입니다.</p>
              </>
            ) : <p className={s.muted}>{card.route_note}</p>}
            {card.uncertainty.length > 0 && <ul className={s.fine}>{card.uncertainty.slice(0, 3).map((u) => <li key={u}>{u}</li>)}</ul>}
            <div className={`${s.row} ${s.noPrint}`}>{!IS_STATIC && <a className={s.btn} href="/monitor?m=evacuation">3D 지도에서 보기</a>}</div>
          </section>

          <section className={s.card} aria-label="긴급 연락처">
            <h2><Phone size={20} aria-hidden="true" /> 긴급 연락처</h2>
            <ul className={s.chips} style={{ listStyle: 'none', padding: 0 }}>
              {card.contacts.map((c) => <li key={c.name}>{c.tel ? <a className={s.btn} href={`tel:${c.tel}`}>{c.name}</a> : <a className={s.btn} href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a>}</li>)}
            </ul>
            <p className={s.fine}>실제 상황에서는 휴대폰의 재난문자와 TV·라디오 방송 안내가 이 카드보다 우선합니다. 자료 기준 {kst(card.data_time)}.</p>
          </section>

          <div className={`${s.row} ${s.noPrint}`}>
            <button type="button" className={s.btn} disabled={!!busy || !online} onClick={() => run(() => Promise.resolve(card.origin), card.instruction)}><RefreshCcw size={16} aria-hidden="true" /> 같은 위치로 다시 계산</button>
            <button type="button" className={s.btn} onClick={() => window.print()}>인쇄</button>
            <button type="button" className={s.btn} onClick={clear} data-now-clear><Trash2 size={16} aria-hidden="true" /> 저장된 카드 지우기</button>
          </div>
        </>
      )}

      {!card && (
        <section className={s.card} aria-label="기본 행동요령">
          <h2><AlertTriangle size={20} aria-hidden="true" /> {easy ? '위치 없이도 알아 둘 것' : '위치 없이도 할 수 있는 일 — 들어가기 · 머물기 · 청취하기'}</h2>
          <ol>{guide.map((a) => <li key={a.phase}><b>{easy ? EASY[a.phase]?.title : a.title_ko}</b> — {(easy ? EASY[a.phase]?.items ?? [] : a.items_ko).join(' ')}</li>)}</ol>
          <p className={s.fine}>출처: {[...new Set(guide.flatMap((a) => a.refs))].filter((k) => SOURCES[k]).map(sourceLine).join(' · ')}</p>
        </section>
      )}
    </SafetyShell>
  );
}

/** Route drawn as an SVG sketch (north up, local equirectangular projection) — no map tiles, so it works offline. */
function RouteSketch({ origin, line, shelters, target }: { origin: { lat: number; lon: number }; line: [number, number][]; shelters: Near[]; target: number }) {
  const W = 640, H = 300, pad = 28;
  const pts: [number, number][] = [[origin.lon, origin.lat], ...line, ...shelters.map((h) => [h.lon, h.lat] as [number, number])];
  const k = Math.cos((origin.lat * Math.PI) / 180);
  const xs = pts.map((q) => q[0] * k), ys = pts.map((q) => q[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = Math.min((W - 2 * pad) / Math.max(1e-9, maxX - minX), (H - 2 * pad) / Math.max(1e-9, maxY - minY));
  const P = (lon: number, lat: number) => [pad + (lon * k - minX) * sc + ((W - 2 * pad) - (maxX - minX) * sc) / 2, H - pad - (lat - minY) * sc - ((H - 2 * pad) - (maxY - minY) * sc) / 2];
  const d = line.map(([lon, lat], i) => `${i ? 'L' : 'M'}${P(lon, lat).map((v) => v.toFixed(1)).join(',')}`).join(' ');
  const mPerPx = 111_320 / sc;
  const bar = [50, 100, 200, 500, 1000, 2000].find((m) => m / mPerPx > 60) ?? 2000;
  const [ox, oy] = P(origin.lon, origin.lat);
  return (
    <svg className={s.sketch} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="도보 경로 약도: 출발 위치에서 대피시설까지" data-now-sketch>
      <path d={d} fill="none" stroke="#2563eb" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      {shelters.map((h, i) => {
        const [x, y] = P(h.lon, h.lat);
        return (
          <g key={h.id}>
            <circle cx={x} cy={y} r={h.id === target ? 10 : 7} fill={h.id === target ? '#0d9488' : '#94a3b8'} stroke="#ffffff" strokeWidth="2" />
            <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">{i + 1}</text>
          </g>
        );
      })}
      <circle cx={ox} cy={oy} r="8" fill="#ffffff" stroke="#2563eb" strokeWidth="4" />
      <text x={ox + 12} y={oy - 10} fontSize="13" fill="#0f172a">현재 위치</text>
      <text x={W - pad} y={pad} textAnchor="end" fontSize="12" fill="#475569">N ↑</text>
      <line x1={pad} y1={H - 10} x2={pad + bar / mPerPx} y2={H - 10} stroke="#0f172a" strokeWidth="3" />
      <text x={pad + bar / mPerPx + 6} y={H - 6} fontSize="12" fill="#0f172a">{bar >= 1000 ? `${bar / 1000} km` : `${bar} m`}</text>
    </svg>
  );
}
