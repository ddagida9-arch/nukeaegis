import type { Metadata } from 'next';
import VisualizationApp from '@/components/encyclopedia/VisualizationApp';

export const metadata: Metadata = {
  title: '핵폭발 위력 시각화 — NUCLEAR EXPLOSION VISUALIZATION',
  description: '공개된 핵무기 위력 비교, 공중·지표면 폭발과 버섯구름 형성, 가상 3D 교육 장면, 7단계 시네마틱 교육 모드, 핵재난 피해 특성과 생존·대피 행동요령 (교육용 재현)',
};
export default function Page() { return <VisualizationApp />; }
