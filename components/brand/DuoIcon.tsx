// WHITE AEGIS 3.0 — Rounded Duotone menu icons (original artwork for NUKE AEGIS).
// One 24×24 grid, 1.9 px round strokes, a 20 % tint layer for the duotone fill. Colours come from the menu table in
// docs/WHITE_AEGIS_3_KO.md (foreground on a pastel rounded square). Decorative: always aria-hidden.
import type { CSSProperties } from 'react';

export type DuoName = 'dashboard' | 'earth' | 'radiation' | 'cloudSun' | 'shieldCheck' | 'backpack' | 'route' | 'bookOpen' | 'newspaper' | 'fileChart' | 'heartHandshake' | 'settings'
  | 'missile' | 'bell' | 'flame' | 'alert';

export const DUO_COLORS: Record<DuoName, { fg: string; bg: string }> = {
  dashboard: { fg: '#2563EB', bg: '#EFF6FF' }, earth: { fg: '#2563EB', bg: '#EFF6FF' }, radiation: { fg: '#7C3AED', bg: '#F3E8FF' },
  cloudSun: { fg: '#0369A1', bg: '#E0F2FE' }, shieldCheck: { fg: '#0F766E', bg: '#CCFBF1' }, backpack: { fg: '#4D7C0F', bg: '#ECFCCB' },
  route: { fg: '#2563EB', bg: '#EFF6FF' }, bookOpen: { fg: '#4338CA', bg: '#E0E7FF' }, newspaper: { fg: '#475569', bg: '#F1F5F9' },
  fileChart: { fg: '#7C3AED', bg: '#F3E8FF' }, heartHandshake: { fg: '#BE185D', bg: '#FCE7F3' }, settings: { fg: '#475569', bg: '#F1F5F9' },
  missile: { fg: '#4338CA', bg: '#E0E7FF' }, bell: { fg: '#DC2626', bg: '#FEF2F2' }, flame: { fg: '#B45309', bg: '#FFFBEB' }, alert: { fg: '#DC2626', bg: '#FEF2F2' },
};

