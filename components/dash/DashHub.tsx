'use client';
// /dashboards — WHITE AEGIS 3.0 home (명령서 §6): 1 header · 2 slogan · 3 Cesium globe + shortcuts · 4 six core services ·
// 5 global nuclear-security news (official sources; no feed is connected, so none is faked) · 6 shelters · 7 SAFE72 ·
// 8 analysis reports · 9 sponsorship (no existing area → not invented) · 10 footer. Every earlier hub section (통합 메뉴
// 01–12, dashboards, grouped screens, data principles) is kept below, with the same links and data hooks.
import { useState } from 'react';
import { Activity, Database, Factory, FileText, Flame, Globe2, GraduationCap, ListChecks, MailCheck, Map as MapIcon, MonitorDot, Radiation, Rocket, ShieldCheck, Siren, BellRing, CloudSun, BookOpenText, Clapperboard } from 'lucide-react';
import DashShell, { useDashTheme } from './DashShell';
import s from './dash.module.css';
import h from './home.module.css';
import { MENU_12 } from '@/lib/site/menu';
import { IS_STATIC, SITE_OFF, policy } from '@/lib/site/config';
import { DuoTile, MENU_ICON, type DuoName } from '@/components/brand/DuoIcon';
import MobileTabBar from '@/components/brand/MobileTabBar';
import { SiteFooter } from '@/components/brand/Social';

