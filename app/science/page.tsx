import type { Metadata } from 'next';
import ScienceApp from '@/components/science/ScienceApp';

export const metadata: Metadata = {
  title: '미사일 과학정보 — 사거리·CEP·위력 단위·군축',
  description: '공개 자료로 배우는 미사일 과학 개념: 사거리 분류, 원형공산오차(CEP)의 통계적 의미(가상 예제), kt·Mt 단위, 불확실성, 신뢰도, 군축·비확산 (교육용)',
};
export default function Page() { return <ScienceApp />; }
