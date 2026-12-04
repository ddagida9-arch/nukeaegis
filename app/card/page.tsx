import type { Metadata } from 'next';
import EmergencyCard from '@/components/card/EmergencyCard';

export const metadata: Metadata = { title: '내 비상 카드', description: '가까운 대피시설, 가족 집결 장소·연락처, 핵심 행동요령을 한 장에 — 인터넷이 끊겨도 열리고 인쇄·이미지 저장이 됩니다.' };

export default function Page() {
  return <EmergencyCard />;
}
