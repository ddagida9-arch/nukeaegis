// Contract between the integrated screen (/monitor) and a feature module that shares its single Cesium viewer.
import type { EarthEngine } from '@/components/earth/engine';
import type { ModuleKey } from './types';

export type OpsCommand =
  | { type: 'selectShelter'; id: number; nonce: number }
  | { type: 'point'; lat: number; lon: number; label?: string; nonce: number }
  /** menu "분석 보고서": open the scenario module on its report tab */
  | { type: 'scenarioTab'; tab: 'report'; nonce: number };

export type Embed = {
  /** the one shared engine (null until the viewer is ready) */
  eng: EarthEngine | null;
  /** this module's panels are shown */
  active: boolean;
  /** map layers of this module that are switched on (layer id → on); modules draw only switched-on layers */
  layers: Record<string, boolean>;
  /** DOM nodes provided by the shell: left (module controls), bottom (module timeline / legend) */
  leftSlot: HTMLElement | null;
  bottomSlot: HTMLElement | null;
  /** class for the module's right panel (positioned by the shell) */
  rightClass: string;
  /** ask the shell to show this module (e.g. the user clicked one of its map objects while another module was active) */
  activate: () => void;
  /** switch the shell to another module (e.g. shelter detail → evacuation guidance) */
  goto: (m: ModuleKey) => void;
  /** last cross-module command from the shell (unified search etc.) */
  command: OpsCommand | null;
  moduleKey: ModuleKey;
};
