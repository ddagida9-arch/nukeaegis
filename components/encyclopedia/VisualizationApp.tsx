'use client';
// 핵폭발 위력 시각화 (/visualization) — v5.9.0. Seven sections (지시서 2 §03) + the cinematic education mode.
// The two operator images and two operator videos are labelled as educational re-creations, never as real photos.
// No function here computes a destruction range or an effect on any real place (지시서 2 §04).
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Clapperboard, Info, Pause, Play, RotateCcw } from 'lucide-react';
import DisplaySettings from '@/components/safety/DisplaySettings';
import MobileTabBar from '@/components/brand/MobileTabBar';
import { SiteFooter } from '@/components/brand/Social';
import { UI, VIS_SECTIONS, WEAPONS } from '@/lib/encyclopedia';
import { HazardGrid, ImmediateActions, NxPicture, SourceLinks, SurvivalGrid, WeaponCard, WeaponModal, YieldCompare, ZoomView, useEncLang } from './parts';
import type { Quality } from './Nuclear3D';
import s from './enc.module.css';

const Cinematic = dynamic(() => import('./Cinematic'), { ssr: false });
const Nuclear3D = dynamic(() => import('./Nuclear3D'), { ssr: false, loading: () => <div style={{ height: 420, display: 'grid', placeItems: 'center', background: '#0b1220', color: '#94a3b8', borderRadius: 12 }}>3D 장면 불러오는 중…</div> });
type Slug = (typeof VIS_SECTIONS)[number]['slug'];
const EDU = <span className={s.badgeEdu}>교육용 재현</span>;

