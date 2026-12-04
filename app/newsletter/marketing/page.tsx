import type { Metadata } from 'next';
import TokenAction from '@/components/site/TokenAction';

export const metadata: Metadata = { title: '광고성 정보 수신 철회', robots: { index: false } };
export default function Page() { return <TokenAction mode="marketing" />; }
