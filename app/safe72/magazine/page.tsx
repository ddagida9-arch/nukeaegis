import { MagazineList } from '@/components/safe72/Magazine';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('생존 매거진', '핵안보, 민방위, 대피시설, 생존배낭, 가족 생존계획 — 공식 자료 기반 재난안전 매거진.', '/safe72/magazine/');
export default function Page() { return <MagazineList />; }
