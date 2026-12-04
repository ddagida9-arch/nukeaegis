import type { Metadata } from 'next';
import NewsletterAdmin from '@/components/site/NewsletterAdmin';

export const metadata: Metadata = { title: '뉴스레터 및 SNS 관리', robots: { index: false } };
export default function Page() { return <NewsletterAdmin />; }
