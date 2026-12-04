'use client';
// 08 생존 아카데미 (명령서 §13): 10 courses, 50 lectures (text; videos 준비 중), quiz, practice checklist, progress.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Safe72Shell from './Safe72Shell';
import { Head, MetaBox, PhotoSlot, Thumb } from './ui';

// SAFE72 campaign thumbnail for each course (headline matches the course topic); our illustration if one is missing
const KNOWN = ['intro', 'kit', 'family', 'war', 'nuclear', 'shelter', 'natural', 'firstaid', 'longterm', 'corporate'];
const courseIllust = (key: string, image: string | null) => image ?? (KNOWN.includes(key) ? `/safe72/media/course-${key}.webp` : null);
import { COURSES, LECTURE_COUNT, courseByKey, progress } from '@/lib/safe72/academy';
import { KEYS, load, save } from '@/lib/safe72/store';
import { cmsList, safeUrl } from '@/lib/safe72/cms';
import s from './safe72.module.css';

type Prog = { done: string[]; quiz: Record<string, number>; checks?: Record<string, string[]> };
const EMPTY: Prog = { done: [], quiz: {}, checks: {} };
function useProg(): [Prog, (p: Prog) => void] {
  const [p, setP] = useState<Prog>(EMPTY);
  useEffect(() => setP({ ...EMPTY, ...load<Prog>(KEYS.academy, EMPTY) }), []);
  return [p, (n) => { setP(n); save(KEYS.academy, n); }];
}
const passed = (p: Prog, key: string) => (p.quiz[key] ?? 0) >= 2;

export function AcademyList() {
  const [p] = useProg();
  return (
    <Safe72Shell page="academy">
      <Head eyebrow="08 · 생존 아카데미" title="SAFE72 생존 아카데미" lead={`10개 과정 · ${LECTURE_COUNT}강. 텍스트 강의와 퀴즈·실습 체크리스트로 배웁니다. 진도는 이 기기에 저장됩니다.`} />
      <p className={s.note}>교육 영상은 아직 제작되지 않았습니다. 모든 강의의 영상 자리는 ‘영상 준비 중’으로 표시되며, 텍스트 강의로 학습할 수 있습니다.</p>
      <div className={s.grid3}>
        {COURSES.map((c, i) => { const pr = progress(c, p.done, passed(p, c.key)); return (
          <Link key={c.key} href={`/safe72/academy/${c.key}/`} className={`${s.card} ${s.cardLink}`} data-course={c.key}>
            <Thumb src={courseIllust(c.key, c.image)} />
            <p className={s.eyebrow}>과정 {String(i + 1).padStart(2, '0')}</p>
            <h2 className={s.h3}>{c.title}</h2>
            <p className={s.dim}>{c.summary}</p>
            <div className={s.bar} aria-label={`진도 ${pr}%`}><i style={{ width: `${pr}%` }} /></div>
            <small className={s.dim}>강의 {c.lectures.length}개 · 진도 {pr}%</small>
          </Link>
        ); })}
      </div>
    </Safe72Shell>
  );
}

