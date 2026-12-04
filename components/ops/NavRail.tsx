'use client';
// Integrated-screen navigation: 8 menu items with Lucide icons and one colour each.
// Inactive items are transparent; only the active item gets a soft tinted background and stronger text.
// Every module item keeps data-module-btn (tests, deep links) and shows its live connection state as a dot + text.
import type { LucideIcon } from 'lucide-react';
import { CloudFog, FileChartColumn, Globe, PanelLeftClose, PanelLeftOpen, Radiation, Route, Settings2, ShieldCheck, Wind } from 'lucide-react';
import type { ConnState, ModuleKey } from '@/lib/ops/types';
import { MODULES, STATE_COLOR, STATE_KO } from '@/lib/ops/logic';
import s from './nav.module.css';
import { shellKo, stateLabel, type Shell } from '@/components/monitor/shell';

export type MenuKey = ModuleKey | 'report' | 'settings';
type Item = { key: MenuKey; icon: LucideIcon; color: string; label: string; desc: string };

const MOD = Object.fromEntries(MODULES.map((m) => [m.key, m])) as Record<ModuleKey, (typeof MODULES)[number]>;
export const NAV: Item[] = [
  { key: 'situation', icon: Globe, color: '#2563eb', label: MOD.situation.label, desc: MOD.situation.desc },
  { key: 'scenario', icon: Radiation, color: '#dc2626', label: MOD.scenario.label, desc: MOD.scenario.desc },
  { key: 'weather', icon: Wind, color: '#0369a1', label: MOD.weather.label, desc: MOD.weather.desc },
  { key: 'radiation', icon: CloudFog, color: '#7c3aed', label: MOD.radiation.label, desc: MOD.radiation.desc },
  { key: 'evacuation', icon: Route, color: '#0d9488', label: MOD.evacuation.label, desc: MOD.evacuation.desc },
  { key: 'shelters', icon: ShieldCheck, color: '#0f766e', label: MOD.shelters.label, desc: MOD.shelters.desc },
  { key: 'report', icon: FileChartColumn, color: '#a16207', label: '분석 보고서', desc: 'PDF · Word 보고서 · 인쇄' },
  { key: 'settings', icon: Settings2, color: '#475569', label: '시스템 설정', desc: '화면 · 언어 · 계정 · 다른 화면' },
];
const isModuleKey = (k: MenuKey): k is ModuleKey => k !== 'report' && k !== 'settings';

export default function NavRail({ active, states, collapsed, onSelect, onToggle, variant = 'rail', className = '', sh = shellKo }: {
  sh?: Shell;
  active: MenuKey;
  states: Partial<Record<ModuleKey, ConnState | undefined>>;
  collapsed: boolean;
  onSelect: (k: MenuKey) => void;
  onToggle?: () => void;
  variant?: 'rail' | 'drawer';
  className?: string;
}) {
  const compact = variant === 'rail' && collapsed;
  const ko = sh === shellKo;
  const L = (it: Item) => (ko ? it.label : (sh[`m_${it.key}` as keyof Shell] as string));
  const D = (it: Item) => (ko ? it.desc : (sh[`d_${it.key}` as keyof Shell] as string));
  const S = (st: ConnState) => (ko ? STATE_KO[st] : stateLabel(sh, st));
  return (
    <nav className={`${s.rail} ${compact ? s.compact : ''} ${variant === 'drawer' ? s.drawer : ''} ${className}`} aria-label={`NUKE AEGIS ${sh.menu}`} dir="ltr">
      <ul>
        {NAV.map((it, i) => {
          const on = active === it.key;
          const st = isModuleKey(it.key) ? states[it.key] : undefined;
          const Ico = it.icon;
          return (
            <li key={it.key} className={i === 6 ? s.sep : undefined}>
              <button
                type="button"
                className={on ? s.on : ''}
                style={{ ['--mc' as string]: it.color }}
                aria-current={on ? 'page' : undefined}
                aria-label={compact ? `${L(it)}${st ? ` — ${S(st)}` : ''}` : undefined}
                title={compact ? `${L(it)} · ${D(it)}` : D(it)}
                onClick={() => onSelect(it.key)}
                data-menu={it.key}
                {...(isModuleKey(it.key) ? { 'data-module-btn': it.key } : {})}
              >
                <span className={s.ico}><Ico size={20} strokeWidth={1.8} aria-hidden="true" /></span>
                <span className={s.txt}>
                  <b dir="auto">{L(it)}</b>
                  <small dir="auto">{st ? S(st) : D(it)}</small>
                </span>
                {isModuleKey(it.key) && (st ? <i className={s.dot} style={{ background: STATE_COLOR[st] }} aria-hidden="true" /> : <i className={s.dot} hidden />)}
              </button>
            </li>
          );
        })}
      </ul>
      {variant === 'rail' && onToggle && (
        <button type="button" className={s.toggle} onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? sh.railExpand : sh.railCollapse} title={collapsed ? sh.railExpand : sh.railCollapse}>
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          <span className={s.txt} dir="auto">{sh.railCollapse}</span>
        </button>
      )}
    </nav>
  );
}
