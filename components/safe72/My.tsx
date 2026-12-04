'use client';
// 12 MY SAFE72 (명령서 §17). Everything is read from / written to this browser only (no account needed). Server sync for
// members is not switched on: it needs the operator to extend the existing login, the privacy policy and an explicit
// consent screen first (see the 개발 완료보고서) — this page says so instead of pretending.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Safe72Shell from './Safe72Shell';
import { Head, Radar } from './ui';
import { evaluate, type Answer, type Household } from '@/lib/safe72/diagnosis';
import { buildPlan, CHECK_MONTHS, DEFAULT_INPUT, type BuilderInput } from '@/lib/safe72/builder';
import { ITEMS, itemById } from '@/lib/safe72/items';
import { COURSES, progress } from '@/lib/safe72/academy';
import { DOCS } from '@/lib/safe72/library';
import { FAMILY_PLAN_KEY, KEYS, clearAll, exportAll, importAll, load, save } from '@/lib/safe72/store';
import s from './safe72.module.css';

type Diag = { at: string; answers: Record<string, Answer>; household: Household; score: number; grade: string };
type Owned = { id: string; qty: number; expires?: string; checked?: string };
type Goal = { month: string; text: string; done: boolean };
const today = () => new Date().toISOString().slice(0, 10);
const addMonths = (d: string, m: number) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x.toISOString().slice(0, 10); };
const daysTo = (d: string) => Math.round((new Date(d).getTime() - Date.now()) / 86400000);

