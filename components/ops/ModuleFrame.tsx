'use client';
// Shared plumbing for feature modules: one hook that either creates the module's own viewer (standalone page) or
// attaches to the integrated screen's single shared viewer, and one frame that places the module's panels either
// in its own page layout or in the shell's left / right / bottom slots.
import { cesiumToken, googleKey } from '@/lib/site/config';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { EarthEngine, type Basemap, type View } from '@/components/earth/engine';
import type { Embed } from '@/lib/ops/embed';

type Handlers = { onView?: (v: View) => void; onClick?: (p: { lat: number; lon: number; id?: unknown }) => void };

export function useModuleEngine(o: {
  embed?: Embed;
  mapRef: RefObject<HTMLDivElement | null>;
  view: View;
  basemap?: Basemap;
  handlers: Handlers;
  init: (e: EarthEngine) => void;
  dispose: () => void;
  onError?: (msg: string) => void;
}) {
  const eng = useRef<EarthEngine | null>(null);
  const [ready, setReady] = useState(false);
  const h = useRef<Handlers>(o.handlers);
  h.current = o.handlers;
  const life = useRef({ init: o.init, dispose: o.dispose, onError: o.onError });
  life.current = { init: o.init, dispose: o.dispose, onError: o.onError };
  const shared = o.embed?.eng ?? null;
  const embedded = !!o.embed;

  // standalone: own viewer
  useEffect(() => {
    if (embedded) return;
    let disposed = false, e: EarthEngine | null = null;
    EarthEngine.create(o.mapRef.current!, {
      token: cesiumToken(), googleKey: googleKey(),
      basemap: o.basemap ?? 'hybrid', quality: 'auto', view: o.view,
      onView: (v) => h.current.onView?.(v),
      onClick: (p) => h.current.onClick?.(p),
    }).then((engine) => {
      e = engine;
      if (disposed) return engine.destroy();
      eng.current = engine;
      life.current.init(engine);
      setReady(true);
    }).catch(() => life.current.onError?.('3D 지도를 불러오지 못했습니다. 지도 없이 쓸 수 있는 기능은 계속 사용할 수 있습니다.'));
    return () => {
      disposed = true;
      life.current.dispose();
      e?.destroy();
      eng.current = null;
    };
  }, [embedded]); // eslint-disable-line react-hooks/exhaustive-deps

  // integrated screen: attach to the shared viewer
  useEffect(() => {
    if (!embedded || !shared) return;
    eng.current = shared;
    life.current.init(shared);
    const off = shared.addListener({ onView: (v) => h.current.onView?.(v), onClick: (p) => h.current.onClick?.(p) });
    setReady(true);
    return () => {
      off();
      life.current.dispose();
      eng.current = null;
      setReady(false);
    };
  }, [embedded, shared]);

  return { eng, ready };
}

export function ModuleFrame(p: {
  embed?: Embed;
  rootClass: string;
  mapRef: RefObject<HTMLDivElement | null>;
  mapClass: string;
  header: ReactNode;
  left: ReactNode;
  leftClass: string;
  leftLabel: string;
  right: ReactNode;
  rightClass: string;
  rightLabel: string;
  bottom?: ReactNode;
  bottomClass?: string;
  /** layout class for the bottom content inside the shell's bottom slot (no panel positioning) */
  bottomEmbedClass?: string;
  overlay?: ReactNode;
  extraClass?: string;
}) {
  const e = p.embed;
  if (!e) {
    return (
      <div className={`${p.rootClass} ${p.extraClass ?? ''}`}>
        <div ref={p.mapRef} className={p.mapClass} />
        {p.header}
        <aside className={p.leftClass} aria-label={p.leftLabel}>{p.left}</aside>
        <aside className={p.rightClass} aria-label={p.rightLabel}>{p.right}</aside>
        {p.bottom != null && <footer className={p.bottomClass}>{p.bottom}</footer>}
        {p.overlay}
      </div>
    );
  }
  return (
    <>
      {e.active && e.leftSlot && createPortal(<div className={p.extraClass} data-module={e.moduleKey} aria-label={p.leftLabel}>{p.left}</div>, e.leftSlot)}
      <aside className={`${e.rightClass} ${p.extraClass ?? ''}`} aria-label={p.rightLabel} hidden={!e.active} data-module={e.moduleKey}>{p.right}</aside>
      {e.active && e.bottomSlot && p.bottom != null && createPortal(<div className={`${p.bottomEmbedClass ?? ''} ${p.extraClass ?? ''}`} data-module={e.moduleKey}>{p.bottom}</div>, e.bottomSlot)}
      {e.active && p.overlay}
    </>
  );
}