// tint = duotone fill layer (drawn first), line = outline layer
const P: Record<DuoName, { tint: string; line: string }> = {
  dashboard: { tint: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h4A1.5 1.5 0 0 1 11 5.5v5A1.5 1.5 0 0 1 9.5 12h-4A1.5 1.5 0 0 1 4 10.5zM13 13.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5z',
    line: 'M5.5 4h4A1.5 1.5 0 0 1 11 5.5v5A1.5 1.5 0 0 1 9.5 12h-4A1.5 1.5 0 0 1 4 10.5v-5A1.5 1.5 0 0 1 5.5 4zM14.5 4h4A1.5 1.5 0 0 1 20 5.5v2A1.5 1.5 0 0 1 18.5 9h-4A1.5 1.5 0 0 1 13 7.5v-2A1.5 1.5 0 0 1 14.5 4zM14.5 12h4a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-5a1.5 1.5 0 0 1 1.5-1.5zM5.5 15h4a1.5 1.5 0 0 1 1.5 1.5v2A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5v-2A1.5 1.5 0 0 1 5.5 15z' },
  earth: { tint: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
    line: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5S14.3 18.1 12 20.5M12 3.5C9.7 5.9 8.6 8.7 8.6 12s1.1 6.1 3.4 8.5' },
  radiation: { tint: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
    line: 'M12 10.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM10.4 9.1 7.6 4.4A8.4 8.4 0 0 0 3.6 11h5.4M13.6 9.1l2.8-4.7a8.4 8.4 0 0 1 4 6.6H15M10.4 14.9l-2.7 4.7a8.4 8.4 0 0 0 8.6 0l-2.7-4.7' },
  cloudSun: { tint: 'M8 18.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8 18.5z',
    line: 'M8 18.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8 18.5zM6.2 9.4a3 3 0 0 1 4.2-3.6M7.5 3.5v1.2M3.5 7.5h1.2M4.7 4.7l.9.9' },
  shieldCheck: { tint: 'M12 3.3 19 6v5.6c0 4.3-2.9 7.6-7 9.1-4.1-1.5-7-4.8-7-9.1V6z',
    line: 'M12 3.3 19 6v5.6c0 4.3-2.9 7.6-7 9.1-4.1-1.5-7-4.8-7-9.1V6zM8.8 12.2l2.2 2.2 4.3-4.4' },
  backpack: { tint: 'M6.5 10.5a5.5 5.5 0 0 1 11 0v7.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z',
    line: 'M6.5 10.5a5.5 5.5 0 0 1 11 0v7.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2zM9.5 5.4V4.5a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5v.9M9 14h6v3H9z' },
  route: { tint: 'M6 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM18 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    line: 'M6 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM18 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5' },
  bookOpen: { tint: 'M3.5 5.5c2.9-.8 5.7-.4 8.5 1.3v13c-2.8-1.7-5.6-2.1-8.5-1.3zM20.5 5.5c-2.9-.8-5.7-.4-8.5 1.3v13c2.8-1.7 5.6-2.1 8.5-1.3z',
    line: 'M3.5 5.5c2.9-.8 5.7-.4 8.5 1.3 2.8-1.7 5.6-2.1 8.5-1.3v13c-2.9-.8-5.7-.4-8.5 1.3-2.8-1.7-5.6-2.1-8.5-1.3zM12 6.8v13' },
  newspaper: { tint: 'M5.5 4h11A1.5 1.5 0 0 1 18 5.5V18a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2V5.5A1.5 1.5 0 0 1 5.5 4z',
    line: 'M5.5 4h11A1.5 1.5 0 0 1 18 5.5V18a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2V5.5A1.5 1.5 0 0 1 5.5 4zM18 9h1.5A1.5 1.5 0 0 1 21 10.5V18a2 2 0 0 1-2 2M7.5 8h7M7.5 11.5h7M7.5 15h4' },
  fileChart: { tint: 'M6.5 3.5h7l4 4v11a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z',
    line: 'M6.5 3.5h7l4 4v11a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM13.5 3.5v4h4M8.5 17v-3M12 17v-5.5M15.5 17v-2' },
  heartHandshake: { tint: 'M12 20s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z',
    line: 'M12 20s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10zM12 7.6 9.6 10a1.5 1.5 0 0 0 2.1 2.1l1.3-1.2 2.7 2.7M14.6 15.5l-1.4-1.4' },
  settings: { tint: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    line: 'M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM10.4 3.5h3.2l.5 2.3 1.6.9 2.2-.8 1.6 2.8-1.7 1.6v1.9l1.7 1.6-1.6 2.8-2.2-.8-1.6.9-.5 2.3h-3.2l-.5-2.3-1.6-.9-2.2.8-1.6-2.8 1.7-1.6v-1.9L4.3 8.7l1.6-2.8 2.2.8 1.6-.9z' },
  missile: { tint: 'M14.5 4.5c2-.9 4-1 5-1-.1 1-.1 3-1 5l-6.3 6.3-4-4z',
    line: 'M14.5 4.5c2-.9 4-1 5-1-.1 1-.1 3-1 5l-6.3 6.3-4-4zM8.2 10.8 5 11l-1.5 2.5 4 .5M13.2 15.8 13 19l-2.5 1.5-.5-4M6.5 17.5l-2 2M15.5 8.5h0' },
  bell: { tint: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z',
    line: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0' },
  flame: { tint: 'M12 20.5a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 3.5-3 6-1-1-1.5-2-1.5-3C7 9 6 11.5 6 14.5a6 6 0 0 0 6 6z',
    line: 'M12 20.5a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 3.5-3 6-1-1-1.5-2-1.5-3C7 9 6 11.5 6 14.5a6 6 0 0 0 6 6zM12 20.5a2.5 2.5 0 0 1-2.5-2.5c0-1.6 1.4-2.6 2.5-4 1.1 1.4 2.5 2.4 2.5 4a2.5 2.5 0 0 1-2.5 2.5z' },
  alert: { tint: 'M10.3 4.3a2 2 0 0 1 3.4 0l7 12A2 2 0 0 1 19 19.5H5a2 2 0 0 1-1.7-3.2z',
    line: 'M10.3 4.3a2 2 0 0 1 3.4 0l7 12A2 2 0 0 1 19 19.5H5a2 2 0 0 1-1.7-3.2zM12 9.5v4M12 16.5h0' },
};

/** Bare icon (no background). */
export function Duo({ name, size = 24, color, style }: { name: DuoName; size?: number; color?: string; style?: CSSProperties }) {
  const c = color ?? DUO_COLORS[name].fg;
  const p = P[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false" style={style} data-duo={name}>
      <path d={p.tint} fill={c} fillOpacity={0.2} />
      <path d={p.line} stroke={c} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Icon on its pastel rounded square: 'lg' 72 px (home shortcuts), 'md' 48 px (menus). */
export function DuoTile({ name, size = 'md' }: { name: DuoName; size?: 'lg' | 'md' | 'sm' }) {
  const box = size === 'lg' ? 72 : size === 'md' ? 48 : 36;
  const icon = size === 'lg' ? 36 : size === 'md' ? 26 : 20;
  const { bg } = DUO_COLORS[name];
  return (
    <span aria-hidden="true" style={{ display: 'inline-grid', placeItems: 'center', width: box, height: box, borderRadius: size === 'lg' ? 18 : size === 'md' ? 14 : 10, background: bg, flex: 'none' }}>
      <Duo name={name} size={icon} />
    </span>
  );
}

/** Icon for each 통합 메뉴 number (lib/site/menu.ts) — names and order of the menu are unchanged. */
export const MENU_ICON: Record<string, DuoName> = {
  '01': 'bookOpen', '02': 'missile', '03': 'cloudSun', '04': 'shieldCheck', '05': 'alert', '06': 'backpack',
  '07': 'bell', '08': 'radiation', '09': 'fileChart', '10': 'dashboard', '11': 'settings', '12': 'settings',
};
