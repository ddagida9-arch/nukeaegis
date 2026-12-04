import type { Metadata } from 'next';
import { ScenarioReview } from '@/components/scenario';

export const metadata: Metadata = { title: '모델 결과 등록·검토', robots: { index: false } };

export default function ScenarioReviewPage() {
  return (
    <main style={{ margin: 0 }}>
      <ScenarioReview />
    </main>
  );
}
