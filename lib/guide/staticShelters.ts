// Nearest shelters from the static files (/data/shelters/index.json + 시·도별 JSON, built by scripts/data/build-shelters.cjs).
// Used where there is no server (정적판 /now, /card). Straight-line distance only — no route, no occupancy.
// Returns null when the site has no shelter data (never a made-up list).
import { fromRow, nearest, sidoFor, type Near, type ShelterIndex, type ShelterRow } from './shelters';

let idxP: Promise<ShelterIndex | null> | null = null;
const files = new Map<string, Promise<ShelterRow[]>>();

export function shelterIndex(): Promise<ShelterIndex | null> {
  idxP ??= fetch('/data/shelters/index.json', { cache: 'no-cache' }).then((r) => (r.ok ? (r.json() as Promise<ShelterIndex>) : null)).catch(() => null);
  return idxP;
}

export async function nearestStatic(lat: number, lon: number, n = 3, maxM = 5000): Promise<{ items: Near[]; index: ShelterIndex } | null> {
  const idx = await shelterIndex();
  if (!idx || !idx.count) return null;
  const at = { lat, lon };
  const codes = sidoFor(at).filter((c) => idx.files[c]);
  const lists = await Promise.all(codes.map((c) => {
    if (!files.has(c)) files.set(c, fetch(`/data/shelters/${idx.files[c]}`).then((r) => (r.ok ? r.json() : { items: [] })).then((j: { items?: ShelterRow[] }) => j.items ?? []).catch(() => []));
    return files.get(c)!.then((rows) => rows.map((row, i) => fromRow(row, c, i)));
  }));
  return { items: nearest(lists.flat(), at, n, maxM), index: idx };
}
