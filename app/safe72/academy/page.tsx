import { AcademyList } from '@/components/safe72/Academy';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('생존 아카데미', '생존 준비 입문부터 핵·방사능, 응급처치, 기업 재난안전까지 10개 과정 50강.', '/safe72/academy/');
export default function Page() { return <AcademyList />; }
