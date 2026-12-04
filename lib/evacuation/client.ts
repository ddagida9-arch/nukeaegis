// Browser client for /api/evacuation/* (through the /api/monitor proxy).
import { qs, req } from '@/lib/monitor/client';
import type { FC, Incident, Instruction, PlanResult, Profile } from './types';

export type PlanReq = { origin: { lat: number; lon: number }; profile: Profile; incident: Incident; official_instruction: Instruction; shelter_id?: number | null; consent: true };
export const evacApi = {
  routes: (b: PlanReq) => req<PlanResult>('/evacuation/routes', { method: 'POST', body: JSON.stringify(b) }),
  recalc: (b: PlanReq & { previous_edge_ids: number[] }) => req<PlanResult>('/evacuation/recalculate', { method: 'POST', body: JSON.stringify(b) }),
  hazards: (bbox: string) => req<FC>('/evacuation/hazards' + qs({ bbox })),
  closures: (bbox: string) => req<FC>('/evacuation/road-closures' + qs({ bbox })),
};
