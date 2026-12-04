'use client';
// 07 생존 매거진 (명령서 §12). Shipped articles + (server edition) CMS articles published by an admin.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Safe72Shell from './Safe72Shell';
import { Head, MetaBox, PhotoSlot, Thumb } from './ui';

const MAG_ILLUST = new Set(['ai-in-preparedness']);
const MAG_PHOTO = new Set(['why-72-hours', 'shelter-is-not-bunker', 'get-inside-stay-inside', 'family-contact-plan', 'backpack-weight', 'official-channels', 'blackout-checklist']);
/** SAFE72 campaign thumbnail whose headline matches the article; otherwise our illustration */
const magIllust = (slug: string) => (MAG_PHOTO.has(slug) ? `/safe72/media/mag-${slug}.webp` : MAG_ILLUST.has(slug) ? `/img/illust/mag-${slug}.svg` : null);
import { ARTICLES, MAG_CATS, catLabel, type Article } from '@/lib/safe72/magazine';
import { meta } from '@/lib/safe72/sources';
import { cmsList, safeUrl } from '@/lib/safe72/cms';
import s from './safe72.module.css';

/** CMS article → Article (strings only, length-capped; unknown category falls back to 'column'). */
function fromCms(d: Record<string, unknown>): Article | null {
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const slug = str(d.slug, 80).replace(/[^a-z0-9-]/g, '');
  const title = str(d.title, 200);
  if (!slug || !title) return null;
  const body = Array.isArray(d.body) ? d.body.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 4000)) : str(d.body, 20000).split(/\n{2,}/);
  const cat = MAG_CATS.some((c) => c.key === d.cat) ? (d.cat as Article['cat']) : 'column';
  const sources = Array.isArray(d.sources) ? d.sources.filter((x): x is string => typeof x === 'string') : [];
  return { slug, cat, title, lead: str(d.lead, 400), body, author: str(d.author, 80) || 'SAFE72', published: str(d.published, 30), image: safeUrl(d.image), tags: [], meta: { ...meta(sources, str(d.scope, 200), str(d.limits, 400)), written: str(d.published, 30), reviewed: str(d.reviewed, 30) || str(d.published, 30) } };
}

function useArticles() {
  const [list, setList] = useState<Article[]>(ARTICLES);
  useEffect(() => { void cmsList('article').then((c) => { const extra = c.map(fromCms).filter((x): x is Article => !!x); if (extra.length) setList([...extra, ...ARTICLES.filter((a) => !extra.some((e) => e.slug === a.slug))]); }); }, []);
  return list;
}

function Card({ a }: { a: Article }) {
  return (<>
    {a.image ? <Thumb src={a.image} /> : <Thumb src={magIllust(a.slug)} />}
    <span className={s.tag}>{catLabel(a.cat)}</span>
    <h2 className={s.h3} style={{ marginTop: 8 }}>{a.title}</h2>
    <p className={s.dim}>{a.lead}</p>
    <small className={s.dim}>{a.author} · {a.published}</small>
  </>);
}

export function MagazineList() {
  const list = useArticles();
  const [cat, setCat] = useState('');
  const [cmsSlug, setCmsSlug] = useState<string | null>(null);
  useEffect(() => { setCmsSlug(new URLSearchParams(location.search).get('a')); }, []);
  const shown = useMemo(() => list.filter((a) => !cat || a.cat === cat), [list, cat]);
  const one = cmsSlug ? list.find((a) => a.slug === cmsSlug) : null;
  if (one) return <ArticleView a={one} />;
  return (
    <Safe72Shell page="magazine">
      <Head eyebrow="07 · 생존 매거진" title="생존 매거진" lead="SAFE72 편집팀이 행정안전부·FEMA·Ready.gov·CDC·IAEA 등 공식 자료를 바탕으로 직접 쓴 글입니다." />
      <div className={s.row} role="tablist" aria-label="매거진 분류" style={{ marginBottom: 14 }}>
        <button type="button" role="tab" aria-selected={!cat} className={`${!cat ? s.btn : s.btn2} ${s.btnSm}`} onClick={() => setCat('')}>전체</button>
        {MAG_CATS.map((c) => <button key={c.key} type="button" role="tab" aria-selected={cat === c.key} className={`${cat === c.key ? s.btn : s.btn2} ${s.btnSm}`} onClick={() => setCat(c.key)} data-mag-cat={c.key}>{c.name} ({list.filter((a) => a.cat === c.key).length})</button>)}
      </div>
      <div className={s.grid3}>
        {shown.map((a) => (
          ARTICLES.some((x) => x.slug === a.slug) ? (
            <Link key={a.slug} href={`/safe72/magazine/${a.slug}/`} className={`${s.card} ${s.cardLink}`} data-article={a.slug}><Card a={a} /></Link>
          ) : (
            // CMS article: full navigation so the ?a= view reads the address on load
            <a key={a.slug} href={`/safe72/magazine/?a=${encodeURIComponent(a.slug)}`} className={`${s.card} ${s.cardLink}`} data-article={a.slug}><Card a={a} /></a>
          )
        ))}
      </div>
      {!shown.length && <p className={s.empty} data-mag-empty>이 분류에는 아직 등록된 기사가 없습니다.</p>}
    </Safe72Shell>
  );
}

export function ArticleView({ a }: { a: Article }) {
  return (
    <Safe72Shell page="magazine">
      <article style={{ maxWidth: 760 }} data-article-view={a.slug}>
        <p><Link href="/safe72/magazine/" className={s.dim}>← 생존 매거진</Link></p>
        <span className={s.tag}>{catLabel(a.cat)}</span>
        <h1 className={s.h1} style={{ marginTop: 10 }}>{a.title}</h1>
        <p className={s.lead}>{a.lead}</p>
        <p className={s.dim}>{a.author} · {a.published}</p>
        {a.image ? <PhotoSlot src={a.image} alt={a.title} /> : magIllust(a.slug) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={magIllust(a.slug)!} alt="" aria-hidden="true" width={800} height={450} style={{ width: '100%', height: 'auto', borderRadius: 14, margin: '8px 0 4px' }} data-article-illust />)}
        {a.body.map((p) => <p key={p} style={{ fontSize: 16.5, lineHeight: 1.8, wordBreak: 'keep-all' }}>{p}</p>)}
        <MetaBox m={a.meta} />
      </article>
    </Safe72Shell>
  );
}

export function ArticleBySlug({ slug }: { slug: string }) {
  const a = ARTICLES.find((x) => x.slug === slug)!;
  return <ArticleView a={a} />;
}
