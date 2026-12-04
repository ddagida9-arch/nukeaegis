import type { Metadata } from 'next';
import PrepareApp from '@/components/prepare/PrepareApp';

export const metadata: Metadata = { title: '우리 가족 대비 계획', description: '72시간 비상용품 체크리스트, 가족 집결 장소, 비상연락 카드 — 이 기기에만 저장됩니다.' };

export default function Page() {
  return <PrepareApp />;
}
