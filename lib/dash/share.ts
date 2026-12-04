// Shareable scenario links: only the inputs (warhead, place, scenario, year …) go into the URL — never results.
// An instructor can send the link so every trainee opens the same scenario.
export function urlParams(): URLSearchParams {
  return typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
}
export const num = (v: string | null, lo: number, hi: number): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
export function placeFromUrl(q: URLSearchParams): { name: string; lat: number; lon: number } | null {
  const lat = num(q.get('lat'), -90, 90), lon = num(q.get('lon'), -180, 180);
  if (lat == null || lon == null) return null;
  return { name: (q.get('name') || `${lat.toFixed(4)}, ${lon.toFixed(4)}`).slice(0, 80), lat, lon };
}
export async function copyShareLink(params: Record<string, string | number | boolean | null | undefined>): Promise<string> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '' && v !== false) q.set(k, v === true ? '1' : String(v));
  const url = `${window.location.origin}${window.location.pathname}?${q}`;
  window.history.replaceState(null, '', `?${q}`);
  try { await navigator.clipboard.writeText(url); } catch {
    const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch { /* the address bar already shows the link */ }
    t.remove();
  }
  return url;
}
