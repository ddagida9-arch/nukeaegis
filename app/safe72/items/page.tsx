import Items from '@/components/safe72/Items';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('생존 물품 데이터베이스', '18개 카테고리 생존 물품의 사용법·권장 수량·보관·주의사항. 검색·필터·비교·즐겨찾기.', '/safe72/items/');
export default function Page() { return <Items />; }
