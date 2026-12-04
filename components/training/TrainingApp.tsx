'use client';
// 단계별 대피 훈련: 경보 → 실내 대피 → 정보 확인 → 대피, 단계마다 퀴즈, 수료 화면.
// - 혼자 연습: works offline and on the static edition (nothing leaves the device).
// - 교관 진행 (server edition): an operator opens a session; trainees join with a 6-letter code and a nickname;
//   the instructor moves everyone through the steps and sees answers live; on finish an anonymous summary is saved.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, GraduationCap, Play, Presentation, Square, Users } from 'lucide-react';
import SafetyShell from '@/components/safety/SafetyShell';
import ReadAloud from '@/components/safety/ReadAloud';
import s from '@/components/safety/safety.module.css';
import { usePrefs } from '@/lib/prefs/usePrefs';
import { IS_STATIC } from '@/lib/site/config';
import { getToken, req } from '@/lib/monitor/client';
import { COURSE, allQuestions, refLine, score, type Question, type Step } from '@/lib/training/course';

type Mode = 'home' | 'solo' | 'join' | 'teach';
type Session = { code: string; title: string; org: string; course: string; steps: number; step: number; state: 'lobby' | 'running' | 'ended' };
type Dash = Session & { started_at: number | null; participants: { pid: string; name: string; answers: Record<string, number> }[] };

const today = () => new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' }).format(new Date());
const ss = { get: (k: string) => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } },
  set: (k: string, v: unknown) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } } };

/* ---------- one step: content + its quiz ---------- */
function StepView({ step, answers, onAnswer, locked = false }: { step: Step; answers: Record<string, number>; onAnswer?: (q: Question, i: number) => void; locked?: boolean }) {
  const [p] = usePrefs();
  const easy = p.easy;
  return (
    <>
      <section className={s.card} aria-label={step.title} data-train-step={step.id}>
        <h2><GraduationCap size={20} aria-hidden="true" /> {step.title}</h2>
        <p className={s.big} style={{ fontSize: '1.15rem' }}>{step.goal}</p>
        <ul>{(easy ? step.easy : step.points).map((t) => <li key={t}>{t}</li>)}</ul>
        <div className={s.row}><ReadAloud text={() => `${step.title}. ${(easy ? step.easy : step.points).join(' ')}`} /></div>
        <p className={s.fine}>출처: {step.refs.map(refLine).join(' · ')}</p>
      </section>
      <section className={s.card} aria-label="확인 문제">
        <h2>확인 문제</h2>
        {step.questions.map((q) => {
          const a = answers[q.id];
          return (
            <fieldset key={q.id} style={{ border: 0, padding: 0, margin: 0 }} data-q={q.id}>
              <legend style={{ fontWeight: 700, marginBottom: '0.4rem' }}>{easy && q.easyQ ? q.easyQ : q.q}</legend>
              <div style={{ display: 'grid', gap: '0.35rem' }}>
                {q.choices.map((c, i) => {
                  const picked = a === i;
                  const show = a !== undefined;
                  const right = show && i === q.answer;
                  return (
                    <button key={c} type="button" className={s.btn} disabled={show || locked || !onAnswer} aria-pressed={picked}
                      style={{ justifyContent: 'flex-start', textAlign: 'left', opacity: 1, background: right ? 'rgba(0,214,160,0.2)' : picked ? 'rgba(255,82,104,0.18)' : undefined }}
                      onClick={() => onAnswer?.(q, i)} data-choice={i}>
                      {String.fromCharCode(65 + i)}. {c}{right ? ' — 정답' : picked ? ' — 내 답' : ''}
                    </button>
                  );
                })}
              </div>
              {a !== undefined && <p className={a === q.answer ? s.ok : s.note} style={{ marginTop: '0.4rem' }} data-feedback={a === q.answer ? 'right' : 'wrong'}>{a === q.answer ? '맞았습니다. ' : '다시 확인하세요. '}{q.why}</p>}
            </fieldset>
          );
        })}
      </section>
    </>
  );
}

