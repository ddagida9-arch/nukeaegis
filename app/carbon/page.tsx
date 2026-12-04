import type { Metadata } from 'next';
import { CarbonDash } from '@/components/dash';

export const metadata: Metadata = { title: '탄소배출 대시보드', description: '국가·지역·연료별 CO₂·CH₄·N₂O 배출 (Global Carbon Budget 2025, Jones et al. 2025), 감축 시뮬레이터' };
export default function Page() { return <CarbonDash />; }
