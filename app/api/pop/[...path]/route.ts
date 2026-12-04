// Serves the population grid tiles built by scripts/pop/build_pop_tiles.py from POP_DATA_DIR (docker volume),
// so the dataset can be installed or replaced without rebuilding the site. 404 = no dataset installed.
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
const ROOT = path.resolve(process.env.POP_DATA_DIR || path.join(process.cwd(), 'data', 'pop'));
const OK = /^(index\.json|t\/-?\d{1,2}\/-?\d{1,3}\.bin)$/;

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const rel = (await ctx.params).path.join('/');
  if (!OK.test(rel)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const file = path.join(ROOT, rel);
  try {
    const st = await stat(file);
    const body = await readFile(file);
    const json = rel === 'index.json';
    return new NextResponse(new Uint8Array(body), {
      headers: {
        'content-type': json ? 'application/json' : 'application/octet-stream',
        'content-length': String(st.size),
        // index can change when a new dataset is installed; tiles are immutable per dataset build
        'cache-control': json ? 'public, max-age=300' : 'public, max-age=86400',
        etag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`,
      },
    });
  } catch {
    return NextResponse.json({ error: 'population dataset not installed' }, { status: 404 });
  }
}
