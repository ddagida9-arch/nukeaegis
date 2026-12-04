// Browser client for the site-operation API (/api/monitor/site/* → FastAPI /api/site/*): anonymous visit counter,
// newsletter, paid reports. Only used in the server edition (the static edition has no backend).
import { SITE_OFF } from './config';

export type ReportSection = { heading: string; rows: [string, string][]; notes?: string[] };
export type ReportContent = {
  kind: 'nuclear' | 'climate' | 'carbon'; title: string; subtitle?: string; generated_at: string;
  sections: ReportSection[]; sources: string[]; caveats: string[];
};
export type PayConfig = { mode: 'demo' | 'test' | 'live'; provider: 'demo' | 'toss'; client_key: string | null; price: number; download_days: number; download_max: number };
export type PaidOrder = {
  order_id: string; kind: string; title: string; amount: number; status: string; provider: string; method: string | null;
  approved_at: string | null; receipt_url: string | null; downloads: number; canceled_at: string | null;
};

const BASE = '/api/monitor/site';

export class SiteError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}

async function call<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const r = await fetch(BASE + path, {
    ...rest, cache: 'no-store',
    headers: { Accept: 'application/json', ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(rest.headers as Record<string, string>) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (r.status === 204) return undefined as T;
  const t = await r.text();
  let b: unknown = null;
  try { b = t ? JSON.parse(t) : null; } catch { b = { detail: t }; }
  if (!r.ok) {
    const d = (b as { detail?: unknown })?.detail;
    if (d && typeof d === 'object' && !Array.isArray(d)) { const o = d as Record<string, unknown>; throw new SiteError(r.status, String(o.code ?? r.status), String(o.message ?? ''), o); }
    if (Array.isArray(d)) throw new SiteError(r.status, 'VALIDATION', '입력값을 확인하세요.');
    throw new SiteError(r.status, String(r.status), typeof d === 'string' ? d : `HTTP ${r.status}`);
  }
  return b as T;
}

export const site = {
  payConfig: () => call<PayConfig>('/pay/config'),
  createOrder: (content: ReportContent) => call<{ order_id: string; amount: number; order_name: string; content_sha256: string; provider: string; mode: string }>('/pay/orders', { method: 'POST', json: { content } }),
  confirm: (paymentKey: string, orderId: string, amount: number) =>
    call<{ order: PaidOrder; download_token: string; expires_at: string; max_downloads: number; already_confirmed?: boolean }>('/pay/confirm', { method: 'POST', json: { paymentKey, orderId, amount } }),
  fail: (orderId: string, code: string, message: string) => call<{ ok: boolean; status: string | null }>('/pay/fail', { method: 'POST', json: { orderId, code, message } }),
  order: (orderId: string, token: string) => call<{ order: PaidOrder; expires_at: string | null; remaining: number }>(`/pay/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(token)}`),
  pdf: async (orderId: string, token: string, content: ReportContent) => {
    const r = await fetch(`${BASE}/pay/orders/${encodeURIComponent(orderId)}/pdf`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, content }), cache: 'no-store' });
    if (!r.ok) { const t = await r.text(); let m = t; try { m = JSON.parse(t).detail; } catch { /* text */ } throw new SiteError(r.status, String(r.status), typeof m === 'string' ? m : `HTTP ${r.status}`); }
    return r.blob();
  },
  subscribe: (b: { email: string; consent_privacy: boolean; consent_marketing: boolean; source?: string }) =>
    call<{ ok: boolean; message: string; mail_mode: 'smtp' | 'outbox' }>('/newsletter', { method: 'POST', json: b }),
  confirmSub: (token: string) => call<{ ok: boolean; status: string; unsubscribe_url: string }>('/newsletter/confirm', { method: 'POST', json: { token } }),
  unsubscribe: (token: string) => call<{ ok: boolean; status: string }>('/newsletter/unsubscribe', { method: 'POST', json: { token } }),
  unsubscribeRequest: (email: string) => call<{ ok: boolean; message: string; mail_mode: string }>('/newsletter/unsubscribe-request', { method: 'POST', json: { email } }),
  marketingWithdraw: (token: string) => call<{ ok: boolean; marketing: boolean; status: string }>('/newsletter/marketing-withdraw', { method: 'POST', json: { token } }),
  deleteRequest: (email: string) => call<{ ok: boolean; message: string; mail_mode: string }>('/newsletter/delete-request', { method: 'POST', json: { email } }),
  deleteSub: (token: string) => call<{ ok: boolean; deleted: boolean }>('/newsletter/delete', { method: 'POST', json: { token } }),
};

/* ---------- anonymous statistics (server edition only; honours Do Not Track / Global Privacy Control) ---------- */
function optedOut() {
  if (typeof navigator === 'undefined') return true;
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.doNotTrack === '1' || n.globalPrivacyControl === true;
}
export function trackVisit(path: string) {
  if (SITE_OFF || optedOut()) return;
  let returning = false;
  try {
    const today = new Date().toISOString().slice(0, 10), last = localStorage.getItem('na-visit-day');
    returning = !!last && last !== today;          // only "visited on an earlier day: yes/no" leaves the browser
    localStorage.setItem('na-visit-day', today);
  } catch { /* storage blocked */ }
  void fetch(`${BASE}/visit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, returning }), keepalive: true }).catch(() => {});
}
export function trackSim(kind: 'sim_nuclear' | 'sim_climate' | 'sim_carbon' | 'sim_explosion' | 'report_preview') {
  if (SITE_OFF || optedOut()) return;
  void fetch(`${BASE}/event`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }), keepalive: true }).catch(() => {});
}

/* ---------- purchased reports kept in this browser (the server keeps no report content) ---------- */
export type StoredReport = { orderId: string; token: string; expires: string; content: ReportContent; title: string; kind: string; approved_at: string | null; receipt_url: string | null; provider: string; amount: number };
const KEY = 'na-paid-reports', PENDING = 'na-pay-pending';
const rd = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const wr = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full / blocked */ } };
export const paidStore = {
  list: () => rd<StoredReport[]>(KEY, []),
  put: (r: StoredReport) => wr(KEY, [r, ...rd<StoredReport[]>(KEY, []).filter((x) => x.orderId !== r.orderId)].slice(0, 30)),
  remove: (orderId: string) => wr(KEY, rd<StoredReport[]>(KEY, []).filter((x) => x.orderId !== orderId)),
  setPending: (p: { orderId: string; content: ReportContent; amount: number }) => wr(PENDING, { ...p, at: Date.now() }),
  pending: (orderId: string) => { const p = rd<{ orderId: string; content: ReportContent; amount: number } | null>(PENDING, null); return p && p.orderId === orderId ? p : null; },
  clearPending: () => { try { localStorage.removeItem(PENDING); } catch { /* */ } },
};

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
