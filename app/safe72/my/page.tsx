import My from '@/components/safe72/My';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = { ...safe72Meta('MY SAFE72', '나의 생존 준비도, 생존배낭, 보유 물품 유효기간, 교육 현황 — 이 기기에만 저장.', '/safe72/my/'), robots: { index: false } };
export default function Page() { return <My />; }
