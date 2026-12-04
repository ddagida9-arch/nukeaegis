'use client';
import dynamic from 'next/dynamic';

const EvacuationApp = dynamic(() => import('./EvacuationApp'), {
  ssr: false,
  loading: () => <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#ffffff', color: '#64748b', letterSpacing: '0.2em' }}>NUKE AEGIS</div>,
});
export default function Evacuation() {
  return <EvacuationApp />;
}
