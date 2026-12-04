'use client';
// 01 SAFE72 HOME (명령서 §6): hero → 재난 유형별 준비 → 기간별 체계 → 간이 진단 → 제품 라인업 → 오늘의 생존 정보 →
// NUKE AEGIS 연계 → 도서·교육 → 무료 자료.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Radiation } from 'lucide-react';
import Safe72Shell from './Safe72Shell';
import DocButton from './DocButton';
import { CAMPAIGN_NOTE, MEDIA, MetaBox, PhotoSlot, kitIllust } from './ui';

// SAFE72 card news (operator's campaign images; the text in each image is repeated in alt)
const CARDS = ['당신의 가족은 72시간을 버틸 준비가 되어 있는가?', '생존은 운이 아니라 시스템이다', '생존배낭에 반드시 들어가야 할 7가지', '배낭 하나가 가족의 3일을 바꾼다', '엄마의 배낭, 아빠의 배낭, 아이의 배낭은 달라야 한다', '첫 72시간, 스스로를 지키는 준비'];
import { DISASTERS, PERIODS } from '@/lib/safe72/disasters';
import { itemById } from '@/lib/safe72/items';
import { PRODUCTS, STATUS_LABEL, mergeProducts, type Product } from '@/lib/safe72/products';
import { ARTICLES, catLabel } from '@/lib/safe72/magazine';
import { DOCS } from '@/lib/safe72/library';
import { H72_NOTE } from '@/lib/safe72/sources';
import { cmsList, operatorData, safeUrl, staticConfig, type Book, type Notice, type Program } from '@/lib/safe72/cms';
import WaterTiers from './WaterTiers';
import s from './safe72.module.css';

const QUICK_Q = [
  { id: 'w1', text: '가족 3일분 가정 비축용수(1인 12 L)가 집에 있나요?' },
  { id: 'b1', text: '바로 들고 나갈 비상배낭이 있나요?' },
  { id: 'e1', text: '가까운 민방위 대피시설 위치를 알고 있나요?' },
  { id: 'f1', text: '가족 비상연락망(지역 밖 연락 담당자 포함)이 있나요?' },
  { id: 'n1', text: '핵 경보 때 멀리 가기보다 가까운 건물 안으로 들어가야 한다는 것을 알고 있나요?' },
];

