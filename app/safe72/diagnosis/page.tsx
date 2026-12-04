import Diagnosis from '@/components/safe72/Diagnosis';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('AI 생존 준비도 진단', '50문항·8개 분야·100점으로 우리 가족의 생존 준비도를 점검합니다. 개인정보 없이 이용.', '/safe72/diagnosis/');
export default function Page() { return <Diagnosis />; }
