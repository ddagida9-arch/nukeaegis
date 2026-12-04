// Shapes of /api/weather/* (FastAPI backend/app/routers/weather.py)
export type Kind = 'observation' | 'analysis' | 'forecast';

export type FieldMeta = { kind: 'forecast'; label: string; source: string; license: string; run_at: string; step_h: number; valid_at: string; lats: number[]; lons: number[] };
export type WindField = FieldMeta & { level: string; level_name: string; units: string; u: (number | null)[][]; v: (number | null)[][] };
export type ScalarField = FieldMeta & { var: string; name: string; unit: string; min: number | null; max: number | null; values: (number | null)[][] };

export type Runs = {
  run: { model: string; run_at: string; processed_at: string | null } | null;
  times: { step_h: number; valid_at: string }[];
  levels?: { id: string; name: string }[];
  scalars?: { id: string; name: string; unit: string }[];
  source: string;
  license?: string;
};

export type GridCell = { value: number | null; text: string; name: string; unit: string | null; label: string | null };
export type GridBlock = { kind: Kind; product: string; label: string; source: string; license: string; base_at: string; collected_at: string; items: { valid_at: string; values: Record<string, GridCell> }[] };

export type Current = {
  location: { lat: number; lon: number; in_korea: boolean; kma_grid: { nx: number; ny: number } | null };
  observation: null | {
    kind: 'observation'; label: string; source: string; license: string; observed_at: string; collected_at: string;
    station: { stn_id: string; name_ko: string | null; lat: number; lon: number; height_m: number | null; distance_km: number };
    values: Record<string, number | null>; definitions: Record<string, string>;
  };
  analysis: GridBlock | null;
  model: null | { kind: 'forecast'; label: string; source: string; license: string; run_at: string; step_h: number; valid_at: string; values: Record<string, number | null> };
  unavailable: { item: string; reason: string }[];
  generated_at: string;
};

export type Forecast = {
  location: { lat: number; lon: number; in_korea: boolean };
  kma_ultra: GridBlock | null;
  kma_short: GridBlock | null;
  ecmwf: null | { kind: 'forecast'; label: string; source: string; license: string; run_at: string; items: { step_h: number; valid_at: string; temperature_c: number | null; pressure_sea_hpa: number | null; wind_speed_ms: number; wind_dir_deg: number; gust_ms: number | null; precip_accum_mm: number | null }[] };
};

export type Alerts = {
  kind: 'official'; source: string; snapshot_at: string | null; connected: boolean; last_error: string | null; count: number;
  items: { external_id: string; wrn: string; wrn_name: string | null; lvl: string | null; cmd: string | null; reg_id: string; reg_ko: string | null; reg_up_ko: string | null; issued_at: string; effective_at: string | null }[];
  notes: string[]; official_url: string;
};

export type Stations = { count: number; items: { stn_id: string; name_ko: string | null; lat: number; lon: number; height_m: number | null; observed_at?: string | null; ta_c?: number | null; ws_ms?: number | null; wd_deg?: number | null; hm_pct?: number | null; rn_hr1_mm?: number | null }[] };

export type WxStatus = { sources: { key: string; name: string; enabled: boolean; requires_key: boolean; has_key: boolean; env_key: boolean | null; last_status: string | null; last_success_at: string | null; last_error: string | null; last_count: number | null }[]; data_go_kr_key: boolean };
