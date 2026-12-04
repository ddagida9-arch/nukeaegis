// Same 5-level platform grading as backend/app/pipeline/risk.py (kept in sync by tests).
import type { RiskLevel } from '../types';

const PAGER: Record<string, RiskLevel> = { green: 2, yellow: 3, orange: 4, red: 5 };
const GDACS: Record<string, RiskLevel> = { green: 2, orange: 4, red: 5 };

export function earthquake(mag: number | null | undefined, pager: string | null | undefined, tsunami: boolean | null | undefined, source = 'USGS'): [RiskLevel, string] {
  const m = mag ?? 0;
  let lvl = (m < 4.5 ? 1 : m < 5.5 ? 2 : m < 6.5 ? 3 : m < 7.5 ? 4 : 5) as RiskLevel;
  const why = [`${source} M${m.toFixed(1)}`];
  const p = pager?.toLowerCase();
  if (p && PAGER[p]) {
    why.push(`PAGER ${p}`);
    lvl = Math.max(lvl, PAGER[p]) as RiskLevel;
  }
  if (tsunami) {
    why.push('tsunami flag');
    lvl = Math.max(lvl, 4) as RiskLevel;
  }
  return [lvl, `${why.join(' · ')} → 등급 ${lvl}`];
}

export function gdacs(alert: string | null | undefined, episodeAlert: string | null | undefined, hazard: string): [RiskLevel, string] {
  const a = (episodeAlert || alert || 'green').toLowerCase();
  const lvl = GDACS[a] ?? 2;
  return [lvl, `GDACS ${hazard} ${a} alert → 등급 ${lvl}`];
}
