// Viewer display preferences (accessibility + data saving), stored only in this browser.
//   large    큰 글씨            contrast 고대비 (불투명 패널, 진한 글자, 굵은 포커스)
//   easy     쉬운 한국어          voice    음성 안내 버튼 표시 (화면 읽어 주기)
//   lowData  저사양·데이터 절약 (2D 지도, 지형·3D 건물·대기 효과 끔)
// Applied as data attributes on <html> (data-a11y-large, data-a11y-contrast, data-easy, data-low-data) so every
// page's CSS can react; a tiny inline script in the layout applies them before first paint.
export type Prefs = { large: boolean; contrast: boolean; easy: boolean; voice: boolean; lowData: boolean };
export const DEFAULT_PREFS: Prefs = { large: false, contrast: false, easy: false, voice: false, lowData: false };
export const PREFS_KEY = 'nuke-aegis-prefs';
export const PREFS_EVENT = 'nuke-aegis-prefs';

export function readPrefs(): Prefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function applyPrefs(p: Prefs) {
  const h = document.documentElement;
  const set = (k: string, on: boolean) => (on ? h.setAttribute(k, '') : h.removeAttribute(k));
  set('data-a11y-large', p.large);
  set('data-a11y-contrast', p.contrast);
  set('data-easy', p.easy);
  set('data-low-data', p.lowData);
}

export function writePrefs(p: Prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* storage blocked: still applied for this page */ }
  applyPrefs(p);
  window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: p }));
}

/** Slow network, Save-Data or a low-memory device → suggest the data-saving mode (never switched on silently). */
export function suggestLowData(): string | null {
  if (typeof navigator === 'undefined') return null;
  const n = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  if (n.connection?.saveData) return '데이터 절약 모드가 켜져 있습니다';
  if (n.connection?.effectiveType && /(^|-)(2g|3g)$/.test(n.connection.effectiveType)) return '인터넷 연결이 느립니다';
  if (n.deviceMemory && n.deviceMemory <= 2) return '기기 메모리가 작습니다';
  return null;
}

/** Inline script for <head>: apply saved preferences before the first paint (no flash of the wrong mode). */
export const PREFS_BOOT = `try{var p=JSON.parse(localStorage.getItem('${PREFS_KEY}')||'{}'),h=document.documentElement;p.large&&h.setAttribute('data-a11y-large','');p.contrast&&h.setAttribute('data-a11y-contrast','');p.easy&&h.setAttribute('data-easy','');p.lowData&&h.setAttribute('data-low-data','')}catch(e){}`;
