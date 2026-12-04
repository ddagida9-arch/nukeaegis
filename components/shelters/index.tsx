'use client';
import dynamic from 'next/dynamic';

const Splash = () => <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#ffffff', color: '#64748b', letterSpacing: '0.2em' }}>NUKE AEGIS</div>;
const ShelterApp = dynamic(() => import('./ShelterApp'), { ssr: false, loading: Splash });
const ShelterAdminApp = dynamic(() => import('./ShelterAdminApp'), { ssr: false, loading: Splash });

export default function Shelters() {
  return <ShelterApp />;
}
export function SheltersAdmin() {
  return <ShelterAdminApp />;
}
