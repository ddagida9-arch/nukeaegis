// Types for /evacuation (mirrors backend/app/evacuation/service.py responses).
export type Profile = 'walk' | 'elderly' | 'wheelchair' | 'car';
export type Incident = 'nuclear' | 'radiological' | 'chemical' | 'flood' | 'tsunami' | 'earthquake' | 'fire' | 'landslide' | 'general';
export type Instruction = 'shelter_in_place' | 'evacuate' | 'unknown';
export type LineString = { type: 'LineString'; coordinates: [number, number][] };
export type Route = {
  kind: 'primary' | 'alternative' | 'other_shelter'; shelter_id: number; distance_m: number; time_s: number; road_distance_m: number;
  connector_m: { origin: number; shelter: number }; geometry: LineString; road_geometry: LineString; edge_ids: number[];
  bridges: number; tunnels: number; steps: number; hazards_crossed: { id: number; title: string }[]; main_roads: string[]; overlap_ratio?: number;
};
export type Shelter = {
  id: number; name: string; facility_type: string | null; address_road: string | null; lat: number; lon: number; capacity: number | null; capacity_effective: number | null;
  is_underground: boolean | null; protection_class: string; protection_verified: boolean; operating: string | null; occupancy: number | null; remaining: number | null;
  accessible: boolean | null; status_updated_at: string | null; straight_m: number; available: boolean; reachable?: boolean; unavailable_reasons: string[];
  notes: string[]; time_s?: number | null; shelter_snap_m?: number;
};
export type OfficialAlert = { id: number; title: string; issuer: string | null; instruction: string | null; source_url: string | null; issued_at: string; severity: string };
export type Guidance = { title_ko: string; actions: { phase: string; title_ko: string; items_ko: string[]; refs: string[] }[]; sources: Record<string, { title: string; org: string; year: number; url: string }> };
export type Policy = { mode: 'evacuate' | 'shelter_in_place'; routes_allowed: boolean; reasons: string[]; warnings?: string[]; official_alerts: OfficialAlert[]; guidance?: Guidance; note_ko?: string };
export type Uncertainty = { level: 'high' | 'medium' | 'low'; item: string; text: string };
export type Freshness = {
  road_network: { source: string; license: string; imported_at: string; data_timestamp: string | null; is_sample: boolean } | null;
  closures: { active: number; official: number; last_update: string | null }; hazards: { active: number; verified: number; last_update: string | null };
  shelters: { collected_at: string | null; data_date: string | null; status_last_update: string | null }; congestion: { connected: boolean; note: string }; generated_at: string;
};
export type PlanResult = {
  policy: Policy; profile: Profile; incident: Incident; routes: Route[]; shelters: Shelter[]; engine: string | null; freshness: Freshness;
  uncertainty?: Uncertainty[]; explanation?: { source: string; lines: string[] }; emergency_contacts: { name: string; tel?: string; url?: string }[];
  error?: { code: string; message: string }; rerouted?: string; origin_snap_m?: number; privacy: string;
  previous_route?: { now_blocked_edges: number; now_caution_edges: number; changed: boolean; note: string | null };
};
export type FC = { type: 'FeatureCollection'; features: { type: 'Feature'; geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> }[]; count: number; note?: string | null };
