'use client';
// WHITE AEGIS 3.0 — phone tab bar (≤ 760 px): 홈 · 시뮬레이션 · 대피시설 · SAFE72 · 전체 메뉴(접이식 시트).
// The sheet lists every existing menu (통합 메뉴 01–12 + 시뮬레이션·대시보드) so nothing becomes harder to reach.
import { useEffect, useId, useRef, useState } from 'react';
import { MENU_12, MENU_SIM } from '@/lib/site/menu';
import { IS_STATIC } from '@/lib/site/config';
import { Duo, DuoTile, MENU_ICON, type DuoName } from './DuoIcon';
import s from './brand.module.css';

const TABS: { key: string; label: string; href: string; icon: DuoName }[] = [
  { key: 'home', label: '홈', href: '/dashboards/', icon: 'dashboard' },
  { key: 'sim', label: '시뮬레이션', href: '/', icon: 'earth' },
  { key: 'shelter', label: '대피시설', href: '/safe72/shelters/', icon: 'shieldCheck' },
  { key: 'safe72', label: 'SAFE72', href: '/safe72/', icon: 'backpack' },
];

export default function MobileTabBar({ active }: { active?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  return (
    <>
      <div className={s.tabSpacer} aria-hidden="true" />
      <nav className={s.tabBar} aria-label="주요 메뉴 (모바일)" data-tabbar>
        {TABS.map((t) => (
          <a key={t.key} href={t.href} aria-current={t.key === active ? 'page' : undefined} data-tab={t.key}>
            <Duo name={t.icon} size={24} color={t.key === active ? '#2563EB' : '#64748B'} />
            <span>{t.label}</span>
          </a>
        ))}
        <button ref={btn} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} data-tab="menu">
          <Duo name="dashboard" size={24} color={open ? '#2563EB' : '#64748B'} />
          <span>전체 메뉴</span>
        </button>
      </nav>
      {open && (
        <div className={s.sheetBack} onClick={() => setOpen(false)}>
          <div id={id} className={s.sheet} role="dialog" aria-modal="true" aria-label="전체 메뉴" onClick={(e) => e.stopPropagation()} data-tab-sheet>
            <div className={s.sheetHead}><b>전체 메뉴</b><button type="button" className={s.sheetClose} onClick={() => setOpen(false)}>닫기</button></div>
            <p className={s.sheetCap}>통합 메뉴 01–12</p>
            <ul className={s.sheetList}>
              {MENU_12.map((m) => (
                <li key={m.n}>
                  {IS_STATIC && m.server
                    ? <span className={s.sheetItem} aria-disabled="true"><DuoTile name={MENU_ICON[m.n]} size="sm" /><span><b>{m.n} {m.label}</b><small>서버판에서 제공</small></span></span>
                    : <a className={s.sheetItem} href={m.href}><DuoTile name={MENU_ICON[m.n]} size="sm" /><span><b>{m.n} {m.label}</b><small>{m.note}</small></span></a>}
                </li>
              ))}
            </ul>
            <p className={s.sheetCap}>시뮬레이션 · 대시보드</p>
            <ul className={s.sheetList}>
              {MENU_SIM.map((m) => <li key={m.href}><a className={s.sheetItem} href={m.href}><DuoTile name={m.href === '/' || m.href === '/earth/' || m.href === '/globalwatch/' ? 'earth' : m.href === '/explosion/' ? 'flame' : m.href === '/climate/' ? 'cloudSun' : m.href === '/carbon/' ? 'fileChart' : m.href === '/training/' ? 'bookOpen' : 'dashboard'} size="sm" /><span><b>{m.label}</b><small>{m.note}</small></span></a></li>)}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
