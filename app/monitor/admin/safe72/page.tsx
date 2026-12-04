import type { Metadata } from 'next';
import Safe72Admin from '@/components/safe72/admin/Safe72Admin';

export const metadata: Metadata = { title: 'SAFE72 관리', robots: { index: false } };
export default function Page() { return <Safe72Admin />; }
