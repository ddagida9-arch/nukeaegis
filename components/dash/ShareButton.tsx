'use client';
import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import s from './dash.module.css';
import { copyShareLink } from '@/lib/dash/share';

/** Copies a link that reopens the same scenario (inputs only — results are recomputed in the receiver's browser). */
export default function ShareButton({ params }: { params: () => Record<string, string | number | boolean | null | undefined> }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={s.iconBtn} data-share title="같은 시나리오로 여는 링크 복사 (입력값만 담김)" aria-label="시나리오 링크 복사"
      onClick={async () => { await copyShareLink(params()); setDone(true); setTimeout(() => setDone(false), 2000); }}>
      {done ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
      <span className="sr-only" aria-live="polite">{done ? '링크를 복사했습니다' : ''}</span>
    </button>
  );
}
