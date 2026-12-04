// Shared data layer for the integrated screen: connection status (full mode) with a lite-mode fallback.
import { req } from '@/lib/monitor/client';
import type { OpsStatus } from './types';

export const opsApi = {
  status: () => req<OpsStatus>('/status'),
  history: (key?: string, hours = 72) => req<{ hours: number; summary: { source_key: string; runs: number; ok: number; errors: number; avg_latency_ms: number | null; last_at: string; success_rate: number | null }[];
    recent: { source_key: string; at: string; status: string; count: number | null; latency_ms: number | null; error: string | null }[] }>(`/admin/status/history?hours=${hours}${key ? `&key=${encodeURIComponent(key)}` : ''}`),
};
