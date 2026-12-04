// SAFE72 operator content. Two sources, merged over the content shipped with the site:
//  - server edition: the SAFE72 CMS (FastAPI /api/safe72/content, reached through /api/monitor/safe72/*) — only
//    entries an admin has approved and whose publish time has passed are returned;
//  - static edition: window.AEGIS_CONFIG.safe72 in public/aegis-config.js (edit the file, no rebuild).
// Any failure (no backend, lite mode, network) silently keeps the shipped content; nothing is invented.
import { IS_STATIC } from '@/lib/site/config';

export type Book = { title: string; author?: string; publisher?: string; published?: string; isbn?: string; desc?: string; url?: string; image?: string };
export type Program = { title: string; desc?: string; schedule?: string; url?: string; contact?: string };
export type Notice = { title: string; body: string; date?: string };
export type Faq = { q: string; a: string };
export type Safe72Config = {
  heroImage?: string; products?: Record<string, unknown>[]; books?: Book[]; programs?: Program[]; prices?: Record<string, number>;
  notices?: Notice[]; faqs?: Faq[]; articles?: Record<string, unknown>[]; items?: Record<string, unknown>[];
};
export const CMS_KINDS = ['product', 'item', 'article', 'course', 'doc', 'question', 'rule', 'notice', 'faq', 'book', 'program', 'price', 'setting'] as const;
export type CmsKind = (typeof CMS_KINDS)[number];

export function staticConfig(): Safe72Config {
  if (typeof window === 'undefined') return {};
  const c = window.AEGIS_CONFIG?.safe72;
  return c && typeof c === 'object' ? (c as Safe72Config) : {};
}

const cache = new Map<string, Promise<Record<string, unknown>[]>>();
/** Published CMS entries of one kind (server edition). [] when unavailable. */
export function cmsList(kind: CmsKind): Promise<Record<string, unknown>[]> {
  if (IS_STATIC || typeof window === 'undefined') return Promise.resolve([]);
  if (!cache.has(kind)) {
    cache.set(kind, fetch(`/api/monitor/safe72/content?kind=${kind}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j: { items?: { data: Record<string, unknown> }[] }) => (Array.isArray(j.items) ? j.items.map((x) => x.data).filter((d) => d && typeof d === 'object') : []))
      .catch(() => []));
  }
  return cache.get(kind)!;
}

/** Operator data of one kind from whichever source this edition has. */
export async function operatorData<K extends keyof Safe72Config>(key: K, kind: CmsKind): Promise<Safe72Config[K] | undefined> {
  const st = staticConfig()[key];
  const cms = await cmsList(kind);
  if (key === 'prices') {
    const merged: Record<string, number> = { ...((st as Record<string, number>) ?? {}) };
    for (const p of cms) if (typeof p.id === 'string' && typeof p.price === 'number' && p.price >= 0) merged[p.id] = p.price;
    return merged as Safe72Config[K];
  }
  if (cms.length) return [...((st as unknown[]) ?? []), ...cms] as Safe72Config[K];
  return st;
}

/** Only http(s) or site-relative URLs are rendered as links/images (no javascript: etc.). */
export const safeUrl = (u: unknown): string | null => {
  if (typeof u !== 'string') return null;
  const t = u.trim();
  if (/^\/(?!\/)/.test(t)) return t;
  try { const x = new URL(t); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : null; } catch { return null; }
};
