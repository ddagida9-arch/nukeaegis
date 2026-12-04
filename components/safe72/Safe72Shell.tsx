'use client';
// SAFE72 frame: header (brand, theme, 표시 설정, back to NUKE AEGIS), PC sidebar / mobile folding menu + quick bar, footer.
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Backpack, ClipboardCheck, MapPin, Moon, Sun, UserRound } from 'lucide-react';
import DisplaySettings from '@/components/safety/DisplaySettings';
import { QUICK, SAFE72_MENU } from '@/lib/safe72/menu';
import { DISCLAIMER } from '@/lib/safe72/sources';
import s from './safe72.module.css';
import { SiteFooter, SocialHeader } from '@/components/brand/Social';

const THEME_KEY = 'safe72-theme';
const QUICK_ICON: Record<string, typeof Backpack> = { diagnosis: ClipboardCheck, builder: Backpack, shelters: MapPin, my: UserRound };

export function Emblem({ size = 34 }: { size?: number }) {
  // original SAFE72 mark: a shield with a 72-hour dial (no third-party artwork)
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 3 42 9v13c0 11-7.5 19-18 23C13.5 41 6 33 6 22V9z" fill="#4B5740" stroke="#C7A46B" strokeWidth="2" />
      <circle cx="24" cy="23" r="10.5" fill="none" stroke="#F5F5F2" strokeWidth="2" strokeDasharray="49.5 16.5" transform="rotate(-90 24 23)" />
      <path d="M24 16v7l5 3" stroke="#EF842C" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export default function Safe72Shell({ page, children }: { page: string; children: ReactNode }) {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');   // WHITE AEGIS 3.0: white by default
  useEffect(() => { try { const t = localStorage.getItem(THEME_KEY); if (t === 'light' || t === 'dark') setTheme(t); } catch { /* */ } }, []);
  const flip = () => { const t = theme === 'dark' ? 'light' : 'dark'; setTheme(t); try { localStorage.setItem(THEME_KEY, t); } catch { /* */ } };
  const cur = SAFE72_MENU.find((m) => m.key === page);
  const links = SAFE72_MENU.map((m) => (
    <Link key={m.key} href={m.href} aria-current={m.key === page ? 'page' : undefined} data-safe72-nav={m.key}><span>{m.n}</span>{m.label}</Link>
  ));
  return (
    <div className={s.root} data-theme={theme} data-safe72>
      <a href="#safe72-main" className={s.skip}>본문으로 건너뛰기</a>
      <header className={s.top}>
        <Link href="/safe72/" className={s.brand}>
          <Emblem />
          <span><b>SAFE72</b><small>SURVIVAL · SAFETY · PREPAREDNESS</small></span>
        </Link>
        <span className={s.topGap} />
        <div className={s.topLinks}>
          <Link href="/now/" className={s.ghost} style={{ borderColor: 'var(--s-orange)' }}>지금 할 일</Link>
          <Link href="/dashboards/" className={`${s.ghost} ${s.hideSm}`}>NUKE AEGIS 전체 메뉴</Link>
          <button type="button" className={s.ghost} onClick={flip} aria-label={theme === 'dark' ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기'} data-safe72-theme>
            {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          <SocialHeader />
          <span className={s.dsWrap}><DisplaySettings /></span>
        </div>
      </header>
      <details className={s.mobileNav}>
        <summary>SAFE72 메뉴 · {cur ? `${cur.n} ${cur.label}` : ''} <span aria-hidden="true">▾</span></summary>
        <nav aria-label="SAFE72 메뉴 (모바일)">{links}</nav>
      </details>
      <div className={s.wrap}>
        <aside className={s.side}>
          <h2>06 생존배낭 SAFE72</h2>
          <nav aria-label="SAFE72 메뉴">{links}</nav>
          <p className={s.sideNote}>NUKE AEGIS 통합 메뉴 06. 가입 없이 쓰며, 입력한 내용은 이 기기에만 저장됩니다.</p>
        </aside>
        <main className={s.main} id="safe72-main">{children}</main>
      </div>
      <nav className={s.quick} aria-label="SAFE72 바로가기">
        {QUICK.map((k) => { const m = SAFE72_MENU.find((x) => x.key === k)!; const I = QUICK_ICON[k]; return (
          <Link key={k} href={m.href} aria-current={k === page ? 'page' : undefined}><I size={20} aria-hidden="true" />{m.label.replace('AI 생존 준비도 ', '').replace('나만의 생존배낭 만들기', '배낭 만들기').replace('전국 대피시설 찾기', '대피시설')}</Link>
        ); })}
      </nav>
      <footer className={s.foot}>
        <p>{DISCLAIMER}</p>
        <p>SAFE72는 NUKE AEGIS의 통합 메뉴 06입니다. 판매·가격 정보는 운영자가 공식 판매처를 등록한 경우에만 표시됩니다. 허위 할인·재고 압박·강제 가입을 쓰지 않습니다. · <Link href="/privacy/">개인정보·데이터 처리</Link></p>
      </footer>
      <SiteFooter />
    </div>
  );
}
