// Shared data layer types for the integrated operations screen (/monitor).
export type ModuleKey = 'situation' | 'weather' | 'scenario' | 'radiation' | 'evacuation' | 'shelters';
export type ConnState = 'connected' | 'stale' | 'error' | 'not_configured' | 'pending' | 'manual' | 'disabled' | 'no_data' | 'offline';
/** What a displayed value is. Every layer and panel declares one so observed, forecast and simulated data are never mixed. */
export type DataKind = 'observed' | 'forecast' | 'model' | 'visual' | 'official' | 'reference' | 'sample';
export type SourceStatus = {
  key: string; name: string; provider: string; module: ModuleKey; state: ConnState; state_ko: string; license: string | null;
  last_run_at: string | null; last_success_at: string | null; last_error: string | null; last_count: number | null; latency_ms: number | null;
  interval_s: number | null; requires_key: boolean; key_configured: boolean | null; note?: string;
};
export type ModuleStatus = { key: ModuleKey; name: string; state: ConnState; state_ko: string; sources: number; connected: number; last_success_at: string | null };
export type OpsStatus = {
  generated_at: string; mode: 'full' | 'lite'; note?: string;
  infra: { api: boolean; db: boolean; redis?: boolean; worker?: { alive: boolean; last_heartbeat?: string | null } };
  modules: ModuleStatus[]; sources: SourceStatus[];
};
export type LayerDef = { id: string; module: ModuleKey; label: string; kind: DataKind; defaultOn: boolean };
export type SearchHit =
  | { type: 'coord'; lat: number; lon: number; label: string }
  | { type: 'country'; lat: number; lon: number; label: string; sub: string; iso2: string; area_km2: number | null }
  | { type: 'city'; lat: number; lon: number; label: string; sub: string; iso2: string }
  | { type: 'address'; lat: number; lon: number; label: string; sub: string; bbox?: [number, number, number, number] }
  | { type: 'shelter'; lat: number; lon: number; label: string; sub: string; id: number };
