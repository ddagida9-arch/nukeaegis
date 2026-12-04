'use client';
// 02 AI 생존 준비도 진단 (명령서 §7). No personal data needed; answers stay in this browser (MY SAFE72 keeps the history).
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Safe72Shell from './Safe72Shell';
import { Head, Radar, won } from './ui';
import { ANSWER_LABEL, AREAS, DEFAULT_HOUSEHOLD, GRADE_TEXT, QUESTIONS, evaluate, type Answer, type Household, type Result } from '@/lib/safe72/diagnosis';
import { itemById, NEED_LABEL } from '@/lib/safe72/items';
import { courseByKey } from '@/lib/safe72/academy';
import { SCORE_NOTE } from '@/lib/safe72/sources';
import { KEYS, load, save } from '@/lib/safe72/store';
import { cmsList, operatorData } from '@/lib/safe72/cms';
import s from './safe72.module.css';

type Saved = { at: string; answers: Record<string, Answer>; household: Household; score: number; grade: string };
const STEPS = ['가족 구성', ...AREAS.map((a) => a.name), '결과'];

export default function Diagnosis() {
  const [step, setStep] = useState(0);
  const [hh, setHh] = useState<Household>(DEFAULT_HOUSEHOLD);
  const [ans, setAns] = useState<Record<string, Answer>>({});
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [wording, setWording] = useState<Record<string, { text?: string; tip?: string }>>({});
  useEffect(() => { void cmsList('question').then((l) => setWording(Object.fromEntries(l.filter((x) => typeof x.id === 'string').map((x) => [x.id as string, { text: typeof x.text === 'string' ? x.text : undefined, tip: typeof x.tip === 'string' ? x.tip : undefined }])))); }, []);
  useEffect(() => { void operatorData('prices', 'price').then((p) => setPrices({ ...(p ?? {}), ...load<Record<string, number>>(KEYS.prices, {}) })); }, []);
  const res: Result = useMemo(() => evaluate(ans, hh, prices), [ans, hh, prices]);
  const area = step >= 1 && step <= AREAS.length ? AREAS[step - 1] : null;
  const qs = area ? QUESTIONS.filter((q) => q.area === area.key) : [];
  const done = step === STEPS.length - 1;

  const finish = () => {
    const hist = load<Saved[]>(KEYS.diag, []);
    const ok = save(KEYS.diag, [...hist, { at: new Date().toISOString(), answers: ans, household: hh, score: res.score, grade: res.grade }].slice(-10));
    if (!ok) setMsg('이 브라우저는 저장이 막혀 있어 결과가 MY SAFE72에 남지 않습니다. PDF로 저장하세요.');
    setStep(STEPS.length - 1);
    window.scrollTo({ top: 0 });
  };
  const restart = () => { setAns({}); setStep(0); setMsg(null); window.scrollTo({ top: 0 }); };
  const pdf = async () => {
    setBusy(true);
    try {
      const { toPdf, download } = await import('@/lib/safe72/pdf');
      const b: import('@/lib/safe72/pdf').Block[] = [
        { kind: 'h1', text: 'SAFE72 생존 준비도 진단 결과' },
        { kind: 'small', text: `진단일 ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })} · 응답 ${res.answered}/${res.total}문항 · 브라우저에서 생성(서버 저장 없음)` },
        { kind: 'p', text: `전체 점수 ${res.score}점 / 100점 · 등급 ${res.grade} — ${GRADE_TEXT[res.grade]}`, color: '#EF842C' },
        { kind: 'small', text: SCORE_NOTE },
        { kind: 'h2', text: '분야별 점수' },
        { kind: 'table', head: ['분야', '점수', '배점', '달성률'], rows: res.areas.map((a) => [a.name, String(a.score), String(a.max), `${a.pct}%`]) },
        { kind: 'h2', text: '준비 우선순위' }, ...res.priorities.map((g, i) => ({ kind: 'li' as const, text: `${i + 1}. ${g.q.text} → ${g.q.tip} (−${g.lost}점)` })),
        { kind: 'h2', text: '미준비 물품' }, ...res.missingItems.map((id) => ({ kind: 'check' as const, text: `${itemById(id)?.name} [${NEED_LABEL[itemById(id)!.need]}]` })),
        { kind: 'h2', text: '가족 맞춤 권고' }, ...res.family.map((f) => ({ kind: 'li' as const, text: f })),
        { kind: 'h2', text: '예상 준비 비용' },
        { kind: 'p', text: res.cost.known ? `등록된 가격 기준 ${won(res.cost.known)} · 가격 미등록 ${res.cost.unknownCount}개 품목(추정하지 않음)` : `가격이 등록되지 않아 금액을 계산하지 않았습니다 (${res.cost.unknownCount}개 품목).` },
        { kind: 'h2', text: '권장 학습' }, ...res.courses.map((c) => ({ kind: 'li' as const, text: `SAFE72 생존 아카데미 — ${courseByKey(c)?.title}` })),
      ];
      download(await toPdf(b, '생존 준비도 진단 결과'), `SAFE72_진단결과_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch { setMsg('PDF를 만들지 못했습니다. 인쇄(Ctrl+P)에서 PDF로 저장을 쓰세요.'); } finally { setBusy(false); }
  };

  return (
    <Safe72Shell page="diagnosis">
      <Head eyebrow="02 · AI 생존 준비도 진단" title="나의 생존 준비도 진단" lead="50문항 · 8개 분야 · 100점. 개인정보 없이 바로 시작하며, 답은 이 기기에만 저장됩니다." />
      <p className={s.note} data-score-note>{SCORE_NOTE} 진단은 입력한 답을 정해진 규칙으로 자동 분석합니다(외부 AI 모델을 쓰지 않음).</p>
      <ol className={s.row} aria-label="진단 단계" style={{ listStyle: 'none', padding: 0, fontSize: 12.5 }}>
        {STEPS.map((t, i) => <li key={t} className={`${s.tag} ${i === step ? s.tagMust : i < step ? s.tagOk : ''}`} aria-current={i === step ? 'step' : undefined}>{i + 1}. {t}</li>)}
      </ol>

      {step === 0 && (
        <section className={s.card} style={{ marginTop: 14 }} data-step="household">
          <h2 className={s.h2}>가족 구성 (선택)</h2>
          <p className={s.dim}>맞춤 권고에만 쓰입니다. 이름·연락처·위치는 묻지 않습니다.</p>
          <div className={s.form}>
            {([['adults', '성인'], ['children', '어린이'], ['seniors', '고령자'], ['infants', '영유아'], ['pets', '반려동물']] as const).map(([k, l]) => (
              <label key={k} className={s.label}>{l}<input className={s.input} type="number" min={0} max={20} value={hh[k]} onChange={(e) => setHh({ ...hh, [k]: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })} data-hh={k} /></label>
            ))}
          </div>
          <div className={s.row} style={{ marginTop: 12 }}>
            <label className={s.chk}><input type="checkbox" checked={hh.meds} onChange={(e) => setHh({ ...hh, meds: e.target.checked })} />매일 먹는 약이 있는 가족</label>
            <label className={s.chk}><input type="checkbox" checked={hh.mobility} onChange={(e) => setHh({ ...hh, mobility: e.target.checked })} />이동이 불편한 가족</label>
          </div>
          <p style={{ marginTop: 16 }}><button type="button" className={s.btn} onClick={() => setStep(1)} data-next>진단 시작</button></p>
        </section>
      )}

      {area && (
        <section className={s.card} style={{ marginTop: 14 }} data-step={area.key}>
          <h2 className={s.h2}>{step}. {area.name} <small className={s.dim}>({area.points}점)</small></h2>
          <div className={s.bar} aria-hidden="true"><i style={{ width: `${(Object.keys(ans).length / QUESTIONS.length) * 100}%` }} /></div>
          <p className={s.dim}>{Object.keys(ans).length} / {QUESTIONS.length}문항 응답</p>
          {qs.map((q, i) => (
            <fieldset key={q.id} style={{ border: 0, borderTop: '1px solid var(--s-line)', padding: '12px 0', margin: 0 }}>
              <legend style={{ padding: 0, fontWeight: 600 }}>{i + 1}. {wording[q.id]?.text || q.text} <small className={s.dim}>({q.w}점)</small></legend>
              <div className={s.row} style={{ marginTop: 8 }}>
                {(['yes', 'partial', 'no', 'unknown'] as Answer[]).map((v) => (
                  <label key={v} className={s.chk}><input type="radio" name={q.id} value={v} checked={ans[q.id] === v} onChange={() => setAns({ ...ans, [q.id]: v })} data-q={q.id} data-a={v} />{ANSWER_LABEL[v]}</label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className={s.row} style={{ marginTop: 12 }}>
            <button type="button" className={s.btn2} onClick={() => { setStep(step - 1); window.scrollTo({ top: 0 }); }}>이전</button>
            {step < AREAS.length
              ? <button type="button" className={s.btn} onClick={() => { setStep(step + 1); window.scrollTo({ top: 0 }); }} data-next>다음 분야</button>
              : <button type="button" className={s.btn} onClick={finish} data-finish>결과 보기</button>}
            <small className={s.dim}>답하지 않은 문항은 0점(모름)으로 계산합니다.</small>
          </div>
        </section>
      )}

      {done && (
        <section style={{ marginTop: 14 }} data-step="result">
          {msg && <p className={s.warn} role="alert">{msg}</p>}
          <div className={s.grid3}>
            <div className={s.card}>
              <p className={s.eyebrow}>전체 생존 준비도</p>
              <p className={s.stat} data-result-score>{res.score}<small style={{ fontSize: 16 }}> / 100</small></p>
              <p><span className={`${s.tag} ${s.tagMust}`} data-result-grade>{res.grade}등급</span> {GRADE_TEXT[res.grade]}</p>
              <p className={s.dim}>{SCORE_NOTE}</p>
            </div>
            <div className={s.card} style={{ display: 'grid', placeItems: 'center' }}><Radar axes={res.areas.map((a) => ({ label: a.name, pct: a.pct }))} /></div>
          </div>
          <div className={s.card} style={{ marginTop: 14 }}>
            <h2 className={s.h2}>분야별 점수</h2>
            <div className={s.scrollX}><table className={s.table}><thead><tr><th>분야</th><th>점수</th><th>배점</th><th style={{ width: '40%' }}>달성률</th></tr></thead>
              <tbody>{res.areas.map((a) => <tr key={a.key} data-area={a.key}><td>{a.name}</td><td>{a.score}</td><td>{a.max}</td><td><div className={s.bar}><i style={{ width: `${a.pct}%` }} /></div></td></tr>)}</tbody></table></div>
          </div>
          <div className={s.grid3} style={{ marginTop: 14 }}>
            <div className={s.card}><h2 className={s.h3}>준비 우선순위</h2><ol className={s.ul} data-priorities>{res.priorities.map((g) => <li key={g.q.id}>{wording[g.q.id]?.tip || g.q.tip} <small className={s.dim}>(−{g.lost}점)</small></li>)}</ol>
              {!res.priorities.length && <p>모든 항목을 준비했습니다. 6개월마다 다시 점검하세요.</p>}</div>
            <div className={s.card}><h2 className={s.h3}>미준비 물품 ({res.missingItems.length})</h2>
              <ul className={s.ul} data-missing>{res.missingItems.map((id) => <li key={id}><Link href={`/safe72/items/#${id}`}>{itemById(id)?.name}</Link> <span className={s.tag}>{NEED_LABEL[itemById(id)!.need]}</span></li>)}</ul>
              <Link href="/safe72/builder/" className={s.btn2}>배낭 만들기에서 수량·무게 계산</Link></div>
            <div className={s.card}><h2 className={s.h3}>가족 맞춤 개선 권고</h2><ul className={s.ul}>{res.family.map((f) => <li key={f}>{f}</li>)}</ul></div>
            <div className={s.card}><h2 className={s.h3}>예상 준비 비용</h2>
              {res.cost.known > 0 ? <p className={s.stat} style={{ fontSize: 26 }}>{won(res.cost.known)}</p> : null}
              <p className={s.dim} data-cost>{res.cost.known > 0 ? `등록된 가격 기준. ` : ''}가격 미등록 {res.cost.unknownCount}개 품목은 금액을 추정하지 않았습니다. 배낭 만들기에서 직접 가격을 넣을 수 있습니다.</p></div>
            <div className={s.card}><h2 className={s.h3}>권장 학습 콘텐츠</h2><ul className={s.ul}>{res.courses.map((c) => <li key={c}><Link href={`/safe72/academy/${c}/`}>{courseByKey(c)?.title}</Link></li>)}</ul></div>
          </div>
          <div className={s.row} style={{ marginTop: 18 }}>
            <button type="button" className={s.btn} onClick={pdf} disabled={busy} data-result-pdf>{busy ? 'PDF 만드는 중…' : 'PDF 결과보고서'}</button>
            <button type="button" className={s.btn2} onClick={restart} data-restart>다시 진단하기</button>
            <Link href="/safe72/my/" className={s.btn2}>MY SAFE72에서 기록 보기</Link>
          </div>
        </section>
      )}
    </Safe72Shell>
  );
}
