import type { Metadata } from 'next';
import NewsletterPage from '@/components/site/NewsletterPage';

export const metadata: Metadata = { title: '뉴스레터', description: 'NUKE AEGIS 뉴스레터 신청 — 핵안보·전쟁·기후위기·국제정세·재난안전·생존정보' };
export default function Page() { return <NewsletterPage />; }
