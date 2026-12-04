import type { Metadata } from 'next';
import { ClimateDash } from '@/components/dash';

export const metadata: Metadata = { title: '기후위기 대시보드', description: '관측 기온·CO₂, IPCC AR6 SSP 시나리오, 지점별 CMIP6 기후 전망 (폭염·한파·호우·가뭄)' };
export default function Page() { return <ClimateDash />; }
