'use client';
import dynamic from 'next/dynamic';

const SimApp = dynamic(() => import('./SimApp'), {
  ssr: false,
  loading: () => (
    <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#ffffff', color: '#64748b', letterSpacing: '0.2em', fontSize: 12 }}>
      KOREA NUCLEAR DISASTER SIMULATOR
    </div>
  ),
});

export default function NuclearSimulator() {
  return <SimApp />;
}
