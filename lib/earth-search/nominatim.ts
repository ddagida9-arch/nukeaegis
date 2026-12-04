// Nominatim result → Place mapping, shared by the server route (/api/earth-search) and the static edition's browser search.
import type { Place } from '@/components/earth/places';

export type NominatimItem = {
  place_id: number | string;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  addresstype?: string;
  type?: string;
  category?: string;
  boundingbox?: string[];
  namedetails?: Record<string, string>;
};

export function mapItem(it: NominatimItem): Place | null {
  const lat = Number(it.lat);
  const lon = Number(it.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const nd = it.namedetails || {};
  const parts = String(it.display_name || '').split(',').map((s) => s.trim()).filter(Boolean);
  const base = it.name || parts[0] || '';
  const at = it.addresstype || it.type || '';
  const kind: Place['kind'] = at === 'country' ? 'country' : ['city', 'town', 'village', 'municipality', 'state', 'province'].includes(at) ? 'city' : 'place';
  const bb = it.boundingbox?.map(Number);
  return {
    id: `osm-${it.place_id}`,
    nameKo: (nd['name:ko'] || base).slice(0, 120),
    nameEn: (nd['name:en'] || nd['int_name'] || nd['name'] || base).slice(0, 120),
    country: parts.length > 1 ? parts[parts.length - 1].slice(0, 80) : undefined,
    lat,
    lon,
    kind,
    bbox: bb && bb.length === 4 && bb.every(Number.isFinite) ? [bb[0], bb[1], bb[2], bb[3]] : undefined,
    source: 'osm',
  };
}

/** Nominatim search URL with the parameters both editions use. */
export function searchUrl(base: string, q: string, lang: 'ko' | 'en') {
  const url = new URL(`${base}/search`);
  url.searchParams.set('q', q);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('namedetails', '1');
  url.searchParams.set('limit', '8');
  url.searchParams.set('accept-language', lang === 'en' ? 'en,ko' : 'ko,en');
  return url;
}

/** Map + de-duplicate a raw Nominatim response. */
export function toPlaces(raw: unknown): Place[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const it of raw as NominatimItem[]) {
    const p = mapItem(it);
    if (!p) continue;
    const k = `${p.nameEn}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}
