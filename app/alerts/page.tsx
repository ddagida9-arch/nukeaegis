import type { Metadata } from 'next';
import AlertsApp from '@/components/alerts/AlertsApp';

export const metadata: Metadata = { title: '공식 재난문자 알림', description: '행정안전부 긴급재난문자를 고른 지역만 보고, 휴대폰 알림으로 받습니다. 출처·발송 시각 표시.' };

export default function Page() {
  return <AlertsApp />;
}
