'use client';
// Shared parts of 핵무기 백과사전 and 핵폭발 위력 시각화: cards, the detail dialog, the yield comparison,
// hazard / survival / science blocks. Everything reads lib/encyclopedia (JSON data with sources).
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CloudRain, Flame, Radiation, Wind, Zap, ZoomIn, ZoomOut, RotateCcw, ExternalLink } from 'lucide-react';
import {
  CATEGORY, HAZARDS, HIROSHIMA_KT, RELIABILITY, SCIENCE, SOURCES, SURVIVAL, UI, YIELD_LEVELS, classOf, fmtJ, fmtKt, fmtTnt, weapon,
  type Lang, type Reliability, type Weapon,
} from '@/lib/encyclopedia';
import s from './enc.module.css';

const LANG_KEY = 'aegis-enc-lang';
export function useEncLang(): [Lang, () => void] {
  const [lang, setLang] = useState<Lang>('ko');
  useEffect(() => { try { if (localStorage.getItem(LANG_KEY) === 'en') setLang('en'); } catch { /* storage blocked */ } }, []);
  const toggle = useCallback(() => setLang((l) => { const n = l === 'ko' ? 'en' : 'ko'; try { localStorage.setItem(LANG_KEY, n); } catch { /* */ } return n; }), []);
  return [lang, toggle];
}

export function RelTag({ r, lang }: { r: Reliability; lang: Lang }) {
  const x = RELIABILITY[r];
  return <span className={s.tag} data-tone={x.tone} title={x.desc} data-rel={r}>{lang === 'en' ? x.en : x.ko}</span>;
}
export function CatTag({ c, lang }: { c: Weapon['category']; lang: Lang }) {
  return <span className={s.tag} data-tone="cat" data-cat={c}>{lang === 'en' ? CATEGORY[c].en : CATEGORY[c].ko}</span>;
}
export function SourceLinks({ ids, compact = false }: { ids: string[]; compact?: boolean }) {
  return (
    <ul className={s.srcList} data-sources>
      {ids.map((id) => { const x = SOURCES[id]; if (!x) return null; return (
        <li key={id}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.org}</a>{compact ? '' : <>, 「{x.title}」</>}, {x.date} <span className={s.fine}>· {x.kind}</span></li>
      ); })}
    </ul>
  );
}

/** Responsive picture for the operator images converted to AVIF + WebP (640 / 1280 / original width). */
export function NxPicture({ name, full, alt, eager = false, onClick }: { name: string; full: number; alt: string; eager?: boolean; onClick?: () => void }) {
  const set = (ext: string) => `/img/nx/${name}-640.${ext} 640w, /img/nx/${name}-1280.${ext} 1280w, /img/nx/${name}-${full}.${ext} ${full}w`;
  return (
    <picture>
      <source type="image/avif" srcSet={set('avif')} sizes="(max-width: 760px) 100vw, 760px" />
      <source type="image/webp" srcSet={set('webp')} sizes="(max-width: 760px) 100vw, 760px" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/img/nx/${name}-1280.webp`} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" width={1280} height={Math.round((1280 * 941) / 1672)} onClick={onClick} style={onClick ? { cursor: 'zoom-in' } : undefined} />
    </picture>
  );
}

export function ZoomView({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className={s.zoomFull} role="dialog" aria-modal="true" aria-label={`${alt} 확대 보기`} onClick={onClose} data-zoom-view>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} />
    </div>
  );
}

export function WeaponCard({ w, lang, onOpen }: { w: Weapon; lang: Lang; onOpen: (id: string) => void }) {
  const t = UI[lang];
  return (
    <article className={s.card} data-weapon={w.id}>
      <button type="button" className={s.cardImgBtn} onClick={() => onOpen(w.id)} aria-label={`${lang === 'en' ? w.en : w.ko} ${t.detail}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={w.img} alt={w.imgAlt} loading="lazy" decoding="async" width={400} height={300} />
      </button>
      <div className={s.cardBody}>
        <div className={s.tags}><CatTag c={w.category} lang={lang} /><RelTag r={w.reliability} lang={lang} /></div>
        <h3>{lang === 'en' ? w.en : w.ko}<small>{lang === 'en' ? w.ko : w.en}</small></h3>
        <dl className={s.kv}>
          <dt>{t.country}</dt><dd>{lang === 'en' ? w.countryEn : w.country}</dd>
          <dt>{t.kind}</dt><dd>{w.kind}</dd>
          <dt>{t.yield}</dt><dd data-yield>{w.yield.text}</dd>
        </dl>
        <button type="button" className={s.cardBtn} onClick={() => onOpen(w.id)} data-open={w.id}>{t.detail}</button>
      </div>
    </article>
  );
}

