import type { MetadataRoute } from 'next';
import { SITE_URL, STATIC_BUILD } from '@/lib/site/url';

export const dynamic = 'force-static';
// public pages only (admin, payment and personal-link pages are excluded and disallowed in robots.txt)
const PAGES: [string, number, boolean?][] = [
  ['/dashboards', 1], ['/guide', 0.95], ['/science', 0.8], ['/encyclopedia', 0.85], ['/visualization', 0.8], ['/nuclear', 0.9], ['/climate', 0.9], ['/carbon', 0.9], ['/globalwatch', 0.85], ['/globe', 0.8], ['/', 0.8], ['/explosion', 0.6], ['/earth', 0.6],
  ['/now', 0.7], ['/prepare', 0.6], ['/card', 0.6], ['/safe72', 0.85], ['/safe72/diagnosis', 0.8], ['/safe72/builder', 0.8], ['/safe72/products', 0.7], ['/safe72/items', 0.7],
  ['/safe72/nuclear', 0.8], ['/safe72/magazine', 0.6], ['/safe72/academy', 0.7], ['/safe72/shelters', 0.7], ['/safe72/library', 0.7], ['/safe72/consultant', 0.5], ['/training', 0.6], ['/privacy', 0.3], ['/terms', 0.2], ['/monitor', 0.6, true], ['/alerts', 0.5, true], ['/newsletter', 0.4, true],
];
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return PAGES.filter(([, , server]) => !(STATIC_BUILD && server)).map(([p, priority]) => ({
    url: `${SITE_URL}${p === '/' ? '/' : STATIC_BUILD ? `${p}/` : p}`, lastModified: now, changeFrequency: 'weekly', priority,
  }));
}
