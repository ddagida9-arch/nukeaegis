'use client';
// 내 비상 카드 (/card) — one screen that still opens with no connection: 가까운 대피시설 3곳, 가족 집결 장소·연락처
// (from 가족 대비 계획), short action steps and emergency numbers. Print it, or save it as an image for the phone's gallery.
// Everything stays on this device (localStorage); nothing is sent to a server. No invented shelters: the list comes from
// the site's official dataset, the 지금 할 일 card, or what the person types in after checking an official service.
import { useEffect, useMemo, useState } from 'react';
import { Building2, Download, LocateFixed, MapPin, Phone, Plus, Printer, ShieldAlert, Trash2, WifiOff } from 'lucide-react';
import SafetyShell from '@/components/safety/SafetyShell';
import s from '@/components/safety/safety.module.css';
import { usePrefs } from '@/lib/prefs/usePrefs';
import { IS_STATIC } from '@/lib/site/config';
import { shelterApi } from '@/lib/shelters/client';
import { nearestStatic } from '@/lib/guide/staticShelters';
import { OFFICIAL_LINKS } from '@/lib/guide/shelters';
import { download, stamp } from '@/lib/guide/export';
import { ACTIONS, EASY, sourceLine } from '@/lib/safety/guidance';
import c from './card.module.css';

const KEY = 'nuke-aegis-emergency-card';
const PLAN_KEY = 'nuke-aegis-family-plan';
const NOW_KEY = 'nuke-aegis-now-card';
const MAX = 3;
const PHASES = ['warning', 'flash', 'after_blast', 'fallout', 'shelter'] as const;
const NUMBERS = [{ n: '119', t: '화재·구조·구급' }, { n: '112', t: '경찰' }, { n: '110', t: '정부 민원 안내' }];

export type CardShelter = { name: string; address: string; distance_m: number | null; source: 'data' | 'now' | 'manual'; capacity?: string | null };
type Stored = { v: 1; shelters: CardShelter[]; where: string | null; data_note: string | null; saved_at: string | null };
type Person = { name: string; relation: string; phone: string };
type Plan = { near?: { name: string; detail: string }; far?: { name: string; detail: string }; contacts?: Person[]; outOfArea?: Person; household?: { medication?: boolean; mobility?: boolean }; notes?: string };

