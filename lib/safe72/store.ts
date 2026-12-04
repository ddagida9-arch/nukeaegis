// SAFE72 local storage (MY SAFE72, 명령서 §17). Everything a visitor enters stays in this browser unless they export it.
// Keys are namespaced; reads never throw (private mode / blocked storage → defaults, and the page says so).
export const KEYS = {
  diag: 'safe72-diagnosis',        // { at, answers, household, score, grade }[] (latest last, max 10)
  kit: 'safe72-kit',               // builder input + extra + removed + prices
  owned: 'safe72-owned',           // { id, qty, expires?: 'YYYY-MM-DD', checked?: 'YYYY-MM-DD' }[]
  fav: 'safe72-fav-items',         // item ids
  shelters: 'safe72-fav-shelters', // { id, name, address, lat, lon }[]
  academy: 'safe72-academy',       // { done: string[], quiz: Record<course, number> }
  downloads: 'safe72-downloads',   // { id, at }[]
  goals: 'safe72-goals',           // { month: 'YYYY-MM', text, done }[]
  prices: 'safe72-prices',         // user-entered prices by item id (KRW)
  consent: 'safe72-sync-consent',
} as const;
export const FAMILY_PLAN_KEY = 'nuke-aegis-family-plan';   // the existing 가족 대비 계획 (/prepare)

export function load<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v == null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
/** returns false when the browser blocks storage */
export function save(k: string, v: unknown): boolean {
  try { localStorage.setItem(k, JSON.stringify(v)); window.dispatchEvent(new CustomEvent('safe72-store', { detail: k })); return true; } catch { return false; }
}
export function remove(k: string) { try { localStorage.removeItem(k); } catch { /* */ } }

export function exportAll(): string {
  const o: Record<string, unknown> = { app: 'SAFE72', version: 1, exported: new Date().toISOString() };
  for (const k of [...Object.values(KEYS), FAMILY_PLAN_KEY]) o[k] = load(k, null);
  return JSON.stringify(o, null, 2);
}
/** Only known keys are imported; values must be JSON objects/arrays (no code). */
export function importAll(text: string): number {
  const o = JSON.parse(text);
  if (!o || o.app !== 'SAFE72') throw new Error('SAFE72 백업 파일이 아닙니다.');
  let n = 0;
  for (const k of [...Object.values(KEYS), FAMILY_PLAN_KEY]) if (o[k] != null && typeof o[k] === 'object') { save(k, o[k]); n++; }
  return n;
}
export function clearAll() { for (const k of Object.values(KEYS)) remove(k); }

export function logDownload(id: string) {
  const l = load<{ id: string; at: string }[]>(KEYS.downloads, []);
  save(KEYS.downloads, [...l.filter((x) => x.id !== id), { id, at: new Date().toISOString() }].slice(-40));
}
