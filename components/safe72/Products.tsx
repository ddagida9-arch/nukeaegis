'use client';
// 04 SAFE72 생존배낭 (명령서 §9): line-up, comparison, detail. Planned products are labelled; no price, spec, stock,
// certification or review is shown unless an operator registered it.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Safe72Shell from './Safe72Shell';
import { CAMPAIGN_NOTE, Head, MEDIA, PhotoSlot, kitIllust, won } from './ui';
import { PRODUCTS, STATUS_LABEL, UNREGISTERED, mergeProducts, type Product } from '@/lib/safe72/products';
import { itemById } from '@/lib/safe72/items';
import { operatorData, safeUrl } from '@/lib/safe72/cms';
import { IS_STATIC } from '@/lib/site/config';
import s from './safe72.module.css';

function useProducts() {
  const [list, setList] = useState<Product[]>(PRODUCTS);
  useEffect(() => { void operatorData('products', 'product').then((o) => setList(mergeProducts(PRODUCTS, o as Partial<Product>[]))); }, []);
  return list;
}
const val = (v: string | number | null | undefined, f?: (x: number) => string) => (v == null || v === '' ? UNREGISTERED : typeof v === 'number' && f ? f(v) : String(v));
const stockText = (p: Product) => (p.status !== 'on-sale' ? '판매 전' : p.stock === 'in' ? '구매 가능' : p.stock === 'out' ? '일시 품절' : UNREGISTERED);

const ROWS: [string, (p: Product) => string][] = [
  ['상태', (p) => STATUS_LABEL[p.status]], ['대상', (p) => p.audience], ['배낭 규격', (p) => val(p.size)], ['용량', (p) => val(p.volumeL, (x) => `${x} L`)],
  ['전체 중량', (p) => val(p.weightKg, (x) => `${x} kg`)], ['가격', (p) => val(p.price, won)], ['구매 가능 여부', stockText],
];