const MAIN = [
  { href: '/nuclear', icon: Radiation, color: 'var(--d-nuke)', title: '핵재난 관제', img: '/img/dash/nuclear.webp', tag: '교육용 시뮬레이션',
    text: '핵탄두 4종(공개 정보) → 위치·폭발 방식 → 낙하·섬광·충격파 → 시간별 낙진, 피해 반경, 영향 인구, 850 hPa 바람' },
  { href: '/climate', icon: CloudSun, color: 'var(--d-active)', title: '기후위기', img: '/img/dash/climate.webp', tag: '관측 · 전망 구분',
    text: '폭염·홍수·가뭄·산불·태풍·해수면·한파·대기오염, IPCC AR6 SSP 비교, 지점별 CMIP6 전망과 ERA5 관측' },
  { href: '/carbon', icon: Factory, color: 'var(--d-safe)', title: '탄소배출', img: '/img/dash/carbon.webp', tag: '연간 통계 1990–2024',
    text: '국가·대륙·연료별 CO₂·CH₄·N₂O, 국가 순위, 감축 시뮬레이터, 규칙 기반 자동 요약, CSV' },
  { href: '/globalwatch', icon: Globe2, color: 'var(--d-active)', title: 'GLOBAL WATCH', img: '/img/dash/globalwatch.webp', tag: '실시간 글로벌 종합관제',
    text: '지진·재난경보·산불·화산·감염병·분쟁 이벤트와 세계 뉴스를 2D 지도·3D 지구본으로, 위협지수·관심 지역 알림·20개 언어' },
];
// 6 core services — existing screens only (names of the menus themselves are unchanged)
const CORE: { href: string; icon: DuoName; title: string; text: string }[] = [
  { href: '/', icon: 'earth', title: '핵재난 시뮬레이션', text: '3D 지구본 · 피해·낙진·72시간 (교육용)' },
  { href: '/nuclear/', icon: 'radiation', title: '방사능 낙진 분석', text: '시간별 낙진 · 850 hPa 바람 (교육용 근사)' },
  { href: '/guide/#wx', icon: 'cloudSun', title: '실시간 기상정보', text: 'Open-Meteo · 관측 시각 · 지연 표시' },
  { href: '/safe72/shelters/', icon: 'shieldCheck', title: '핵대피시설', text: '민방위 대피시설 찾기 · 방호성능 별도 표시' },
  { href: '/safe72/', icon: 'backpack', title: '생존배낭 SAFE72', text: '준비도 진단 · 맞춤 배낭 · 자료 20종' },
  { href: '/safe72/academy/', icon: 'bookOpen', title: '생존교육', text: '10개 과정 50강 · 대피 훈련' },
];
type Item = { href: string; icon: typeof Radiation; title: string; text: string; server?: boolean; site?: boolean };
const GROUPS: { title: string; sub: string; items: Item[] }[] = [
  { title: 'NUKE AEGIS 2.0 — 가벼운 2D 안전 지도', sub: '휴대폰·저사양에서도 빠르게 (3D는 선택 시에만)', items: [
    { href: '/guide', icon: MapIcon, title: '안전 지도 · 3단계 교육', text: '지역 선택 → 핵재난 교육 → 폭발 유형, 전국 대피시설·기상·행동요령, PDF·Word 보고서' },
    { href: '/science', icon: Rocket, title: '미사일 과학정보', text: '사거리 분류, CEP 통계(가상 예제), kt·Mt 단위, 불확실성, 군축·비확산' },
  ] },
  { title: '핵무기 백과사전 · 핵폭발 위력 시각화', sub: '공개자료 기반 핵무기 정보와 교육용 재현 — 출처·신뢰도 표시 (v5.9.0)', items: [
    { href: '/encyclopedia/', icon: BookOpenText, title: '핵무기 백과사전', text: '주요 핵무기 · 위력 분류 · 세계 현황(SIPRI 2026) · 북한 핵·미사일 · 과학 원리 · 피해 특성 · 생존·대피' },
    { href: '/visualization/', icon: Clapperboard, title: '핵폭발 위력 시각화', text: '위력 비교 · 공중·지표면 폭발 · 버섯구름 · 3D 가상 장면 · 7장면 시네마틱 교육 모드' },
  ] },
  { title: '시뮬레이션 · 지도', sub: '3D 지구본 위에서 직접 실행', items: [
    { href: '/', icon: Siren, title: '한국형 핵재난 시뮬레이터', text: '피해·낙진·대피시설·72시간 생존·대피 판단, 14개 언어, 세계 인구 격자' },
    { href: '/explosion', icon: Flame, title: '폭발 시각화', text: '화구·버섯구름·충격파 단계별 교육용 시각화' },
    { href: '/globe/', icon: Globe2, title: '지구본·지도 (3D ↔ 2D)', text: '단추 하나로 3D 지구본·2D 지도 전환, CesiumJS 3D, 브이월드 한국 정밀 3D, 원전·방사선 측정소·대피시설 레이어' },
    { href: '/earth', icon: Globe2, title: '3D 지구 탐색', text: '국가·도시 검색, 위성·일반 지도, 장소 정보' },
    { href: '/monitor', icon: MonitorDot, title: '통합 상황실', text: '전 세계 재난·기상·방사선·대피 경로·보고서 (서버판)', server: true },
  ] },
  { title: '생활 안전', sub: '개인과 가족의 대비', items: [
    { href: '/now', icon: ShieldCheck, title: '지금 할 일', text: '위치 동의 후 상황별 행동 카드와 가까운 대피 안내' },
    { href: '/prepare', icon: ListChecks, title: '대비 체크리스트', text: '비상용품·가족 연락 계획 (이 기기에만 저장)' },
    { href: '/training', icon: GraduationCap, title: '대피 훈련', text: '혼자 훈련 · 교관 진행 훈련' },
    { href: '/alerts', icon: BellRing, title: '공식 재난문자 알림', text: '행정안전부 긴급재난문자 푸시 (서버판)', server: true },
  ] },
  { title: '서비스', sub: '구독과 보고서', items: [
    { href: '/newsletter', icon: MailCheck, title: '뉴스레터', text: '자료 업데이트·새 기능 소식 (이메일 확인 후 구독)', server: true, site: true },
    { href: '/pay/orders', icon: FileText, title: '내 보고서', text: '결제한 분석 보고서 PDF 다시 받기 (건당 3,000원)', server: true, site: true },
    { href: '/privacy', icon: Database, title: '개인정보 · 데이터 처리', text: '무엇을 저장하고 무엇을 저장하지 않는지' },
  ] },
];
const PRINCIPLES = [
  ['관측 · 모델 · 교육용 구분', '모든 수치에 출처·기준 시각을 붙이고 관측값, 모델 전망, 교육용 시각화를 나눠 표시합니다.'],
  ['DATA UNAVAILABLE', '연결되지 않은 자료는 지어내지 않고 연결 안 됨으로 보여 줍니다.'],
  ['결과는 브라우저에서', '시뮬레이션 결과는 서버에 저장하지 않습니다. 유료 보고서도 내용은 이 기기에만 남습니다.'],
  ['공격 최적화 기능 없음', '여러 지점 비교, 피해 극대화 위치 찾기, 표적 분석 기능은 만들지 않습니다.'],
];
// official publishers for nuclear-security news (links only — no feed is fetched, so nothing is shown as "latest")
const NEWS_SOURCES = [
  { name: 'IAEA 보도자료 (국제원자력기구)', url: 'https://www.iaea.org/newscenter/pressreleases' },
  { name: '원자력안전위원회', url: 'https://www.nssc.go.kr/' },
  { name: 'UN 군축사무국 (UNODA)', url: 'https://disarmament.unoda.org/' },
  { name: 'CTBTO (포괄적핵실험금지조약기구)', url: 'https://www.ctbto.org/' },
];

