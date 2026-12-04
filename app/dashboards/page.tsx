import type { Metadata } from 'next';
import { DashHub } from '@/components/dash';

export const metadata: Metadata = { title: '통합 대시보드', description: 'NUKE AEGIS 핵재난·기후위기·탄소배출 통합 시뮬레이션 대시보드' };
export default function Page() { return <DashHub />; }
