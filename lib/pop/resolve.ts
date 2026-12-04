// Picks the population source for a ground-zero point (same rule as the simulator):
// installed population grid (real counts) > built-in Korean city approximation > none (no numbers).
import { popBase } from '@/lib/site/config';
import { inKoreaApprox, type PopMode, type PopSource } from '@/lib/sim/model';
import { PopGrid, type PopMeta } from './grid';

let grid: PopGrid | null = null;
export async function resolvePopulation(lat: number, lng: number, radiusKm = 300): Promise<{ src: PopSource | null; mode: PopMode; meta: PopMeta | null }> {
  grid ??= new PopGrid(popBase());
  const meta = await grid.init();
  if (meta && grid.covers(lat, lng)) {
    try {
      await grid.ensure(lat, lng, radiusKm);
      return { src: grid, mode: 'grid', meta };
    } catch { /* tile fetch failed → fall through */ }
  }
  return { src: null, mode: inKoreaApprox(lat, lng) ? 'approx' : 'none', meta };
}
