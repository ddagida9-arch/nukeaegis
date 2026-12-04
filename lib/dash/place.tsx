// Place search for the dashboards: "lat, lon" typed directly, otherwise the site's geocoder
// (server: /api/earth-search with cache and limits; static: Nominatim from the browser via siteFetch).
import { siteFetch } from '@/lib/site/api';

export type Place = { name: string; lat: number; lon: number };
export async function searchPlaces(q: string): Promise<Place[]> {
  const v = q.trim();
  const m = v.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) return [{ name: `${(+m[1]).toFixed(4)}, ${(+m[2]).toFixed(4)}`, lat: +m[1], lon: +m[2] }];
  if (v.length < 2) return [];
  const r = await siteFetch(`/api/earth-search?q=${encodeURIComponent(v)}&lang=ko`);
  const j = (await r.json().catch(() => ({}))) as { results?: { nameKo: string; nameEn: string; lat: number; lon: number }[]; message?: string };
  if (!r.ok) throw new Error(j.message || `검색 실패 (${r.status})`);
  return (j.results ?? []).slice(0, 6).map((x) => ({ name: (x.nameKo || x.nameEn).split(',').slice(0, 2).join(','), lat: x.lat, lon: x.lon }));
}

export function PlaceSearchResults({ items, onPick, cls }: { items: Place[]; onPick: (p: Place) => void; cls: string }) {
  if (!items.length) return null;
  return (
    <ul className={cls} role="listbox" aria-label="검색 결과">
      {items.map((p) => (
        <li key={`${p.lat},${p.lon}`}><button type="button" onClick={() => onPick(p)}>{p.name} <small>{p.lat.toFixed(3)}, {p.lon.toFixed(3)}</small></button></li>
      ))}
    </ul>
  );
}
