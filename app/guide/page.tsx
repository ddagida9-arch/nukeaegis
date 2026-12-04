import type { Metadata } from 'next';
import GuideApp from '@/components/guide/GuideApp';

export const metadata: Metadata = {
  title: '안전 지도 — 지역·교육·대피시설',
  description: 'NUKE AEGIS 2.0 안전 지도: 지역 선택 → 핵재난 교육 → 폭발 유형별 현상. 전국 대피시설, 실시간 기상, 국민 행동요령, PDF·Word 보고서 (교육·훈련용)',
};
export default function Page() { return <GuideApp />; }
