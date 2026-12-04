import type { Metadata } from 'next';
import EncyclopediaApp from '@/components/encyclopedia/EncyclopediaApp';

export const metadata: Metadata = {
  title: '핵무기 백과사전 — NUCLEAR ENCYCLOPEDIA',
  description: '주요 핵무기의 역사와 공개 정보, 위력 단위, 세계 핵무기 현황(SIPRI 2026), 북한 핵·미사일 공개 정보, 핵재난 피해 특성과 생존·대피 (교육용, 출처·신뢰도 표시)',
};
export default function Page() { return <EncyclopediaApp section="home" />; }
