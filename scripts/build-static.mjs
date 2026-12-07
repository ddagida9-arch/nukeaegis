// Build the static edition for ordinary web hosting (FTP upload, no Node/Python server):
//   npm run build:static   →  dist/static/public_html/  (upload its contents to the web root)
// Pages that need the backend (/monitor, admin screens, API routes) are moved aside during the build and restored after.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { checkPagesLimits, writePagesFiles } from './cloudflare-pages.mjs';

const root = process.cwd();
const stash = join(root, '.static-stash');
const serverOnly = ['app/api', 'app/monitor', 'app/radiation', 'app/shelters', 'app/scenario', 'app/alerts', 'app/newsletter', 'app/pay'];
const outDir = join(root, 'dist/static/public_html');

// GLOBAL WATCH 위성 관측 스냅샷 (CEMS 피해지도·FIRMS 산불·SWPC·EONET) — 실패해도 빌드는 계속. 끄기: SKIP_SAT_SNAPSHOT=1
if (process.env.SKIP_SAT_SNAPSHOT !== '1') {
  try { execSync('npm run -s data:sat', { stdio: 'inherit' }); } catch { console.warn('[build-static] 위성 관측 스냅샷을 만들지 못했습니다 — 화면은 "스냅샷 없음"으로 안내합니다.'); }
}

if (existsSync(stash)) throw new Error('.static-stash exists — a previous static build did not finish; move its folders back into app/ first.');
mkdirSync(stash);
const moved = [];
try {
  for (const p of serverOnly) {
    if (!existsSync(join(root, p))) continue;
    const to = join(stash, p.replace(/\//g, '__'));
    renameSync(join(root, p), to);
    moved.push([to, join(root, p)]);
  }
  execSync('npx next build', { stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_EDITION: 'static' } });
} finally {
  for (const [from, to] of moved) renameSync(from, to);
  rmSync(stash, { recursive: true, force: true });
}

rmSync(join(root, 'dist/static'), { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
// with distDir set, `next build` writes the exported site into distDir
cpSync(join(root, '.next-static'), outDir, { recursive: true });
rmSync(join(outDir, 'evac-sw.js'), { force: true });   // only used by /monitor (server edition)
// sitemap needs the real domain: build with SITE_URL=https://your-domain npm run build:static. Without it the sitemap
// would list localhost addresses, so it is left out (robots.txt stays, without the Sitemap line).
if (!process.env.SITE_URL && !process.env.NEXT_PUBLIC_SITE_URL) {
  rmSync(join(outDir, 'sitemap.xml'), { force: true });
  const rp = join(outDir, 'robots.txt');
  if (existsSync(rp)) writeFileSync(rp, readFileSync(rp, 'utf8').replace(/\n?Sitemap:.*\n?/, '\n'));
}

// Apache (most Korean shared hosting): MIME types, caching, 404 page, no directory listing
writeFileSync(join(outDir, '.htaccess'), `# NUKE AEGIS static edition — Apache settings (Cafe24, Gabia, Dothome and most shared hosting)
Options -Indexes
DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_mime.c>
  AddType application/manifest+json .webmanifest
  AddType application/wasm .wasm
  AddType application/javascript .js .mjs
  AddType model/gltf-binary .glb
  AddType application/json .json
  AddType image/ktx2 .ktx2
</IfModule>

<IfModule mod_headers.c>
  # content-hashed build files and the versioned Cesium library never change
  <FilesMatch "\\.(js|css|wasm|png|jpg|svg|woff2?|glb|mp3)$">
    Header set Cache-Control "public, max-age=604800"
  </FilesMatch>
  <If "%{REQUEST_URI} =~ m#^/_next/static/#">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </If>
  # always re-check these so updates reach visitors and installed apps
  <FilesMatch "^(sw\\.js|aegis-config\\.js|aegis-i18n\\.js|index\\.html|manifest\\.webmanifest)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css application/javascript application/json image/svg+xml application/manifest+json
</IfModule>
`);
// Cloudflare Pages (NUKE AEGIS 2.0 default host): _headers / _redirects, then the Free-plan limit check
writePagesFiles(outDir);
const lim = checkPagesLimits(outDir);
console.log(`[pages] ${lim.files} files · largest ${(lim.largest / 1048576).toFixed(1)} MiB · total ${(lim.bytes / 1048576).toFixed(1)} MiB · _headers ${lim.headerRules} rules · _redirects ${lim.redirects}`);
console.log(`\nstatic edition ready: ${outDir}`);
