import Builder from '@/components/safe72/Builder';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('나만의 생존배낭 만들기', '가족 구성·재난 유형·휴대 가능 중량에 맞춘 생존배낭 구성표, 무게와 비용을 바로 계산합니다.', '/safe72/builder/');
export default function Page() { return <Builder />; }
