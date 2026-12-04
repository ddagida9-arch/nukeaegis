// SAFE72 page metadata: title, description, Open Graph (image only when the public address is known), canonical path.
import type { Metadata } from 'next';
import { SITE_URL_SET } from '@/lib/site/url';

export function safe72Meta(title: string, description: string, path: string): Metadata {
  return {
    title: `${title} | SAFE72`,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website', siteName: 'SAFE72 · NUKE AEGIS', locale: 'ko_KR', title: `${title} | SAFE72`, description, url: path,
      ...(SITE_URL_SET ? { images: [{ url: '/safe72/og-safe72.jpg', width: 1200, height: 630, alt: 'SAFE72 생존배낭 — 첫 72시간, 스스로를 지키는 준비' }] } : {}),
    },
    twitter: { card: 'summary_large_image', ...(SITE_URL_SET ? { images: ['/safe72/og-safe72.jpg'] } : {}) },
  };
}
