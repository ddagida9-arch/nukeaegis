import type { Metadata } from 'next';
import PrivacyPage from '@/components/site/PrivacyPage';

export const metadata: Metadata = { title: '개인정보 · 데이터 처리', description: 'NUKE AEGIS가 저장하는 것과 저장하지 않는 것' };
export default function Page() { return <PrivacyPage />; }
