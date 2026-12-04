// Runtime configuration and edition switch.
// - Map keys can come from the build (NEXT_PUBLIC_*) or, without rebuilding, from /aegis-config.js
//   (window.AEGIS_CONFIG) — the only way to set them on plain web hosting where the files are uploaded as built.
// - EDITION 'static' = exported files for ordinary web hosting (no Node/Python server): features that need the
//   backend are hidden and place search / Wikipedia cards call the public services from the browser.
/** ZERO COST MODE flags (NUKE AEGIS 2.0) — set in aegis-config.js `policy` (no rebuild) or NEXT_PUBLIC_* at build time. */
export type CostPolicy = {
  zeroCostMode: boolean; enablePaidApi: boolean; enableGoogle3d: boolean; enableExternalAi: boolean; enable3dDefault: boolean;
  enableServerReport: boolean; enableStaticFallback: boolean; enableLocalReport: boolean; enableOfflineGuide: boolean;
  enableUsageMonitoring: boolean; enableCesiumIon: boolean;
};
type AegisConfig = { cesiumIonToken?: string; googleMapsApiKey?: string; populationBase?: string; apiBase?: string;
  mapStyle?: { dark?: string; light?: string }; policy?: Partial<CostPolicy>;
  /** SAFE72 operator data for the static edition (no CMS): real product data, book, programs, prices. See lib/safe72/cms.ts. */
  safe72?: Record<string, unknown>;
  /** Official SNS channel URLs for the static edition (lib/site/social.ts). */
  sns?: Record<string, unknown> };
declare global {
  interface Window { AEGIS_CONFIG?: AegisConfig }
}

export const EDITION: 'server' | 'static' = process.env.NEXT_PUBLIC_EDITION === 'static' ? 'static' : 'server';
export const IS_STATIC = EDITION === 'static';
/** Site-operation backend (FastAPI: visit stats, newsletter, paid reports). Off in the static edition and in a
 *  Next-only deploy (e.g. Vercel without the backend: NEXT_PUBLIC_SITE_BACKEND=off) — those features are hidden. */
export const SITE_OFF = IS_STATIC || process.env.NEXT_PUBLIC_SITE_BACKEND === 'off';

type StrKey = 'cesiumIonToken' | 'googleMapsApiKey' | 'populationBase' | 'apiBase';
const fromWindow = (k: StrKey) => (typeof window !== 'undefined' ? (window.AEGIS_CONFIG?.[k] || '').trim() : '');

const envFlag = (v: string | undefined, d: boolean) => (v === undefined || v === '' ? d : v === 'true' || v === '1');
/** Safe defaults: everything that can cost money is off. */
export const DEFAULT_POLICY: CostPolicy = {
  zeroCostMode: envFlag(process.env.NEXT_PUBLIC_ZERO_COST_MODE, true),
  enablePaidApi: envFlag(process.env.NEXT_PUBLIC_ENABLE_PAID_API, false),
  enableGoogle3d: envFlag(process.env.NEXT_PUBLIC_ENABLE_GOOGLE_3D, false),
  enableExternalAi: envFlag(process.env.NEXT_PUBLIC_ENABLE_EXTERNAL_AI, false),
  enable3dDefault: envFlag(process.env.NEXT_PUBLIC_ENABLE_3D_DEFAULT, false),
  enableServerReport: envFlag(process.env.NEXT_PUBLIC_ENABLE_SERVER_REPORT, false),
  enableStaticFallback: true, enableLocalReport: true, enableOfflineGuide: true, enableUsageMonitoring: true,
  // Cesium ion Community plan is free for non-commercial use within its quota (docs/ZERO-COST-OPERATIONS.md).
  // false → the globe uses the free fallback imagery only, even when a token is configured.
  enableCesiumIon: envFlag(process.env.NEXT_PUBLIC_ENABLE_CESIUM_ION, true),
};
/** Effective policy. Values in aegis-config.js override the build; ZERO COST MODE then wins over every paid flag. */
export const policy = (): CostPolicy => {
  const w = typeof window !== 'undefined' ? window.AEGIS_CONFIG?.policy : undefined;
  const p: CostPolicy = { ...DEFAULT_POLICY };
  if (w) for (const k of Object.keys(p) as (keyof CostPolicy)[]) if (typeof w[k] === 'boolean') p[k] = w[k] as boolean;
  return p;
};
/** Google Photorealistic 3D Tiles are billed per request: allowed only when ZERO COST MODE is off and both the
 *  paid-API and Google-3D flags are on (admin decision, see docs/ZERO-COST-OPERATIONS.md). */
export const google3dAllowed = () => { const p = policy(); return !p.zeroCostMode && p.enablePaidApi && p.enableGoogle3d; };
/** Paid report sales (Toss) — off in ZERO COST MODE. */
export const reportSalesAllowed = () => { const p = policy(); return !p.zeroCostMode && p.enableServerReport; };

/** Cesium ion access token (public token; restrict it to your domain in the Cesium ion console). */
export const cesiumToken = () => (policy().enableCesiumIon ? fromWindow('cesiumIonToken') || process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN || undefined : undefined);
/** Google Maps Platform key for Photorealistic 3D Tiles — returned only when google3dAllowed(); otherwise the key is
 *  never handed to the map engine, so no Google tile request can happen even if a key is present in the config. */
export const googleKey = () => (google3dAllowed() ? fromWindow('googleMapsApiKey') || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || undefined : undefined);
/** Optional address of the Oracle helper API (e.g. https://api.example.com). Empty → static data only. */
export const apiBase = () => fromWindow('apiBase').replace(/\/$/, '');
/** Where the population grid tiles live (scripts/pop/build_pop_tiles.py output). Server edition: /api/pop (reads
 *  POP_DATA_DIR on the server). Static edition: /pop (upload the tiles into public_html/pop). Override in aegis-config.js. */
export const popBase = () => (fromWindow('populationBase') || (IS_STATIC ? '/pop' : '/api/pop')).replace(/\/$/, '');
