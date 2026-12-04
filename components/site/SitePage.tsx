'use client';
// Frame for the content pages (newsletter, payment, my reports): same header, tabs and themes as the dashboards.
import type { ReactNode } from 'react';
import DashShell, { useDashTheme } from '@/components/dash/DashShell';
import s from '@/components/dash/dash.module.css';
import { SiteFooter } from '@/components/brand/Social';

export default function SitePage({ subtitle, children, width = 760 }: { subtitle: string; children: ReactNode; width?: number }) {
  const { theme, toggle } = useDashTheme('light');
  return (
    <DashShell active="site" theme={theme} onTheme={toggle} subtitle={subtitle}>
      <main style={{ overflowY: 'auto', minHeight: 0 }}>
        <div style={{ maxWidth: width, margin: '0 auto', padding: '24px 16px 48px', display: 'grid', gap: 14 }}>{children}</div>
        <SiteFooter />
      </main>
    </DashShell>
  );
}

export { s };