export function WeaponModal({ id, lang, onClose, showImages = false }: { id: string; lang: Lang; onClose: () => void; showImages?: boolean }) {
  const w = weapon(id);
  const t = UI[lang];
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(false);
  const [pic, setPic] = useState<null | 'air' | 'cloud'>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('button')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !zoom && !pic) onClose();
      if (e.key === 'Tab' && box.current) {
        const f = box.current.querySelectorAll<HTMLElement>('button, a[href]'); if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); prev?.focus?.(); };
  }, [onClose, zoom, pic]);
  if (!w) return null;
  return (
    <div className={s.backdrop} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={s.modal} role="dialog" aria-modal="true" aria-labelledby="wm-h" ref={box} data-weapon-modal={w.id}>
        <button type="button" className={s.x} onClick={onClose} aria-label={t.close}>×</button>
        <div className={s.modalImg}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={w.img} alt={w.imgAlt} onClick={() => setZoom(true)} />
          <span className={s.fine}>{t.image}: {w.imgSource}. 외형만 나타낸 교육용 그림이며 내부 구조는 표시하지 않습니다. 눌러서 크게 보기.</span>
          <div className={s.tags}><CatTag c={w.category} lang={lang} /><RelTag r={w.reliability} lang={lang} /></div>
        </div>
        <div className={s.modalBody}>
          <h2 id="wm-h">{lang === 'en' ? w.en : w.ko}<small>{lang === 'en' ? w.ko : w.en} · {lang === 'en' ? w.countryEn : w.country}</small></h2>
          <p>{w.summary}</p>
          {w.category === 'delivery' && <p className={s.warnBox}>미사일은 탄두를 나르는 <b>운반체</b>입니다. 미사일 종류만으로 실린 핵탄두의 위력을 정할 수 없습니다.</p>}
          <h3>{t.yield}</h3>
          <p data-yield>{w.yield.text}{w.yield.status !== 'na' && <> <RelTag r={w.yield.status as Reliability} lang={lang} /></>}</p>
          {w.yield.note && <p className={s.fine}>{w.yield.note}</p>}
          {w.yield.kt != null && <p className={s.fine}>에너지 환산: {fmtTnt(w.yield.kt)} = {fmtJ(w.yield.kt)} · NUKE AEGIS 교육용 분류 &lsquo;{classOf(w.yield.kt).ko}&rsquo;</p>}
          {!!w.facts?.length && <><h3>{t.facts}</h3><dl className={s.kv}>{w.facts.flatMap((f) => [<dt key={f.k + 'k'}>{f.k}</dt>, <dd key={f.k + 'v'}>{f.v}</dd>])}</dl></>}
          <h3>{t.history}</h3>
          <ul className={s.timeline}>{w.history.map((h) => <li key={h.date + h.text}><b>{h.date}</b><span>{h.text}</span></li>)}</ul>
          <h3>{t.safety}</h3>
          <ul className={s.list}>{w.safety.map((x) => <li key={x}>{x}</li>)}</ul>
          <div className={s.tags}>
            <Link className={s.cardBtn} href="/encyclopedia/survival/">핵재난 생존 및 대피 보기</Link>
            {showImages && <><button type="button" className={s.cardBtn} onClick={() => setPic('air')} data-pic="air">공중폭발 이미지 보기</button><button type="button" className={s.cardBtn} onClick={() => setPic('cloud')} data-pic="cloud">버섯구름 이미지 보기</button></>}
          </div>
          {showImages && <p className={s.fine}>두 이미지는 이 무기의 실제 사진이 아니라 핵폭발 일반을 보여 주는 교육용 재현 이미지입니다.</p>}
          <h3>{t.reliability}</h3>
          <p className={s.fine}>{RELIABILITY[w.reliability].ko} — {RELIABILITY[w.reliability].desc}</p>
          <h3>{t.sources}</h3>
          <SourceLinks ids={w.sources} />
          <p className={s.fine}>{t.updated}: {w.lastVerified}</p>
        </div>
      </div>
      {zoom && <ZoomView src={w.img} alt={w.imgAlt} onClose={() => setZoom(false)} />}
      {pic && <ZoomView src={pic === 'air' ? '/img/nx/airburst-1672.webp' : '/img/nx/surfaceburst-1672.webp'} alt={pic === 'air' ? '공중폭발 교육용 재현 이미지' : '버섯구름 교육용 재현 이미지'} onClose={() => setPic(null)} />}
    </div>
  );
}

