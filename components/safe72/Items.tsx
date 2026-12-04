'use client';
// 05 생존 물품 데이터베이스 (명령서 §10): search, filter, sort, compare, favourites, add to my kit.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import Safe72Shell from './Safe72Shell';
import { Head, MetaBox, PhotoSlot, won } from './ui';
import { CATEGORIES, ITEMS, ITEM_CAPACITY, NEED_LABEL, WHERE_LABEL, catName, type Item, type Need } from '@/lib/safe72/items';
import { DISASTERS } from '@/lib/safe72/disasters';
import { KEYS, load, save } from '@/lib/safe72/store';
import { cmsList, operatorData, safeUrl } from '@/lib/safe72/cms';
import WaterTiers from './WaterTiers';
import s from './safe72.module.css';

const NEED_RANK: Record<Need, number> = { must: 0, recommended: 1, optional: 2 };
const qtyText = (it: Item) => `${it.qty.n} ${it.qty.unit} / ${({ person: '1인', personDay: '1인 1일', household: '가구', adult: '성인 1인', child: '어린이 1인', senior: '고령자 1인', infant: '영유아 1인', pet: '반려동물 1마리' } as const)[it.qty.per]}`;

export default function Items() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [dis, setDis] = useState('');
  const [need, setNeed] = useState('');
  const [sort, setSort] = useState<'need' | 'name' | 'weight'>('need');
  const [fav, setFav] = useState<string[]>([]);
  const [onlyFav, setOnlyFav] = useState(false);
  const [cmp, setCmp] = useState<string[]>([]);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<Record<string, Record<string, unknown>>>({});
  useEffect(() => {
    setFav(load(KEYS.fav, []));
    void operatorData('prices', 'price').then((p) => setPrices(p ?? {}));
    void cmsList('item').then((l) => setOver(Object.fromEntries(l.filter((x) => typeof x.id === 'string').map((x) => [x.id as string, x]))));
    const h = decodeURIComponent(location.hash.slice(1));
    if (h && ITEMS.some((i) => i.id === h)) { setOpen(h); setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: 'center' }), 50); }
  }, []);
  const list = useMemo(() => {
    const t = q.trim();
    const r = ITEMS.filter((it) => (!t || [it.name, it.func, catName(it.category)].some((x) => x.includes(t))) && (!cat || it.category === cat)
      && (!dis || it.disasters.includes(dis as Item['disasters'][number])) && (!need || it.need === need) && (!onlyFav || fav.includes(it.id)));
    return r.sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'ko') : sort === 'weight' ? (a.weightG ?? 1e9) - (b.weightG ?? 1e9) : NEED_RANK[a.need] - NEED_RANK[b.need] || a.name.localeCompare(b.name, 'ko'));
  }, [q, cat, dis, need, sort, onlyFav, fav]);
  const toggleFav = (id: string) => { const n = fav.includes(id) ? fav.filter((x) => x !== id) : [...fav, id]; setFav(n); save(KEYS.fav, n); };
  const addToKit = (it: Item) => {
    const k = load<{ input?: unknown; extra?: Record<string, number>; removed?: string[] }>(KEYS.kit, {});
    save(KEYS.kit, { ...k, extra: { ...(k.extra ?? {}), [it.id]: Math.max(1, Math.ceil(it.qty.n)) }, removed: (k.removed ?? []).filter((x) => x !== it.id) });
    setMsg(`‘${it.name}’을(를) 나만의 생존배낭에 추가했습니다.`);
  };
  const chosen = ITEMS.filter((i) => cmp.includes(i.id));

  return (
    <Safe72Shell page="items">
      <Head eyebrow="05 · 생존 물품 데이터베이스" title="생존 물품 데이터베이스" lead={`검증된 공식 목록에 근거한 ${ITEMS.length}개 품목 (최대 ${ITEM_CAPACITY}개까지 확장). 중량은 일반 제품 기준 근사치이며, 가격은 운영자가 등록한 경우에만 표시합니다.`} />
      {msg && <p className={s.warn} role="status">{msg} <Link href="/safe72/builder/">배낭 보기</Link></p>}
      {(cat === 'water' || cat === 'food') && <div style={{ marginBottom: 14 }}><WaterTiers compact food={cat === 'food'} /></div>}
      <div className={s.card} data-filters>
        <div className={s.form}>
          <label className={s.label}>검색<input className={s.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="물품명·기능" data-q /></label>
          <label className={s.label}>카테고리<select className={s.select} value={cat} onChange={(e) => setCat(e.target.value)} data-cat><option value="">전체 (18)</option>{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select></label>
          <label className={s.label}>재난 유형<select className={s.select} value={dis} onChange={(e) => setDis(e.target.value)} data-dis><option value="">전체</option>{DISASTERS.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}</select></label>
          <label className={s.label}>필수도<select className={s.select} value={need} onChange={(e) => setNeed(e.target.value)} data-need><option value="">전체</option><option value="must">필수</option><option value="recommended">권장</option><option value="optional">선택</option></select></label>
          <label className={s.label}>정렬<select className={s.select} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} data-sort><option value="need">필수도순</option><option value="name">이름순</option><option value="weight">가벼운순</option></select></label>
        </div>
        <div className={s.row} style={{ marginTop: 10 }}>
          <label className={s.chk}><input type="checkbox" checked={onlyFav} onChange={(e) => setOnlyFav(e.target.checked)} data-only-fav />즐겨찾기만 ({fav.length})</label>
          <span className={s.dim} role="status" data-count>{list.length}개 품목</span>
        </div>
      </div>
      {chosen.length >= 2 && (
        <section className={s.card} style={{ marginTop: 14 }} data-item-compare>
          <div className={s.row} style={{ justifyContent: 'space-between' }}><h2 className={s.h3}>물품 비교</h2><button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => setCmp([])}>비교 지우기</button></div>
          <div className={s.scrollX}><table className={s.table}><thead><tr><th>항목</th>{chosen.map((i) => <th key={i.id}>{i.name}</th>)}</tr></thead><tbody>
            {([['카테고리', (i: Item) => catName(i.category)], ['필수도', (i: Item) => NEED_LABEL[i.need]], ['권장 수량', qtyText], ['중량(근사)', (i: Item) => (i.weightG != null ? `${i.weightG} g` : '제품마다 다름')],
              ['가격', (i: Item) => (prices[i.id] != null ? won(prices[i.id]) : '미등록')], ['보관', (i: Item) => i.storage], ['유효기간', (i: Item) => i.shelfLife], ['위치', (i: Item) => WHERE_LABEL[i.where]]] as const)
              .map(([h, f]) => <tr key={h}><td>{h}</td>{chosen.map((i) => <td key={i.id}>{f(i)}</td>)}</tr>)}
          </tbody></table></div>
        </section>
      )}
      <div className={s.grid3} style={{ marginTop: 14 }}>
        {list.map((it) => (
          <article key={it.id} id={it.id} className={s.card} data-item={it.id} style={open === it.id ? { borderColor: 'var(--s-gold)' } : undefined}>
            <div className={s.row} style={{ justifyContent: 'space-between' }}>
              <span className={s.row} style={{ gap: 6 }}><span className={`${s.tag} ${it.need === 'must' ? s.tagMust : ''}`}>{NEED_LABEL[it.need]}</span><span className={s.tag}>{catName(it.category)}</span></span>
              <button type="button" className={`${s.btn2} ${s.btnSm}`} aria-pressed={fav.includes(it.id)} aria-label={`${it.name} 즐겨찾기`} onClick={() => toggleFav(it.id)} data-fav={it.id}><Star size={15} fill={fav.includes(it.id) ? 'currentColor' : 'none'} /></button>
            </div>
            <h2 className={s.h3} style={{ marginTop: 8 }}>{it.name}</h2>
            <p style={{ fontSize: 14, margin: '4px 0' }}>{it.func}</p>
            <p className={s.dim}>권장 {qtyText(it)} · {WHERE_LABEL[it.where]} · {it.weightG != null ? `약 ${it.weightG} g` : '중량 제품마다 다름'} · 가격 {prices[it.id] != null ? won(prices[it.id]) : '미등록'}</p>
            <details open={open === it.id}>
              <summary style={{ cursor: 'pointer', fontSize: 14 }}>사용방법·보관·주의</summary>
              <div style={{ fontSize: 14 }}>
                <PhotoSlot src={safeUrl(over[it.id]?.photo ?? it.photo)} alt={it.name} label="제품 사진 등록 필요" />
                <p><b>사용방법</b> {typeof over[it.id]?.howTo === 'string' ? String(over[it.id].howTo) : it.howTo}</p><p><b>보관</b> {it.storage} · <b>유효기간</b> {it.shelfLife}</p>
                {it.caution && <p className={s.warn} style={{ margin: '6px 0' }}>{it.caution}</p>}
                <p className={s.dim}>관련 재난: {it.disasters.map((d) => DISASTERS.find((x) => x.key === d)?.name).join(', ')} · 구매처 {safeUrl(over[it.id]?.buyUrl ?? it.buyUrl) ? <a href={safeUrl(over[it.id]?.buyUrl ?? it.buyUrl)!} target="_blank" rel="noopener noreferrer">링크</a> : '미등록'}</p>
                <MetaBox m={it.meta} />
              </div>
            </details>
            <div className={s.row} style={{ marginTop: 8 }}>
              <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => addToKit(it)} data-add-kit={it.id}>맞춤 배낭에 추가</button>
              <label className={s.chk}><input type="checkbox" checked={cmp.includes(it.id)} disabled={!cmp.includes(it.id) && cmp.length >= 4} onChange={(e) => setCmp(e.target.checked ? [...cmp, it.id] : cmp.filter((x) => x !== it.id))} data-cmp={it.id} />비교</label>
            </div>
          </article>
        ))}
      </div>
      {!list.length && <p className={s.empty}>조건에 맞는 물품이 없습니다. 필터를 줄여 보세요.</p>}
    </Safe72Shell>
  );
}
