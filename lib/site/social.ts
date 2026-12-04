// Official channels (뉴스레터 · 카카오톡 채널 · 유튜브 · 인스타그램 · 틱톡). Order and labels follow the 명령서.
// URLs come from the operator only: server edition → GET /api/monitor/site/sns (admin screen / env), static edition →
// aegis-config.js `sns`. An empty or invalid URL is never replaced by a guessed one: the icon shows "준비 중".
import { IS_STATIC, SITE_OFF } from './config';

export type SnsKey = 'kakao' | 'youtube' | 'instagram' | 'tiktok';
export type Channel = 'newsletter' | SnsKey;
export type Place = 'header' | 'footer' | 'menu' | 'modal';
export type SnsConfig = Record<SnsKey, { url: string; enabled: boolean }> & { newsletter: { enabled: boolean } };

export const CHANNELS: { key: Channel; label: string; tip: string }[] = [
  { key: 'newsletter', label: '뉴스레터', tip: 'NUKE AEGIS 뉴스레터 신청' },
  { key: 'kakao', label: '카카오톡 채널', tip: 'NUKE AEGIS 카카오톡 채널 추가' },
  { key: 'youtube', label: '유튜브', tip: 'NUKE AEGIS 공식 유튜브' },
  { key: 'instagram', label: '인스타그램', tip: 'NUKE AEGIS 공식 인스타그램' },
  { key: 'tiktok', label: '틱톡', tip: 'NUKE AEGIS 공식 틱톡' },
];

export const SNS_HOSTS: Record<SnsKey, string[]> = {
  kakao: ['pf.kakao.com'],
  youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
  tiktok: ['tiktok.com', 'www.tiktok.com'],
};

/** Same rule as the server: https, the platform's own host, a real path, no credentials. */
export function validSnsUrl(key: SnsKey, url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && SNS_HOSTS[key].includes(u.hostname) && !u.username && !u.password && u.pathname.replace(/\//g, '').length >= 2 && url.length <= 300;
  } catch { return false; }
}

const EMPTY: SnsConfig = {
  kakao: { url: '', enabled: true }, youtube: { url: '', enabled: true }, instagram: { url: '', enabled: true }, tiktok: { url: '', enabled: true },
  newsletter: { enabled: true },
};

type StaticSns = Partial<Record<SnsKey, string | { url?: string; enabled?: boolean }>> & { newsletter?: boolean };
function fromStatic(): SnsConfig {
  const raw = (typeof window !== 'undefined' ? (window.AEGIS_CONFIG as { sns?: StaticSns } | undefined)?.sns : undefined) ?? {};
  const out: SnsConfig = JSON.parse(JSON.stringify(EMPTY));
  for (const k of ['kakao', 'youtube', 'instagram', 'tiktok'] as SnsKey[]) {
    const v = raw[k];
    const url = (typeof v === 'string' ? v : v?.url ?? '').trim();
    out[k] = { url: url && validSnsUrl(k, url) ? url : '', enabled: typeof v === 'object' && v?.enabled === false ? false : true };
  }
  if (raw.newsletter === false) out.newsletter.enabled = false;
  return out;
}

let cache: Promise<SnsConfig> | null = null;
export function loadSns(): Promise<SnsConfig> {
  if (cache) return cache;
  cache = (async () => {
    if (SITE_OFF) return fromStatic();
    try {
      const r = await fetch('/api/monitor/site/sns', { headers: { Accept: 'application/json' } });
      if (!r.ok) return fromStatic();
      const j = (await r.json()) as SnsConfig;
      for (const k of ['kakao', 'youtube', 'instagram', 'tiktok'] as SnsKey[]) if (j[k]?.url && !validSnsUrl(k, j[k].url)) j[k].url = '';
      return { ...EMPTY, ...j };
    } catch { return fromStatic(); }
  })();
  return cache;
}

/** Click count for the admin statistics (server edition only): channel + place, no identifier. */
export function trackClick(channel: Channel, place: Place) {
  if (SITE_OFF || IS_STATIC) return;
  try {
    void fetch('/api/monitor/site/sns-click', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ channel, place }) });
  } catch { /* statistics only */ }
}

// 구독 해지 link: the server edition has the page; without a backend (static / Vercel lite) nobody can subscribe,
// so the link goes to the privacy policy's newsletter section instead of a page that cannot work.
export const UNSUB_HREF = SITE_OFF ? '/privacy/#newsletter' : '/newsletter/unsubscribe/';