/** Concept mushroom cloud — a symbol whose size follows log10(energy); NOT a cloud height or damage size. */
function Mushroom({ kt, sel }: { kt: number; sel: boolean }) {
  const h = 46 + 30 * Math.log10(kt);         // 46 px at 1 kt … ~187 px at 50 Mt
  const capW = h * 0.62, capH = h * 0.3, stemW = Math.max(6, h * 0.09);
  const fill = sel ? '#f97316' : '#fb923c';
  return (
    <svg width={capW + 8} height={h + 6} viewBox={`0 0 ${capW + 8} ${h + 6}`} aria-hidden="true">
      <ellipse cx={(capW + 8) / 2} cy={h + 2} rx={capW * 0.42} ry={4} fill="#94a3b8" opacity=".5" />
      <rect x={(capW + 8) / 2 - stemW / 2} y={capH * 0.8} width={stemW} height={h - capH * 0.8} rx={stemW / 2} fill={fill} opacity=".75" />
      <ellipse cx={(capW + 8) / 2} cy={capH * 0.65} rx={capW / 2} ry={capH * 0.62} fill={fill} />
      <ellipse cx={(capW + 8) / 2} cy={capH * 0.9} rx={capW * 0.36} ry={capH * 0.32} fill="#fdba74" />
    </svg>
  );
}

export function YieldCompare({ lang, onOpenWeapon }: { lang: Lang; onOpenWeapon?: (id: string) => void }) {
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState(15);
  const cur = YIELD_LEVELS.find((l) => l.kt === sel)!;
  const max = Math.log10(50000) + 1;
  return (
    <div style={{ display: 'grid', gap: 12 }} data-yield-compare>
      <p className={s.warnBox}>그림의 크기는 <b>에너지(로그 눈금)를 비교하기 위한 상징</b>입니다. 실제 버섯구름의 높이·폭이나 피해 범위가 아닙니다. 버섯구름의 모양과 크기는 폭발 높이·기상·지형에 따라 크게 달라져 하나의 값으로 정할 수 없습니다.</p>
      <div className={s.cmpTools}>
        <button type="button" className={s.btn} onClick={() => setZoom((z) => Math.min(2, +(z + 0.25).toFixed(2)))} aria-label="확대"><ZoomIn size={16} aria-hidden="true" />확대</button>
        <button type="button" className={s.btn} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="축소"><ZoomOut size={16} aria-hidden="true" />축소</button>
        <button type="button" className={s.btn} onClick={() => setZoom(1)}><RotateCcw size={16} aria-hidden="true" />원래 크기</button>
        <span className={s.fine}>배율 {Math.round(zoom * 100)}% · 휴대폰에서는 옆으로 밀어 보세요</span>
      </div>
      <div className={s.cmpScroll} tabIndex={0} aria-label="위력별 개념 버섯구름 비교 (가로 스크롤)">
        <div className={s.cmpRow} style={{ transform: `scale(${zoom})`, width: zoom !== 1 ? `${100 / zoom}%` : undefined }}>
          {YIELD_LEVELS.map((l) => (
            <div key={l.kt} className={s.cmpItem} data-sel={l.kt === sel ? '1' : '0'} data-kt={l.kt}>
              <button type="button" onClick={() => setSel(l.kt)} aria-pressed={l.kt === sel} aria-label={`${fmtKt(l.kt)} 선택`}><Mushroom kt={l.kt} sel={l.kt === sel} /></button>
              <b>{fmtKt(l.kt)}</b>
              <small>{l.example ? l.example.label.split(' (')[0] : ' '}</small>
            </div>
          ))}
        </div>
      </div>
      <div className={s.box} data-yield-detail aria-live="polite">
        <h3>{fmtKt(sel)} <span className={s.fine}>· NUKE AEGIS 교육용 분류 &lsquo;{classOf(sel).ko}&rsquo;</span></h3>
        <dl className={s.kv}>
          <dt>TNT 환산</dt><dd>{fmtTnt(sel)}</dd>
          <dt>에너지</dt><dd>{fmtJ(sel)}</dd>
          <dt>히로시마(약 15 kt) 대비</dt><dd>약 {(sel / HIROSHIMA_KT).toLocaleString('ko-KR', { maximumFractionDigits: sel < 15 ? 2 : 0 })}배의 에너지</dd>
          <dt>역사적 사례</dt><dd>{cur.example ? <>{cur.example.label} <RelTag r={cur.example.status} lang={lang} /></> : '이 값에 해당하는 확인된 대표 사례를 표시하지 않음'}</dd>
        </dl>
        {cur.example && <SourceLinks ids={[cur.example.src]} compact />}
        {cur.example?.weapon && onOpenWeapon && <button type="button" className={s.cardBtn} onClick={() => onOpenWeapon(cur.example!.weapon!)}>{weapon(cur.example.weapon)?.ko} 정보 보기</button>}
      </div>
      <div className={s.bars} aria-label="위력별 에너지 (로그 눈금 막대)">
        {YIELD_LEVELS.map((l) => (
          <div key={l.kt} className={s.barRow}>
            <b>{fmtKt(l.kt)}</b>
            <span className={s.barTrack}><span className={s.barFill} style={{ width: `${((Math.log10(l.kt) + 1) / max) * 100}%` }} /></span>
            <small>{fmtTnt(l.kt)}</small>
          </div>
        ))}
      </div>
      <p className={s.fine}>막대는 로그 눈금입니다. 칸이 한 단계 길어질 때마다 에너지는 10배가 됩니다. 1 kt = TNT 1,000톤 = 4.184 × 10^12 J(정의값, NIST SP 811). 위력이 10배 커져도 피해 면적이 10배가 되는 것은 아니며, 인명·시설 피해는 폭발 높이·건물·기상·대피 여부에 따라 크게 달라집니다.</p>
      <SourceLinks ids={['nist811', 'lanl8819', 'bulletinTsar', 'britannicaTsar']} compact />
    </div>
  );
}

