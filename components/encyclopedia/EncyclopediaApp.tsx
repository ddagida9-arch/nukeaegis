'use client';
// 핵무기 백과사전 (/encyclopedia, /encyclopedia/<section>) — v5.9.0. History, science and civil-protection education
// built only from checked public sources (lib/encyclopedia/*.json). No targeting, damage-radius or design content.
import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, BookOpen, Info, Flame } from 'lucide-react';
import DisplaySettings from '@/components/safety/DisplaySettings';
import MobileTabBar from '@/components/brand/MobileTabBar';
import { SiteFooter } from '@/components/brand/Social';
import { COUNTRIES, ENC_SECTIONS, RELIABILITY, SOURCES, UI, WEAPONS, YIELD_CLASSES, type EncSlug, type Reliability } from '@/lib/encyclopedia';
import { HazardGrid, ImmediateActions, RelTag, ScienceGrid, SourceLinks, SurvivalGrid, WeaponCard, WeaponModal, YieldCompare, useEncLang } from './parts';
import s from './enc.module.css';

const nf = (v: number | null) => (v == null ? '—' : v.toLocaleString('ko-KR'));

export default function EncyclopediaApp({ section }: { section: EncSlug | 'home' }) {
  const [lang, toggleLang] = useEncLang();
  const [open, setOpen] = useState<string | null>(null);
  const t = UI[lang];
  const sec = ENC_SECTIONS.find((x) => x.slug === section);
  const title = sec ? (lang === 'en' ? sec.en : sec.ko) : t.enc;
  const warheads = WEAPONS.filter((w) => w.category !== 'delivery');
  const delivery = WEAPONS.filter((w) => w.category === 'delivery');
  const nk = WEAPONS.filter((w) => w.countryEn === 'North Korea');

  return (
    <div className={s.page} lang={lang}>
      <header className={s.top}>
        <Link href="/dashboards/" className={s.back}><ArrowLeft size={16} aria-hidden="true" />전체 메뉴</Link>
        <h1><Link href="/encyclopedia/" style={{ color: 'inherit', textDecoration: 'none' }}>{t.enc}</Link><small>NUCLEAR ENCYCLOPEDIA</small></h1>
        <span className={s.spacer} />
        <Link href="/visualization/" className={s.navLink}><Flame size={16} aria-hidden="true" />{t.vis}</Link>
        <button type="button" className={s.langBtn} onClick={toggleLang} aria-label={lang === 'ko' ? 'Switch to English' : '한국어로 보기'} data-enc-lang>{t.lang}</button>
        <DisplaySettings />
      </header>
      <nav className={s.sub} aria-label={`${t.enc} 하위 메뉴`}>
        {ENC_SECTIONS.map((x, i) => (
          <Link key={x.slug} href={`/encyclopedia/${x.slug}/`} aria-current={x.slug === section ? 'page' : undefined}><b>{String(i + 1).padStart(2, '0')}</b>{lang === 'en' ? x.en : x.ko}</Link>
        ))}
      </nav>
      <main className={s.main} id="main">
        <p className={s.notice}><Info size={16} aria-hidden="true" />역사·과학·민간인 보호 교육을 위한 공개자료 모음입니다. 확인된 출처가 있는 사실만 싣고, 확인되지 않은 위력은 &lsquo;미확인&rsquo;으로 표시합니다. 공격 계획·피해 범위 계산·무기 제작에 쓰일 정보는 다루지 않습니다.</p>
        {lang === 'en' && <p className={s.fine}>English: menu, names and labels. For full English (and 19 more languages) use the translation button at the top right.</p>}

        {section === 'home' && <>
          <section className={s.hero}>
            <h2>{t.enc}</h2>
            <p>주요 핵무기의 역사와 공개된 정보, 위력의 의미, 세계 현황, 핵재난에서 나를 지키는 방법을 한곳에서 배웁니다.</p>
          </section>
          <div className={s.menuGrid}>
            {ENC_SECTIONS.map((x, i) => <Link key={x.slug} className={s.menuCard} href={`/encyclopedia/${x.slug}/`} data-enc-menu={x.slug}><em>{String(i + 1).padStart(2, '0')} · {x.en.toUpperCase()}</em><b>{x.ko}</b></Link>)}
            <Link className={s.menuCard} href="/visualization/"><em>VISUALIZATION</em><b>핵폭발 위력 시각화</b><small>시네마틱 교육 모드 · 3D 가상 장면</small></Link>
          </div>
          <section className={s.sec}><h2>주요 핵무기</h2><div className={s.cards}>{warheads.map((w) => <WeaponCard key={w.id} w={w} lang={lang} onOpen={setOpen} />)}</div></section>
        </>}

        {section === 'weapons' && <>
          <section className={s.sec} aria-labelledby="w1">
            <h2 id="w1">{t.warheads}</h2>
            <p className={s.fine}>핵탄두·핵폭탄과 무기 종류(수소폭탄)입니다. 카드나 그림을 누르면 상세 정보가 열립니다.</p>
            <div className={s.cards}>{warheads.map((w) => <WeaponCard key={w.id} w={w} lang={lang} onOpen={setOpen} />)}</div>
          </section>
          <section className={s.sec} aria-labelledby="w2">
            <h2 id="w2">{t.delivery}</h2>
            <p className={s.warnBox}>아래는 탄두를 나르는 미사일(운반체)입니다. 운반체 자체에는 &lsquo;위력&rsquo;이 없고, 어떤 탄두가 실리는지는 공개적으로 확인되지 않았습니다.</p>
            <div className={s.cards}>{delivery.map((w) => <WeaponCard key={w.id} w={w} lang={lang} onOpen={setOpen} />)}</div>
          </section>
        </>}

        {section === 'yield' && <section className={s.sec} aria-labelledby="y1">
          <h2 id="y1">핵탄두 위력 분류 <span className={s.tag} data-tone="warn">NUKE AEGIS 교육용 분류</span></h2>
          <p className={s.warnBox}>아래 7단계는 <b>국제적으로 통일된 공식 분류가 아닙니다.</b> &lsquo;저위력&rsquo; 같은 말도 정부·저자마다 뜻이 다릅니다. 숫자의 크기를 읽는 데 도움이 되도록 NUKE AEGIS가 만든 교육용 구분입니다.</p>
          <div className={s.tableWrap}><table className={`${s.table} ${s.classTable}`}>
            <thead><tr><th scope="col">구분</th><th scope="col">English</th><th scope="col">위력 범위</th><th scope="col">TNT 환산</th></tr></thead>
            <tbody>{YIELD_CLASSES.map((c) => <tr key={c.ko}><td>{c.ko}</td><td>{c.en}</td><td>{c.range}</td><td>{c.min === 0 ? 'TNT 1,000톤 미만' : `TNT ${(c.min * 1000).toLocaleString('ko-KR')}–${(c.max * 1000).toLocaleString('ko-KR')}톤`}</td></tr>)}</tbody>
          </table></div>
          <h3>kt와 Mt는 무엇인가요?</h3>
          <ul className={s.list}>
            <li><b>kt(킬로톤)</b>: TNT 화약 1,000톤이 터질 때와 같은 에너지 = 4.184 × 10^12 J</li>
            <li><b>Mt(메가톤)</b>: TNT 100만 톤 = 1,000 kt = 4.184 × 10^15 J</li>
            <li>&lsquo;TNT 환산&rsquo;은 에너지 크기를 비교하는 약속된 단위일 뿐, 실제로 화약이 들어 있다는 뜻이 아닙니다.</li>
          </ul>
          <h3>위력과 피해는 단순히 비례하지 않습니다</h3>
          <ul className={s.list}>
            <li>폭발 높이(공중·지표), 날씨, 지형, 건물 구조, 대피 여부에 따라 인명·시설 피해가 크게 달라집니다.</li>
            <li>위력이 10배가 되어도 같은 압력이 미치는 거리는 10배가 되지 않습니다 (거리는 위력의 세제곱근에 가깝게 늘어난다고 알려져 있음).</li>
            <li>그래서 이 사이트는 위력만 보고 &lsquo;피해 범위&rsquo;를 단정하는 기능을 두지 않습니다.</li>
          </ul>
          <SourceLinks ids={['nist811', 'glasstone']} />
        </section>}

        {section === 'world' && <section className={s.sec} aria-labelledby="c1">
          <h2 id="c1">세계 핵무기 현황 <span className={s.tag} data-tone="info">연구기관 공개 평가</span></h2>
          <p>SIPRI 연감 2026(2026년 6월 8일 발간)의 <b>2026년 1월 기준 추정치</b>입니다. 각국 정부의 공식 발표가 아닙니다. 대부분의 나라는 정확한 수를 공개하지 않습니다.</p>
          <div className={s.grid3}>
            <div className={s.box}><span className={s.lbl}>전체 보유량 (추정)</span><b style={{ fontSize: 26, color: '#0b2545' }}>{nf(COUNTRIES.total.inventory)}</b><span className={s.fine}>퇴역 후 해체 대기 포함</span></div>
            <div className={s.box}><span className={s.lbl}>군 비축 (사용 가능)</span><b style={{ fontSize: 26, color: '#0b2545' }}>{nf(COUNTRIES.total.stockpile)}</b><span className={s.fine}>배치 + 보관</span></div>
            <div className={s.box}><span className={s.lbl}>배치 탄두</span><b style={{ fontSize: 26, color: '#0b2545' }}>{nf(COUNTRIES.total.deployed)}</b><span className={s.fine}>미사일·폭격기 기지에 배치</span></div>
          </div>
          <div className={s.tableWrap}><table className={s.table} data-world-table>
            <thead><tr><th scope="col">국가</th><th scope="col">첫 핵실험</th><th scope="col" className={s.num}>배치</th><th scope="col" className={s.num}>군 비축</th><th scope="col" className={s.num}>전체 보유</th><th scope="col">핵확산금지조약(NPT)</th><th scope="col">비고</th></tr></thead>
            <tbody>{COUNTRIES.countries.map((c) => (
              <tr key={c.code} data-country={c.code}>
                <td><span className={s.flag} aria-hidden="true">{c.flag}</span><span className={s.cc}>{c.code}</span> {lang === 'en' ? c.en : c.ko}</td>
                <td>{c.firstTest}</td><td className={s.num}>{nf(c.deployed)}</td><td className={s.num}>{nf(c.stockpile)}</td><td className={s.num}><b>{nf(c.inventory)}</b></td>
                <td>{c.npt}</td><td className={s.fine}>{c.note}</td>
              </tr>))}</tbody>
          </table></div>
          <p className={s.fine}>— 는 없음 또는 무시할 수 있는 수준. 모든 수치는 대략값이며 SIPRI는 매년 새 정보로 다시 평가합니다. 이 표는 lib/encyclopedia/countries.json 한 파일로 관리되어 새 연감이 나오면 바로 고칠 수 있습니다. 기준일 {COUNTRIES.asOf} · 발간 {COUNTRIES.published} · {t.updated} {COUNTRIES.lastVerified}</p>
          <h3>국제 핵군축·비확산</h3>
          <ul className={s.list}>
            <li>핵확산금지조약(NPT): 1967년 이전에 핵실험을 한 5개국(미·러·영·프·중)만 핵무기국으로 인정. 인도·파키스탄·이스라엘은 가입한 적이 없고, 북한은 2003년 탈퇴를 선언했습니다.</li>
            <li>포괄적 핵실험금지조약(CTBT): 1996년 채택, 2026년 현재 발효되지 않음.</li>
            <li>핵무기금지조약(TPNW): 2021년 발효. 핵무기 보유국은 가입하지 않았습니다.</li>
            <li>미·러 신전략무기감축조약(New START): 2026년 2월 만료.</li>
          </ul>
          <SourceLinks ids={['sipriPR2026', 'sipriYB26', 'fasStatus', 'acaWhoHas', 'unodaTreaties']} />
        </section>}

        {section === 'north-korea' && <>
          <section className={s.sec} aria-labelledby="nk1">
            <h2 id="nk1">북한 핵·미사일 정보</h2>
            <p className={s.warnBox}>북한의 핵탄두 위력은 공개적으로 검증된 값이 없습니다. 미사일(운반체)과 핵탄두를 구분해 보여 주며, 미사일 종류만으로 탄두 위력을 정하지 않습니다.</p>
            <div className={s.grid3}>
              <div className={s.box}><span className={s.lbl}>보유 핵탄두 (SIPRI 2026년 1월 추정)</span><b style={{ fontSize: 26, color: '#0b2545' }}>약 60</b><span className={s.fine}>핵물질은 최대 약 90개 분량일 수 있음 · 불확실성 매우 큼</span><RelTag r="research" lang={lang} /></div>
              <div className={s.box}><span className={s.lbl}>첫 핵실험</span><b style={{ fontSize: 26, color: '#0b2545' }}>2006</b><span className={s.fine}>SIPRI 표 8A.1</span></div>
              <div className={s.box}><span className={s.lbl}>NPT</span><b style={{ fontSize: 18, color: '#0b2545' }}>2003년 탈퇴 선언</b><span className={s.fine}>Arms Control Association</span></div>
            </div>
            <h3>핵탄두</h3>
            <div className={s.cards}>{nk.filter((w) => w.category !== 'delivery').map((w) => <WeaponCard key={w.id} w={w} lang={lang} onOpen={setOpen} />)}</div>
            <h3>미사일 운반체</h3>
            <div className={s.cards}>{nk.filter((w) => w.category === 'delivery').map((w) => <WeaponCard key={w.id} w={w} lang={lang} onOpen={setOpen} />)}</div>
            <SourceLinks ids={['sipriYB26', 'japanTimesHwasan', 'koreaTimesHwasan', 'cnsKN23', 'csisKN23', 'csisKN11', 'sipriYB21dprk', 'n38Oct2020', 'csisParade2021']} />
          </section>
          <section className={s.sec} aria-labelledby="nk2">
            <h2 id="nk2">민간인 재난안전 대응</h2>
            <ul className={s.list}>
              <li>미사일·핵 위협의 경보는 민방위 &lsquo;공습경보&rsquo;(3분간 파상음 사이렌)와 재난문자로 전달됩니다.</li>
              <li>경보가 울리면 가까운 지하철역·지하상가·건물 지하층 등 대피시설로 즉시 이동합니다.</li>
              <li>대피 후에는 TV·라디오·재난문자로 정부 안내를 확인하고, 해제될 때까지 머무릅니다.</li>
            </ul>
            <div className={s.tags}><Link className={s.linkBtn} href="/safe72/shelters/">민방위 대피시설 찾기</Link><Link className={s.linkBtn} href="/encyclopedia/survival/">핵재난 생존 및 대피</Link><Link className={s.linkBtn} href="/safe72/">SAFE72 생존배낭</Link></div>
          </section>
        </>}

        {section === 'compare' && <section className={s.sec} aria-labelledby="cp1">
          <h2 id="cp1">핵폭발 규모 비교</h2>
          <YieldCompare lang={lang} onOpenWeapon={setOpen} />
          <p><Link className={s.linkBtn} href="/visualization/">핵폭발 위력 시각화에서 이미지·영상으로 보기</Link></p>
        </section>}

        {section === 'science' && <section className={s.sec} aria-labelledby="sc1">
          <h2 id="sc1">핵폭발 과학 원리</h2>
          <p>일반 국민과 청소년을 위한 기초 개념입니다. 무기의 내부 구조나 제작 방법은 다루지 않습니다.</p>
          <ScienceGrid />
          <p><Link className={s.linkBtn} href="/science/">미사일 과학정보 (kt·Mt 단위, 군축) 더 보기</Link></p>
          <SourceLinks ids={['glasstone', 'nist811', 'cdcWhatToDo']} />
        </section>}

        {section === 'hazards' && <>
          <section className={s.sec} aria-labelledby="hz1">
            <h2 id="hz1">핵재난 피해 특성 — 5가지 위험 요소</h2>
            <p className={s.fine}>수치 대신 개념과 행동을 중심으로 설명합니다. 실제 피해는 폭발 높이·위력·기상·지형에 따라 크게 달라지며, 불확실성이 큽니다.</p>
            <HazardGrid lang={lang} />
            <SourceLinks ids={['glasstone', 'cdcWhatToDo', 'dobongNuclear']} />
          </section>
          <section className={s.sec} aria-labelledby="hz2"><h2 id="hz2">핵폭발 시 즉시 행동</h2><ImmediateActions /></section>
        </>}

        {section === 'survival' && <>
          <section className={s.sec} aria-labelledby="sv1">
            <h2 id="sv1">핵재난 생존 및 대피</h2>
            <p className={s.warnBox}>여기의 안내는 교육용입니다. 실제 상황에서는 민방위 경보와 정부·지자체의 공식 지시를 가장 먼저 따르세요. 실내 대피를 끝낼 시점도 공식 안내로 정합니다.</p>
            <SurvivalGrid />
            <SourceLinks ids={['cdcWhatToDo', 'dobongNuclear', 'dobongEmergency', 'safekorea']} />
          </section>
          <section className={s.sec} aria-labelledby="sv2"><h2 id="sv2">핵폭발 시 즉시 행동</h2><ImmediateActions /></section>
        </>}

        {section === 'sources' && <section className={s.sec} aria-labelledby="src1">
          <h2 id="src1">데이터 출처 및 검증</h2>
          <h3>신뢰도 4단계</h3>
          <div className={s.tableWrap}><table className={s.table}>
            <thead><tr><th scope="col">표시</th><th scope="col">뜻</th><th scope="col">이 사이트에서의 처리</th></tr></thead>
            <tbody>{(Object.keys(RELIABILITY) as Reliability[]).map((r) => <tr key={r}><td><RelTag r={r} lang={lang} /></td><td>{RELIABILITY[r].desc}</td>
              <td>{r === 'unverified' ? '숫자를 표시하지 않고 “미확인”으로 적음' : r === 'estimate' ? '“추정”이라고 함께 적음' : '출처·날짜와 함께 표시'}</td></tr>)}</tbody>
          </table></div>
          <h3>데이터 관리</h3>
          <ul className={s.list}>
            <li>핵무기 카드: <code>lib/encyclopedia/weapons.json</code> — 고유 ID, 한글·영문 명칭, 국가, 분류, 이미지 경로·출처, 공개 정보, 역사, 출처, 최종 검증일, 신뢰도, 안전교육</li>
            <li>세계 현황: <code>lib/encyclopedia/countries.json</code> (SIPRI 연감 표 하나를 그대로 옮김, 합계 검산)</li>
            <li>출처 목록: <code>lib/encyclopedia/sources.json</code> — 2026-12-02에 실제로 열어 보거나 검색으로 확인한 주소만</li>
          </ul>
          <h3>싣지 않은 자료</h3>
          <ul className={s.list}>
            <li>운영자가 보낸 종합 인포그래픽의 무게·길이·직경, 위력별 피해 반경표, 버섯구름 높이·직경, 북한 미사일별 위력 추정치 — 출처를 확인하지 못했거나 공격 효과 산출에 쓰일 수 있어 제외했습니다.</li>
            <li>화산-31의 외부 추정 위력 — 근거가 사진뿐이라 숫자 대신 &lsquo;미확인&rsquo;으로 표시합니다.</li>
          </ul>
          <h3>전체 출처 ({Object.keys(SOURCES).length}개)</h3>
          <SourceLinks ids={Object.keys(SOURCES)} />
          <p className={s.fine}><BookOpen size={14} aria-hidden="true" /> 오류나 더 새로운 자료를 알려 주시면 확인 후 고칩니다.</p>
        </section>}
      </main>
      <SiteFooter />
      <MobileTabBar active="home" />
      {open && <WeaponModal id={open} lang={lang} onClose={() => setOpen(null)} />}
    </div>
  );
}