/* ---------- certificate ---------- */
function Certificate({ answers, name, setName }: { answers: Record<string, number>; name: string; setName: (v: string) => void }) {
  const sc = score(answers);
  const pass = sc.percent >= 75;
  return (
    <section className={s.card} aria-label="수료" data-train-done>
      <h2><Award size={20} aria-hidden="true" /> {pass ? '수료를 축하합니다' : '훈련을 마쳤습니다'}</h2>
      <p className={s.big}>{sc.correct} / {sc.total} 정답 ({sc.percent}%)</p>
      <ul>{sc.steps.map((st) => <li key={st.title}>{st.title}: {st.correct}/{st.total}</li>)}</ul>
      {!pass && <p className={s.note}>정답률 75% 이상이면 수료증을 출력할 수 있습니다. 틀린 단계를 다시 보세요.</p>}
      {pass && (
        <>
          <label className={`${s.field} ${s.noPrint}`}>수료증에 넣을 이름<input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} data-cert-name /></label>
          <div style={{ border: '2px solid var(--accent-cyan)', borderRadius: 12, padding: '1.2rem', textAlign: 'center', display: 'grid', gap: '0.4rem' }} data-cert>
            <b style={{ letterSpacing: '0.2em', fontSize: '0.85rem' }}>NUKE AEGIS 훈련 수료증</b>
            <p className={s.big}>{name || '(이름)'}</p>
            <p>위 사람은 「{COURSE.title}」 과정(경보 → 실내 대피 → 정보 확인 → 대피)을 마쳤습니다.</p>
            <p className={s.stamp}>{today()} · 정답률 {sc.percent}%</p>
            <p className={s.fine}>교육 이수 확인용이며 공인 자격이 아닙니다.</p>
          </div>
          <div className={`${s.row} ${s.noPrint}`}><button type="button" className={s.btnPri} onClick={() => window.print()} disabled={!name.trim()}>수료증 인쇄</button></div>
        </>
      )}
    </section>
  );
}

/* ---------- solo ---------- */
function Solo({ onExit }: { onExit: () => void }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  const done = i >= COURSE.steps.length;
  return (
    <>
      <ProgressBar at={Math.min(i, COURSE.steps.length)} />
      {done ? <Certificate answers={answers} name={name} setName={setName} /> : (
        <StepView step={COURSE.steps[i]} answers={answers} onAnswer={(q, c) => setAnswers((a) => ({ ...a, [q.id]: c }))} />
      )}
      <div className={`${s.row} ${s.noPrint}`}>
        <button type="button" className={s.btn} onClick={() => (i === 0 ? onExit() : setI(i - 1))}><ChevronLeft size={16} aria-hidden="true" /> {i === 0 ? '처음으로' : '이전 단계'}</button>
        {!done && <button type="button" className={s.btnPri} onClick={() => setI(i + 1)} disabled={COURSE.steps[i].questions.some((q) => answers[q.id] === undefined)} data-train-next>
          {i === COURSE.steps.length - 1 ? '결과 보기' : '다음 단계'} <ChevronRight size={16} aria-hidden="true" /></button>}
        {done && <button type="button" className={s.btn} onClick={() => { setI(0); setAnswers({}); }}>다시 하기</button>}
      </div>
    </>
  );
}

function ProgressBar({ at }: { at: number }) {
  return (
    <ol className={`${s.row} ${s.noPrint}`} style={{ listStyle: 'none', padding: 0, margin: 0 }} aria-label="훈련 단계">
      {COURSE.steps.map((st, k) => (
        <li key={st.id} className={s.badge} style={{ ['--bc' as string]: k < at ? '#0f766e' : k === at ? '#2563eb' : '#64748b' }} aria-current={k === at ? 'step' : undefined}>{st.title}</li>
      ))}
    </ol>
  );
}