export default function My() {
  const [v, setV] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const [addId, setAddId] = useState('');
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => { const f = () => setV((x) => x + 1); window.addEventListener('safe72-store', f); window.addEventListener('storage', f); return () => { window.removeEventListener('safe72-store', f); window.removeEventListener('storage', f); }; }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => (!mounted ? { diag: [], kit: null, owned: [], shelters: [], academy: { done: [], quiz: {} }, downloads: [], goals: [], family: null, prices: {} } as never : {
    diag: load<Diag[]>(KEYS.diag, []), kit: load<{ input?: BuilderInput; extra?: Record<string, number>; removed?: string[] } | null>(KEYS.kit, null),
    owned: load<Owned[]>(KEYS.owned, []), shelters: load<{ id: string; name: string; address: string }[]>(KEYS.shelters, []),
    academy: load<{ done: string[]; quiz: Record<string, number> }>(KEYS.academy, { done: [], quiz: {} }), downloads: load<{ id: string; at: string }[]>(KEYS.downloads, []),
    goals: load<Goal[]>(KEYS.goals, []), family: load<{ members?: unknown[]; meet?: unknown } | null>(FAMILY_PLAN_KEY, null), prices: load<Record<string, number>>(KEYS.prices, {}),
  }), [v, mounted]);
  const last = data.diag[data.diag.length - 1];
  const res = last ? evaluate(last.answers, last.household) : null;
  const plan = data.kit ? buildPlan({ ...DEFAULT_INPUT, ...(data.kit.input ?? {}) }, data.prices, data.kit.extra ?? {}, data.kit.removed ?? []) : null;
  const famScore = res ? res.areas.find((a) => a.key === 'family')!.pct : null;
  const month = today().slice(0, 7);
  const setOwned = (o: Owned[]) => save(KEYS.owned, o);
  const setGoals = (g: Goal[]) => save(KEYS.goals, g);
  const checks = data.owned.filter((o) => CHECK_MONTHS[o.id]).map((o) => ({ ...o, next: addMonths(o.checked ?? today(), CHECK_MONTHS[o.id]) }));

  const doExport = () => { const b = new Blob([exportAll()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `SAFE72_백업_${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); };
  const doImport = async (f: File) => { try { const n = importAll(await f.text()); setMsg(`${n}개 항목을 불러왔습니다.`); } catch (e) { setMsg((e as Error).message || '파일을 읽지 못했습니다.'); } };

  return (
    <Safe72Shell page="my">
      <Head eyebrow="12 · MY SAFE72" title="나의 생존 준비 현황" lead="가입 없이 이 기기에 저장된 진단·배낭·물품·교육 기록을 한곳에서 관리합니다." />
      {msg && <p className={s.warn} role="status">{msg}</p>}
      <div className={s.note} data-sync-note>저장 위치: 이 브라우저(로컬 저장소). 서버로 보내지 않습니다. 회원 서버 저장(기기 간 동기화)은 아직 제공하지 않으며, 운영자가 기존 로그인·개인정보 처리방침·동의 절차를 갖춘 뒤 제공할 예정입니다. 기기를 옮길 때는 백업 파일을 쓰세요.</div>
      <section className={s.grid} data-my-summary>
        <div className={s.card}><p className={s.eyebrow}>나의 생존 준비도</p>{last ? <><p className={s.stat} data-my-score>{last.score}</p><p className={s.dim}>{last.grade}등급 · {last.at.slice(0, 10)} 진단 · 기록 {data.diag.length}회</p></> : <p><Link href="/safe72/diagnosis/" className={s.btn2}>첫 진단 하기</Link></p>}</div>
        <div className={s.card}><p className={s.eyebrow}>가족 생존 준비도</p>{famScore != null ? <><p className={s.stat}>{famScore}%</p><p className={s.dim}>진단의 ‘가족 비상계획’ 분야</p></> : <p className={s.dim}>진단 후 표시</p>}
          <p className={s.dim}>가족 대비 계획: {data.family ? '작성됨' : '미작성'} · <Link href="/prepare/">열기</Link></p></div>
        <div className={s.card}><p className={s.eyebrow}>생존배낭 구성</p>{plan ? <><p className={s.stat}>{plan.lines.length}<small style={{ fontSize: 15 }}> 품목</small></p><p className={s.dim}>배낭 {plan.bagKg} kg · 부족 필수 {plan.shortage.length}개</p></> : <p><Link href="/safe72/builder/" className={s.btn2}>배낭 만들기</Link></p>}</div>
        <div className={s.card}><p className={s.eyebrow}>교육 수강</p><p className={s.stat}>{data.academy.done.length}<small style={{ fontSize: 15 }}> / 50강</small></p><p className={s.dim}>퀴즈 통과 {Object.values(data.academy.quiz).filter((x) => x >= 2).length}과정</p></div>
      </section>
      {res && <section className={s.section}><h2 className={s.h2}>분야별 준비도 (최근 진단)</h2><div className={s.card} style={{ display: 'grid', placeItems: 'center' }}><Radar axes={res.areas.map((a) => ({ label: a.name, pct: a.pct }))} /></div></section>}

      <section className={s.section} aria-labelledby="own-t" data-owned>
        <h2 id="own-t" className={s.h2}>보유 물품 · 유효기간 ({data.owned.length})</h2>
        <div className={s.row} style={{ marginBottom: 10 }}>
          <select className={s.select} value={addId} onChange={(e) => setAddId(e.target.value)} aria-label="보유 물품 추가" data-owned-pick><option value="">물품 선택…</option>{ITEMS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
          <button type="button" className={s.btn2} disabled={!addId} onClick={() => { if (!data.owned.some((o) => o.id === addId)) setOwned([...data.owned, { id: addId, qty: 1 }]); setAddId(''); }} data-owned-add>추가</button>
        </div>
        {data.owned.length ? <div className={s.scrollX}><table className={s.table}><thead><tr><th>물품</th><th>수량</th><th>유효기간</th><th>남은 날</th><th></th></tr></thead><tbody>
          {data.owned.map((o, i) => { const d = o.expires ? daysTo(o.expires) : null; return (
            <tr key={o.id} data-owned-row={o.id}><td>{itemById(o.id)?.name ?? o.id}</td>
              <td><input className={s.input} style={{ width: 80, minHeight: 34 }} type="number" min={1} value={o.qty} aria-label="수량" onChange={(e) => setOwned(data.owned.map((x, j) => j === i ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x))} /></td>
              <td><input className={s.input} style={{ minHeight: 34 }} type="date" value={o.expires ?? ''} aria-label="유효기간" onChange={(e) => setOwned(data.owned.map((x, j) => j === i ? { ...x, expires: e.target.value || undefined } : x))} data-expiry={o.id} /></td>
              <td>{d == null ? '—' : d < 0 ? <b style={{ color: 'var(--s-bad)' }}>지남</b> : d <= 60 ? <b style={{ color: 'var(--s-warn)' }}>{d}일</b> : `${d}일`}</td>
              <td><button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => setOwned(data.owned.filter((_, j) => j !== i))}>삭제</button></td></tr>
          ); })}</tbody></table></div> : <p className={s.dim}>배낭 만들기에서 ‘보유’ 체크 후 등록하거나 여기서 추가하세요.</p>}
      </section>
      <section className={s.section} aria-labelledby="miss-t"><h2 id="miss-t" className={s.h2}>미준비 물품</h2>
        {res ? <ul className={s.ul}>{res.missingItems.filter((id) => !data.owned.some((o) => o.id === id)).map((id) => <li key={id}><Link href={`/safe72/items/#${id}`}>{itemById(id)?.name}</Link></li>)}</ul> : plan ? <ul className={s.ul}>{plan.shortage.map((l) => <li key={l.item.id}>{l.item.name}</li>)}</ul> : <p className={s.dim}>진단이나 배낭 만들기 후 표시됩니다.</p>}</section>
      <section className={s.section} aria-labelledby="chk-t"><h2 id="chk-t" className={s.h2}>배터리·장비 점검 일정</h2>
        {checks.length ? <ul className={s.ul}>{checks.map((c) => <li key={c.id}>{itemById(c.id)?.name} — 다음 점검 {c.next} ({CHECK_MONTHS[c.id]}개월 주기) <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => setOwned(data.owned.map((x) => x.id === c.id ? { ...x, checked: today() } : x))} data-checked={c.id}>오늘 점검함</button></li>)}</ul>
          : <p className={s.dim}>손전등·라디오·건전지·보조배터리 등을 보유 물품에 등록하면 점검 일정이 생깁니다.</p>}</section>
      <section className={s.section}><h2 className={s.h2}>대피시설 즐겨찾기 ({data.shelters.length})</h2>{data.shelters.length ? <ul className={s.ul}>{data.shelters.map((x) => <li key={x.id}>{x.name} — {x.address}</li>)}</ul> : <p><Link href="/safe72/shelters/">대피시설 찾기</Link></p>}</section>
      <section className={s.section}><h2 className={s.h2}>교육 수강 현황</h2><div className={s.grid}>{COURSES.map((c) => { const p = progress(c, data.academy.done, (data.academy.quiz[c.key] ?? 0) >= 2); return <Link key={c.key} href={`/safe72/academy/${c.key}/`} className={`${s.card} ${s.cardLink}`}><b>{c.title}</b><div className={s.bar} style={{ marginTop: 6 }}><i style={{ width: `${p}%` }} /></div><small className={s.dim}>{p}%</small></Link>; })}</div></section>
      <section className={s.section}><h2 className={s.h2}>다운로드 자료</h2>{data.downloads.length ? <ul className={s.ul}>{data.downloads.slice().reverse().map((d) => <li key={d.id}>{DOCS.find((x) => x.id === d.id)?.title ?? d.id} — {d.at.slice(0, 10)}</li>)}</ul> : <p><Link href="/safe72/library/">생존 자료실</Link></p>}</section>
      <section className={s.section}><h2 className={s.h2}>나의 생존계획</h2><p>가족 집결 장소·비상연락 카드·72시간 체크리스트는 <Link href="/prepare/">우리 가족 대비 계획</Link>에서 작성합니다(같은 기기 저장).</p></section>
      <section className={s.section} aria-labelledby="goal-t" data-goals>
        <h2 id="goal-t" className={s.h2}>월별 준비 목표 — {month}</h2>
        <form className={s.row} onSubmit={(e) => { e.preventDefault(); if (goal.trim()) { setGoals([...data.goals, { month, text: goal.trim().slice(0, 120), done: false }]); setGoal(''); } }}>
          <input className={s.input} style={{ flex: '1 1 240px' }} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={res?.priorities[0]?.q.tip ?? '예: 물 3일분 채우기'} aria-label="이번 달 목표" data-goal-input />
          <button type="submit" className={s.btn2} data-goal-add>목표 추가</button>
        </form>
        <ul className={s.ul}>{data.goals.filter((g) => g.month === month).map((g) => { const i = data.goals.indexOf(g); return <li key={i}><label className={s.chk}><input type="checkbox" checked={g.done} onChange={() => setGoals(data.goals.map((x, j) => j === i ? { ...x, done: !x.done } : x))} />{g.text}</label></li>; })}</ul>
      </section>
      <section className={`${s.section} ${s.noPrint}`}>
        <h2 className={s.h2}>백업 · 삭제</h2>
        <div className={s.row}>
          <button type="button" className={s.btn2} onClick={doExport} data-export>백업 파일로 저장</button>
          <label className={s.btn2} style={{ cursor: 'pointer' }}>백업 불러오기<input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void doImport(e.target.files[0])} /></label>
          <button type="button" className={s.btn2} onClick={() => { if (window.confirm('이 기기에 저장된 SAFE72 기록(진단·배낭·물품·교육·목표)을 모두 지울까요? 되돌릴 수 없습니다. 가족 대비 계획은 지우지 않습니다.')) { clearAll(); setMsg('SAFE72 기록을 지웠습니다.'); setV(v + 1); } }} data-clear>모두 지우기</button>
        </div>
      </section>
    </Safe72Shell>
  );
}
