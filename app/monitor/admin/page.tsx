import type { Metadata } from 'next';
import AdminConsole from '@/components/monitor/AdminConsole';

export const metadata: Metadata = { title: '관리자', robots: { index: false } };

export default function AdminPage() {
  return <AdminConsole />;
}
