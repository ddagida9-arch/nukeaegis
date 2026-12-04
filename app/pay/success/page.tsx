import type { Metadata } from 'next';
import { PaySuccess } from '@/components/site/PayPages';

export const metadata: Metadata = { title: '보고서 결제', robots: { index: false } };
export default function Page() { return <PaySuccess />; }
