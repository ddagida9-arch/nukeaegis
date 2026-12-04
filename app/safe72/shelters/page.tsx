import Shelters from '@/components/safe72/Shelters';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('전국 대피시설 찾기', '공공데이터 기반 민방위 대피시설 지도 검색, 가까운 대피시설, 길찾기, 즐겨찾기.', '/safe72/shelters/');
export default function Page() { return <Shelters />; }
