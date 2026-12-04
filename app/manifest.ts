// Web app manifest (served at /manifest.webmanifest) — lets browsers install NUKE AEGIS to the home screen / desktop.
import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'NUKE AEGIS — 핵재난 시뮬레이터·통합 상황실',
    short_name: 'NUKE AEGIS',
    description: '핵재난·방사선·재난안전 3D 통합 플랫폼. 교육·훈련용이며 정부의 공식 재난경보를 대체하지 않습니다.',
    lang: 'ko',
    dir: 'ltr',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: '#ffffff',
    theme_color: '#2563eb',
    categories: ['education', 'utilities', 'navigation'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
    screenshots: [
      { src: '/screenshots/wide-monitor.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide', label: '통합 상황실 — 3D 지구본 위의 재난 상황' },
      { src: '/screenshots/narrow-monitor.png', sizes: '390x844', type: 'image/png', form_factor: 'narrow', label: '휴대폰 화면의 통합 상황실' },
    ],
    // static edition (plain web hosting) has no integrated screen: shortcuts go to the browser-only screens
    shortcuts: process.env.NEXT_PUBLIC_EDITION === 'static' ? [
      { name: '핵재난 시뮬레이터', short_name: '시뮬레이터', url: '/?source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: '지구 탐색', short_name: '지구 탐색', url: '/earth/?source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: '폭발 시각화', short_name: '폭발 시각화', url: '/explosion/?source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ] : [
      { name: '통합 상황실', short_name: '상황실', url: '/monitor?source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: '재난 시나리오 · 보고서', short_name: '시나리오', url: '/monitor?m=scenario&source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: '대피 경로', short_name: '대피 경로', url: '/monitor?m=evacuation&source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: '대피시설', short_name: '대피시설', url: '/monitor?m=shelters&source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
    prefer_related_applications: false,
  };
}
