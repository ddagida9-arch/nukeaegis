import type { Metadata } from 'next';
import MediaCenterAdmin from '@/components/site/MediaCenterAdmin';

export const metadata: Metadata = { title: 'AI MEDIA CENTER', robots: { index: false } };
export default function Page() { return <MediaCenterAdmin />; }
