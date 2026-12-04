'use client';
// Frame for the public-safety pages: header (brand, page links, 표시 설정), content, footer note.
import MobileTabBar from '@/components/brand/MobileTabBar';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BellRing, ClipboardList, CreditCard, GraduationCap, LayoutDashboard, LocateFixed, Map as MapIcon } from 'lucide-react';
import { IS_STATIC } from '@/lib/site/config';
import DisplaySettings from './DisplaySettings';
import s from './safety.module.css';
import AegisMark from '@/components/brand/AegisMark';
import { SiteFooter, SocialHeader } from '@/components/brand/Social';

export type SafetyPage = 'now' | 'alerts' | 'prepare' | 'card' | 'training';
const LINKS: { key: SafetyPage | 'monitor'; href: string; label: string; icon: typeof BellRing; color: string; server?: boolean }[] = [
  { key: 'now', href: '/now', label: '지금 할 일', icon: LocateFixed, color: '#2563eb' },
  { key: 'alerts', href: '/alerts', label: '재난문자 알림', icon: BellRing, color: '#b45309', server: true },
  { key: 'prepare', href: '/prepare', label: '가족 대비 계획', icon: ClipboardList, color: '#0d9488' },
  { key: 'card', href: '/card', label: '내 비상 카드', icon: CreditCard, color: '#1d4ed8' },
  { key: 'training', href: '/training', label: '대피 훈련', icon: GraduationCap, color: '#7c3aed' },
  { key: 'monitor', href: '/monitor', label: '통합 상황실', icon: LayoutDashboard, color: '#475569', server: true },
  { key: 'monitor', href: '/guide', label: '안전 지도', icon: MapIcon, color: '#0369a1' },
  { key: 'monitor', href: '/dashboards', label: '전체 메뉴', icon: LayoutDashboard, color: '#2563eb' },
];

export default function SafetyShell({ page, children }: { page: SafetyPage; children: ReactNode }) {
  return (
    <div className={s.page}>
      <header className={s.top}>
        <Link href="/dashboards" className={s.brand} aria-label="NUKE AEGIS 전체 메뉴">
          <AegisMark size={26} />
          NUKE AEGIS
        </Link>
        <nav className={s.nav} aria-label="생활 안전 메뉴">
          {LINKS.filter((l) => !(IS_STATIC && l.server)).map((l) => {
            const Ico = l.icon;
            return (
              <Link key={l.href} href={l.href} aria-current={l.key === page ? 'page' : undefined} style={{ ['--mc' as string]: l.color }}>
                <Ico size={17} aria-hidden="true" />{l.label}
              </Link>
            );
          })}
        </nav>
        <SocialHeader />
        <DisplaySettings />
      </header>
      <main className={s.main} id="main">{children}</main>
      <MobileTabBar />
      <SiteFooter>
        <p className={s.foot}>NUKE AEGIS는 교육·훈련용 플랫폼입니다. 실제 비상 시에는 정부·지자체의 공식 재난문자와 방송 안내를 따르세요. 긴급 신고 119 · 112.</p>
      </SiteFooter>
    </div>
  );
}
