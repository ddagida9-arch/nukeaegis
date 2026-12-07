'use client';
// Shared frame of the three dashboards: brand, dashboard tabs, clock, light/dark switch, display settings.
import { useEffect, useState, type ReactNode } from 'react';
import { CloudSun, Earth, Factory, Globe2, Moon, Radiation, Sun } from 'lucide-react';
import DisplaySettings from '@/components/safety/DisplaySettings';
import s from './dash.module.css';
import { IS_STATIC } from '@/lib/site/config';
import AegisMark from '@/components/brand/AegisMark';
import { SocialHeader } from '@/components/brand/Social';

export type DashKey = 'nuclear' | 'climate' | 'carbon' | 'globalwatch' | 'globe' | 'hub' | 'site';
const TABS: { k: DashKey; href: string; label: string; icon: typeof Radiation }[] = [
  { k: 'nuclear', href: '/nuclear', label: '핵재난 관제', icon: Radiation },
  { k: 'climate', href: '/climate', label: '기후위기', icon: CloudSun },
  { k: 'carbon', href: '/carbon', label: '탄소배출', icon: Factory },
  { k: 'globalwatch', href: '/globalwatch', label: 'GLOBAL WATCH', icon: Globe2 },
  { k: 'globe', href: '/globe/', label: '지구본·지도', icon: Earth },
];
const KEY = 'nuke-aegis-dash-theme';

export function useDashTheme(def: 'dark' | 'light') {
  const [theme, setTheme] = useState<'dark' | 'light'>(def);
  useEffect(() => {
    try { const v = localStorage.getItem(`${KEY}-${def}`); if (v === 'dark' || v === 'light') setTheme(v); } catch { /* storage blocked */ }
  }, [def]);
  const toggle = () => setTheme((t) => {
    const n = t === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(`${KEY}-${def}`, n); } catch { /* */ }
    return n;
  });
  return { theme, toggle };
}

export default function DashShell({ active, theme, onTheme, sub, children, subtitle }: {
  active: DashKey; theme: 'dark' | 'light'; onTheme: () => void; sub?: ReactNode; children: ReactNode; subtitle: string;
}) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return (
    <div className={`${s.dash} ${sub ? s.withSub : ''}`} data-theme={theme} data-dash={active}>
      <header className={s.top}>
        <a className={s.brand} href="/dashboards">
          <AegisMark size={30} variant={theme === 'dark' ? 'onDark' : 'color'} />
          <span><b>NUKE AEGIS</b><small>{subtitle}</small></span>
        </a>
        <nav className={s.tabs} aria-label="대시보드">
          {TABS.map((t) => { const I = t.icon; return <a key={t.k} href={t.href} aria-current={t.k === active ? 'page' : undefined}><I size={16} aria-hidden="true" />{t.label}</a>; })}
          {!IS_STATIC && <a href="/monitor">통합 상황실</a>}
          <a href="/guide">안전 지도</a>
          <a href="/science">과학정보</a>
          <a href="/">시뮬레이터</a>
          <a href="/dashboards" aria-current={active === 'hub' ? 'page' : undefined}>전체 메뉴</a>
        </nav>
        <span className={s.spacer} />
        <SocialHeader roomy />
        <span className={s.clock} suppressHydrationWarning>{now ? `${now.toISOString().slice(0, 16).replace('T', ' ')} UTC` : ''}</span>
        <button type="button" className={s.iconBtn} onClick={onTheme} aria-label={theme === 'dark' ? '라이트 모드' : '다크 모드'} title={theme === 'dark' ? '라이트 모드' : '다크 모드'} data-theme-toggle>
          {theme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </button>
        <span className={s.dsWrap}><DisplaySettings /></span>
      </header>
      {sub}
      {children}
    </div>
  );
}
