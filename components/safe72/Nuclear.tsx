'use client';
// 06 핵·방사능 재난 대비 (명령서 §11). Shelter-in-place first; every topic shows sources, dates, scope and limits.
import Link from 'next/link';
import Safe72Shell from './Safe72Shell';
import DocButton from './DocButton';
import { Head, MetaBox } from './ui';
import { NUCLEAR_TOPICS } from '@/lib/safe72/nuclear';
import s from './safe72.module.css';

export default function Nuclear() {
  return (
    <Safe72Shell page="nuclear">
      <Head eyebrow="06 · 핵·방사능 재난 대비" title="핵·방사능 재난 대비" lead="핵심은 세 가지입니다 — 가까운 건물 안으로 들어가고(Get inside), 머물고(Stay inside), 공식 안내를 듣습니다(Stay tuned)." />
      <div className={s.warn} role="note" data-nuclear-principle>
        <b>무조건 밖으로 멀리 이동하지 마세요.</b> 폭발 직후 이동하면 낙진이 내리는 동안 밖이나 차 안에 있게 될 수 있습니다. 튼튼한 건물의 지하나 중앙에서 최소 24시간 머물고, 정부 안내(재난문자·라디오·TV)에 따르세요. 마스크·우의·보호복은 방사선(감마선)과 폭발의 열·충격파를 막지 못합니다.
      </div>
      <nav className={s.card} aria-label="핵·방사능 콘텐츠 목차" style={{ marginBottom: 18 }}>
        <ol className={s.ul} style={{ columns: '2 260px' }}>{NUCLEAR_TOPICS.map((t) => <li key={t.id}><a href={`#${t.id}`}>{t.title}</a></li>)}</ol>
      </nav>
      {NUCLEAR_TOPICS.map((t, i) => (
        <section key={t.id} id={t.id} className={s.card} style={{ marginBottom: 14, scrollMarginTop: 80 }} data-topic={t.id}>
          <p className={s.eyebrow}>{String(i + 1).padStart(2, '0')}</p>
          <h2 className={s.h2}>{t.title}</h2>
          <p className={s.sub}>{t.summary}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {t.image && <img src={t.image} alt={t.imageAlt ?? ''} width={480} height={743} loading="lazy" decoding="async" className={`${s.cover} ${s.cover3d}`} style={{ maxWidth: 200, margin: '8px 0 4px' }} data-topic-image />}
          <ul className={s.ul}>{t.body.map((b) => <li key={b}>{b}</li>)}</ul>
          {t.links?.length ? <div className={s.row}>{t.links.map((l) => l.href.startsWith('http')
            ? <a key={l.href} href={l.href} className={`${s.btn2} ${s.btnSm}`} target="_blank" rel="noopener noreferrer">{l.label}</a>
            : <Link key={l.href} href={l.href} className={`${s.btn2} ${s.btnSm}`}>{l.label}</Link>)}</div> : null}
          <MetaBox m={t.meta} />
        </section>
      ))}
      <div className={s.row}><DocButton id="nuclear-first" /><DocButton id="decon" /></div>
    </Safe72Shell>
  );
}
