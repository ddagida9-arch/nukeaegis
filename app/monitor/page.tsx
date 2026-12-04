import type { Metadata } from 'next';
import Monitor from '@/components/monitor';

export const metadata: Metadata = {
  title: '통합 상황실',
  description: '한국형 AI 글로벌 군사·핵재난·재난안전 실시간 통합 모니터링 — 공개 공식 데이터 기반',
};

export default function MonitorPage() {
  return (
    <main style={{ margin: 0 }}>
      <Monitor />
    </main>
  );
}
