'use client';
// Client-only entry point. Import this from any page of a Next.js site:
//   import GlobalEarthExplorer from '@/components/global-earth';
//   <GlobalEarthExplorer height="100dvh" />
import dynamic from 'next/dynamic';
import type { Lang } from '../earth/i18n';

const EarthApp = dynamic(() => import('../earth/EarthApp'), {
  ssr: false,
  loading: () => (
    <div style={{ height: '100%', minHeight: 420, display: 'grid', placeItems: 'center', background: '#ffffff', color: '#64748b', letterSpacing: '0.3em', fontSize: 12 }}>
      NUKE AEGIS
    </div>
  ),
});

export default function GlobalEarthExplorer({ height = '100dvh', lang = 'ko' }: { height?: string; lang?: Lang }) {
  return <EarthApp height={height} initialLang={lang} />;
}
