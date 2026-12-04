import type { Metadata } from 'next';
import NowApp from '@/components/now/NowApp';

export const metadata: Metadata = { title: '지금 내 위치에서 할 일', description: '가까운 대피시설, 도보 경로, 실내 대피 행동요령을 한 장의 카드로 — 인터넷이 끊겨도 열립니다.' };

export default function Page() {
  return <NowApp />;
}
