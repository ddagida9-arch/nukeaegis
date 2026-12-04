// Education diagrams (inline SVG, no external assets). Schematic, not to scale: they show general ideas only.
import { LEVELS, type Level } from '@/lib/guide/content';
import type { Burst } from '@/lib/guide/share';
import s from './guide.module.css';

export function LevelTag({ level, text }: { level: Level; text?: string }) {
  const L = LEVELS[level];
  return (
    <span className={s.tag} style={{ ['--lv' as string]: L.color }}>
      <span aria-hidden="true" className={s.tagIco}>{L.icon}</span>{text ?? L.label}
    </span>
  );
}

/** Surface vs air burst: where the fireball is, and whether a fallout plume forms. */
export function BurstDiagram({ burst }: { burst: Burst }) {
  const surface = burst === 'surface';
  return (
    <svg viewBox="0 0 320 170" className={s.diagram} role="img" aria-label={surface ? '지상 폭발 개념도: 화구가 지면에 닿고 바람 방향으로 낙진이 떨어짐' : '공중 폭발 개념도: 화구가 지면 위에 있고 충격파가 넓게 퍼짐'}>
      <defs>
        <radialGradient id={`fb-${burst}`}><stop offset="0" stopColor="#fff6d0" /><stop offset="0.55" stopColor="#FF9F43" /><stop offset="1" stopColor="#FF5B64" stopOpacity="0.2" /></radialGradient>
      </defs>
      <rect x="0" y="0" width="320" height="170" fill="var(--g-diagram-bg)" rx="10" />
      <line x1="10" y1="140" x2="310" y2="140" stroke="var(--g-ground)" strokeWidth="3" />
      {/* buildings */}
      {[40, 70, 230, 262].map((x, i) => <rect key={x} x={x} y={140 - (20 + (i % 2) * 14)} width="20" height={20 + (i % 2) * 14} fill="var(--g-building)" />)}
      {/* shock wave rings */}
      {[1, 2, 3].map((k) => <circle key={k} className={s.ring} style={{ animationDelay: `${k * 0.5}s` }} cx="150" cy={surface ? 132 : 70} r={22 + k * 26} fill="none" stroke="#FFD166" strokeOpacity={0.55 - k * 0.12} strokeWidth="2" strokeDasharray="4 4" />)}
      <circle className={s.fireball} cx="150" cy={surface ? 124 : 70} r={surface ? 20 : 22} fill={`url(#fb-${burst})`} />
      {surface ? <>
        <path d="M150 104 C 150 70, 160 50, 175 40 C 200 30, 230 34, 255 44" fill="none" stroke="#b48aff" strokeWidth="10" strokeOpacity="0.35" strokeLinecap="round" />
        {[190, 215, 240, 265].map((x, i) => <line key={x} x1={x} y1={50 + i * 2} x2={x + 6} y2={120} stroke="#b48aff" strokeWidth="2" strokeDasharray="3 5" />)}
        <text x="232" y="28" className={s.svgTxt}>바람 → 낙진</text>
        <text x="96" y="162" className={s.svgTxt}>화구가 지면에 닿음</text>
      </> : <>
        <line x1="150" y1="92" x2="150" y2="140" stroke="var(--g-muted)" strokeDasharray="3 3" />
        <text x="158" y="122" className={s.svgTxt}>지면 위</text>
        <text x="80" y="162" className={s.svgTxt}>충격파가 넓게 퍼짐 · 국지 낙진 적음</text>
      </>}
    </svg>
  );
}

/** Building cross-section: general tendency of protection by position (FEMA 2022 planning guidance, qualitative). */
export function BuildingDiagram() {
  const rows: { y: number; label: string; level: Level; text: string }[] = [
    { y: 18, label: '꼭대기 층', level: 'warning', text: '지붕 위 낙진에 가까움' },
    { y: 58, label: '중간 층 외곽(창가)', level: 'caution', text: '유리 파편·외벽 가까움' },
    { y: 98, label: '중간 층 중앙부', level: 'info', text: '외벽에서 멀어 보호가 커짐' },
    { y: 148, label: '지하층', level: 'safe', text: '흙·콘크리트가 가려 보호가 가장 큰 경향' },
  ];
  return (
    <figure className={s.figure}>
      <svg viewBox="0 0 320 196" className={s.diagram} role="img" aria-label="건물 단면도: 지하층과 건물 중앙부일수록 보호가 커지는 일반적 경향">
        <rect x="0" y="0" width="320" height="196" rx="10" fill="var(--g-diagram-bg)" />
        <rect x="24" y="10" width="120" height="120" fill="none" stroke="var(--g-muted)" strokeWidth="2" />
        <line x1="24" y1="50" x2="144" y2="50" stroke="var(--g-muted)" /><line x1="24" y1="90" x2="144" y2="90" stroke="var(--g-muted)" />
        <rect x="24" y="130" width="120" height="40" fill="var(--g-building)" />
        <line x1="10" y1="130" x2="160" y2="130" stroke="var(--g-ground)" strokeWidth="3" />
        {rows.map((r) => <g key={r.label}>
          <circle cx="84" cy={r.y + 10} r="7" fill={LEVELS[r.level].color} />
          <text x="80.5" y={r.y + 14} className={s.svgIco}>{LEVELS[r.level].icon}</text>
          <text x="168" y={r.y + 8} className={s.svgTxtB}>{r.label}</text>
          <text x="168" y={r.y + 22} className={s.svgTxt}>{r.text}</text>
        </g>)}
      </svg>
      <figcaption className={s.fine}>일반적 경향(FEMA 2022 계획 지침)이며 특정 건물의 방호성능이 아닙니다.</figcaption>
    </figure>
  );
}
