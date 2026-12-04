// Browser client for /api/shelters/* and /api/admin/shelters/* (through the /api/monitor proxy).
import { qs, req } from '@/lib/monitor/client';
import { toQuery } from './logic';
import type { AdminDoc, Capacity, FC, Filters, Operating, Region, ShelterDetail, ShelterItem } from './types';

type List = { total: number; count: number; offset: number; items: ShelterItem[]; notice: string; total_in_db: number };
export const shelterApi = {
  list: (f: Filters, o: { limit?: number; offset?: number; sort?: string } = {}) => req<List>('/shelters' + qs({ ...toQuery(f), ...o })),
  nearby: (lat: number, lon: number, radius_km: number, f: Filters = {}) => req<List>('/shelters/nearby' + qs({ ...toQuery(f), lat, lon, radius_km, limit: 50 })),
  detail: (id: number) => req<ShelterDetail>(`/shelters/${id}`),
  capacity: (ids: number[]) => req<{ items: ({ id: number; name: string; operating: Operating } & Capacity)[] }>('/shelters/capacity' + qs({ ids: ids.join(',') })),
  geojson: (f: Filters, cluster: string, cell_deg: number) => req<FC>('/shelters/geojson' + qs({ ...toQuery(f), cluster, cell_deg: cell_deg || undefined })),
  regions: () => req<{ items: Region[] }>('/shelters/regions'),
  photoUrl: (id: number) => `/api/monitor/shelters/photos/${id}`,
};

const form = (o: Record<string, string | Blob | undefined | null>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') fd.append(k, v);
  return fd;
};
export type SyncOut = { status: string; error?: string; reason?: string; inserted?: number; updated?: number; unchanged?: number; removed?: number; rejected?: number;
  no_coordinates?: number; reprojected?: number; valid?: number; quality?: Record<string, number>; notes?: string[] };
export const shelterAdmin = {
  sources: () => req<{ key: string; name: string; provider: string; url: string; license: string; enabled: boolean; config: Record<string, unknown>; last_run_at: string | null;
    last_status: string | null; last_error: string | null; last_count: number | null; published: number }[]>('/admin/shelters/sources'),
  sync: (source: string, file?: File | null) => req<SyncOut>('/admin/shelters/sync' + qs({ source }), { method: 'POST', body: file ? form({ file }) : undefined }),
  runs: () => req<{ id: number; source_key: string; started_at: string; finished_at: string | null; status: string; triggered_by: string; stats: Record<string, unknown>; notes: string[]; error: string | null }[]>('/admin/shelters/sync-runs'),
  quality: (code?: string) => req<{ total_facilities: number; issues: { code: string; severity: string; detail: string; n: number }[]; items?: { id: number; name: string; address_road: string; sido: string; source_key: string }[] }>('/admin/shelters/quality' + qs({ code })),
  recheck: () => req<{ grade_changes: number; issues: Record<string, number> }>('/admin/shelters/quality/recheck', { method: 'POST' }),
  list: (f: Filters & { status?: string; origin?: string }, offset = 0) => req<{ total: number; items: ShelterItem[] }>('/admin/shelters' + qs({ ...toQuery(f), limit: 50, offset })),
  detail: (id: number) => req<ShelterDetail & { documents: AdminDoc[] }>(`/admin/shelters/${id}`),
  history: (id: number) => req<{ audit: { id: number; at: string; actor: string; action: string; detail: Record<string, unknown> }[]; capacity_log: { kind: string; value: string | null; source: string; recorded_at: string }[] }>(`/admin/shelters/${id}/history`),
  register: (b: Record<string, unknown>) => req<{ id: number; publish_status: string; note: string }>('/admin/shelters', { method: 'POST', body: JSON.stringify(b) }),
  propose: (id: number, changes: Record<string, unknown>, evidence: string, observed_on?: string) =>
    req<{ change_ids: number[] }>(`/admin/shelters/${id}/changes`, { method: 'POST', body: JSON.stringify({ changes, evidence, observed_on: observed_on || null }) }),
  entrance: (id: number, b: { label: string; lat: number; lon: number; step_free: boolean | null; note?: string }) => req<{ id: number }>(`/admin/shelters/${id}/entrances`, { method: 'POST', body: JSON.stringify(b) }),
  model: (id: number, b: Record<string, unknown>) => req<{ id: number }>(`/admin/shelters/${id}/models`, { method: 'POST', body: JSON.stringify(b) }),
  document: (id: number, file: File, m: { kind: string; title: string; issuer: string; doc_no?: string; issued_on?: string; sensitivity: string }) =>
    req<{ id: number; sha256: string }>(`/admin/shelters/${id}/documents`, { method: 'POST', body: form({ file, ...m }) }),
  photo: (id: number, file: File, caption: string, is_public: boolean) => req<{ id: number }>(`/admin/shelters/${id}/photos`, { method: 'POST', body: form({ file, caption, is_public: String(is_public) }) }),
  operations: (id: number, b: Record<string, unknown>) => req<Capacity & { operating: Operating }>(`/admin/shelters/${id}/operations`, { method: 'PUT', body: JSON.stringify(b) }),
  queue: () => req<{ total: number; items: Record<string, { id: number; shelter_id: number; shelter_name: string; summary: string; submitted_by_email: string | null; submitted_at: string }[]> }>('/admin/shelters/queue'),
  review: (kind: string, id: number, decision: 'approve' | 'reject', note?: string) =>
    req<{ ok: boolean; grade: { code: string; label: string } }>('/admin/shelters/review', { method: 'POST', body: JSON.stringify({ kind, id, decision, note }) }),
};
