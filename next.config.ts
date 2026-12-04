import type { NextConfig } from 'next';

// Cesium loads its Workers/Assets/Widgets at runtime from CESIUM_BASE_URL.
// scripts/copy-cesium.mjs copies them to /public/cesium on every install.
const CESIUM_BASE_URL = '/cesium';
// NEXT_PUBLIC_EDITION=static → plain files for ordinary web hosting (npm run build:static; see docs/DEPLOY_KO.md).
// Redirects, headers and API routes need a Node server and are left out of that build.
const STATIC = process.env.NEXT_PUBLIC_EDITION === 'static';

type WebpackCompilation = {
  hooks: { processAssets: { tap: (o: { name: string; stage: number }, f: (assets: Record<string, unknown>) => void) => void } };
  updateAsset: (name: string, fn: (s: unknown) => unknown, info: { minimized: boolean }) => void;
};

// Vercel (or any Next-only host) without the FastAPI backend: hide visit stats / newsletter / paid reports
// automatically unless the operator sets NEXT_PUBLIC_SITE_BACKEND or points MONITOR_API_URL at a backend.
const SITE_BACKEND = process.env.NEXT_PUBLIC_SITE_BACKEND ?? (process.env.VERCEL && !process.env.MONITOR_API_URL ? 'off' : 'on');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_SITE_BACKEND: SITE_BACKEND },
  ...(STATIC ? { output: 'export' as const, trailingSlash: true, images: { unoptimized: true }, distDir: '.next-static' } : {}),
  webpack: (config, { webpack, isServer }) => {
    config.plugins.push(
      new webpack.DefinePlugin({ CESIUM_BASE_URL: JSON.stringify(CESIUM_BASE_URL) }),
    );
    if (!isServer) {
      // Cesium ships pre-minified and embeds binary (WASM) data in string literals. Re-minifying it with SWC
      // turns some of those strings into template literals with octal escapes, which browsers reject
      // ("Octal escape sequences are not allowed in template strings") — the globe then never loads.
      // Keep Cesium in its own async chunk and mark that chunk as already minimized.
      const sc = config.optimization.splitChunks;
      if (sc && typeof sc === 'object') {
        sc.cacheGroups = {
          ...(sc.cacheGroups || {}),
          cesium: { test: /[\\/]node_modules[\\/](cesium|@cesium|@spz-loader|draco3d|meshoptimizer|ktx-parse|lerc)[\\/]/, name: 'cesium', chunks: 'async', priority: 60, enforce: true, reuseExistingChunk: true },
        };
      }
      config.plugins.push({
        // minimal structural types: next bundles its own webpack, so 'webpack' types are not installed
        apply(compiler: { hooks: { thisCompilation: { tap: (n: string, f: (c: WebpackCompilation) => void) => void } } }) {
          compiler.hooks.thisCompilation.tap('SkipCesiumMinify', (compilation) => {
            compilation.hooks.processAssets.tap(
              { name: 'SkipCesiumMinify', stage: webpack.Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_SIZE - 1 },
              (assets: Record<string, unknown>) => {
                for (const name of Object.keys(assets)) {
                  if (/static\/chunks\/cesium[.-][^/]*\.js$/.test(name)) compilation.updateAsset(name, (s) => s, { minimized: true });
                }
              },
            );
          });
        },
      });
    }
    return config;
  },
  // The feature screens are modules of the integrated screen (/monitor). Old addresses keep working.
  async redirects() {
    return [
      { source: '/scenario', destination: '/monitor?m=scenario', permanent: false },
      { source: '/radiation', destination: '/monitor?m=radiation', permanent: false },
      { source: '/evacuation', destination: '/monitor?m=evacuation', permanent: false },
      { source: '/shelters', destination: '/monitor?m=shelters', permanent: false },
    ];
  },
  async headers() {
    return [
      {
        // Cesium static files never change for a given version: cache them hard.
        source: '/cesium/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // Service workers must be re-checked on every visit so a new version reaches installed apps.
        source: '/:file(sw.js|evac-sw.js)',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }],
      },
      {
        source: '/offline.html',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
      {
        source: '/icons/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }],
      },
      {
        // Embeddable view for non-Next.js homepages (iframe). Restrict framing to your own domains.
        source: '/earth/embed',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: `frame-ancestors 'self' ${process.env.EARTH_EMBED_ALLOWED_ORIGINS ?? ''}`.trim(),
          },
        ],
      },
    ];
  },
};

// static export cannot apply redirects / response headers (the host's own config does that, e.g. .htaccess)
if (STATIC) {
  delete nextConfig.redirects;
  delete nextConfig.headers;
}

export default nextConfig;
