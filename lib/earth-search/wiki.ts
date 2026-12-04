// Wikipedia summary + nearby-places lookup, shared by the server route (/api/place-info) and the static edition.
// The caller supplies how JSON is fetched (server: with User-Agent, throttled; browser: CORS with origin=*).
export type GetJson = (url: string) => Promise<unknown | null>;
export type Summary = { title: string; extract: string; thumb?: string; url: string; description?: string };
export type Nearby = { title: string; lat: number; lon: number; description?: string; thumb?: string; dist?: number; url: string };
export type PlaceInfo = { lang: 'ko' | 'en'; summary: Summary | null; nearby: Nearby[] };

export async function summaryFor(getJson: GetJson, wikiBase: (l: string) => string, lang: string, title: string): Promise<Summary | null> {
  const j = (await getJson(`${wikiBase(lang)}/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`)) as {
    type?: string;
    title?: string;
    extract?: string;
    description?: string;
    thumbnail?: { source?: string };
    content_urls?: { desktop?: { page?: string } };
  } | null;
  if (!j || j.type === 'disambiguation' || !j.extract) return null;
  return {
    title: String(j.title ?? title),
    extract: String(j.extract).slice(0, 900),
    description: j.description ? String(j.description).slice(0, 160) : undefined,
    thumb: j.thumbnail?.source,
    url: j.content_urls?.desktop?.page ?? `${wikiBase(lang)}/wiki/${encodeURIComponent(title)}`,
  };
}

export async function nearbyFor(getJson: GetJson, wikiBase: (l: string) => string, lang: string, lat: number, lon: number, radius: number): Promise<Nearby[]> {
  const u = new URL(`${wikiBase(lang)}/w/api.php`);
  const p = {
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'geosearch',
    ggscoord: `${lat}|${lon}`,
    ggsradius: String(radius),
    ggslimit: '16',
    prop: 'pageimages|coordinates|description',
    piprop: 'thumbnail',
    pithumbsize: '320',
    pilimit: '16',
    colimit: '16',
  };
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
  const j = (await getJson(u.toString())) as {
    query?: { pages?: { title: string; description?: string; thumbnail?: { source?: string }; coordinates?: { lat: number; lon: number }[]; index?: number }[] };
  } | null;
  const pages = j?.query?.pages ?? [];
  const R = 6371000;
  const out: Nearby[] = [];
  for (const pg of pages) {
    const c = pg.coordinates?.[0];
    if (!c) continue;
    const dLat = ((c.lat - lat) * Math.PI) / 180;
    const dLon = ((c.lon - lon) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat * Math.PI) / 180) * Math.cos((c.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    out.push({
      title: pg.title,
      lat: c.lat,
      lon: c.lon,
      description: pg.description?.slice(0, 120),
      thumb: pg.thumbnail?.source,
      dist: Math.round(2 * R * Math.asin(Math.sqrt(a))),
      url: `${wikiBase(lang)}/wiki/${encodeURIComponent(pg.title.replace(/ /g, '_'))}`,
    });
  }
  // photos first, then nearest
  return out.sort((a, b) => Number(!!b.thumb) - Number(!!a.thumb) || (a.dist ?? 0) - (b.dist ?? 0)).slice(0, 12);
}

export async function loadPlaceInfo(getJson: GetJson, wikiBase: (l: string) => string, lang: 'ko' | 'en', lat: number, lon: number, title: string, radius: number): Promise<PlaceInfo> {
  let usedLang: 'ko' | 'en' = lang;
  let summary = title ? await summaryFor(getJson, wikiBase, lang, title) : null;
  let nearby = await nearbyFor(getJson, wikiBase, lang, lat, lon, radius);
  if (!summary && !nearby.length && lang === 'ko') {
    // Korean Wikipedia is smaller; fall back to English
    usedLang = 'en';
    nearby = await nearbyFor(getJson, wikiBase, 'en', lat, lon, radius);
  }
  if (!summary && !title && nearby[0] && (nearby[0].dist ?? 1e9) < 1500) summary = await summaryFor(getJson, wikiBase, usedLang, nearby[0].title);
  return { lang: usedLang, summary, nearby };
}
