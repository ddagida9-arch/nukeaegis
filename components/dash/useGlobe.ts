'use client';
// One Cesium globe per dashboard (shared EarthEngine), initial camera over the Korean peninsula.
import { useEffect, useRef, useState } from 'react';
import { EarthEngine, type Basemap, type Cursor } from '@/components/earth/engine';
import { cesiumToken, googleKey } from '@/lib/site/config';

export const KOREA_VIEW = { lat: 36.2, lon: 127.8, height: 9_000_000, heading: 0, pitch: -90 };

export function useGlobe(el: React.RefObject<HTMLDivElement | null>, opts: { basemap?: Basemap; onClick?: (p: { lat: number; lon: number }) => void; view?: typeof KOREA_VIEW }) {
  const eng = useRef<EarthEngine | null>(null);
  const [ready, setReady] = useState(false);
  const [warn, setWarn] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Cursor>(null);
  const click = useRef(opts.onClick);
  click.current = opts.onClick;
  useEffect(() => {
    let disposed = false, e: EarthEngine | null = null;
    EarthEngine.create(el.current!, {
      token: cesiumToken(), googleKey: googleKey(), basemap: opts.basemap ?? 'hybrid', quality: 'auto', view: opts.view ?? KOREA_VIEW,
      onWarn: (w) => setWarn(w), onCursor: (c) => setCursor(c), onClick: (p) => click.current?.({ lat: p.lat, lon: p.lon }),
    }).then((x) => {
      if (disposed) { x.destroy(); return; }
      e = x; eng.current = x; setReady(true);
    }).catch(() => setWarn('ionError'));
    return () => { disposed = true; e?.destroy(); eng.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { eng, ready, warn, cursor };
}
