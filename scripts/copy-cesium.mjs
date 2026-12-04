// Copies Cesium's runtime files (web workers, textures, widget CSS assets) into /public/cesium.
// Runs on every `npm install` (postinstall) so the copy always matches the installed Cesium version.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = 'node_modules/cesium/Build/Cesium';
const target = 'public/cesium';
if (!existsSync(source)) {
  console.warn('[copy-cesium] cesium not installed yet, skipping');
  process.exit(0);
}
const version = JSON.parse(readFileSync('node_modules/cesium/package.json', 'utf8')).version;
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const folder of ['Workers', 'Assets', 'Widgets', 'ThirdParty']) cpSync(join(source, folder), join(target, folder), { recursive: true });
writeFileSync(join(target, 'VERSION'), version + '\n');
console.log(`[copy-cesium] copied Cesium ${version} runtime files to ${target}`);
