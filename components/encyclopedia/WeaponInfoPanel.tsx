'use client';
// '핵무기 정보 보기' side panel for the existing simulation screens (지시서 1 §12, 지시서 2 §03·§11).
// Read-only education: history, public yield, picture, safety actions. It never changes the simulation or its map.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { WEAPONS } from '@/lib/encyclopedia';
import { RelTag, WeaponModal } from './parts';
import s from './enc.module.css';
import p from './panel.module.css';

export default function WeaponInfoPanel({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('button')?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !open) onClose(); };
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('keydown', k); prev?.focus?.(); };
  }, [onClose, open]);
  const list = WEAPONS.filter((w) => w.category !== 'delivery');
  const del = WEAPONS.filter((w) => w.category === 'delivery');
  return (
    <div className={`${s.page} ${p.wrap}`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ minHeight: 0, background: 'transparent' }}>
      <aside className={p.panel} role="dialog" aria-modal="true" aria-labelledby="wip-h" ref={box} data-weapon-panel>
        <div className={p.head}>
          <h2 id="wip-h">핵무기 정보 보기</h2>
          <button type="button" className={s.x} style={{ position: 'static' }} onClick={onClose} aria-label="닫기">×</button>
        </div>
        <p className={s.fine}>역사·공개 정보·안전교육을 위한 참고 패널입니다. 이 시뮬레이션의 지도와 설정은 바뀌지 않습니다.</p>
        <h3 className={p.h3}>핵탄두·핵폭탄</h3>
        <ul className={p.list}>{list.map((w) => (
          <li key={w.id}><button type="button" onClick={() => setOpen(w.id)} data-panel-weapon={w.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={w.img} alt="" loading="lazy" width={64} height={48} />
            <span><b>{w.ko}</b><small>{w.yield.text}</small></span><RelTag r={w.reliability} lang="ko" />
          </button></li>))}</ul>
        <h3 className={p.h3}>미사일 운반체 (북한)</h3>
        <ul className={p.list}>{del.map((w) => (
          <li key={w.id}><button type="button" onClick={() => setOpen(w.id)} data-panel-weapon={w.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={w.img} alt="" loading="lazy" width={64} height={48} />
            <span><b>{w.ko}</b><small>운반체 — 탑재 탄두 미확인</small></span><RelTag r={w.reliability} lang="ko" />
          </button></li>))}</ul>
        <div className={p.links}>
          <Link className={s.linkBtn} href="/visualization/">핵폭발 위력 시각화</Link>
          <Link className={s.linkBtn} href="/visualization/?cinema=1">시네마틱 교육 모드</Link>
          <Link className={s.linkBtn} href="/encyclopedia/">핵무기 백과사전</Link>
          <Link className={s.linkBtn} href="/encyclopedia/survival/">핵재난 행동요령</Link>
        </div>
      </aside>
      {open && <WeaponModal id={open} lang="ko" onClose={() => setOpen(null)} showImages />}
    </div>
  );
}