function Globe() {
  const [on, setOn] = useState(false);
  const auto = typeof window !== 'undefined' && policy().enable3dDefault;
  return (
    <div className={h.globe} data-home-globe>
      {on || auto
        ? <iframe title="3D 지구본 (CesiumJS)" src="/earth/embed" className={h.globeFrame} loading="lazy" allow="fullscreen" />
        : (
          <button type="button" className={h.globeStart} onClick={() => setOn(true)} data-globe-start>
            <span className={h.globeImg} aria-hidden="true"><DuoTile name="earth" size="lg" /></span>
            <span className={h.globeCta}>3D 지구본 불러오기 <small>CesiumJS · 누를 때만 내려받습니다 (데이터 절약)</small></span>
          </button>
        )}
    </div>
  );
}

export default function DashHub() {
  const { theme, toggle } = useDashTheme('light');
  return (
    <DashShell active="hub" theme={theme} onTheme={toggle} subtitle="Analyze Threats. Protect Lives.">
      <main style={{ overflowY: 'auto', minHeight: 0 }} id="main">
        <div className={`${s.portal} ${h.home}`}>
          {/* 2 slogan */}
          <header className={`${h.hero} ${h.heroGrid}`} data-home-hero>
            <div className={h.heroText}>
            <span className={h.edition}><Activity size={12} aria-hidden="true" /> {IS_STATIC ? '정적판 · 일반 웹호스팅' : SITE_OFF ? '경량 서버판 · 결제·뉴스레터 제외' : '서버판 · 전체 기능'}</span>
            <p className={h.kicker}>NUKE AEGIS · 글로벌 AI 핵재난 안전 플랫폼</p>
            <h1 className={h.slogan}>위협을 분석하고,<br />생명을 보호하다.</h1>
            <p className={h.sloganEn} lang="en">Analyze Threats. Protect Lives.</p>
            <p className={h.lead}>핵재난 교육·국민 생존지원(2D 안전 지도)과 핵재난 · 기후위기 · 탄소배출 3D 시뮬레이션을 하나로 묶은 교육·훈련·민방위 대비용 통합 플랫폼</p>
            <div className={h.ctas}>
              <a href="/now/" className={h.btnAlert}>지금 할 일 (긴급 행동 안내)</a>
              <a href="/" className={h.btnPri}>핵재난 시뮬레이션 시작</a>
              <a href="/safe72/diagnosis/" className={h.btnSec}>생존 준비도 진단</a>
            </div>
            <p className={h.note}>시뮬레이션은 교육용 가상 결과이며 공식 재난경보가 아닙니다. 실제 상황에서는 정부 재난문자·방송 안내를 따르세요 · 긴급 119 · 112</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={h.heroArt} src="/img/illust/hero-home.svg" alt="" aria-hidden="true" width={1200} height={800} fetchPriority="high" data-home-illust />
          </header>

          {/* 3 globe + shortcuts */}
          <section className={h.globeWrap} aria-labelledby="h-globe">
            <div>
              <h2 id="h-globe" className={h.h2}>3D 지구본</h2>
              <p className={h.sub}>기존 CesiumJS 지구본을 그대로 씁니다. 화면을 열 때 바로 받지 않고, 누를 때만 불러옵니다.</p>
              <ul className={h.shortcuts}>
                {([['/', '핵재난 시뮬레이터', 'earth'], ['/earth/', '3D 지구 탐색', 'earth'], ['/explosion/', '폭발 시각화', 'flame'], ['/guide/', '2D 안전 지도', 'route']] as const).map(([href, label, ic]) => (
                  <li key={href}><a href={href}><DuoTile name={ic} size="sm" />{label}</a></li>
                ))}
              </ul>
            </div>
            <Globe />
          </section>

          {/* 4 six core services */}
          <section aria-labelledby="h-core" data-home-core>
            <h2 id="h-core" className={h.h2}>핵심 서비스</h2>
            <div className={h.coreGrid}>
              {CORE.map((c) => (
                <a key={c.title} href={c.href} className={h.coreCard} data-core={c.icon}>
                  <DuoTile name={c.icon} size="lg" />
                  <b>{c.title}</b>
                  <small>{c.text}</small>
                </a>
              ))}
            </div>
          </section>

          {/* 5 news + 6 shelters */}
          <section className={h.split} aria-label="뉴스와 대피시설">
            <div className={h.card} data-home-news>
              <div className={h.cardHead}><DuoTile name="newspaper" /><div><h2 className={h.h3}>글로벌 핵안보 뉴스</h2><p className={h.sub}>뉴스 피드는 아직 연결되지 않았습니다. 기사를 지어내지 않고 공식 기관 발표로 바로 연결합니다.</p></div></div>
              <ul className={h.linkList}>{NEWS_SOURCES.map((n) => <li key={n.url}><a href={n.url} target="_blank" rel="noopener noreferrer">{n.name} <span aria-hidden="true">↗</span><span className="sr-only"> (새 창)</span></a></li>)}</ul>
              <p className={h.fine}>국가별 공개 핵안보 정보는 <a href="/nuclear/">08 핵재난 관제</a>, 공개 재난 이벤트는 {IS_STATIC ? '서버판 통합 상황실' : <a href="/monitor/">통합 상황실</a>}에서 출처·갱신 시각과 함께 볼 수 있습니다.</p>
            </div>
            <div className={h.card} data-home-shelter>
              <div className={h.cardHead}><DuoTile name="shieldCheck" /><div><h2 className={h.h3}>핵대피시설 안내</h2><p className={h.sub}>가까운 민방위 대피시설을 찾고 길찾기로 연결합니다.</p></div></div>
              <p className={h.safeNote}><b>확인</b> 민방위 대피시설(지하주차장·지하철역 등)은 핵폭발 방호 성능이 검증된 핵벙커가 아닙니다. 공식 검증 자료가 있는 시설만 따로 표시하고, 실시간 개방·수용 현황은 ‘미확인’으로 보여 줍니다.</p>
              <div className={h.ctas}><a href="/safe72/shelters/" className={h.btnSafe}>대피시설 찾기</a><a href="/guide/#shelters" className={h.btnSec}>안전 지도에서 보기</a></div>
            </div>
          </section>

          {/* 7 SAFE72 */}
          <section className={h.card} aria-labelledby="h-safe72" data-home-safe72>
            <div className={h.cardHead}><DuoTile name="backpack" /><div><h2 id="h-safe72" className={h.h3}>SAFE72 생존 준비</h2><p className={h.sub}>당신의 가족은 지금 72시간을 버틸 준비가 되어 있나요?</p></div></div>
            <div className={h.miniGrid}>
              {[['/safe72/diagnosis/', '생존 준비도 진단', '50문항 · 100점 자체 점검'], ['/safe72/builder/', '나만의 생존배낭', '가족 맞춤 수량·무게'], ['/safe72/library/', '무료 자료 20종', '체크리스트 · 연락망 PDF'], ['/safe72/nuclear/', '핵·방사능 대비', '들어가고, 머물고, 듣기']].map(([href, t, d]) => (
                <a key={href} href={href} className={h.mini}><b>{t}</b><small>{d}</small></a>
              ))}
            </div>
          </section>

          {/* 8 reports */}
          <section className={h.card} aria-labelledby="h-report" data-home-report>
            <div className={h.cardHead}><DuoTile name="fileChart" /><div><h2 id="h-report" className={h.h3}>AI 분석 보고서</h2><p className={h.sub}>지금 쓸 수 있는 보고서와 상태를 그대로 표시합니다.</p></div></div>
            <ul className={h.statusList}>
              <li><span className={h.okTag}>사용 가능</span> 교육 보고서 PDF·Word — 안전 지도에서 브라우저가 직접 생성 (<a href="/guide/#report">열기</a>)</li>
              <li><span className={h.okTag}>사용 가능</span> SAFE72 진단 결과 PDF·배낭 구성표 PDF (<a href="/safe72/diagnosis/">열기</a>)</li>
              <li><span className={h.offTag}>{IS_STATIC ? '서버판 전용' : '설정 필요'}</span> 대시보드 분석 보고서(건당 3,000원) — 결제 서버가 있는 서버판에서만</li>
              <li><span className={h.aiTag}>AI · 꺼짐</span> 상황실 AI 상황보고서 — ZERO COST MODE에서는 외부 AI를 쓰지 않습니다. 규칙 기반 결과를 AI로 표시하지 않습니다.</li>
            </ul>
          </section>

          {/* existing hub content (kept) */}
          <section aria-labelledby="h-menu12" data-menu12>
            <h2 id="h-menu12" className={h.h2}>통합 메뉴 01–12 <small className={h.sub}>NUKE AEGIS 2.0 안전 지도 + 4.0 시뮬레이션·대시보드</small></h2>
            <div className={h.menuGrid}>
              {MENU_12.map((m) => (IS_STATIC && m.server
                ? <span key={m.n} className={`${h.menuTile} ${h.menuOff}`} aria-disabled="true" title="서버판에서만 제공"><DuoTile name={MENU_ICON[m.n]} /><span><small className={h.num}>{m.n}</small><b>{m.label}</b><small>서버판(Oracle 보조 서버)에서 제공</small></span></span>
                : <a key={m.n} href={m.href} className={h.menuTile} data-menu12={m.n}><DuoTile name={MENU_ICON[m.n]} /><span><small className={h.num}>{m.n}</small><b>{m.label}</b><small>{m.note}</small></span></a>))}
            </div>
          </section>

          <section aria-labelledby="h-main">
            <h2 id="h-main" className={h.h2}>대시보드</h2>
            <div className={s.mainCards}>
              {MAIN.map((c) => { const I = c.icon; return (
                <a key={c.href} href={c.href} className={s.hubCard} data-hub={c.href}>
                  <img src={c.img} alt="" loading="lazy" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                  <span className={s.badge} style={{ justifySelf: 'start' }}>{c.tag}</span>
                  <b style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 19, color: c.color }}><I size={22} aria-hidden="true" />{c.title}</b>
                  <span className={s.muted} style={{ fontSize: 13.5 }}>{c.text}</span>
                </a>); })}
            </div>
          </section>

          {GROUPS.map((g) => (
            <section key={g.title} aria-label={g.title}>
              <h2 className={h.h2}>{g.title} <small className={h.sub}>{g.sub}</small></h2>
              <div className={s.tiles}>
                {g.items.filter((it) => !(IS_STATIC && it.server) && !(SITE_OFF && it.site)).map((it) => { const I = it.icon; return (
                  <a key={it.href} href={it.href} className={s.tile} data-portal={it.href}>
                    <I size={20} aria-hidden="true" />
                    <span><b>{it.title}</b><small>{it.text}</small></span>
                  </a>); })}
              </div>
            </section>
          ))}

          <section className={s.panel} aria-label="데이터 원칙">
            <h2 className={h.h2} style={{ marginTop: 0 }}>데이터 원칙</h2>
            <div className={s.principles}>{PRINCIPLES.map(([t, d]) => <div key={t}><b>{t}</b><p className={s.muted}>{d}</p></div>)}</div>
          </section>

          {/* 10 footer (9: no sponsorship / partnership area existed before, so none is invented) */}
          <div className={h.footerWrap} data-home-footer>
            <SiteFooter>
              <nav className={h.footLinks} aria-label="푸터 메뉴"><a href="/safe72/">SAFE72</a><a href="/guide/">안전 지도</a><a href="/science/">과학정보</a><a href="/encyclopedia/">핵무기 백과사전</a>{!SITE_OFF && <a href="/monitor/admin/site">운영자</a>}</nav>
              <p className={h.fine}>교육·훈련용 공익 플랫폼입니다. 실제 비상 시에는 정부·지자체 공식 안내를 따르세요. 긴급 신고 119 · 112</p>
              <p className={h.fine}>자료: NASA GISTEMP · NOAA GML · IPCC AR6 · Global Carbon Budget / Our World in Data · Open-Meteo (CC BY 4.0) · LANL · Britannica · 지도 © OpenStreetMap contributors · 글꼴 Pretendard·Inter (SIL OFL 1.1)</p>
            </SiteFooter>
          </div>
        </div>
        <MobileTabBar active="home" />
      </main>
    </DashShell>
  );
}
