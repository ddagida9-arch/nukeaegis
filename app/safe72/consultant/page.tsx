import Consultant from '@/components/safe72/Consultant';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('AI 생존 컨설턴트', '내 상황에 맞는 생존배낭·가족 대비·재난 유형별 준비 상담 (규칙 기반 안내, AI 선택).', '/safe72/consultant/');
export default function Page() { return <Consultant />; }
