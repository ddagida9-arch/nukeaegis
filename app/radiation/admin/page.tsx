import type { Metadata } from 'next';
import { RadiationAdmin } from '@/components/radiation';

export const metadata: Metadata = { title: '환경방사선 자료 등록·검토', robots: { index: false } };

export default function RadiationAdminPage() {
  return (
    <main style={{ margin: 0 }}>
      <RadiationAdmin />
    </main>
  );
}
