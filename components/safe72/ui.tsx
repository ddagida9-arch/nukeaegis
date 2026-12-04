'use client';
// Small shared SAFE72 pieces: source/date box, radar chart, page heading, photo placeholder.
import type { ReactNode } from 'react';
import { SRC, type Meta } from '@/lib/safe72/sources';
import s from './safe72.module.css';

export function MetaBox({ m }: { m: Meta }) {
  return (
    <div className={s.meta} data-meta>
      작성일 {m.written} · 최종 검토일 {m.reviewed}{m.scope ? <> · 적용 범위: {m.scope}</> : null}
      {m.limits ? <div>한계: {m.limits}</div> : null}
      {m.sources.length > 0 && (
        <ul>{m.sources.map((k) => { const x = SRC[k]; return <li key={k}>{x ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.org}, 「{x.title}」</a> : k}</li>; })}</ul>
      )}
    </div>
  );
}

export function Head({ eyebrow, title, lead, children }: { eyebrow?: string; title: string; lead?: string; children?: ReactNode }) {
  return (
    <header style={{ marginBottom: 22 }}>
      {eyebrow && <p className={s.eyebrow}>{eyebrow}</p>}
      <h1 className={s.h1}>{title}</h1>
      {lead && <p className={s.lead}>{lead}</p>}
      {children}
    </header>
  );
}

/** SAFE72 campaign images supplied by the operator (public/safe72/media). */
export const MEDIA = '/safe72/media';
export const CAMPAIGN_NOTE = 'SAFE72 캠페인 이미지';

export const ILLUST_NOTE = '구성 예시 일러스트 · 실제 제품 사진 아님';
const KIT_ILLUST = new Set(['basic', 'standard', 'premium', 'nuclear', 'family', 'kids', 'senior', 'vehicle', 'corporate']);
/** illustration for a SAFE72 line-up id (our own drawing), or null for products without one */
export const kitIllust = (id: string) => (KIT_ILLUST.has(id) ? `/img/illust/kit-${id}.svg` : null);

/** A real photo when the operator registered one; otherwise our labelled illustration; otherwise the placeholder. */
export function PhotoSlot({ src, alt, label = '실제 사진 등록 필요', illust }: { src: string | null | undefined; alt: string; label?: string; illust?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt={alt} loading="lazy" decoding="async" style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 8 }} />;
  if (illust) return (
    <figure className={s.illust} data-illust>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={illust} alt={`${alt} — ${ILLUST_NOTE}`} loading="lazy" decoding="async" width={800} height={600} />
      <figcaption>{ILLUST_NOTE}</figcaption>
    </figure>
  );
  return <div className={s.ph} role="img" aria-label={`${alt} — ${label}`}>{label}</div>;
}

/** decorative topic illustration at the top of a card (16:9) */
export function Thumb({ src }: { src: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className={s.thumb} src={src} alt="" aria-hidden="true" loading="lazy" decoding="async" width={800} height={450} data-thumb /> : null;
}

/** Radar chart (SVG, no library) — values 0..100 per axis. */
export function Radar({ axes, size = 300 }: { axes: { label: string; pct: number }[]; size?: number }) {
  const c = size / 2, r = size / 2 - 58, n = axes.length;
  const pt = (i: number, v: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v]; };
  const poly = axes.map((a, i) => pt(i, Math.max(0, Math.min(100, a.pct)) / 100).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size }} role="img" aria-label={`분야별 준비도: ${axes.map((a) => `${a.label} ${a.pct}%`).join(', ')}`} data-radar>
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={axes.map((_, i) => pt(i, k).join(',')).join(' ')} fill="none" stroke="var(--s-line)" />)}
      {axes.map((_, i) => { const [x, y] = pt(i, 1); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--s-line)" />; })}
      <polygon points={poly} fill="color-mix(in srgb, var(--s-orange) 35%, transparent)" stroke="var(--s-orange)" strokeWidth="2" />
      {axes.map((a, i) => { const [x, y] = pt(i, 1.22); return (
        <text key={a.label} x={x} y={y} fontSize="10.5" textAnchor={Math.abs(x - c) < 8 ? 'middle' : x > c ? 'start' : 'end'} dominantBaseline="middle" fill="var(--s-sub)">
          {a.label.length > 8 ? a.label.slice(0, 8) + '…' : a.label} {a.pct}%
        </text>
      ); })}
    </svg>
  );
}

export const won = (v: number) => `${v.toLocaleString('ko-KR')}원`;
export const kg = (v: number) => `${v.toLocaleString('ko-KR', { maximumFractionDigits: 1 })} kg`;