const EMPTY: Stored = { v: 1, shelters: [], where: null, data_note: null, saved_at: null };
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const dist = (m: number | null) => (m == null ? '' : m >= 1000 ? `직선 ${(m / 1000).toFixed(1)} km` : `직선 ${Math.round(m)} m`);
const kst = (iso: string | null) => (iso ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—');
const SRC: Record<CardShelter['source'], string> = { data: '공식 데이터', now: '지금 할 일 카드', manual: '직접 입력' };

/** short action steps for the card: the plain-language versions, with the references of the full guidance */
export function cardSteps() {
  return PHASES.map((p) => ({ phase: p, ...EASY[p] }));
}
export function stepSources() {
  const refs = new Set(ACTIONS.filter((a) => (PHASES as readonly string[]).includes(a.phase)).flatMap((a) => a.refs));
  return [...refs].map(sourceLine);
}

export default function EmergencyCard() {
  const [prefs] = usePrefs();
  const [st, setSt] = useState<Stored>(EMPTY);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [nowCard, setNowCard] = useState<{ saved_at: string; shelters: { name: string; address: string; distance_m: number | null; capacity?: string }[] } | null>(null);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [manual, setManual] = useState({ name: '', address: '' });

  useEffect(() => {
    setSt({ ...EMPTY, ...(read<Stored>(KEY) ?? {}) });
    setPlan(read<Plan>(PLAN_KEY));
    setNowCard(read(NOW_KEY));
    setOnline(navigator.onLine);
    setReady(true);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  const save = (n: Stored) => {
    const v = { ...n, saved_at: new Date().toISOString() };
    setSt(v);
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { setMsg('이 브라우저는 저장이 막혀 있습니다. 인쇄하거나 이미지로 저장해 두세요.'); }
  };

  const findNear = () => {
    if (!navigator.geolocation) { setMsg('이 브라우저는 위치 확인을 지원하지 않습니다. 대피시설을 직접 입력하세요.'); return; }
    setBusy('위치를 확인하고 있습니다… (위치는 계산에만 쓰고 저장하지 않습니다)'); setMsg(null);
    navigator.geolocation.getCurrentPosition(async (p) => {
      const { latitude: lat, longitude: lon } = p.coords;
      try {
        setBusy('가까운 대피시설을 찾고 있습니다…');
        let list: CardShelter[] = [], note: string | null = null;
        const stat = await nearestStatic(lat, lon, MAX, 5000);
        if (stat) {
          list = stat.items.map((h) => ({ name: h.name, address: h.address, distance_m: Math.round(h.distance), source: 'data', capacity: h.capacity != null ? `${h.capacity.toLocaleString()}명` : null }));
          note = `${stat.index.source.org} ${stat.index.source.title} (기준 ${stat.index.source.published_at ?? stat.index.source.fetched_at})`;
        } else if (!IS_STATIC) {
          const r = await shelterApi.nearby(lat, lon, 5).catch(() => null);
          list = (r?.items ?? []).slice(0, MAX).map((h) => ({ name: h.name, address: h.address_road ?? h.address_jibun ?? '', distance_m: h.distance_m != null ? Math.round(h.distance_m) : null, source: 'data',
            capacity: h.capacity != null ? `${h.capacity.toLocaleString()}명` : null }));
          if (r) note = '이 사이트 서버의 대피시설 자료';
        }
        if (!list.length) {
          setMsg(stat || !IS_STATIC ? '반경 5 km 안에서 등록된 대피시설을 찾지 못했습니다(자료가 없는 것이며 시설이 없다는 뜻은 아닙니다). 공식 서비스에서 확인해 직접 입력하세요.'
            : '이 사이트에는 아직 대피시설 자료가 없습니다. 국민재난안전포털이나 안전디딤돌 앱에서 확인한 뒤 직접 입력하세요.');
        } else {
          save({ ...st, shelters: [...list, ...st.shelters.filter((x) => x.source === 'manual')].slice(0, MAX), where: '현재 위치 기준 (좌표는 저장하지 않음)', data_note: note });
          setMsg(`가까운 대피시설 ${list.length}곳을 카드에 넣었습니다.`);
        }
      } finally { setBusy(null); }
    }, (e) => { setBusy(null); setMsg(e.code === 1 ? '위치 사용이 거부되었습니다. 대피시설을 직접 입력하거나 "지금 할 일" 카드에서 가져오세요.' : '위치를 가져오지 못했습니다.'); },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
  };
  const fromNow = () => {
    if (!nowCard?.shelters?.length) return;
    save({ ...st, shelters: nowCard.shelters.slice(0, MAX).map((h) => ({ name: h.name, address: h.address, distance_m: h.distance_m != null ? Math.round(h.distance_m) : null, source: 'now', capacity: h.capacity ?? null })),
      where: `지금 할 일 카드 (${kst(nowCard.saved_at)} 계산)`, data_note: null });
    setMsg('"지금 할 일" 카드의 대피시설을 가져왔습니다.');
  };
  const addManual = () => {
    if (manual.name.trim().length < 2) { setMsg('대피시설 이름을 입력하세요.'); return; }
    if (st.shelters.length >= MAX) { setMsg(`대피시설은 ${MAX}곳까지 넣을 수 있습니다. 하나를 지운 뒤 추가하세요.`); return; }
    save({ ...st, shelters: [...st.shelters, { name: manual.name.trim().slice(0, 80), address: manual.address.trim().slice(0, 160), distance_m: null, source: 'manual' }] });
    setManual({ name: '', address: '' });
  };
  const remove = (i: number) => save({ ...st, shelters: st.shelters.filter((_, k) => k !== i) });

  const people = useMemo(() => [...(plan?.contacts ?? []), ...(plan?.outOfArea?.name || plan?.outOfArea?.phone ? [{ ...plan!.outOfArea!, relation: [plan!.outOfArea!.relation, '지역 밖 연락 담당'].filter(Boolean).join(' · ') }] : [])]
    .filter((p) => p.name || p.phone), [plan]);
  const steps = useMemo(cardSteps, []);
  const refs = useMemo(stepSources, []);

  const saveImage = async () => {
    try {
      const blob = await renderCardPng({ shelters: st.shelters, near: plan?.near, far: plan?.far, people, steps, savedAt: st.saved_at });
      download(`NUKE-AEGIS-emergency-card-${stamp()}.png`, blob);   // ASCII name: some browsers drop non-ASCII download names
      setMsg('이미지를 내려받았습니다. 휴대폰 사진첩에 두면 인터넷과 이 사이트 없이도 볼 수 있습니다.');
    } catch { setMsg('이미지를 만들지 못했습니다. 인쇄를 이용하세요.'); }
  };

  return (
    <SafetyShell page="card">
      <div className={`${s.row} ${s.noPrint}`} style={{ justifyContent: 'space-between' }}>
        <div>
          <h1 className={s.h1}>내 비상 카드</h1>
          <p className={s.lead}>{prefs.easy ? '인터넷이 끊겨도 볼 수 있는 한 장짜리 카드예요. 이 기기에만 저장돼요.'
            : '인터넷이 끊겨도 이 기기에서 열리는 한 장짜리 카드입니다. 가까운 대피시설, 가족이 만날 곳과 연락처, 핵심 행동요령을 담습니다. 모든 내용은 이 기기에만 저장되고 서버로 보내지 않습니다.'}</p>
        </div>
      </div>
      {!online && <p className={`${s.note} ${s.noPrint}`} role="status"><WifiOff size={16} aria-hidden="true" /> 인터넷에 연결되어 있지 않습니다. 이 기기에 저장된 카드를 보여 줍니다.</p>}
      {msg && <p className={`${s.note} ${s.noPrint}`} role="status" data-card-msg>{msg}</p>}

      {/* ---------- the card (what is printed / saved) ---------- */}
      <article className={c.card} aria-label="비상 카드" data-emergency-card>
        <header className={c.head}>
          <b>NUKE AEGIS 비상 카드</b>
          <span>{st.saved_at ? `저장 ${kst(st.saved_at)}` : '아직 저장 전'}</span>
        </header>
        <section className={c.sec} data-card-shelters>
          <h2><Building2 size={18} aria-hidden="true" /> 가까운 대피시설</h2>
          {st.shelters.length ? (
            <ol className={c.list}>{st.shelters.map((h, i) => (
              <li key={i}><b>{h.name}</b>{h.address && <span>{h.address}</span>}
                <small>{[dist(h.distance_m), h.capacity ? `수용 ${h.capacity}` : '', SRC[h.source]].filter(Boolean).join(' · ')}</small>
                <button type="button" className={`${c.x} ${s.noPrint}`} onClick={() => remove(i)} aria-label={`${h.name} 빼기`}><Trash2 size={16} aria-hidden="true" /></button></li>))}
            </ol>
          ) : <p className={c.empty}>아직 없습니다. 아래에서 찾거나 직접 입력하세요.</p>}
          <p className={c.small}>일반 민방위 대피시설이며 핵폭발·방사선 방호성능이 검증된 시설이 아닙니다.{st.where ? ` · ${st.where}` : ''}{st.data_note ? ` · 출처: ${st.data_note}` : ''}</p>
        </section>
        <section className={c.sec} data-card-family>
          <h2><MapPin size={18} aria-hidden="true" /> 가족이 만날 곳</h2>
          {plan?.near?.name || plan?.far?.name ? (
            <dl className={c.kv}>
              {plan?.near?.name && <><dt>1차 (집 근처)</dt><dd>{plan.near.name}{plan.near.detail ? ` — ${plan.near.detail}` : ''}</dd></>}
              {plan?.far?.name && <><dt>2차 (동네 밖)</dt><dd>{plan.far.name}{plan.far.detail ? ` — ${plan.far.detail}` : ''}</dd></>}
            </dl>
          ) : <p className={c.empty}>정하지 않았습니다. <a href="/prepare">가족 대비 계획</a>에서 정하세요.</p>}
          <h2><Phone size={18} aria-hidden="true" /> 연락처</h2>
          {people.length ? <ul className={c.list2}>{people.map((p, i) => <li key={i}><b>{p.name || '이름 없음'}</b>{p.relation ? ` (${p.relation})` : ''} <span className={c.tel}>{p.phone}</span></li>)}</ul>
            : <p className={c.empty}>없습니다. <a href="/prepare">가족 대비 계획</a>의 비상연락 카드에 적으세요.</p>}
          {(plan?.household?.medication || plan?.household?.mobility || plan?.notes) && (
            <p className={c.small}>{[plan?.household?.medication ? '복용 중인 약 있음' : '', plan?.household?.mobility ? '이동 도움 필요한 가족 있음' : '', plan?.notes?.slice(0, 120) ?? ''].filter(Boolean).join(' · ')}</p>)}
        </section>
        <section className={c.sec} data-card-steps>
          <h2><ShieldAlert size={18} aria-hidden="true" /> 핵 경보·폭발 시 할 일</h2>
          <ol className={c.steps}>{steps.map((x) => <li key={x.phase}><b>{x.title}</b> {x.items.join(' ')}</li>)}</ol>
          <p className={c.small}>출처: {refs.join(' · ')}. 실제 상황에서는 정부 재난문자·방송 안내를 따르세요.</p>
        </section>
        <footer className={c.nums}>{NUMBERS.map((x) => <a key={x.n} href={`tel:${x.n}`}><b>{x.n}</b> {x.t}</a>)}</footer>
      </article>

      {/* ---------- controls ---------- */}
      <section className={`${s.card} ${s.noPrint}`} aria-label="대피시설 넣기">
        <h2><LocateFixed size={20} aria-hidden="true" /> 대피시설 넣기 (최대 {MAX}곳)</h2>
        <div className={s.row}>
          <button type="button" className={s.btnPri} onClick={findNear} disabled={!!busy || !online} data-card-find><LocateFixed size={18} aria-hidden="true" /> 현재 위치로 찾기</button>
          {nowCard?.shelters?.length ? <button type="button" className={s.btn} onClick={fromNow} data-card-from-now>지금 할 일 카드에서 가져오기 ({kst(nowCard.saved_at)})</button> : null}
        </div>
        {busy && <p className={s.muted} role="status">{busy}</p>}
        <h3>직접 입력 — 공식 서비스에서 확인한 대피시설</h3>
        <div className={s.row}>
          <label className={s.field} style={{ flex: '1 1 200px' }}>이름<input value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} maxLength={80} data-card-manual-name /></label>
          <label className={s.field} style={{ flex: '2 1 260px' }}>주소 (선택)<input value={manual.address} onChange={(e) => setManual({ ...manual, address: e.target.value })} maxLength={160} data-card-manual-address /></label>
          <button type="button" className={s.btn} onClick={addManual} style={{ alignSelf: 'end' }} data-card-manual-add><Plus size={18} aria-hidden="true" /> 추가</button>
        </div>
        <p className={s.fine}>확인할 곳: {OFFICIAL_LINKS.slice(0, 2).map((l, i) => <span key={l.url}>{i ? ' · ' : ''}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a></span>)}</p>
      </section>
      <section className={`${s.card} ${s.noPrint}`} aria-label="저장">
        <h2><Download size={20} aria-hidden="true" /> 저장해 두기</h2>
        <div className={s.row}>
          <button type="button" className={s.btnPri} onClick={() => window.print()} data-card-print><Printer size={18} aria-hidden="true" /> 인쇄</button>
          <button type="button" className={s.btn} onClick={() => void saveImage()} disabled={!ready} data-card-image><Download size={18} aria-hidden="true" /> 이미지로 저장 (사진첩용)</button>
          <a className={s.btn} href="/prepare">가족 정보 고치기</a>
        </div>
        <p className={s.fine}>이 페이지는 한 번 열어 두면 인터넷이 끊겨도 다시 열립니다(설치한 앱 또는 같은 브라우저). 휴대폰 배터리가 꺼질 때를 대비해 인쇄본을 지갑이나 비상배낭에 넣어 두세요.</p>
      </section>
    </SafetyShell>
  );
}

// ---------- PNG for the phone gallery (drawn on a canvas; nothing leaves the device) ----------
type PngIn = { shelters: CardShelter[]; near?: { name: string; detail: string }; far?: { name: string; detail: string }; people: Person[];
  steps: { title: string; items: string[] }[]; savedAt: string | null };
export async function renderCardPng(d: PngIn): Promise<Blob> {
  const W = 1080, P = 64, cv = document.createElement('canvas'), x = cv.getContext('2d')!;
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const lines: { t: string; size: number; w: number; color: string; gap?: number }[] = [];
  const add = (t: string, size = 34, w = 400, color = '#0f172a', gap = 10) => lines.push({ t, size, w, color, gap });
  add('NUKE AEGIS 비상 카드', 52, 800, '#1d4ed8', 6);
  add(d.savedAt ? `저장 ${kst(d.savedAt)}` : '', 28, 400, '#475569', 30);
  add('가까운 대피시설', 40, 750, '#0f172a', 12);
  if (d.shelters.length) d.shelters.forEach((h, i) => { add(`${i + 1}. ${h.name}`, 36, 700); if (h.address) add(`   ${h.address}`, 30, 400, '#334155'); const m = [dist(h.distance_m), h.capacity ? `수용 ${h.capacity}` : ''].filter(Boolean).join(' · '); if (m) add(`   ${m}`, 28, 400, '#475569'); });
  else add('없음 — 안전디딤돌 앱·국민재난안전포털에서 확인', 30, 400, '#475569');
  add('일반 민방위 대피시설 · 핵방호 검증 시설 아님', 26, 400, '#b45309', 30);
  add('가족이 만날 곳', 40, 750, '#0f172a', 12);
  if (d.near?.name) add(`1차: ${d.near.name}${d.near.detail ? ` — ${d.near.detail}` : ''}`, 32);
  if (d.far?.name) add(`2차: ${d.far.name}${d.far.detail ? ` — ${d.far.detail}` : ''}`, 32);
  if (!d.near?.name && !d.far?.name) add('정하지 않음', 30, 400, '#475569');
  add('', 10, 400, '#000', 20);
  add('연락처', 40, 750, '#0f172a', 12);
  if (d.people.length) d.people.forEach((p) => add(`${p.name || '이름 없음'}${p.relation ? ` (${p.relation})` : ''}  ${p.phone}`, 32));
  else add('없음', 30, 400, '#475569');
  add('', 10, 400, '#000', 20);
  add('핵 경보·폭발 시 할 일', 40, 750, '#0f172a', 12);
  d.steps.forEach((s) => { add(`• ${s.title}`, 32, 700, '#0f172a', 4); s.items.forEach((it) => add(`  ${it}`, 30, 400, '#1e293b', 4)); });
  add('', 10, 400, '#000', 20);
  add('119 화재·구조·구급   112 경찰   110 민원', 36, 800, '#b91c1c', 12);
  add('실제 상황에서는 정부 재난문자·방송 안내를 따르세요.', 26, 400, '#475569');
  // wrap
  const wrapped: typeof lines = [];
  for (const l of lines) {
    x.font = `${l.w} ${l.size}px ${font}`;
    let cur = '';
    for (const ch of [...l.t]) {
      if (x.measureText(cur + ch).width > W - 2 * P && cur) { wrapped.push({ ...l, t: cur, gap: 2 }); cur = ch.trim() ? `   ${ch}` : ''; }
      else cur += ch;
    }
    wrapped.push({ ...l, t: cur });
  }
  const H = Math.max(1600, P * 2 + wrapped.reduce((a, l) => a + l.size * 1.3 + (l.gap ?? 10), 0));
  cv.width = W; cv.height = Math.ceil(H);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, cv.height);
  x.fillStyle = '#2563eb'; x.fillRect(0, 0, W, 14);
  let y = P;
  x.textBaseline = 'top';
  for (const l of wrapped) { x.font = `${l.w} ${l.size}px ${font}`; x.fillStyle = l.color; x.fillText(l.t, P, y); y += l.size * 1.3 + (l.gap ?? 10); }
  return await new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
}
