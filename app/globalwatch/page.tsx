import type { Metadata } from 'next';
import { GlobalWatchDash } from '@/components/dash';

export const metadata: Metadata = { title: 'GLOBAL WATCH 글로벌 재난·안보 종합관제', description: '전 세계 지진·재난경보·산불·화산·감염병·분쟁·뉴스를 2D 지도와 3D 지구본으로 보는 실시간 종합관제 (GLOBAL WATCH)' };
export default function Page() { return <GlobalWatchDash />; }
