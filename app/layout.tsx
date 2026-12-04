import type { Metadata, Viewport } from 'next';
import './theme.css';
import './globals.css';
import Script from 'next/script';
import PwaInstall from '@/components/pwa/PwaInstall';
import SiteTracker from '@/components/site/SiteTracker';
import { PREFS_BOOT } from '@/lib/prefs/prefs';
import { SITE_URL, SITE_URL_SET } from '@/lib/site/url';

export const metadata: Metadata = {
  title: { default: 'NUKE AEGIS', template: '%s | NUKE AEGIS' },
  applicationName: 'NUKE AEGIS',
  description: 'NUKE AEGIS — 핵재난·기후위기·탄소배출 3D 통합 시뮬레이션 (교육·훈련·민방위 대비용)',
  ...(SITE_URL_SET ? { metadataBase: new URL(SITE_URL) } : {}),
  openGraph: {
    type: 'website', siteName: 'NUKE AEGIS', locale: 'ko_KR', title: 'NUKE AEGIS — 핵재난·기후위기·탄소배출 통합 시뮬레이션',
    description: '3D 지구본 위에서 핵재난 낙진, 기후 시나리오, 국가별 탄소배출을 살펴보는 교육·훈련용 플랫폼',
    // image URLs must be absolute: only when the site address is known (SITE_URL at build time)
    ...(SITE_URL_SET ? { images: [{ url: '/og.png', width: 1200, height: 630, alt: 'NUKE AEGIS — 위협을 분석하고, 생명을 보호하다.' }] } : {}),
  },
  twitter: { card: 'summary_large_image', ...(SITE_URL_SET ? { images: ['/og.png'] } : {}) },
  // manifest link is added automatically from app/manifest.ts
  appleWebApp: { capable: true, title: 'NUKE AEGIS', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' }, { url: '/icons/icon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  other: { 'mobile-web-app-capable': 'yes' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        {/* display preferences (큰 글씨·고대비·쉬운 한국어·저사양) applied before first paint */}
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT }} />
        {/* WHITE AEGIS 3.0: self-hosted Pretendard Variable (OFL) — no third-party font request */}
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/fonts/pretendard/pretendardvariable-dynamic-subset.css" />
      </head>
      <body>
        {/* runtime map keys (editable on the server without a rebuild) — must load before the globe starts */}
        <Script src="/aegis-config.js" strategy="beforeInteractive" />
        {children}
        {/* v5.6.0: 20-language translation button (public/aegis-i18n.js; settings in aegis-config.js → i18n) */}
        <Script src="/aegis-i18n.js" strategy="afterInteractive" />
        <PwaInstall />
        <SiteTracker />
      </body>
    </html>
  );
}
