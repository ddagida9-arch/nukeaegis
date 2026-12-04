// Shared types for the /monitor command center (same shapes as the FastAPI backend responses).
export type RiskLevel = 1 | 2 | 3 | 4 | 5;
export type Verification = 'verified' | 'unverified' | 'in_review';
export type ValueType = 'measured' | 'estimated' | 'simulated';

export type MonitorEvent = {
  id: number | string;
  source: string;
  source_name?: string;
  source_reliability?: number;
  external_id: string;
  domain: 'disaster' | 'security' | 'radiation' | 'weather' | 'other';
  category: string;
  title: string;
  description?: string;
  country_iso2: string | null;
  place: string | null;
  lat: number | null;
  lon: number | null;
  location_accuracy_km: number | null;
  occurred_at: string;
  published_at: string | null;
  source_updated_at: string | null;
  collected_at: string;
  severity_value: number | null;
  severity_unit: string | null;
  severity_text: string | null;
  risk_level: RiskLevel;
  risk_basis: string;
  value_type: ValueType;
  verification: Verification;
  duplicate_of: number | string | null;
  url: string | null;
  license: string;
  alert_level?: string | null;
  magnitude?: number | null;
  depth_km?: number | null;
  tsunami?: boolean | null;
  is_current?: boolean | null;
  affected_countries?: string[] | null;
};

export type SourceStatus = {
  key: string;
  name: string;
  category: string;
  enabled: boolean;
  requires_key: boolean;
  has_key?: boolean;
  interval_s: number;
  last_run_at: string | null;
  last_success_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_count: number | null;
  last_latency_ms: number | null;
  reliability: number;
  license: string;
};

export type Stats = {
  since: string;
  bucket: 'hour' | 'day';
  by_category: { category: string; n: number; max_risk: number }[];
  by_country: { iso2: string; name: string; n: number; max_risk: number }[];
  series: { t: string; n: number; max_risk: number; avg_risk: number; n_caution: number }[];
  by_level: Record<string, number>;
  sources: SourceStatus[];
  generated_at: string;
};

export type GridPoint = { lat: number; lon: number; valid_at: string; temperature_c: number | null; wind_speed_ms: number | null; wind_dir_deg: number | null; pressure_hpa?: number | null; cloud_pct?: number | null; precipitation_mm?: number | null };

export type WeatherRow = {
  lat: number; lon: number; valid_at: string; kind: 'observation' | 'model_current' | 'forecast'; model?: string | null; issued_at?: string | null;
  temperature_c: number | null; humidity_pct: number | null; precipitation_mm: number | null; pressure_hpa: number | null; cloud_pct: number | null;
  wind_speed_ms: number | null; wind_dir_deg: number | null; pm10?: number | null; pm2_5?: number | null; us_aqi?: number | null;
};

export type PointWeather = {
  lat: number; lon: number; elevation_m?: number | null; current: WeatherRow | null; current_kind: string; forecast: WeatherRow[]; forecast_note: string;
  air: { pm10: number | null; pm2_5: number | null; us_aqi: number | null; time?: string | null }; source: string; source_url: string; collected_at: string; cached?: boolean;
};

export type Shelter = {
  id: number; name: string; facility_type: string | null; address_road: string | null; address_jibun: string | null; lat: number; lon: number;
  capacity: number | null; area_m2: number | null; is_underground: boolean | null; open_status: string | null; normal_use: string | null;
  manager_org: string | null; manager_tel: string | null; accessibility: string | null; protection_class: 'A' | 'B' | 'C'; protection_verified: boolean;
  protection_evidence: string | null; protection_label: string; distance_m: number; data_date: string | null; license: string;
  directions: { kakao: string; naver: string };
};

export type CountryInfo = {
  iso2: string; iso3: string; name_en: string; name_ko: string | null; official_en: string | null; capital: string | null; region: string | null;
  subregion: string | null; area_km2: number | null; lat: number; lon: number; source: string; license: string; max_risk: number;
  events: { id: number | string; category: string; title: string; risk_level: number; occurred_at: string; verification: string; source: string }[];
};

export type AIReport = {
  id: number; model: string; created_at: string; risk_level: number | null; error?: string | null;
  output: {
    overall_level: number; overall_basis: string; summary_ko: string; summary_en: string;
    key_points: { text_ko: string; text_en?: string; level: number; event_ids: number[] }[];
    korea_focus_ko: string; anomalies?: { text_ko: string; event_ids: number[] }[]; caveats: string[];
  };
  sources: { event_id: number; source: string; title: string; url: string | null }[];
};

export type Anomaly = { category: string; last_24h: number; daily_mean: number; daily_sd: number; baseline_days: number; z: number; anomalous: boolean; basis: string };

export type Health = { mode: 'full' | 'lite'; version?: string; db?: boolean; redis?: boolean; postgis?: string; time: string };