const HZ_ICON = { wind: Wind, flame: Flame, radiation: Radiation, cloud: CloudRain, zap: Zap } as const;
export function HazardGrid({ lang }: { lang: Lang }) {
  return (
    <div className={s.grid3} data-hazards>
      {HAZARDS.map((h) => { const I = HZ_ICON[h.icon]; return (
        <article key={h.id} className={s.box} id={`hz-${h.id}`} data-hazard={h.id}>
          <h3><I size={20} aria-hidden="true" />{lang === 'en' ? h.en : h.ko}</h3>
          <span className={s.lbl}>발생 개념</span><p>{h.concept}</p>
          <span className={s.lbl}>사람과 생활환경에 미치는 영향</span><ul>{h.effects.map((x) => <li key={x}>{x}</li>)}</ul>
          <span className={`${s.lbl} ${s.act}`}>국민행동요령 · 방호 방법</span><ul>{h.actions.map((x) => <li key={x}>{x}</li>)}</ul>
          {'note' in h && h.note && <p className={s.fine}>{h.note}</p>}
        </article>
      ); })}
    </div>
  );
}

export function SurvivalGrid() {
  return (
    <div className={s.grid3} data-survival>
      {SURVIVAL.map((x) => (
        <article key={x.ko} className={s.box}>
          <h3>{x.ko}</h3>
          <ul>{x.items.map((i) => <li key={i}>{i}</li>)}</ul>
          {x.link && (x.link.href.startsWith('http')
            ? <a className={s.linkBtn} href={x.link.href} target="_blank" rel="noopener noreferrer">{x.link.label}<ExternalLink size={14} aria-hidden="true" /></a>
            : <Link className={s.linkBtn} href={x.link.href}>{x.link.label}</Link>)}
        </article>
      ))}
    </div>
  );
}

export function ImmediateActions() {
  const [z, setZ] = useState(false);
  return (
    <div className={s.two}>
      <figure className={s.figure}>
        <NxPicture name="immediate-actions" full={1402} alt="핵폭발 시 즉시 행동 5단계 그림: 창문에서 멀어지기, 엎드려 눈 감기, 입 벌리고 귀 막기, 머리와 목 보호, 충격파가 지난 뒤 대피" onClick={() => setZ(true)} />
        <figcaption>운영자 제공 교육 이미지 (사진 아님). 눌러서 크게 보기.</figcaption>
      </figure>
      <div style={{ display: 'grid', gap: 10 }}>
        <h3>대피할 시간이 없을 때 (섬광을 본 순간)</h3>
        <ol className={s.steps}>
          <li>창문·유리문에서 즉시 떨어진다</li>
          <li>폭발 반대 방향으로 엎드려 눈을 감는다 (섬광을 보지 않기)</li>
          <li>양손으로 눈·귀를 막고 입은 벌린다 (고막·폐 압력 손상 줄이기), 배는 바닥에 닿지 않게</li>
          <li>도랑·벽 등 엄폐물을 이용해 머리와 목을 보호한다</li>
          <li>충격파가 지나가면 즉시 튼튼한 건물 안쪽이나 지하로 들어가 머문다</li>
        </ol>
        <p className={s.fine}>정부 누리집의 비상시 국민행동요령과 같은 내용입니다. 실제 상황에서는 민방위 경보와 정부·지자체의 공식 안내를 먼저 따르세요.</p>
        <SourceLinks ids={['dobongEmergency', 'dobongNuclear', 'safekorea']} compact />
      </div>
      {z && <ZoomView src="/img/nx/immediate-actions-1402.webp" alt="핵폭발 시 즉시 행동 5단계 그림" onClose={() => setZ(false)} />}
    </div>
  );
}

export function ScienceGrid() {
  return (
    <div className={s.grid3} data-science>
      {SCIENCE.map((x) => (
        <article key={x.id} className={s.box}><h3>{x.ko}</h3><p>{x.text}</p></article>
      ))}
    </div>
  );
}
