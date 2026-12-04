import type { Metadata } from 'next';
import SiteAdmin from '@/components/site/SiteAdmin';

export const metadata: Metadata = { title: '사이트 운영', robots: { index: false } };
export default function Page() { return <SiteAdmin />; }
