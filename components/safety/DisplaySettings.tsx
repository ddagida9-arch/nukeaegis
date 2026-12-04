'use client';
// 표시 설정: 큰 글씨 · 고대비 · 쉬운 한국어 · 음성 안내 · 저사양(2D 지도). Used on every page.
// variant 'button' = small header button that opens a panel; 'inline' = the controls only (settings screens).
import { useEffect, useId, useRef, useState } from 'react';
import { Accessibility, X } from 'lucide-react';
import { usePrefs } from '@/lib/prefs/usePrefs';
import { suggestLowData, type Prefs } from '@/lib/prefs/prefs';
import s from './safety.module.css';

const ITEMS: { k: keyof Prefs; label: string; desc: string }[] = [
  { k: 'large', label: '큰 글씨', desc: '글자와 버튼을 크게 표시합니다' },
  { k: 'contrast', label: '고대비', desc: '배경을 불투명하게, 글자를 더 진하게, 버튼 테두리와 노란 포커스를 표시합니다' },
  { k: 'easy', label: '쉬운 한국어', desc: '행동요령·지금 할 일·훈련을 짧고 쉬운 문장으로 보여 줍니다' },
  { k: 'voice', label: '음성 안내', desc: '"읽어 주기" 버튼으로 화면의 안내를 소리로 들려줍니다' },
  { k: 'lowData', label: '저사양·데이터 절약', desc: '3D 지구본 대신 2D 지도, 지형·3D 건물·대기 효과를 끕니다 (새로 열 때 적용)' },
];

export function DisplayControls() {
  const [p, update] = usePrefs();
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => setHint(suggestLowData()), []);
  return (
    <div className={s.prefs}>
      {ITEMS.map((it) => (
        <label key={it.k} className={s.pref}>
          <input type="checkbox" checked={p[it.k]} onChange={(e) => update({ [it.k]: e.target.checked })} data-pref={it.k} />
          <span><b>{it.label}</b><small>{it.desc}</small></span>
        </label>
      ))}
      {hint && !p.lowData && (
        <p className={s.hint} role="note">{hint}. 저사양·데이터 절약 모드를 켜면 더 빨리 열립니다.
          {' '}<button type="button" className={s.linkBtn} onClick={() => update({ lowData: true })}>켜기</button></p>
      )}
      <p className={s.fine}>설정은 이 브라우저에만 저장됩니다.</p>
    </div>
  );
}

export default function DisplaySettings({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const out = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener('keydown', esc);
    window.addEventListener('mousedown', out);
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('mousedown', out); };
  }, [open]);
  return (
    <div className={`${s.dsWrap} ${className}`} ref={ref}>
      <button type="button" className={s.dsBtn} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} title="표시 설정 (접근성·저사양)" data-display-settings>
        <Accessibility size={17} aria-hidden="true" /><span>표시 설정</span>
      </button>
      {open && (
        <div id={id} className={s.dsPanel} role="dialog" aria-label="표시 설정">
          <div className={s.dsHead}><b>표시 설정</b><button type="button" className={s.iconBtn} onClick={() => setOpen(false)} aria-label="닫기"><X size={18} aria-hidden="true" /></button></div>
          <DisplayControls />
        </div>
      )}
    </div>
  );
}
