import type { Metadata } from 'next';
import { NuclearDash } from '@/components/dash';

export const metadata: Metadata = { title: '핵재난 관제 대시보드', description: '핵탄두 4종 교육용 시각화, 피해 반경·낙진·영향 인구, 실시간 기상 (교육·훈련용)' };
export default function Page() { return <NuclearDash />; }
