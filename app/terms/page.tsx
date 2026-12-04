import type { Metadata } from 'next';
import TermsPage from '@/components/site/TermsPage';

export const metadata: Metadata = { title: '이용약관', description: 'NUKE AEGIS 이용약관 (초안)' };
export default function Page() { return <TermsPage />; }
