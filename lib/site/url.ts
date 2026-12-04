// Public site address for metadata (sitemap, robots, share cards). Set SITE_URL (server) or NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/$/, '');
export const STATIC_BUILD = process.env.NEXT_PUBLIC_EDITION === 'static';
/** true when a real public address is known at build time (share-card image URLs and sitemap need it) */
export const SITE_URL_SET = !!(process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL);
