import type * as CesiumNS from 'cesium';
import type { ExplosionState, ExplosionType } from '@/lib/explosion/logic';

export type { ExplosionState, ExplosionType };
export type Lang = 'ko' | 'en';
/** Live Cesium handles shared by the scene components. */
export type CesiumCtx = { C: typeof CesiumNS; viewer: CesiumNS.Viewer };
export type ModelView = { heading: number; autoRotate: boolean; track: boolean };
