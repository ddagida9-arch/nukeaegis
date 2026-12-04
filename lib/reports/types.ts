// Mirrors backend/app/reports/models.py (ReportRequest) and the preview response.
export type Chapter = 'map' | 'impact' | 'weather' | 'radiation' | 'shelters' | 'evacuation';
export type ReportFormat = 'pdf' | 'docx';
export type MapMeta = {
  captured_at: string; width: number; height: number; camera: { lat?: number; lon?: number; height_m?: number; heading?: number; pitch?: number };
  basemap: string; terrain: string; buildings: string; attribution: string[]; legend: { label: string; kind: string; color: string }[]; target_marked: boolean;
};
export type ReportOptions = {
  title: string; chapters: Chapter[]; include_map: boolean; a3_map_appendix: boolean; shelter_radius_km: number;
  evac_instruction: 'unknown' | 'shelter_in_place' | 'evacuate'; evac_profile: 'walk' | 'elderly' | 'wheelchair' | 'car'; dispersion_run_id?: number | null;
};
export type ReportRequest = {
  simulation_id: string;
  scenario: { id: number | null; slug: string | null; title: string; summary: string; settings: Record<string, unknown> };
  simulation_time_s: number; ground_height_m: number | null; shown_model_output_ids: number[];
  map_image: string | null; map_meta: MapMeta | null; map_error: string | null; options: ReportOptions;
};
export type BlockStatus = 'ok' | 'partial' | 'no_data' | 'not_performed' | 'excluded';
export type Preview = {
  report_no: string; title: string; generated_at: string; summary: string[];
  outline: { no: string; title: string; blocks: { no: string; title: string; status: BlockStatus; note: string | null }[] }[];
  map: { status: 'ok' | 'failed' | 'excluded'; note: string | null }; html: string;
};
export type Phase = 'idle' | 'capture' | 'upload' | 'generate' | 'download' | 'done' | 'error';
export type Progress = { phase: Phase; pct: number | null; message: string; reportNo?: string; file?: string };
