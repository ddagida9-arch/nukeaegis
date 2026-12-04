// Types for /api/shelters/* (backend: app/routers/shelters.py, app/shelters/service.py).
export type GradeCode = 'A' | 'B' | 'C' | 'U';
export type Origin = 'public' | 'admin' | 'operator_report' | 'unknown';
export type Grade = { code: GradeCode; label: string; protection_status: string; basis: string | null; official_certification: false; disclaimer: string };
export type Operating = { code: 'open' | 'closed' | 'full' | 'unknown'; label: string; updated_at: string | null; reported_by: string | null; published_status: string };
export type Capacity = {
  published: { value: number | null; display: string; source: string | null; data_date: string | null; collected_at: string | null; label: string };
  field_verified: { value: number | null; display: string; observed_on: string | null; evidence: string | null; approved_at: string | null; label: string };
  available_now: { value: number | null; display: string; updated_at: string | null; reported_by: string | null; label: string };
  realtime_occupancy: { value: number | null; display: string; measured_at: string | null; source: string | null; provided: boolean; stale: boolean; stale_after_min: number; label: string };
  remaining: { value: number | null; reason?: string; basis?: string; as_of?: string };
  updated_at: string | null;
};
export type Fac = { value: unknown; display: string; origin: Origin };
export type ShelterItem = {
  id: number; external_id: string; name: string; facility_type: string | null; normal_use: string | null; address_road: string | null; address_jibun: string | null;
  lat: number | null; lon: number | null; capacity: number | null; area_m2: number | null; is_underground: boolean | null; manager_org: string | null; manager_tel: string | null;
  sido: string | null; sigungu: string | null; type_group: string; origin: 'public' | 'admin'; source_key: string; source_name: string; license: string;
  data_date: string | null; collected_at: string; coord_source: string | null; distance_m?: number; shelter_area_m2: number | null;
  grade: Grade; operating: Operating; capacity_info: Capacity; facilities: Record<string, Fac>;
  publish_status?: string; issues?: number;
};
export type FieldItem = { key: string; label: string; value: unknown; display: string; origin: Origin; evidence?: string; observed_on?: string; approved_at?: string;
  public_value?: unknown; public_display?: string; source?: string; data_date?: string; license?: string; updated_at?: string };
export type ShelterDetail = ShelterItem & {
  fields: FieldItem[]; notice: string; protection_label: string;
  entrances: { id: number; label: string; lat: number; lon: number; step_free: boolean | null; note: string | null; status: string }[];
  photos: { id: number; caption: string; taken_on: string | null; width: number; height: number; status: string; is_public: boolean }[];
  documents: { approved_count: number; by_kind: Record<string, number>; public: { kind: string; title: string; issuer: string; issued_on: string | null }[]; note: string } | AdminDoc[];
  models: { id: number; format: '3dtiles' | 'glb'; url: string; detail_level: string; provenance: Record<string, string>; height_offset_m: number; status: string }[];
  underground: { is_underground: boolean | null; display: string; floors: number | null; floors_display: string; shelter_area_m2: number | null;
    schematic: { floors: number; area_m2: number; assumed_floor_height_m: number; note: string } | null };
  provenance: { source_key: string; source: string; provider: string; license: string; terms_url: string; data_date: string | null; collected_at: string; origin: string; coord_source: string };
  quality_issues?: { code: string; severity: string; detail: string }[];
  changes?: { id: number; field: string; value: unknown; evidence: string; status: string; submitted_by_email: string | null; reviewed_by_email: string | null; submitted_at: string }[];
};
export type AdminDoc = { id: number; kind: string; title: string; issuer: string; doc_no: string | null; issued_on: string | null; sensitivity: string; status: string; file_name: string; size_bytes: number; sha256: string };
export type Feature = { type: 'Feature'; id?: number; geometry: { type: 'Point'; coordinates: [number, number] };
  properties: { id?: number; name?: string; grade?: GradeCode; type_group?: string; underground?: boolean | null; capacity_published?: number | null; operating?: string;
    cluster?: boolean; level?: 'sido' | 'grid'; key?: string; count?: number; protection_checked?: number } };
export type FC = { type: 'FeatureCollection'; features: Feature[]; metadata?: Record<string, unknown> };
export type Region = { sido: string; count: number; sigungu: { name: string; count: number }[] };
export type Filters = {
  q?: string; sido?: string; sigungu?: string; underground?: boolean; area_min?: number; area_max?: number; capacity_min?: number; capacity_max?: number;
  operating?: string[]; accessible?: boolean; grade?: GradeCode[]; protection_checked?: boolean; emergency_power?: boolean; water_supply?: boolean;
  lat?: number; lon?: number; radius_km?: number; bbox?: string;
};
