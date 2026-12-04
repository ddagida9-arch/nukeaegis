// Types for the nuclear-disaster EDUCATION scenario system (/scenario).
export type Burst = 'air' | 'surface';
export type VisualClass = 'S' | 'M' | 'L';
export type Lighting = 'day' | 'night' | 'auto';
export type CameraMode = 'map' | 'orbit' | 'ground';
export type ConceptId = 'thermal' | 'blast' | 'initial_radiation' | 'fallout' | 'building_protection' | 'indoor_outdoor';
export type LayerKind = 'thermal' | 'blast' | 'initial_radiation' | 'fallout' | 'building_protection' | 'shelter_exposure' | 'other';

export type ScenarioSettings = {
  location: { lat: number; lon: number; name: string; virtual_city: boolean };
  burst: Burst;
  visual_class: VisualClass;
  local_time: string; // HH:MM (local solar time at the location)
  date?: string | null;
  lighting: Lighting;
  camera: CameraMode;
  wind_to_deg: number; // direction the cloud drifts TO (visual only)
  focus: ConceptId[];
};
export type Scenario = { id: number; slug: string; title_ko: string; title_en: string; summary_ko: string; settings: ScenarioSettings; is_preset: boolean; status: 'draft' | 'published' };

export type SourceRef = { src: string; locator?: string } | string;
export type Source = { title: string; org: string; year: number; url: string };
export type Reference = {
  version: string;
  disclaimer: { ko: string; en: string };
  sources: Record<string, Source>;
  concepts: { id: ConceptId; title_ko: string; icon: string; body_ko: string; key_points_ko: string[]; refs: SourceRef[] }[];
  actions: { phase: Phase; title_ko: string; items_ko: string[]; refs: string[] }[];
  timeline: Cue[];
  visual_classes: { note_ko: string; classes: { id: VisualClass; label_ko: string }[] };
  model_registry: { id: string; name: string; status_ko: string; notes_ko: string; refs: string[] }[];
  links: { title_ko: string; url: string; kind: string }[];
};
export type Phase = 'warning' | 'flash' | 'after_blast' | 'fallout' | 'shelter' | 'decon';
export type Cue = { t_s: number; phase: Phase; label_ko: string; refs: string[] };

export type Provenance = {
  model_name: string; model_version: string; organization: string; source_url: string; license: string;
  assumptions: string[]; limitations: string[]; uncertainty: { description: string; method?: string; range?: string; confidence?: string };
  run_at?: string; validation?: string; input_summary?: string; contact?: string; model_url?: string; input_format?: string; input_filename?: string;
};
export type ModelOutput = {
  id: number; scenario_id: number | null; title: string; layer_kind: LayerKind; format: 'geojson' | '3dtiles';
  tileset_url: string | null; feature_count: number; provenance: Provenance; review_status: 'pending' | 'approved' | 'rejected';
  review_note: string | null; reviewed_at: string | null; created_at: string; bbox: [number, number, number, number] | null;
  kind: 'model_output'; label_ko: string; note_ko: string; geojson_url: string | null;
};
