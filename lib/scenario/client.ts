// Browser client for the scenario API (same /api/monitor proxy as the command center).
import { qs, req } from '@/lib/monitor/client';
import type { ModelOutput, Reference, Scenario, ScenarioSettings } from './types';

export const scenarioApi = {
  reference: () => req<Reference>('/scenario/reference'),
  list: (includeDrafts = false) => req<{ count: number; items: Scenario[]; disclaimer: { ko: string } }>('/scenarios' + qs({ include_drafts: includeDrafts || undefined })),
  get: (key: string | number) => req<Scenario>(`/scenarios/${key}`),
  create: (b: { slug: string; title_ko: string; summary_ko?: string; settings: ScenarioSettings; status: 'draft' | 'published' }) =>
    req<{ id: number }>('/scenarios', { method: 'POST', body: JSON.stringify(b) }),
  layers: (key: string | number, includeUnreviewed = false) =>
    req<{ scenario_id: number; count: number; items: ModelOutput[]; empty_note_ko: string | null }>(`/scenarios/${key}/layers` + qs({ include_unreviewed: includeUnreviewed || undefined })),
  outputs: (status: 'approved' | 'pending' | 'rejected' | 'all' = 'approved', scenarioId?: number) =>
    req<{ count: number; items: ModelOutput[] }>('/model-outputs' + qs({ status, scenario_id: scenarioId })),
  geojson: (o: ModelOutput) => req<unknown>(`/model-outputs/${o.id}/geojson`),
  upload: (b: Record<string, unknown>) => req<{ id: number; review_status: string; warnings: string[] }>('/model-outputs', { method: 'POST', body: JSON.stringify(b) }),
  uploadKml: (file: File, meta: Record<string, unknown>) => {
    const f = new FormData();
    f.append('file', file);
    f.append('meta', JSON.stringify(meta));
    return req<{ id: number; review_status: string; warnings: string[]; feature_count: number }>('/model-outputs/kml', { method: 'POST', body: f });
  },
  review: (id: number, decision: 'approve' | 'reject', note: string) =>
    req<{ review_status: string }>(`/model-outputs/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, note }) }),
  remove: (id: number) => req<{ ok: boolean }>(`/model-outputs/${id}`, { method: 'DELETE' }),
};
