'use client';
import dynamic from 'next/dynamic';

const RadiationApp = dynamic(() => import('./RadiationApp'), { ssr: false });
const RadAdminApp = dynamic(() => import('./RadAdminApp'), { ssr: false });
export default function Radiation() {
  return <RadiationApp />;
}
export function RadiationAdmin() {
  return <RadAdminApp />;
}
