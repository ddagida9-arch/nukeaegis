import type { Metadata } from 'next';
import ExplosionVisualizationPage from '@/components/explosion';

export const metadata: Metadata = {
  title: '폭발 시각화',
  description: '공중폭발과 지표면폭발의 차이를 3D 지구본 위에서 보여 주는 민방위 교육용 시각화. 실제 위력이나 피해 범위를 계산하지 않습니다.',
};

export default function ExplosionPage() {
  return (
    <main>
      <ExplosionVisualizationPage />
    </main>
  );
}
