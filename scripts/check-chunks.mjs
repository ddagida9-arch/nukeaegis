// Post-build guard: every client JS chunk must parse. (Catches minifier damage such as octal escapes in
// template strings, which would silently stop the 3D globe from loading in browsers.)
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const root = '.next/static';
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') && files.push(p); });
walk(root);
let bad = 0;
for (const f of files) {
  try {
    new vm.Script(readFileSync(f, 'utf8'), { filename: f });
  } catch (e) {
    bad++;
    console.error(`✗ ${f}: ${e.message}`);
  }
}
console.log(`${files.length - bad}/${files.length} client chunks parse OK`);
process.exit(bad ? 1 : 0);
