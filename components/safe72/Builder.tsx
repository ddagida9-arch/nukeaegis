'use client';
// 03 나만의 생존배낭 만들기 (명령서 §8). Recomputed on every change: quantity, weight, cost, per-person bags.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import Safe72Shell from './Safe72Shell';
import { CAMPAIGN_NOTE, Head, MEDIA, kg, won } from './ui';
import { CARRY_NOTE, DEFAULT_INPUT, buildPlan, type BuilderInput, type Line } from '@/lib/safe72/builder';
import { DISASTERS } from '@/lib/safe72/disasters';
import { ITEMS, NEED_LABEL, WHERE_LABEL, catName, itemById } from '@/lib/safe72/items';
import { H72_NOTE } from '@/lib/safe72/sources';
import { KEYS, load, save } from '@/lib/safe72/store';
import { cmsList, operatorData } from '@/lib/safe72/cms';
import WaterTiers from './WaterTiers';
import s from './safe72.module.css';

type KitState = { input: BuilderInput; extra: Record<string, number>; removed: string[] };
const PLACE: Record<Line['place'], string> = { bag: '배낭', home: '가정 비축', car: '차량' };

export default function Builder() {
  const [st, setSt] = useState<KitState>({ input: DEFAULT_INPUT, extra: {}, removed: [] });
  const [userPrices, setUserPrices] = useState<Record<string, number>>({});
  const [opPrices, setOpPrices] = useState<Record<string, number>>({});
  const [add, setAdd] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const k = load<Partial<KitState> | null>(KEYS.kit, null);
    if (k) setSt({ input: k.input ? { ...DEFAULT_INPUT, ...k.input, carryKg: { ...DEFAULT_INPUT.carryKg, ...(k.input.carryKg ?? {}) } } : DEFAULT_INPUT, extra: k.extra ?? {}, removed: k.removed ?? [] });
    setUserPrices(load(KEYS.prices, {}));
    void operatorData('prices', 'price').then((p) => setOpPrices(p ?? {}));
    if (!k?.input) void cmsList('rule').then((l) => { const r = l.find((x) => x.id === 'carry-defaults'); if (!r) return; const n = (v: unknown, d: number) => (typeof v === 'number' && v >= 0.5 && v <= 30 ? v : d);
      setSt((o) => ({ ...o, input: { ...o.input, carryKg: { adult: n(r.adult, o.input.carryKg.adult), child: n(r.child, o.input.carryKg.child), senior: n(r.senior, o.input.carryKg.senior) } } })); });
    setLoaded(true);
  }, []);
  useEffect(() => { if (loaded && !save(KEYS.kit, st)) setMsg('이 브라우저는 저장이 막혀 있습니다. 페이지를 닫기 전에 PDF로 저장하세요.'); }, [st, loaded]);
  useEffect(() => { if (loaded) save(KEYS.prices, userPrices); }, [userPrices, loaded]);
  const prices = useMemo(() => ({ ...opPrices, ...userPrices }), [opPrices, userPrices]);
  const plan = useMemo(() => buildPlan(st.input, prices, st.extra, st.removed), [st, prices]);
  const i = st.input;
  const set = (p: Partial<BuilderInput>) => setSt({ ...st, input: { ...i, ...p } });
  const num = (v: string, max = 20) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const setQty = (id: string, q: number) => setSt({ ...st, extra: { ...st.extra, [id]: Math.max(1, Math.min(999, q)) }, removed: st.removed.filter((x) => x !== id) });
  const removeLine = (id: string) => { const e = { ...st.extra }; delete e[id]; setSt({ ...st, extra: e, removed: [...new Set([...st.removed, id])] }); };
  const toggleOwned = (id: string) => set({ owned: i.owned.includes(id) ? i.owned.filter((x) => x !== id) : [...i.owned, id] });
  const addable = ITEMS.filter((it) => !plan.lines.some((l) => l.item.id === it.id) && (add.length < 1 || it.name.includes(add) || catName(it.category).includes(add))).slice(0, 8);

  const toMy = () => {
    const owned = load<{ id: string; qty: number; expires?: string }[]>(KEYS.owned, []);
    const next = [...owned];
    for (const l of plan.lines.filter((x) => x.owned)) if (!next.some((o) => o.id === l.item.id)) next.push({ id: l.item.id, qty: l.qty });
    save(KEYS.owned, next);
    setMsg(`보유 물품 ${plan.lines.filter((x) => x.owned).length}개를 MY SAFE72에 등록했습니다. 유효기간은 MY SAFE72에서 입력하세요.`);
  };
  const pdf = async () => {
    try {
      const { toPdf, download } = await import('@/lib/safe72/pdf');
      const rows = (place: Line['place']) => plan.lines.filter((l) => l.place === place).map((l) => [l.item.name, `${l.qty} ${l.unit}`, l.weightG != null ? kg(l.weightG / 1000) : '미상', l.owned ? '보유' : NEED_LABEL[l.item.need]]);
      const blocks: import('@/lib/safe72/pdf').Block[] = [
        { kind: 'h1', text: '나만의 생존배낭 구성표' },
        { kind: 'small', text: `작성 ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })} · 성인 ${i.adults} · 어린이 ${i.children} · 고령자 ${i.seniors} · 영유아 ${i.infants} · 반려동물 ${i.pets} · ${i.days}일` },
        { kind: 'p', text: `배낭 합계 약 ${kg(plan.bagKg)} · 가정 비축 약 ${kg(plan.homeKg)}${plan.carKg ? ` · 차량 약 ${kg(plan.carKg)}` : ''} · 비용: ${plan.cost.known ? `등록 가격 기준 ${won(plan.cost.known)}, ` : ''}가격 미등록 ${plan.cost.unknownCount}개` },
        ...plan.warnings.map((w) => ({ kind: 'p' as const, text: `⚠ ${w}`, color: '#EF842C' })),
        { kind: 'h2', text: '개인별 생존배낭' },
        ...plan.bags.flatMap((b) => [{ kind: 'p' as const, text: `${b.who} — 약 ${kg(b.kg)} / 한도 ${kg(b.limitKg)}${b.over ? ' (초과)' : ''}` },
          ...b.lines.map((l) => ({ kind: 'check' as const, text: `${itemById(l.id)?.name} × ${l.qty}` }))]),
        { kind: 'h2', text: '배낭 물품 전체' }, { kind: 'table', head: ['물품', '수량', '중량', '구분'], rows: rows('bag') },
        { kind: 'h2', text: '가정 비축' }, { kind: 'table', head: ['물품', '수량', '중량', '구분'], rows: rows('home') },
        ...(plan.carKg ? [{ kind: 'h2' as const, text: '차량 비치' }, { kind: 'table' as const, head: ['물품', '수량', '중량', '구분'], rows: rows('car') }] : []),
        { kind: 'small', text: '중량은 일반 제품 기준 근사치입니다. ' + CARRY_NOTE }, { kind: 'small', text: H72_NOTE },
      ];
      download(await toPdf(blocks, '생존배낭 구성표'), `SAFE72_배낭구성표_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch { setMsg('PDF를 만들지 못했습니다. 인쇄 버튼으로 PDF 저장을 쓰세요.'); }
  };

  return (
    <Safe72Shell page="builder">
      <Head eyebrow="03 · 나만의 생존배낭 만들기" title="우리 가족 맞춤 생존배낭" lead="조건을 넣으면 추천 물품·수량·무게·비용·사람별 배낭 구성이 바로 계산됩니다. 입력 내용은 이 기기에만 저장됩니다." />
      <figure className={s.banner} data-banner="kit-items">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${MEDIA}/kit-items.webp`} alt="구급함·무전기·손전등이 담긴 생존배낭 — 생존배낭에는 첫 72시간을 버티기 위해 꼭 필요한 물품들이 담겨 있습니다." width={1280} height={549} />
        <figcaption>{CAMPAIGN_NOTE}</figcaption>
      </figure>
      {msg && <p className={s.warn} role="status">{msg}</p>}
      <section className={s.card} aria-labelledby="in-t" data-builder-input>
        <h2 id="in-t" className={s.h2}>조건 입력</h2>
        <div className={s.form}>
          {([['adults', '성인 인원'], ['children', '어린이 인원'], ['seniors', '고령자 인원'], ['infants', '영유아'], ['pets', '반려동물 수']] as const).map(([k, l]) => (
            <label key={k} className={s.label}>{l}<input className={s.input} type="number" min={0} max={20} value={i[k]} onChange={(e) => set({ [k]: num(e.target.value) })} data-in={k} /></label>
          ))}
          <label className={s.label}>대피 예정 기간 (일)<input className={s.input} type="number" min={1} max={30} value={i.days} onChange={(e) => set({ days: Math.max(1, num(e.target.value, 30)) })} data-in="days" /></label>
          <label className={s.label}>거주환경<select className={s.select} value={i.housing} onChange={(e) => set({ housing: e.target.value as BuilderInput['housing'] })}><option value="apartment">아파트·공동주택</option><option value="house">단독주택</option><option value="basement">반지하·지하</option><option value="rural">농어촌</option></select></label>
          <label className={s.label}>계절<select className={s.select} value={i.season} onChange={(e) => set({ season: e.target.value as BuilderInput['season'] })} data-in="season"><option value="spring">봄</option><option value="summer">여름</option><option value="autumn">가을</option><option value="winter">겨울</option></select></label>
          <label className={s.label}>이동수단<select className={s.select} value={i.transport} onChange={(e) => set({ transport: e.target.value as BuilderInput['transport'] })} data-in="transport"><option value="walk">도보</option><option value="public">대중교통</option><option value="car">자가용</option></select></label>
          <label className={s.label}>성인 휴대 가능 (kg)<input className={s.input} type="number" min={1} max={30} step={0.5} value={i.carryKg.adult} onChange={(e) => set({ carryKg: { ...i.carryKg, adult: Math.max(1, Math.min(30, Number(e.target.value) || 1)) } })} data-in="carry-adult" /></label>
          <label className={s.label}>어린이 휴대 가능 (kg)<input className={s.input} type="number" min={0.5} max={10} step={0.5} value={i.carryKg.child} onChange={(e) => set({ carryKg: { ...i.carryKg, child: Math.max(0.5, Math.min(10, Number(e.target.value) || 0.5)) } })} /></label>
          <label className={s.label}>고령자 휴대 가능 (kg)<input className={s.input} type="number" min={0.5} max={20} step={0.5} value={i.carryKg.senior} onChange={(e) => set({ carryKg: { ...i.carryKg, senior: Math.max(0.5, Math.min(20, Number(e.target.value) || 0.5)) } })} /></label>
          <label className={s.label}>예상 준비 예산 (원, 선택)<input className={s.input} type="number" min={0} step={1000} value={i.budget ?? ''} onChange={(e) => set({ budget: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })} data-in="budget" /></label>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: '14px 0 0' }}><legend className={s.dim}>주요 재난 유형 (여러 개 선택)</legend>
          <div className={s.row}>{DISASTERS.map((d) => <label key={d.key} className={s.chk}><input type="checkbox" checked={i.disasters.includes(d.key)} onChange={(e) => set({ disasters: e.target.checked ? [...i.disasters, d.key] : i.disasters.filter((x) => x !== d.key) })} data-dis={d.key} />{d.name}</label>)}</div>
        </fieldset>
        <div className={s.row} style={{ marginTop: 10 }}>
          <label className={s.chk}><input type="checkbox" checked={i.meds} onChange={(e) => set({ meds: e.target.checked })} />매일 먹는 약이 있는 가족</label>
          <label className={s.chk}><input type="checkbox" checked={i.mobility} onChange={(e) => set({ mobility: e.target.checked })} />이동이 불편한 가족</label>
          <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => setSt({ input: DEFAULT_INPUT, extra: {}, removed: [] })} data-reset>처음 상태로</button>
        </div>
        <p className={s.dim} style={{ marginTop: 10 }}>{CARRY_NOTE}</p>
      </section>

      <section className={s.grid} style={{ marginTop: 14 }} aria-label="합계" data-totals>
        <div className={s.card}><p className={s.eyebrow}>배낭 합계</p><p className={s.stat} data-total-bag>{kg(plan.bagKg)}</p><p className={s.dim}>{plan.people}명 · 사람별 배분은 아래</p></div>
        <div className={s.card}><p className={s.eyebrow}>가정 비축</p><p className={s.stat} data-total-home>{kg(plan.homeKg)}</p><p className={s.dim}>{i.days}일분 식수 포함 (1인 1일 4 L)</p></div>
        <div className={s.card}><p className={s.eyebrow}>예상 비용</p><p className={s.stat} data-total-cost>{plan.cost.known ? won(plan.cost.known) : '—'}</p>
          <p className={s.dim}>가격 미등록 {plan.cost.unknownCount}개 (추정하지 않음){plan.cost.overBudget === true ? ' · 예산 초과' : plan.cost.overBudget === false ? ' · 예산 이내' : ''}</p></div>
        <div className={s.card}><p className={s.eyebrow}>부족한 필수 물품</p><p className={s.stat} data-total-short>{plan.shortage.length}</p><p className={s.dim}>보유 체크한 물품은 제외</p></div>
      </section>
      {plan.warnings.map((w) => <p key={w} className={s.warn} role="note" data-warning>{w}</p>)}
      <details className={s.card} style={{ marginTop: 14 }} data-water-basis>
        <summary><b>식수 계산 기준</b> — 배낭 1인 1일분 3 L · 가정 비축 1인 1일 4 L</summary>
        <div style={{ marginTop: 12 }}><WaterTiers compact /></div>
      </details>

      <section className={s.section} aria-labelledby="bags-t">
        <h2 id="bags-t" className={s.h2}>개인별 생존배낭 구성표</h2>
        <div className={s.grid3}>
          {plan.bags.map((b) => (
            <div key={b.who} className={s.card} data-bag={b.kind} data-over={b.over ? '1' : '0'}>
              <div className={s.row} style={{ justifyContent: 'space-between' }}><b>{b.who}</b><span className={`${s.tag} ${b.over ? s.tagMust : s.tagOk}`}>{kg(b.kg)} / {kg(b.limitKg)}</span></div>
              <div className={s.bar} style={{ margin: '8px 0' }}><i style={{ width: `${Math.min(100, (b.kg / b.limitKg) * 100)}%`, background: b.over ? 'var(--s-bad)' : undefined }} /></div>
              <ul className={s.ul} style={{ fontSize: 14 }}>{b.lines.map((l) => <li key={l.id}>{itemById(l.id)?.name} × {l.qty}</li>)}</ul>
              {!b.lines.length && <p className={s.dim}>배정된 물품이 없습니다.</p>}
            </div>
          ))}
          {!plan.bags.length && <p className={s.empty}>성인·어린이·고령자 인원을 넣으세요. 영유아·반려동물 물품은 보호자 배낭에 들어갑니다.</p>}
        </div>
      </section>

      <section className={s.section} aria-labelledby="list-t">
        <h2 id="list-t" className={s.h2}>가족 전체 비상 준비 계획표 ({plan.lines.length}개 품목)</h2>
        <p className={s.dim}>수량을 바꾸거나 빼면 무게·비용이 바로 다시 계산됩니다. 이미 가진 물품은 ‘보유’에 체크하세요. 가격은 직접 넣을 수 있습니다(이 기기에만 저장).</p>
        <div className={s.scrollX}>
          <table className={s.table} data-plan-table>
            <thead><tr><th>물품</th><th>구분</th><th>위치</th><th>수량</th><th>중량</th><th>가격(개당)</th><th>유효기간·교체</th><th>보유</th><th>빼기</th></tr></thead>
            <tbody>
              {plan.lines.map((l) => (
                <tr key={l.item.id} data-line={l.item.id}>
                  <td><Link href={`/safe72/items/#${l.item.id}`}>{l.item.name}</Link></td>
                  <td><span className={`${s.tag} ${l.item.need === 'must' ? s.tagMust : ''}`}>{NEED_LABEL[l.item.need]}</span></td>
                  <td>{PLACE[l.place]}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button type="button" className={`${s.btn2} ${s.btnSm}`} aria-label={`${l.item.name} 수량 줄이기`} onClick={() => setQty(l.item.id, l.qty - 1)} data-dec={l.item.id}><Minus size={14} /></button>
                    {' '}<span data-qty={l.item.id}>{l.qty}</span> {l.unit}{' '}
                    <button type="button" className={`${s.btn2} ${s.btnSm}`} aria-label={`${l.item.name} 수량 늘리기`} onClick={() => setQty(l.item.id, l.qty + 1)} data-inc={l.item.id}><Plus size={14} /></button>
                  </td>
                  <td>{l.weightG != null ? kg(l.weightG / 1000) : '미상'}</td>
                  <td><input className={s.input} style={{ width: 110, minHeight: 34 }} type="number" min={0} step={100} aria-label={`${l.item.name} 가격`} value={userPrices[l.item.id] ?? ''} placeholder={opPrices[l.item.id] != null ? String(opPrices[l.item.id]) : '미등록'}
                    onChange={(e) => { const v = e.target.value; const n = { ...userPrices }; if (v === '') delete n[l.item.id]; else n[l.item.id] = Math.max(0, Number(v) || 0); setUserPrices(n); }} data-price={l.item.id} /></td>
                  <td className={s.dim}>{l.item.shelfLife}</td>
                  <td><input type="checkbox" checked={l.owned} onChange={() => toggleOwned(l.item.id)} aria-label={`${l.item.name} 보유`} data-own={l.item.id} /></td>
                  <td><button type="button" className={`${s.btn2} ${s.btnSm}`} aria-label={`${l.item.name} 빼기`} onClick={() => removeLine(l.item.id)} data-remove={l.item.id}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={s.card} style={{ marginTop: 12 }}>
          <label className={s.label}>물품 추가 (데이터베이스 검색)<input className={s.input} value={add} onChange={(e) => setAdd(e.target.value)} placeholder="예: 정수, 핫팩, 헤드랜턴" data-add-search /></label>
          <div className={s.row} style={{ marginTop: 8 }}>{addable.map((it) => <button key={it.id} type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => setQty(it.id, Math.max(1, Math.ceil(it.qty.n)))} data-add={it.id}>+ {it.name} <small className={s.dim}>({WHERE_LABEL[it.where]})</small></button>)}</div>
          {st.removed.length > 0 && <p className={s.dim} style={{ marginTop: 8 }}>뺀 물품 {st.removed.length}개 · <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => setSt({ ...st, removed: [] })}>모두 되살리기</button></p>}
        </div>
      </section>

      <section className={s.section} aria-labelledby="short-t">
        <h2 id="short-t" className={s.h2}>부족한 필수 물품</h2>
        {plan.shortage.length ? <ul className={s.ul} data-shortage>{plan.shortage.map((l) => <li key={l.item.id}>{l.item.name} — {l.qty} {l.unit}</li>)}</ul> : <p>필수 물품을 모두 보유했습니다.</p>}
      </section>
      <div className={`${s.row} ${s.noPrint}`}>
        <button type="button" className={s.btn} onClick={pdf} data-kit-pdf>PDF 다운로드</button>
        <button type="button" className={s.btn2} onClick={() => window.print()}>인쇄</button>
        <button type="button" className={s.btn2} onClick={toMy} data-to-my>보유 물품을 MY SAFE72에 등록 (유효기간 관리)</button>
      </div>
      <p className={s.note}>{H72_NOTE}</p>
    </Safe72Shell>
  );
}
