import type { Metadata } from 'next';
import Globe from '@/components/globe';

export const metadata: Metadata = {
  title: '지구본 · 지도',
  description: '하나의 지도에서 3D 지구본과 2D 지도를 단추로 바꿔 보고, CesiumJS 3D와 브이월드 한국 정밀 3D(지형·건물)로 원전·방사선 측정소·대피시설 위치를 같은 모양으로 보여 줍니다.',
};
export default function Page() { return <Globe />; }