export default function VisualizationApp() {
  const [lang, toggleLang] = useEncLang();
  const t = UI[lang];
  const [tab, setTab] = useState<Slug>('compare');
  const [cine, setCine] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [zoom, setZoom] = useState<null | 'air' | 'surface'>(null);
  const [p3, setP3] = useState({ playing: false, key: 0, quality: 'low' as Quality, flash: true, motion: false });

  useEffect(() => {
    const h = location.hash.replace('#', '') as Slug;
    if (VIS_SECTIONS.some((x) => x.slug === h)) setTab(h);
    if (new URLSearchParams(location.search).get('cinema') === '1') setCine(true);
    const rm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const mobile = window.matchMedia?.('(max-width: 760px)').matches || (navigator.hardwareConcurrency || 4) <= 4;
    setP3((p) => ({ ...p, motion: !!rm, quality: mobile ? 'low' : 'high' }));
  }, []);
  const pick = (x: Slug) => { setTab(x); history.replaceState(null, '', `#${x}`); };
  const main5 = WEAPONS.filter((w) => ['littleboy', 'fatman', 'hbomb', 'tsar', 'hwasan31'].includes(w.id));

  return (
    <div className={s.page} lang={lang}>
      <header className={s.top}>
        <Link href="/explosion/" className={s.back}><ArrowLeft size={16} aria-hidden="true" />폭발 시각화</Link>
        <h1>{t.vis}<small>NUCLEAR EXPLOSION VISUALIZATION</small></h1>
        <span className={s.spacer} />
        <Link href="/encyclopedia/" className={s.navLink}><BookOpen size={16} aria-hidden="true" />{t.enc}</Link>
        <button type="button" className={s.langBtn} onClick={toggleLang}>{t.lang}</button>
        <DisplaySettings />
      </header>
      <nav className={s.sub} aria-label={`${t.vis} 하위 메뉴`}>
        {VIS_SECTIONS.map((x, i) => <button key={x.slug} type="button" aria-pressed={tab === x.slug} onClick={() => pick(x.slug)} data-vis-tab={x.slug}><b>{String(i + 1).padStart(2, '0')}</b>{lang === 'en' ? x.en : x.ko}</button>)}
      </nav>
      <main className={s.main}>
        <section className={s.hero}>
          <h2>핵폭발은 어떻게 일어나고, 나는 어떻게 대비할까요?</h2>
          <p>공개된 위력 정보와 교육용 재현 이미지·영상, 가상 3D 장면으로 핵폭발의 과정과 위험을 이해하고 생존 행동을 익힙니다.</p>
          <div className={s.tags} style={{ marginTop: 8 }}>
            <button type="button" className={s.btnPri} onClick={() => setCine(true)} data-open-cinema><Clapperboard size={18} aria-hidden="true" />시네마틱 교육 모드 시작</button>
            <Link className={s.btn} href="/encyclopedia/survival/">핵재난 행동요령</Link>
          </div>
        </section>
        <p className={s.notice}><Info size={16} aria-hidden="true" />이 메뉴의 이미지·영상·3D 장면은 실제 핵폭발 사진이나 검증된 물리 시뮬레이션이 아닌 <b>교육용 재현</b>입니다. 그림의 크기와 장면의 시간은 실제 피해 규모나 진행 시간을 나타내지 않으며, 특정 장소의 피해 범위를 계산하는 기능은 없습니다.</p>

        {tab === 'compare' && <>
          <section className={s.sec} aria-labelledby="v1"><h2 id="v1">핵무기 위력 비교</h2>
            <p className={s.fine}>카드를 누르면 공개된 위력, 역사, 출처와 검증 여부, 안전교육, 공중폭발·버섯구름 이미지를 볼 수 있습니다.</p>
            <div className={s.cards}>{main5.map((w) => <WeaponCard key={w.id} w={w} lang={lang} onOpen={setOpen} />)}</div>
          </section>
          <section className={s.sec} aria-labelledby="v1b"><h2 id="v1b">에너지 규모 비교 (1 kt – 50 Mt)</h2><YieldCompare lang={lang} onOpenWeapon={setOpen} /></section>
        </>}

        {tab === 'airburst' && <section className={s.sec} aria-labelledby="v2">
          <h2 id="v2">공중폭발 이미지</h2>
          <figure className={s.figure}><NxPicture name="airburst" full={1672} alt="황혼의 강변 도시 위 하늘에서 강한 섬광과 화구가 생기는 교육용 재현 이미지" eager onClick={() => setZoom('air')} />
            <figcaption>{EDU}운영자 제공 이미지 · 원본 1672×941 (확대 처리 없음) · 눌러서 크게 보기</figcaption></figure>
          <div className={s.two}>
            <figure className={s.figure}><video src="/video/airburst-fireball.mp4" poster="/video/airburst-fireball-poster.webp" controls muted playsInline preload="none" aria-label="도시 상공 화구 형성 교육용 재현 영상 (6초)" />
              <figcaption>{EDU}화구 형성 영상 (6초, 소리 꺼짐으로 시작) · 운영자 제공</figcaption></figure>
            <div className={s.box}>
              <h3>공중폭발이란</h3>
              <ul>
                <li>지면에 닿지 않는 높이에서 터지는 핵폭발입니다.</li>
                <li>섬광과 열복사, 충격파가 넓은 지역에 영향을 줍니다.</li>
                <li>화구가 땅에 닿지 않으면 지표폭발보다 국지적 낙진이 적다고 알려져 있습니다. 그래도 방사성 물질은 생기므로 실내 대피가 필요합니다.</li>
              </ul>
              <span className={`${s.lbl} ${s.act}`}>섬광을 보았다면</span>
              <ul><li>보지 말고 즉시 엎드리기 · 창문에서 멀리</li><li>충격파가 지나면 건물 안쪽·지하로</li></ul>
            </div>
          </div>
          <SourceLinks ids={['glasstone', 'dobongEmergency']} compact />
        </section>}

        {tab === 'surface' && <section className={s.sec} aria-labelledby="v3">
          <h2 id="v3">지표면 폭발 교육</h2>
          <figure className={s.figure}><NxPicture name="surfaceburst" full={1672} alt="도심에서 섬광과 함께 거대한 버섯구름과 먼지가 퍼지는 교육용 재현 이미지" eager onClick={() => setZoom('surface')} />
            <figcaption>{EDU}운영자 제공 이미지 · 원본 1672×941 (확대 처리 없음) · 눌러서 크게 보기</figcaption></figure>
          <div className={s.tableWrap}><table className={s.table}>
            <thead><tr><th scope="col">구분</th><th scope="col">공중폭발</th><th scope="col">지표면(지면) 폭발</th></tr></thead>
            <tbody>
              <tr><td>화구와 땅</td><td>화구가 땅에 닿지 않음</td><td>화구가 땅에 닿아 흙·잔해를 끌어올림</td></tr>
              <tr><td>국지적 낙진</td><td>상대적으로 적음</td><td>많음 — 바람 부는 쪽으로 오염이 넓게 퍼질 수 있음</td></tr>
              <tr><td>땅의 흔적</td><td>뚜렷한 구덩이 없음</td><td>구덩이(크레이터)가 생길 수 있음</td></tr>
              <tr><td>가장 중요한 행동</td><td colSpan={2}>섬광 → 엎드리기 → 충격파 후 실내·지하 대피 → 머무르며 안내 듣기</td></tr>
            </tbody>
          </table></div>
          <p className={s.fine}>정성적 비교입니다. 실제 결과는 위력·높이·지형·날씨에 따라 크게 달라집니다.</p>
          <SourceLinks ids={['glasstone']} compact />
        </section>}

        {tab === 'mushroom' && <section className={s.sec} aria-labelledby="v4">
          <h2 id="v4">버섯구름 형성</h2>
          <div className={s.two}>
            <figure className={s.figure}><video src="/video/mushroom-shockwave.mp4" poster="/video/mushroom-shockwave-poster.webp" controls muted playsInline preload="none" aria-label="버섯구름과 충격파 교육용 재현 영상 (6초)" />
              <figcaption>{EDU}버섯구름·충격파 영상 (6초, 소리 꺼짐으로 시작) · 운영자 제공</figcaption></figure>
            <div style={{ display: 'grid', gap: 8 }}>
              <h3>어떻게 생기나요?</h3>
              <ol className={s.steps}>
                <li>폭발로 생긴 아주 뜨거운 공기(화구)가 가벼워져 빠르게 떠오릅니다.</li>
                <li>떠오르는 화구가 아래의 공기와 흙·먼지를 빨아올려 &lsquo;기둥&rsquo;을 만듭니다.</li>
                <li>위로 올라간 공기는 식으면서 옆으로 퍼지고 말려 &lsquo;버섯 갓&rsquo; 모양이 됩니다.</li>
                <li>먼지에 붙은 방사성 물질이 바람을 타고 떨어지는 것이 낙진입니다.</li>
              </ol>
              <p className={s.warnBox}>버섯구름의 높이와 폭은 위력·폭발 높이·대기 상태에 따라 크게 달라 하나의 값으로 정할 수 없습니다. 이 사이트는 구름 크기를 확정 수치로 표시하지 않습니다.</p>
            </div>
          </div>
          <SourceLinks ids={['glasstone']} compact />
        </section>}

        {tab === '3d' && <section className={s.sec} aria-labelledby="v5">
          <h2 id="v5">3D 핵폭발 시각화 <span className={s.tag} data-tone="warn">가상 환경</span></h2>
          <p className={s.fine}>실제 지도·좌표·도시와 분리된 가상의 지면입니다. 끌어서 360도 돌려 보고, 휠·두 손가락으로 확대·축소하세요. 크기와 시간은 교육용 연출입니다.</p>
          <div className={s.cmpTools}>
            <button type="button" className={s.btnPri} onClick={() => setP3((p) => ({ ...p, playing: !p.playing }))} data-3d-play>{p3.playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}{p3.playing ? '일시정지' : '재생'}</button>
            <button type="button" className={s.btn} onClick={() => setP3((p) => ({ ...p, key: p.key + 1, playing: true }))}><RotateCcw size={16} aria-hidden="true" />처음부터</button>
            <label className={s.btn}><input type="checkbox" checked={p3.flash} onChange={(e) => setP3((p) => ({ ...p, flash: e.target.checked }))} /> 섬광 감소</label>
            <label className={s.btn}><input type="checkbox" checked={p3.motion} onChange={(e) => setP3((p) => ({ ...p, motion: e.target.checked }))} /> 애니메이션 감소</label>
            <label className={s.btn}>그래픽 품질 <select value={p3.quality} onChange={(e) => setP3((p) => ({ ...p, quality: e.target.value as Quality }))}><option value="low">저사양</option><option value="high">고품질</option></select></label>
          </div>
          <Nuclear3D playing={p3.playing} restartKey={p3.key} quality={p3.quality} flashReduce={p3.flash} reduceMotion={p3.motion} height={440} />
          <p className={s.fine}>재생을 눌러야 시작합니다. 섬광 감소는 기본으로 켜져 있습니다. 화면이 느리면 저사양을 고르세요(자동으로 해상도를 낮추기도 합니다).</p>
        </section>}

        {tab === 'hazards' && <>
          <section className={s.sec} aria-labelledby="v6"><h2 id="v6">핵재난 피해 특성</h2><HazardGrid lang={lang} /><SourceLinks ids={['glasstone', 'cdcWhatToDo', 'dobongNuclear']} compact /></section>
          <section className={s.sec}><h2>핵폭발 시 즉시 행동</h2><ImmediateActions /></section>
        </>}

        {tab === 'survival' && <section className={s.sec} aria-labelledby="v7">
          <h2 id="v7">생존 및 대피 행동요령</h2>
          <p className={s.warnBox}>실제 상황에서는 민방위 경보와 정부·지자체의 공식 지시를 가장 먼저 따르세요.</p>
          <SurvivalGrid />
          <SourceLinks ids={['cdcWhatToDo', 'dobongNuclear', 'safekorea']} compact />
        </section>}
      </main>
      <SiteFooter />
      <MobileTabBar active="home" />
      {open && <WeaponModal id={open} lang={lang} onClose={() => setOpen(null)} showImages />}
      {zoom && <ZoomView src={zoom === 'air' ? '/img/nx/airburst-1672.webp' : '/img/nx/surfaceburst-1672.webp'} alt={zoom === 'air' ? '공중폭발 교육용 재현 이미지' : '지표면 폭발과 버섯구름 교육용 재현 이미지'} onClose={() => setZoom(null)} />}
      {cine && <Cinematic onExit={() => { setCine(false); if (location.search.includes('cinema=1')) history.replaceState(null, '', location.pathname + location.hash); }} />}
    </div>
  );
}
