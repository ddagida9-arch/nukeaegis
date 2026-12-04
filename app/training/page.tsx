import type { Metadata } from 'next';
import TrainingApp from '@/components/training/TrainingApp';

export const metadata: Metadata = { title: '단계별 대피 훈련', description: '경보 → 실내 대피 → 정보 확인 → 대피 4단계 튜토리얼과 퀴즈, 수료증, 교관 진행 모드.' };

export default function Page() {
  return <TrainingApp />;
}
