import type { Metadata } from 'next';
import { SheltersAdmin } from '@/components/shelters';

export const metadata: Metadata = { title: '대피시설 통합관리', robots: { index: false } };

export default function SheltersAdminPage() {
  return (
    <main style={{ margin: 0 }}>
      <SheltersAdmin />
    </main>
  );
}
