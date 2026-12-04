import type { Metadata } from 'next';
import NuclearSimulator from '@/components/sim';

export const metadata: Metadata = {
  title: { absolute: 'NUKE AEGIS — 한국형 핵재난 시뮬레이터' },
  description: '실제 위성지도와 3D 건물 위에서 핵폭발 피해, 방사성 낙진, 대피시설 수용, 72시간 생존 인프라, 대피 의사결정을 시뮬레이션하는 교육·훈련용 플랫폼',
};

export default function Home() {
  return (
    <main>
      <NuclearSimulator />
    </main>
  );
}
