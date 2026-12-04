import type { Metadata } from 'next';
import GlobalEarthExplorer from '@/components/global-earth';

export const metadata: Metadata = {
  title: '지구 탐색',
  description: '전 세계 국가와 도시를 한글·영문으로 검색하고 3D 위성 지구본으로 탐색합니다.',
};

export default function EarthPage() {
  return (
    <main style={{ margin: 0 }}>
      <GlobalEarthExplorer height="100dvh" />
    </main>
  );
}