/* ---------- trainee (join with code) ---------- */
function Trainee({ initialCode, onExit }: { initialCode: string; onExit: () => void }) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [me, setMe] = useState<{ code: string; pid: string; token: string } | null>(null);
  const [st, setSt] = useState<(Session & { my_answers?: Record<string, number> }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [certName, setCertName] = useState('');
  useEffect(() => { const saved = ss.get('nuke-aegis-trainee'); if (saved && (!initialCode || saved.code === initialCode.toUpperCase())) setMe(saved); }, [initialCode]);
  const poll = useCallback(async () => {
    if (!me) return;
    try { setSt(await req(`/training/sessions/${me.code}/state?pid=${me.pid}&token=${encodeURIComponent(me.token)}`)); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [me]);
  useEffect(() => { void poll(); if (!me) return; const t = setInterval(poll, 2000); return () => clearInterval(t); }, [poll, me]);
  const join = async () => {
    try {
      const c = code.trim().toUpperCase();
      const r = await req<{ pid: string; token: string }>(`/training/sessions/${c}/join`, { method: 'POST', body: JSON.stringify({ name }) });
      const v = { code: c, pid: r.pid, token: r.token };
      ss.set('nuke-aegis-trainee', v);
      setMe(v);
      setCertName(name);
    } catch (e) { setErr((e as Error).message); }
  };
  const answer = async (q: Question, i: number) => {
    if (!me) return;
    setSt((x) => (x ? { ...x, my_answers: { ...(x.my_answers ?? {}), [q.id]: i } } : x));
    try { await req(`/training/sessions/${me.code}/answer`, { method: 'POST', body: JSON.stringify({ pid: me.pid, token: me.token, qid: q.id, choice: i }) }); }
    catch (e) { setErr((e as Error).message); }
  };
  if (!me) {
    return (
      <section className={s.card} aria-label="훈련 참가">
        <h2><Users size={20} aria-hidden="true" /> 참가 코드로 참여</h2>
        <div className={s.grid2}>
          <label className={s.field}>참가 코드 (6자리)<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} autoCapitalize="characters" data-join-code /></label>
          <label className={s.field}>이름 또는 별명<input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} data-join-name /></label>
        </div>
        <p className={s.fine}>이름은 훈련 중 교관 화면에만 보이고, 훈련이 끝나면 지워집니다.</p>
        {err && <p className={s.err} role="alert">{err}</p>}
        <div className={s.row}><button type="button" className={s.btn} onClick={onExit}>취소</button>
          <button type="button" className={s.btnPri} disabled={code.trim().length !== 6 || !name.trim()} onClick={join} data-join>참여하기</button></div>
      </section>
    );
  }
  const answers = st?.my_answers ?? {};
  return (
    <>
      <p className={s.muted} data-trainee-state={st?.state}>{st?.title} · 코드 {me.code}</p>
      {err && <p className={s.err} role="alert">{err}</p>}
      {st?.state === 'lobby' && <p className={s.ok}>참여했습니다. 교관이 시작하면 화면이 바뀝니다.</p>}
      {st?.state === 'running' && (
        <>
          <ProgressBar at={st.step} />
          <StepView step={COURSE.steps[Math.min(st.step, COURSE.steps.length - 1)]} answers={answers} onAnswer={answer} />
          <p className={s.fine}>다음 단계는 교관이 넘깁니다.</p>
        </>
      )}
      {st?.state === 'ended' && <Certificate answers={answers} name={certName} setName={setCertName} />}
    </>
  );
}

