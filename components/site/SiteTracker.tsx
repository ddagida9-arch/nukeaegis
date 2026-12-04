'use client';
// Counts one anonymous page view per page (server edition). No cookies, no identifier: the server derives a
// daily-rotating hash and never stores the IP address. Turned off by Do Not Track / Global Privacy Control.
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { trackVisit } from '@/lib/site/siteApi';

export default function SiteTracker() {
  const path = usePathname();
  useEffect(() => { if (path && !path.startsWith('/monitor/admin')) trackVisit(path); }, [path]);
  return null;
}
