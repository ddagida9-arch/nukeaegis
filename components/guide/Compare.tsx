'use client';
// 비교 화면 (§13-D): left/right split on wide screens, stacked with a switch on phones. Pure education content.
import { useState } from 'react';
import { COMPARISONS } from '@/lib/guide/content';
import { SOURCES } from '@/lib/safety/guidance';
import { LevelTag } from './Diagrams';
import s from './guide.module.css';

export default function Compare({ onClose }: { onClose: () => void }) {
  const [k, setK] = useState(COMPARISONS[0].key);
  const c = COMPARISONS.find((x) => x.key === k) ?? COMPARISONS[0];
  const [side, setSide] = useState<'a' | 'b'>('a');   // phone: which column is shown
  return (
    <section className={s.compare} aria-labelledby="cmp-h" data-compare>
      <div className={s.compareHead}>
        <h2 id="cmp-h">비교 화면</h2>
        <div className={s.chips} role="tablist" aria-label="비교 주제">
          {COMPARISONS.map((x) => <button key={x.key} type="button" role="tab" aria-selected={x.key === k} className={s.chip} onClick={() => setK(x.key)}>{x.title}</button>)}
        </div>
        <button type="button" className={s.btn} onClick={onClose}>지도로 돌아가기</button>
      </div>
      <div className={s.sideSwitch} role="group" aria-label="보이는 쪽 (휴대폰)">
        <button type="button" aria-pressed={side === 'a'} className={s.chip} onClick={() => setSide('a')}>{c.a}</button>
        <button type="button" aria-pressed={side === 'b'} className={s.chip} onClick={() => setSide('b')}>{c.b}</button>
      </div>
      <div className={s.split} data-side={side}>
        {(['a', 'b'] as const).map((sd) => (
          <article key={sd} className={s.splitCol} data-col={sd}>
            <h3>{sd === 'a' ? c.a : c.b}</h3>
            <dl className={s.cmpList}>
              {c.rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd><LevelTag level={r[sd].level} text={r[sd].text} /></dd></div>)}
            </dl>
          </article>
        ))}
      </div>
      <p className={s.fine}>{c.note}{c.refs.length ? ` 출처: ${c.refs.map((r) => SOURCES[r]?.org ?? r).join(' · ')}` : ''}</p>
    </section>
  );
}