export function CourseView({ k }: { k: string }) {
  const c = courseByKey(k)!;
  const [p, setP] = useProg();
  const [ans, setAns] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const score = c.quiz.filter((q, i) => ans[i] === q.answer).length;
  const [videos, setVideos] = useState<(string | null)[]>([]);
  useEffect(() => { void cmsList('course').then((l) => { const v = l.find((x) => x.id === k)?.videos; if (Array.isArray(v)) setVideos(v.map((x) => safeUrl(x))); }); }, [k]);
  const pr = progress(c, p.done, passed(p, c.key));
  const checks = p.checks?.[c.key] ?? [];
  return (
    <Safe72Shell page="academy">
      <p><Link href="/safe72/academy/" className={s.dim}>← 생존 아카데미</Link></p>
      <Head eyebrow="생존 아카데미" title={c.title} lead={c.summary} />
      {courseIllust(c.key, c.image) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={courseIllust(c.key, c.image)!} alt="" aria-hidden="true" width={960} height={540} style={{ width: '100%', maxWidth: 760, height: 'auto', borderRadius: 14, marginBottom: 12 }} data-course-illust />)}
      <div className={s.card} data-progress={pr}><b>학습 진도 {pr}%</b><div className={s.bar} style={{ marginTop: 6 }}><i style={{ width: `${pr}%` }} /></div></div>
      <section className={s.section}><h2 className={s.h2}>학습 목표</h2><ul className={s.ul}>{c.goals.map((g) => <li key={g}>{g}</li>)}</ul></section>
      <section className={s.section}><h2 className={s.h2}>강의</h2>
        {c.lectures.map((l, i) => { const done = p.done.includes(l.id); return (
          <article key={l.id} className={s.card} style={{ marginBottom: 10 }} data-lecture={l.id}>
            <div className={s.grid3}>
              {videos[i] ? <a href={videos[i]!} className={s.btn2} target="_blank" rel="noopener noreferrer" data-video>강의 영상 보기</a> : <PhotoSlot src={null} alt={`${l.title} 영상`} label="영상 준비 중" />}
              <div>
                <h3 className={s.h3}>{i + 1}강. {l.title}</h3>
                <ul className={s.ul}>{l.points.map((x) => <li key={x}>{x}</li>)}</ul>
                <label className={s.chk}><input type="checkbox" checked={done} onChange={(e) => setP({ ...p, done: e.target.checked ? [...p.done, l.id] : p.done.filter((x) => x !== l.id) })} data-done={l.id} />학습 완료</label>
              </div>
            </div>
          </article>
        ); })}
      </section>
      <section className={s.section}><h2 className={s.h2}>핵심 요약</h2><p>{c.summary} {c.goals.join(' · ')}.</p></section>
      <section className={s.section} data-quiz>
        <h2 className={s.h2}>학습 퀴즈</h2>
        {c.quiz.map((q, i) => (
          <fieldset key={q.q} className={s.card} style={{ marginBottom: 10 }}>
            <legend style={{ fontWeight: 600 }}>{i + 1}. {q.q}</legend>
            <div className={s.row} style={{ marginTop: 6 }}>{q.options.map((o, j) => <label key={o} className={s.chk}><input type="radio" name={`q${i}`} checked={ans[i] === j} onChange={() => { setAns({ ...ans, [i]: j }); setChecked(false); }} data-quiz-opt={`${i}-${j}`} />{o}</label>)}</div>
            {checked && <p className={s.dim} style={{ marginTop: 6 }}>{ans[i] === q.answer ? '정답' : `오답 — 정답: ${q.options[q.answer]}`}. {q.why}</p>}
          </fieldset>
        ))}
        <button type="button" className={s.btn} disabled={Object.keys(ans).length < c.quiz.length} onClick={() => { setChecked(true); setP({ ...p, quiz: { ...p.quiz, [c.key]: Math.max(score, p.quiz[c.key] ?? 0) } }); }} data-quiz-check>채점하기</button>
        {checked && <p role="status" data-quiz-score>{c.quiz.length}문제 중 {score}개 정답{score >= 2 ? ' — 통과' : ' — 2개 이상 맞히면 통과입니다'}</p>}
      </section>
      <section className={s.section}><h2 className={s.h2}>실습 체크리스트</h2>
        <div style={{ display: 'grid', gap: 6 }}>{c.checklist.map((x) => <label key={x} className={s.chk}><input type="checkbox" checked={checks.includes(x)} onChange={(e) => setP({ ...p, checks: { ...(p.checks ?? {}), [c.key]: e.target.checked ? [...checks, x] : checks.filter((y) => y !== x) } })} />{x}</label>)}</div>
      </section>
      <MetaBox m={c.meta} />
    </Safe72Shell>
  );
}