export default function Home() {
  const [sel, setSel] = useState(DISASTERS[0].key);
  const [qa, setQa] = useState<Record<string, boolean>>({});
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  const [books, setBooks] = useState<Book[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [hero, setHero] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => {
    setHero(safeUrl(staticConfig().heroImage));
    void cmsList('setting').then((l) => { const h = l.find((x) => x.id === 'hero'); if (h && safeUrl(h.heroImage)) setHero(safeUrl(h.heroImage)); });
    void operatorData('notices', 'notice').then((n) => setNotices(Array.isArray(n) ? n.filter((x) => x && typeof x.title === 'string') : []));
    void operatorData('products', 'product').then((o) => setProducts(mergeProducts(PRODUCTS, o as Partial<Product>[])));
    void operatorData('books', 'book').then((b) => setBooks(Array.isArray(b) ? b : []));
    void operatorData('programs', 'program').then((p) => setPrograms(Array.isArray(p) ? p : []));
  }, []);
  const d = DISASTERS.find((x) => x.key === sel)!;
  const quickScore = useMemo(() => QUICK_Q.filter((q) => qa[q.id]).length, [qa]);
  const answered = Object.keys(qa).length;
  // today's tip: picked after load — the static page is built on another day, and picking during render made the
  // server HTML and the browser disagree (React hydration error #418)
  const allTips = useMemo(() => DISASTERS.flatMap((x) => x.actions.map((a) => ({ a, n: x.name }))), []);
  const [tipIdx, setTipIdx] = useState(0);
  useEffect(() => { setTipIdx(new Date().getDate() % allTips.length); }, [allTips.length]);
  const tip = allTips[tipIdx];

  return (
    <Safe72Shell page="home">
      {/* SECTION 01 */}
      <section className={s.hero} aria-labelledby="hero-t" data-sec="hero">
        <div>
          <p className={s.eyebrow}>SAFE72 · 생존은 운이 아니라 시스템이다</p>
          <h1 id="hero-t" className={s.heroTitle}>당신의 가족은 지금 당장<br /><em>72시간</em>을 버틸 준비가 되어 있는가?</h1>
          <p className={s.lead}>재난은 예고 없이 찾아오지만, 생존은 지금부터 준비할 수 있습니다. 공포가 아니라 객관적인 점검과 실질적인 준비로 시작하세요.</p>
          <div className={s.row}>
            <Link href="/safe72/diagnosis/" className={s.btn} data-cta="diagnosis">나의 생존 준비도 진단 <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link href="/safe72/builder/" className={s.btn2} data-cta="builder">나만의 생존배낭 만들기</Link>
            <Link href="/safe72/products/" className={s.btn2} data-cta="products">SAFE72 생존배낭 살펴보기</Link>
          </div>
        </div>
        <div className={s.heroArt}>
          {hero
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={hero} alt="SAFE72 생존배낭 제품 사진" style={{ width: '100%', borderRadius: 12 }} fetchPriority="high" />
            // eslint-disable-next-line @next/next/no-img-element
            : <figure className={s.heroPhoto} data-hero-photo><img src={`${MEDIA}/hero.webp`} srcSet={`${MEDIA}/hero-sm.webp 720w, ${MEDIA}/hero.webp 1280w`} sizes="(max-width: 900px) 100vw, 560px" alt="생존배낭을 함께 꾸리는 가족 — 물·식량·구급용품을 나눠 담는 모습" width={1280} height={800} fetchPriority="high" /><figcaption>{CAMPAIGN_NOTE}</figcaption></figure>}
        </div>
      </section>

      {notices.length > 0 && (
        <section className={s.card} style={{ marginTop: 14 }} aria-label="공지사항" data-notices>
          <b>공지사항</b>
          <ul className={s.ul}>{notices.slice(0, 5).map((n) => <li key={n.title}><b>{n.title}</b>{n.date ? <small className={s.dim}> · {n.date}</small> : null}<br /><span className={s.dim}>{String(n.body ?? '').slice(0, 300)}</span></li>)}</ul>
        </section>
      )}

      {/* SECTION 02 */}
      <section className={s.section} aria-labelledby="dis-t" data-sec="disasters">
        <p className={s.eyebrow}>재난 유형별 생존 준비</p>
        <h2 id="dis-t" className={s.h2}>어떤 재난을 대비하나요?</h2>
        <div className={s.row} role="tablist" aria-label="재난 유형">
          {DISASTERS.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={x.key === sel} className={`${x.key === sel ? s.btn : s.btn2} ${s.btnSm}`} onClick={() => setSel(x.key)} data-disaster={x.key}>{/* eslint-disable-next-line @next/next/no-img-element */}<img className={s.disIco} src={`/img/illust/dis-${x.key}.svg`} alt="" aria-hidden="true" width={22} height={22} />{x.name}</button>
          ))}
        </div>
        <div className={s.card} role="tabpanel" style={{ marginTop: 14 }} data-disaster-panel={d.key}>
          <h3 className={s.h3}>{d.name}</h3>
          <p className={s.sub}>{d.short}</p>
          <div className={s.grid3}>
            <div><b>공식 행동 지침</b><ul className={s.ul}>{d.actions.map((a) => <li key={a}>{a}</li>)}</ul></div>
            <div><b>권장 준비물</b><ul className={s.ul}>{d.kit.map((k) => <li key={k}><Link href={`/safe72/items/#${k}`}>{itemById(k)?.name}</Link></li>)}</ul></div>
            <div><b>대피 시 주의사항</b><ul className={s.ul}>{d.cautions.map((a) => <li key={a}>{a}</li>)}</ul></div>
          </div>
          {d.key === 'nuclear' && <p><Link href="/safe72/nuclear/" className={s.btn2}>핵·방사능 재난 대비 자세히</Link></p>}
          <MetaBox m={d.meta} />
        </div>
      </section>

      {/* 식수·비상식량 기준 */}
      <section className={s.section} aria-labelledby="water-t" data-sec="water">
        <p className={s.eyebrow}>식수 및 비상식량</p>
        <h2 id="water-t" className={s.h2}>물은 얼마나 준비해야 할까요?</h2>
        <WaterTiers food />
      </section>

      {/* SECTION 03 */}
      <section className={s.section} aria-labelledby="per-t" data-sec="periods">
        <p className={s.eyebrow}>생존 기간별 준비 체계</p>
        <h2 id="per-t" className={s.h2}>휴대 배낭과 가정 비축을 나눠 준비하세요</h2>
        <div className={s.grid}>
          {PERIODS.map((p) => (
            <article key={p.key} className={s.card}>
              <div className={s.row} style={{ justifyContent: 'space-between' }}><b style={{ fontFamily: 'var(--fx-display)', fontSize: 22 }}>{p.name}</b><span className={`${s.tag} ${p.kind === '휴대' ? s.tagMust : s.tagGold}`}>{p.kind}</span></div>
              <h3 className={s.h3}>{p.full}</h3>
              <p className={s.sub} style={{ fontSize: 14 }}>{p.desc}</p>
              <p className={s.dim}>예: {p.examples.join(' · ')}</p>
            </article>
          ))}
        </div>
        <p className={s.note}>{H72_NOTE}</p>
      </section>

      {/* SECTION 04 */}
      <section className={s.section} aria-labelledby="q-t" data-sec="quick-check">
        <p className={s.eyebrow}>생존 준비도 진단</p>
        <h2 id="q-t" className={s.h2}>30초 간이 점검</h2>
        <div className={s.card}>
          <ol className={s.ul}>
            {QUICK_Q.map((q) => (
              <li key={q.id} style={{ margin: '10px 0' }}>
                <span>{q.text}</span>
                <span className={s.row} style={{ marginTop: 6 }}>
                  {[true, false].map((v) => (
                    <label key={String(v)} className={s.chk}><input type="radio" name={`hq-${q.id}`} checked={qa[q.id] === v} onChange={() => setQa({ ...qa, [q.id]: v })} data-quick={q.id} data-v={v ? 'y' : 'n'} />{v ? '예' : '아니오'}</label>
                  ))}
                </span>
              </li>
            ))}
          </ol>
          {answered === QUICK_Q.length && (
            <p className={s.warn} role="status" data-quick-result>간이 점검 결과 {quickScore} / {QUICK_Q.length}. 50문항 정식 진단으로 분야별 점수·우선순위·부족 물품을 확인하세요.</p>
          )}
          <Link href="/safe72/diagnosis/" className={s.btn}>정식 진단 시작 (50문항 · 약 7분)</Link>
          <p className={s.dim} style={{ marginTop: 8 }}>간이 점검은 참고용이며 저장되지 않습니다.</p>
        </div>
      </section>

      {/* SECTION 05 */}
      <section className={s.section} aria-labelledby="p-t" data-sec="products">
        <p className={s.eyebrow}>SAFE72 제품 라인업</p>
        <h2 id="p-t" className={s.h2}>SAFE72 생존배낭</h2>
        <div className={s.grid}>
          {products.slice(0, 4).map((p) => (
            <Link key={p.id} href={`/safe72/products/${p.id}/`} className={`${s.card} ${s.cardLink}`} data-product={p.id}>
              <PhotoSlot src={safeUrl(p.photo)} alt={p.name} illust={kitIllust(p.id)} />
              <h3 className={s.h3} style={{ marginTop: 10 }}>{p.name}</h3>
              <p className={s.dim}>{p.tagline} · {p.audience}</p>
              <span className={`${s.tag} ${p.status === 'on-sale' ? s.tagOk : ''}`}>{STATUS_LABEL[p.status]}</span>
            </Link>
          ))}
        </div>
        <p style={{ marginTop: 12 }}><Link href="/safe72/products/" className={s.btn2}>9개 라인업 모두 보기</Link></p>
      </section>

      {/* SECTION 06 */}
      <section className={s.section} aria-labelledby="t-t" data-sec="today">
        <p className={s.eyebrow}>오늘의 생존 정보</p>
        <h2 id="t-t" className={s.h2}>공식 출처 기반 생존 정보</h2>
        <p className={s.dim}>실시간 뉴스가 아닙니다. SAFE72 편집팀이 공식 자료를 바탕으로 작성한 글과 자료입니다. 실시간 재난 상황은 재난문자·국민재난안전포털을 확인하세요.</p>
        <div className={s.grid3}>
          <div className={s.card}><b>생존 상식</b><p>{tip.a}</p><small className={s.dim}>{tip.n} 행동 지침 중</small></div>
          {ARTICLES.slice(0, 2).map((a) => (
            <Link key={a.slug} href={`/safe72/magazine/${a.slug}/`} className={`${s.card} ${s.cardLink}`}><span className={s.tag}>{catLabel(a.cat)}</span><h3 className={s.h3} style={{ marginTop: 8 }}>{a.title}</h3><p className={s.dim}>{a.lead}</p></Link>
          ))}
          <div className={s.card}><b>신규 매뉴얼</b><ul className={s.ul}>{DOCS.slice(5, 8).map((x) => <li key={x.id}><Link href={`/safe72/library/#${x.id}`}>{x.title}</Link></li>)}</ul></div>
          <div className={s.card}><b>전문가 칼럼</b><p className={s.dim}>등록된 전문가 칼럼이 아직 없습니다. 운영자가 매거진 관리에서 등록하면 표시됩니다.</p></div>
        </div>
      </section>

      {/* SECTION 07 */}
      <section className={s.section} data-sec="aegis">
        <div className={s.card} style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', background: 'linear-gradient(90deg, #0b1729, #13263f)', color: '#e8f1ff', borderColor: '#2a4261' }}>
          <Radiation size={42} aria-hidden="true" color="#4cd9ff" />
          <div style={{ flex: '1 1 260px' }}>
            <b style={{ fontSize: 18 }}>NUKE AEGIS 핵재난 시뮬레이터</b>
            <p style={{ margin: '4px 0 0', color: '#b8c7dc' }}>3D 지구본에서 핵폭발 영향과 낙진을 교육용으로 살펴보고, 실내 대피 행동을 배우세요. (교육용 근사 모델 · 실제 피해 예측 아님)</p>
          </div>
          <div className={s.row}><Link href="/nuclear/" className={s.btn}>핵재난 관제</Link><Link href="/" className={s.btn2} style={{ color: '#e8f1ff' }}>한국형 시뮬레이터</Link></div>
        </div>
      </section>

      {/* SECTION 08 */}
      <section className={s.section} aria-labelledby="cn-t" data-sec="cardnews">
        <p className={s.eyebrow}>SAFE72 카드뉴스</p>
        <h2 id="cn-t" className={s.h2}>한 장으로 보는 생존배낭</h2>
        <ul className={s.cardnews}>
          {CARDS.map((t, i) => (
            <li key={t}><a href={`${MEDIA}/card-${i + 1}-lg.webp`} target="_blank" rel="noopener" data-cardnews={i + 1}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${MEDIA}/card-${i + 1}.webp`} alt={t} width={540} height={675} loading="lazy" decoding="async" /><span className="sr-only"> (큰 이미지, 새 창)</span></a></li>
          ))}
        </ul>
      </section>

      <section className={s.section} id="books" aria-labelledby="b-t" data-sec="books">
        <p className={s.eyebrow}>전문 도서 및 교육</p>
        <h2 id="b-t" className={s.h2}>『SAFE 72 생존배낭』 · 『핵벙커』와 생존 교육</h2>
        <div className={s.grid3}>
          <article className={s.card} data-book="safe72">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${MEDIA}/book-cover.webp`} alt="『SAFE 72 생존배낭』 표지 — SURVIVAL MODE" width={480} height={745} loading="lazy" decoding="async" className={s.cover} />
            <h3 className={s.h3} style={{ marginTop: 10 }}>『SAFE 72 생존배낭』</h3>
            <p className={s.dim}>김준형 저</p>
            <p className={s.dim} style={{ fontSize: 13 }}>출판사·출간일·구매처는 아직 등록되지 않았습니다.</p>
          </article>
          <article className={s.card} data-book="nuclear-bunker">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${MEDIA}/book-nuclear-bunker.webp`} alt="『핵벙커』 THE NUCLEAR BUNKER 표지 — 지상은 끝났다, 이곳이 우리의 마지막 기회다" width={480} height={743} loading="lazy" decoding="async" className={`${s.cover} ${s.cover3d}`} />
            <h3 className={s.h3} style={{ marginTop: 10 }}>『핵벙커』</h3>
            <p className={s.dim}>THE NUCLEAR BUNKER · 김준형 지음</p>
            <p className={s.dim} style={{ fontSize: 13 }}>출판사·출간일·구매처는 아직 등록되지 않았습니다.</p>
          </article>
          {books.length ? books.map((b) => (
            <article key={b.title} className={s.card}>
              <PhotoSlot src={safeUrl(b.image)} alt={b.title} label="표지 이미지 등록 필요" />
              <h3 className={s.h3} style={{ marginTop: 10 }}>『{b.title}』</h3>
              <p className={s.dim}>{[b.author, b.publisher, b.published].filter(Boolean).join(' · ')}</p>
              {b.desc && <p style={{ fontSize: 14 }}>{b.desc}</p>}
              {safeUrl(b.url) && <a href={safeUrl(b.url)!} className={s.btn2} target="_blank" rel="noopener noreferrer">도서 정보·구매처</a>}
            </article>
          )) : null}
          {programs.length ? programs.map((p) => (
            <article key={p.title} className={s.card}><h3 className={s.h3}>{p.title}</h3>{p.desc && <p style={{ fontSize: 14 }}>{p.desc}</p>}{p.schedule && <p className={s.dim}>{p.schedule}</p>}{safeUrl(p.url) && <a href={safeUrl(p.url)!} className={s.btn2} target="_blank" rel="noopener noreferrer">자세히 · 신청</a>}</article>
          )) : (
            <article className={s.card}><h3 className={s.h3}>운영 중인 교육 프로그램</h3><p className={s.dim}>오프라인 교육·강연 정보가 아직 등록되지 않았습니다.</p></article>
          )}
          <article className={s.card}><h3 className={s.h3}>지금 바로 할 수 있는 교육</h3><p style={{ fontSize: 14 }}>SAFE72 생존 아카데미(10개 과정·50강)와 NUKE AEGIS 대피 훈련은 무료로 바로 쓸 수 있습니다.</p>
            <div className={s.row}><Link href="/safe72/academy/" className={s.btn2}>생존 아카데미</Link><Link href="/training/" className={s.btn2}>대피 훈련</Link></div></article>
        </div>
      </section>

      {/* SECTION 09 */}
      <section className={s.section} aria-labelledby="f-t" data-sec="free">
        <p className={s.eyebrow}>무료 자료 다운로드</p>
        <h2 id="f-t" className={s.h2}>지금 인쇄해서 쓰세요</h2>
        <div className={s.row}>
          <DocButton id="bag-72" label="생존배낭 체크리스트 PDF" />
          <DocButton id="contacts" label="가족 비상연락망 PDF" />
          <DocButton id="evac-plan" label="가족 대피계획표 PDF" />
          <Link href="/safe72/library/" className={s.btn2}>자료실 20종 모두 보기</Link>
        </div>
      </section>
    </Safe72Shell>
  );
}
