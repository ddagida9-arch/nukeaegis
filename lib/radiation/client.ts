// Browser client for /api/radiation/* and /api/dispersion/* (through the /api/monitor proxy).
import { qs, req } from '@/lib/monitor/client';
import type { Alerts, Compare, Forecast, Measurements, Metadata, Run, Stations, Timeline, Trajectories } from './types';

export const radApi = {
  stations: (includeSample = true) => req<Stations>('/radiation/stations' + qs({ include_sample: includeSample })),
  measurements: (station: number | string, hours = 24) =>
    req<Measurements>('/radiation/measurements' + qs({ station: String(station), from: new Date(Date.now() - hours * 3600_000).toISOString() })),
  alerts: () => req<Alerts>('/radiation/alerts'),
  status: () => req<{ sources: { key: string; name: string; provider: string; enabled: boolean; last_status: string | null; last_success_at: string | null; last_error: string | null; config: Record<string, unknown> }[]; counts: { is_sample: boolean; stations: number; measurements: number }[]; sample_mode_enabled: boolean; is_admin: boolean }>('/radiation/status'),
  importCsv: (file: File, meta: Record<string, unknown>) => {
    const f = new FormData();
    f.append('file', file);
    f.append('meta', JSON.stringify(meta));
    return req<{ stations: number; inserted: number; duplicates: number; suspect: number; fail: number; alerts: number; rejected: string[]; rejected_count: number }>('/radiation/import-csv', { method: 'POST', body: f });
  },
  sample: (action: 'load' | 'clear') => req<Record<string, unknown>>('/radiation/sample' + qs({ action }), { method: 'POST' }),
  official: (b: Record<string, unknown>) => req<{ id: number }>('/radiation/alerts/official', { method: 'POST', body: JSON.stringify(b) }),
  runs: (status: 'approved' | 'pending' | 'rejected' | 'all' = 'approved') => req<{ count: number; items: Run[] }>('/dispersion/runs' + qs({ status })),
  metadata: (runId: number) => req<Metadata>('/dispersion/metadata' + qs({ run_id: runId })),
  timeline: (runId: number, level?: number, species?: string) => req<Timeline>('/dispersion/timeline' + qs({ run_id: runId, level_m: level, species })),
  forecast: (runId: number, idx: number, bbox?: string, maxCells = 60000) => req<Forecast>('/dispersion/forecast' + qs({ run_id: runId, idx, bbox, max_cells: maxCells })),
  trajectories: (runId: number) => req<Trajectories>('/dispersion/trajectories' + qs({ run_id: runId })),
  compare: (runId: number, time?: string) => req<Compare>('/dispersion/compare' + qs({ run_id: runId, time })),
  upload: (file: File, meta: Record<string, unknown>) => {
    const f = new FormData();
    f.append('file', file);
    f.append('meta', JSON.stringify(meta));
    return req<{ id: number; frames: number; trajectories: number; warnings: string[]; qc: Record<string, unknown> }>('/dispersion/runs', { method: 'POST', body: f });
  },
  review: (id: number, decision: 'approve' | 'reject', note: string) => req<{ review_status: string }>(`/dispersion/runs/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, note }) }),
};
