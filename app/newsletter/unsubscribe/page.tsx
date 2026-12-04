import type { Metadata } from 'next';
import TokenAction from '@/components/site/TokenAction';

export const metadata: Metadata = { title: '뉴스레터 구독 해지', robots: { index: false } };
export default function Page() { return <TokenAction mode="unsubscribe" />; }
