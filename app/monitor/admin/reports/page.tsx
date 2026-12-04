import type { Metadata } from 'next';
import ReportAutomation from '@/components/monitor/ReportAutomation';

export const metadata: Metadata = { title: '보고서 자동화', robots: { index: false } };

export default function Page() {
  return <ReportAutomation />;
}
