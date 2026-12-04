import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site/url';

export const dynamic = 'force-static';
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/monitor/admin', '/pay/', '/newsletter/confirm', '/newsletter/unsubscribe', '/newsletter/delete', '/shelters/admin', '/radiation/admin', '/scenario/review'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
