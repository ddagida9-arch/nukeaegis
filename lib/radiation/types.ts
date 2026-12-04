// Types for /radiation (observations, model results, alerts). Kinds are kept explicit: observation | model | sample.
export type Station = {
  id: number; network: string; station_id: string; name: string; operator: string | null; lat: number; lon: number; height_m: number | null;
  detector: string | null; interval_s: number; status: string; source: string; license: string; is_sample: boolean;
  observed_at: string | null; period_s: number | null; quantity: string | null; value: number | null; unit: string | null; value_nsv_h: number | null;
  qc_status: 'pass' | 'suspect' | 'fail' | 'missing' | null; qc_flags: string[] | null; collected_at: string | null; age_s: number | null; stale: boolean; data_label: string;
};
export type Stations = { count: number; items: Station[]; kind: 'observation'; label_ko: string; quantity_note_ko: string; units_note_ko: string; sample_present: boolean };
export type Measurements = { station: { id: number; network: string; station_id: string; name: string; is_sample: boolean }; count: number;
  items: { observed_at: string; value: number | null; unit: string; value_nsv_h: number | null; qc_status: string; qc_flags: string[] }[]; data_label: string };
export type Alert = { id: number; origin: 'official' | 'system'; kind: string; severity: string; title: string; body: string; instruction: string | null; issuer: string | null;
  source_url: string | null; station_pk: number | null; run_id: number | null; issued_at: string; expires_at: string | null; is_sample: boolean; geometry: unknown };
export type Alerts = { official?: Alert[]; system?: Alert[]; labels: { official: string; system: string } };
export type Run = {
  id: number; title: string; model_name: string; model_version: string; organization: string; source_url: string; license: string; quantity: string; quantity_ko: string;
  unit: string; species: string[]; levels_m: number[]; input_format: string; run_at: string | null; valid_from: string | null; valid_to: string | null;
  met_data: Record<string, unknown>; release_info: Record<string, unknown>; assumptions: string[]; limitations: string[];
  uncertainty: { description: string; method?: string; range?: string; confidence?: string; spread_field?: string; spread_note?: string };
  validation: string | null; qc_report: Record<string, unknown>; review_status: string; review_note: string | null; reviewed_at: string | null; is_sample: boolean;
  bbox: [number, number, number, number] | null; kind: 'model'; label_ko: string; time_note_ko: string;
};
export type Metadata = Run & { inventory: { level_m: number; species: string; frames: number; first: string; last: string; has_spread: boolean; vmax: number | null }[]; trajectories: number; comparable_with_stations: boolean };
export type Frame = { idx: number; valid_start: string; valid_end: string; level_m: number; species: string; kind: 'grid' | 'vector'; vmin: number | null; vmax: number | null; nonzero: number; has_spread: boolean };
export type Timeline = { run_id: number; quantity: string; unit: string; is_sample: boolean; count: number; frames: Frame[]; global_vmax: number | null; label_ko: string };
export type Forecast = {
  run_id: number; kind: 'model'; label_ko: string; is_sample: boolean; quantity: string; quantity_ko: string; unit: string; model: string;
  frame: Omit<Frame, 'kind' | 'nonzero'>; format: 'grid' | 'geojson'; lats?: number[]; lons?: number[]; values?: (number | null)[][]; spread?: (number | null)[][]; stride?: number; geojson?: unknown;
};
export type Trajectories = { run_id: number; label_ko: string; is_sample: boolean; count: number; items: { traj_no: number; points: { t: string; lat: number; lon: number; agl_m: number; age_h: number }[] }[]; note_ko: string };
export type Compare = { run_id: number; is_sample: boolean; unit_compared: string; frame: { idx: number; valid_start: string; valid_end: string; level_m: number };
  pairs: { station_id: string; network: string; name: string; lat: number; lon: number; observed_at: string; obs_nsv_h: number; model_nsv_h: number; ratio: number | null; diff_nsv_h: number }[];
  metrics: { n: number; mean_obs?: number; mean_model?: number; bias?: number; FB?: number | null; NMSE?: number | null; FAC2?: number | null }; notes: string[] };
