import Library from '@/components/safe72/Library';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('생존 자료실', '생존배낭 체크리스트, 가족 비상연락망, 대피계획표 등 무료 PDF 20종.', '/safe72/library/');
export default function Page() { return <Library />; }