export function ProductList() {
  const list = useProducts();
  const [cmp, setCmp] = useState<string[]>([]);
  const chosen = list.filter((p) => cmp.includes(p.id));
  return (
    <Safe72Shell page="products">
      <Head eyebrow="04 · SAFE72 생존배낭" title="SAFE72 제품 라인업" lead="9개 라인업은 기획안입니다. 실제 판매 중인 제품은 운영자가 공식 판매처와 실제 사양을 등록한 경우에만 ‘판매 중’으로 표시됩니다." />
      <figure className={s.banner} data-banner="lineup">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${MEDIA}/lineup.webp`} alt="산 위에 놓인 SAFE72 생존배낭 — 그래서 준비해야 합니다. 바로 생존배낭, SAFE 72입니다." width={1280} height={549} />
        <figcaption>{CAMPAIGN_NOTE}</figcaption>
      </figure>
      <p className={s.note} data-products-note>현재 등록된 실제 제품 사진·사양·가격·재고 정보가 없어 ‘{UNREGISTERED}’으로 표시합니다. 확인되지 않은 가격·구성품·인증·후기·판매량은 표시하지 않습니다.</p>
      <div className={s.grid}>
        {list.map((p) => (
          <article key={p.id} id={p.id} className={s.card} data-product={p.id}>
            <PhotoSlot src={safeUrl(p.photo)} alt={p.name} illust={kitIllust(p.id)} />
            <div className={s.row} style={{ justifyContent: 'space-between', marginTop: 10 }}><h2 className={s.h3} style={{ margin: 0 }}>{p.name}</h2><span className={`${s.tag} ${p.status === 'on-sale' ? s.tagOk : ''}`}>{STATUS_LABEL[p.status]}</span></div>
            <p className={s.dim}>{p.tagline} · {p.audience}</p>
            <p style={{ fontSize: 14 }}>{p.intent}</p>
            <p className={s.dim}>가격: {val(p.price, won)}</p>
            <div className={s.row}>
              <Link href={`/safe72/products/${p.id}/`} className={`${s.btn2} ${s.btnSm}`}>상세 보기</Link>
              <label className={s.chk}><input type="checkbox" checked={cmp.includes(p.id)} disabled={!cmp.includes(p.id) && cmp.length >= 3} onChange={(e) => setCmp(e.target.checked ? [...cmp, p.id] : cmp.filter((x) => x !== p.id))} data-compare={p.id} />비교</label>
            </div>
          </article>
        ))}
      </div>
      <section className={s.section} aria-labelledby="cmp-t" data-compare-table>
        <h2 id="cmp-t" className={s.h2}>상품 비교 {chosen.length ? `(${chosen.length})` : ''}</h2>
        {chosen.length < 2 ? <p className={s.empty}>비교할 제품을 2~3개 고르세요.</p> : (
          <div className={s.scrollX}><table className={s.table}><thead><tr><th>항목</th>{chosen.map((p) => <th key={p.id}>{p.name}</th>)}</tr></thead>
            <tbody>{ROWS.map(([h, f]) => <tr key={h}><td>{h}</td>{chosen.map((p) => <td key={p.id}>{f(p)}</td>)}</tr>)}
              <tr><td>권장 구성(기획)</td>{chosen.map((p) => <td key={p.id}>{p.recommendedItems.map((i) => itemById(i)?.name).join(', ')}</td>)}</tr></tbody></table></div>
        )}
      </section>
    </Safe72Shell>
  );
}


/** Purchase / corporate inquiry (server edition). Name and contact are encrypted on the server; consent is required. */
function InquiryForm({ product }: { product: string }) {
  const [f, setF] = useState({ topic: 'product', name: '', contact: '', message: '', consent: false });
  const [st, setSt] = useState<string | null>(null);
  if (IS_STATIC) return null;
  return (
    <form className={s.card} style={{ display: 'grid', gap: 10, maxWidth: 560 }} data-inquiry onSubmit={async (e) => {
      e.preventDefault(); setSt('보내는 중…');
      try {
        const r = await fetch('/api/monitor/safe72/inquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, product }) });
        const j = await r.json().catch(() => ({}));
        setSt(r.ok ? '문의를 접수했습니다. 운영자가 남겨 주신 연락처로 답변합니다.' : (typeof j.detail === 'string' ? j.detail : '문의를 보내지 못했습니다. 입력을 확인하세요.'));
        if (r.ok) setF({ ...f, message: '' });
      } catch { setSt('문의를 보내지 못했습니다(서버 연결 없음).'); }
    }}>
      <h2 className={s.h3}>구매·기업 구매 문의</h2>
      <label className={s.label}>문의 종류<select className={s.select} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}><option value="product">제품 구매</option><option value="corporate">기업·기관 공급</option><option value="education">교육·강연</option><option value="consulting">재난안전 컨설팅</option><option value="shelter-design">방호시설 설계·기술</option><option value="other">기타</option></select></label>
      <label className={s.label}>이름<input className={s.input} required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className={s.label}>연락처 (이메일 또는 전화)<input className={s.input} required maxLength={120} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></label>
      <label className={s.label}>문의 내용<textarea className={s.input} required minLength={5} maxLength={2000} rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
      <label className={s.chk}><input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} required />문의 답변을 위해 이름·연락처를 수집·이용하는 데 동의합니다 (답변 후 삭제, 암호화 보관)</label>
      <button type="submit" className={s.btn}>문의 보내기</button>
      {st && <p role="status" className={s.dim}>{st}</p>}
    </form>
  );
}

export function ProductDetail({ id }: { id: string }) {
  const list = useProducts();
  const p = list.find((x) => x.id === id);
  if (!p) return <Safe72Shell page="products"><p className={s.empty}>제품을 찾을 수 없습니다. <Link href="/safe72/products/">라인업으로</Link></p></Safe72Shell>;
  const buy = safeUrl(p.officialUrl);
  return (
    <Safe72Shell page="products">
      <p><Link href="/safe72/products/" className={s.dim}>← SAFE72 생존배낭</Link></p>
      <div className={s.grid3}>
        <PhotoSlot src={safeUrl(p.photo)} alt={p.name} illust={kitIllust(p.id)} />
        <div>
          <span className={`${s.tag} ${p.status === 'on-sale' ? s.tagOk : ''}`} data-status>{STATUS_LABEL[p.status]}</span>
          <h1 className={s.h1} style={{ marginTop: 8 }}>{p.name}</h1>
          <p className={s.sub}>{p.tagline} · {p.audience}</p>
          <p>{p.intent}</p>
          {p.note && <p className={s.warn} data-nuclear-note>{p.note}</p>}
          <table className={s.table} style={{ marginTop: 10 }}><tbody>{ROWS.map(([h, f]) => <tr key={h}><th>{h}</th><td>{f(p)}</td></tr>)}
            <tr><th>인증</th><td>{p.certifications?.length ? p.certifications.join(', ') : UNREGISTERED}</td></tr></tbody></table>
          <div className={s.row} style={{ marginTop: 14 }}>
            {buy && p.status === 'on-sale' ? <a href={buy} className={s.btn} target="_blank" rel="noopener noreferrer">공식 구매처</a> : <button type="button" className={s.btn} disabled title="공식 구매처가 등록되지 않았습니다">공식 구매처 미등록</button>}
            {p.inquiry ? <a href={p.inquiry.includes('@') ? `mailto:${p.inquiry}` : safeUrl(p.inquiry) ?? '#'} className={s.btn2}>구매 문의</a> : <span className={s.dim}>구매 문의처 {UNREGISTERED}</span>}
            <Link href="/safe72/builder/" className={s.btn2}>나만의 배낭으로 직접 구성</Link>
          </div>
        </div>
      </div>
      <section className={s.section}><InquiryForm product={p.id} /></section>
      <section className={s.section}>
        <h2 className={s.h2}>구성품 및 사용방법</h2>
        {p.contents?.length ? (
          <div className={s.scrollX}><table className={s.table}><thead><tr><th>구성품</th><th>사용방법</th></tr></thead><tbody>{p.contents.map((c) => <tr key={c.name}><td>{c.name}</td><td>{c.howTo}</td></tr>)}</tbody></table></div>
        ) : (
          <>
            <p className={s.dim}>실제 구성품 목록이 아직 등록되지 않았습니다. 아래는 이 라인업의 <b>기획 권장 구성</b>(SAFE72 물품 데이터베이스 기준)이며 실제 제품 구성이 아닙니다.</p>
            <div className={s.scrollX}><table className={s.table} data-planned-contents><thead><tr><th>권장 물품</th><th>사용방법</th><th>주의</th></tr></thead>
              <tbody>{p.recommendedItems.map((i) => itemById(i)).filter(Boolean).map((it) => <tr key={it!.id}><td><Link href={`/safe72/items/#${it!.id}`}>{it!.name}</Link></td><td>{it!.howTo}</td><td className={s.dim}>{it!.caution}</td></tr>)}</tbody></table></div>
          </>
        )}
      </section>
    </Safe72Shell>
  );
}
