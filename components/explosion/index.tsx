'use client';
import dynamic from 'next/dynamic';

const ExplosionApp = dynamic(() => import('./ExplosionApp'), {
  ssr: false,
  loading: () => (
    <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#ffffff', color: '#64748b', letterSpacing: '0.14em', fontSize: 12 }}>
      NUKE AEGIS
    </div>
  ),
});

export default function ExplosionVisualizationPage() {
  return <ExplosionApp />;
}