/* ---------- instructor ---------- */
function Instructor({ onExit }: { onExit: () => void }) {
  const [title, setTitle] = useState('');
  const [org, setOrg] = useState('');
  const [sess, setSess] = useState<{ code: string; key: string } | null>(null);
  const [dash, setDash] = useState<Dash | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const loggedIn = !!getToken();
  useEffect(() => { const v = ss.get('nuke-aegis-instructor'); if (v) setSess(v); }, []);
  const H = useMemo<Record<string, string>>(() => (sess ? { 'X-Instructor-Key': sess.key } : ({} as Record<string, string>)), [sess]);
  const poll = useCallback(async () => {
    if (!sess) return;
    try { setDash(await req<Dash>(`/training/sessions/${sess.code}/dashboard`, { headers: H })); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [sess, H]);
  useEffect(() => { void poll(); if (!sess) return; const t = setInterval(poll, 2000); return () => clearInterval(t); }, [poll, sess]);
  const create = async () => {
    try {
      const r = await req<{ code: string; instructor_key: string }>('/training/sessions', { method: 'POST', body: JSON.stringify({ title, org, course: COURSE.id, steps: COURSE.steps.length }) });
      const v = { code: r.code, key: r.instructor_key };
      ss.set('nuke-aegis-instructor', v);
      setSess(v);
    } catch (e) { setErr((e as Error).message); }
  };
  const control = async (action: string) => {
    try { await req(`/training/sessions/${sess!.code}/control`, { method: 'POST', headers: H, body: JSON.stringify({ action }) }); await poll(); }
    catch (e) { setErr((e as Error).message); }
  };
  const finish = async () => {
    if (!dash) return;
    const people = dash.participants;
    const scores = people.map((p) => score(p.answers));
    const qs = allQuestions();
    const stepStats = COURSE.steps.map((st, i) => {
      const ans = people.flatMap((p) => st.questions.filter((q) => q.id in p.answers).map((q) => p.answers[q.id] === q.answer));
      return { step: i, title: st.title, answered: ans.length, correct_rate: ans.length ? Math.round((ans.filter(Boolean).length / ans.length) * 1000) / 10 : null };
    });
    const body = { participants: people.length, completed: people.filter((p) => qs.every((q) => q.id in p.answers)).length,
      avg_score: scores.length ? Math.round((scores.reduce((a, x) => a + x.percent, 0) / scores.length) * 10) / 10 : null, step_stats: stepStats };
    try {
      await req(`/training/sessions/${sess!.code}/finish`, { method: 'POST', headers: H, body: JSON.stringify(body) });
      setSaved(`저장했습니다: 참가 ${body.participants}명, 평균 정답률 ${body.avg_score ?? '—'}%. 참가자 이름은 지웠습니다.`);
      ss.set('nuke-aegis-instructor', null);
      await poll();
    } catch (e) { setErr((e as Error).message); }
  };

  if (!loggedIn) {
    return (
      <section className={s.card}>
        <h2><Presentation size={20} aria-hidden="true" /> 교관으로 진행</h2>
        <p className={s.note}>교관 진행은 운영자 계정이 필요합니다. 통합 상황실에서 로그인한 뒤 이 화면으로 돌아오세요.</p>
        <div className={s.row}><a className={s.btnPri} href="/monitor">통합 상황실에서 로그인</a><button type="button" className={s.btn} onClick={onExit}>취소</button></div>
      </section>
    );
  }
  if (!sess) {
    return (
      <section className={s.card} aria-label="훈련 세션 만들기">
        <h2><Presentation size={20} aria-hidden="true" /> 교관으로 진행</h2>
        <div className={s.grid2}>
          <label className={s.field}>훈련 이름<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="예: 3학년 2반 민방위 훈련" data-teach-title /></label>
          <label className={s.field}>기관 (선택)<input value={org} onChange={(e) => setOrg(e.target.value)} maxLength={80} /></label>
        </div>
        {err && <p className={s.err} role="alert">{err}</p>}
        <div className={s.row}><button type="button" className={s.btn} onClick={onExit}>취소</button><button type="button" className={s.btnPri} disabled={title.trim().length < 2} onClick={create} data-teach-create>세션 만들기</button></div>
      </section>
    );
  }
  const step = COURSE.steps[Math.min(dash?.step ?? 0, COURSE.steps.length - 1)];
  const people = dash?.participants ?? [];
  const joinUrl = typeof window !== 'undefined' ? `${window.location.origin}/training?code=${sess.code}` : '';
  return (
    <>
      <section className={s.card} aria-label="참가 안내">
        <div className={s.row} style={{ justifyContent: 'space-between' }}>
          <div><p className={s.muted}>참가 코드</p><p className={s.big} style={{ fontSize: '2.6rem', letterSpacing: '0.2em', fontFamily: 'var(--fx-mono)' }} data-teach-code>{sess.code}</p></div>
          <div><p className={s.muted}>참가자</p><p className={s.big} data-teach-count>{people.length}명</p></div>
        </div>
        <p className={s.fine}>참가자는 {joinUrl.replace(/^https?:\/\//, '')} 에서 코드와 이름을 넣습니다. 세션은 8시간 뒤 자동으로 지워집니다.</p>
        {err && <p className={s.err} role="alert">{err}</p>}
        <div className={s.row}>
          {dash?.state === 'lobby' && <button type="button" className={s.btnPri} onClick={() => control('start')} data-teach-start><Play size={16} aria-hidden="true" /> 훈련 시작</button>}
          {dash?.state === 'running' && <>
            <button type="button" className={s.btn} onClick={() => control('prev')} disabled={dash.step === 0}><ChevronLeft size={16} aria-hidden="true" /> 이전</button>
            <button type="button" className={s.btnPri} onClick={() => control('next')} disabled={dash.step >= COURSE.steps.length - 1} data-teach-next>다음 단계 <ChevronRight size={16} aria-hidden="true" /></button>
            <button type="button" className={s.btnWarn} onClick={finish} data-teach-finish><Square size={16} aria-hidden="true" /> 마치고 결과 저장</button>
          </>}
          {dash?.state === 'ended' && <button type="button" className={s.btn} onClick={() => { setSess(null); setDash(null); setSaved(null); }}>새 세션</button>}
        </div>
        {saved && <p className={s.ok} role="status" data-teach-saved>{saved}</p>}
      </section>
      {dash?.state !== 'ended' && <ProgressBar at={dash?.state === 'running' ? dash.step : -1} />}
      {dash?.state === 'running' && (
        <>
          <StepView step={step} answers={{}} locked />
          <section className={s.card} aria-label="실시간 응답">
            <h2>실시간 응답</h2>
            {step.questions.map((q) => {
              const got = people.filter((p) => q.id in p.answers);
              return (
                <div key={q.id} data-teach-q={q.id}>
                  <b>{q.q}</b> <span className={s.muted}>({got.length}/{people.length}명 응답)</span>
                  {q.choices.map((c, i) => {
                    const n = got.filter((p) => p.answers[q.id] === i).length;
                    const pct = got.length ? Math.round((n / got.length) * 100) : 0;
                    return (
                      <div key={c} style={{ display: 'grid', gridTemplateColumns: 'minmax(8rem, 1fr) 2fr 3.5rem', gap: '0.5rem', alignItems: 'center', fontSize: '0.9rem' }}>
                        <span>{String.fromCharCode(65 + i)}. {c}{i === q.answer ? ' ✓' : ''}</span>
                        <span style={{ background: 'var(--surface-control)', borderRadius: 4, height: '0.7rem', overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${pct}%`, background: i === q.answer ? '#00d6a0' : '#94a8c5' }} /></span>
                        <span className={s.stamp}>{n}명</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </section>
        </>
      )}
    </>
  );
}

export default function TrainingApp() {
  const [mode, setMode] = useState<Mode>('home');
  const [code, setCode] = useState('');
  const [p] = usePrefs();
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('code');
    if (c && !IS_STATIC) { setCode(c.toUpperCase().slice(0, 6)); setMode('join'); }
    else if (ss.get('nuke-aegis-instructor')) setMode('teach');
    else if (ss.get('nuke-aegis-trainee')) setMode('join');
  }, []);
  return (
    <SafetyShell page="training">
      <div className={s.noPrint}>
        <h1 className={s.h1}>단계별 대피 훈련</h1>
        <p className={s.lead}>{p.easy ? '경보 → 건물 안으로 → 안내 듣기 → 대피, 네 단계를 연습해요. 단계마다 문제를 풀어요.'
          : `「${COURSE.title}」 — 경보 → 실내 대피 → 정보 확인 → 대피 4단계를 따라가며 단계마다 확인 문제를 풉니다. 약 ${COURSE.minutes}분.`}</p>
      </div>
      {mode === 'home' && (
        <div className={s.grid2}>
          <section className={s.card}>
            <h2><GraduationCap size={20} aria-hidden="true" /> 혼자 연습</h2>
            <p className={s.muted}>바로 시작합니다. 결과는 이 기기에만 남고, 인터넷이 없어도 됩니다.</p>
            <button type="button" className={s.btnPri} onClick={() => setMode('solo')} data-mode="solo">연습 시작</button>
          </section>
          {!IS_STATIC && (
            <section className={s.card}>
              <h2><Users size={20} aria-hidden="true" /> 참가 코드로 참여</h2>
              <p className={s.muted}>학교·기관 훈련에서 교관이 알려 준 6자리 코드로 함께합니다.</p>
              <button type="button" className={s.btn} onClick={() => setMode('join')} data-mode="join">참여하기</button>
            </section>
          )}
          {!IS_STATIC && (
            <section className={s.card}>
              <h2><Presentation size={20} aria-hidden="true" /> 교관으로 진행</h2>
              <p className={s.muted}>한 화면으로 여러 명의 진행·응답을 관리합니다. 운영자 계정이 필요합니다.</p>
              <button type="button" className={s.btn} onClick={() => setMode('teach')} data-mode="teach">세션 열기</button>
            </section>
          )}
        </div>
      )}
      {mode === 'solo' && <Solo onExit={() => setMode('home')} />}
      {mode === 'join' && <Trainee initialCode={code} onExit={() => { ss.set('nuke-aegis-trainee', null); setMode('home'); }} />}
      {mode === 'teach' && <Instructor onExit={() => setMode('home')} />}
    </SafetyShell>
  );
}
