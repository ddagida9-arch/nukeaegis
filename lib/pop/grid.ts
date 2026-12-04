// Gridded population reader for the simulator (tiles made by scripts/pop/build_pop_tiles.py).
// Values are real counts from the configured dataset (e.g. GHS-POP 2025, 30" ≈ 1 km cells). Outside the dataset's
// bounding box the reader returns null ("no data") — it never substitutes an estimate.

export type PopMeta = {
  format: 'aegis-pop-v1';
  source: { name: string; producer: string; epoch: string; licence: string; url: string; citation?: string; kind?: string; file?: string };
  res_arcsec: number; tile_deg: 1; n: number; bbox: [number, number, number, number];
  tiles: number; total_population: number; bitset: string; built_at: string; grid_shift_arcsec?: [number, number];
};

const KM_LAT = 110.574, KM_LON = 111.32;

/** Area of one grid cell in km² at latitude lat. */
export function cellAreaKm2(lat: number, resArcsec: number) {
  const d = resArcsec / 3600;
  return d * KM_LAT * d * KM_LON * Math.cos((lat * Math.PI) / 180);
}

export async function inflate(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const ds = new DecompressionStream('deflate');          // zlib-wrapped deflate (Python zlib.compress)
  return new Response(new Blob([buf]).stream().pipeThrough(ds)).arrayBuffer();
}

export class PopGrid {
  meta: PopMeta | null = null;
  private bits: Uint8Array | null = null;
  private tiles = new Map<number, Float32Array | null>();          // key = (lat+90)*360 + (lon+180)
  private pending = new Map<number, Promise<void>>();
  private lastK = -1;
  private lastT: Float32Array | null | undefined;
  constructor(private base: string, private fetcher: (u: string) => Promise<Response> = (u) => fetch(u)) {}

  /** Loads index.json. Resolves to null when no population dataset is installed. */
  async init(): Promise<PopMeta | null> {
    if (this.meta) return this.meta;
    try {
      const r = await this.fetcher(`${this.base}/index.json`);
      if (!r.ok) return null;
      const m = (await r.json()) as PopMeta;
      if (m.format !== 'aegis-pop-v1') return null;
      this.meta = m;
      this.bits = Uint8Array.from(atob(m.bitset), (c) => c.charCodeAt(0));
      return m;
    } catch {
      return null;
    }
  }

  covers(lat: number, lng: number) {
    const b = this.meta?.bbox;
    return !!b && lng >= b[0] && lng < b[2] && lat >= b[1] && lat < b[3];
  }
  private hasTile(la: number, lo: number) {
    if (!this.bits) return false;
    const k = (la + 90) * 360 + (lo + 180);
    return k >= 0 && k < 64800 && (this.bits[k >> 3] & (1 << (k & 7))) !== 0;
  }

  /** Fetch every tile intersecting the square of half-size rKm around (lat, lng). */
  async ensure(lat: number, lng: number, rKm: number) {
    if (!this.meta) return;
    const dLat = rKm / KM_LAT, dLng = rKm / (KM_LON * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
    const jobs: Promise<void>[] = [];
    for (let la = Math.floor(lat - dLat); la <= Math.floor(lat + dLat); la++)
      for (let lo0 = Math.floor(lng - dLng); lo0 <= Math.floor(lng + dLng); lo0++) {
        const lo = ((lo0 + 180) % 360 + 360) % 360 - 180;
        if (la < -90 || la > 89) continue;
        const key = (la + 90) * 360 + (lo + 180);
        if (this.tiles.has(key)) continue;
        if (!this.hasTile(la, lo)) { this.tiles.set(key, null); continue; }
        let p = this.pending.get(key);
        if (!p) {
          p = (async () => {
            try {
              const r = await this.fetcher(`${this.base}/t/${la}/${lo}.bin`);
              if (!r.ok) throw new Error(String(r.status));
              this.tiles.set(key, new Float32Array(await inflate(await r.arrayBuffer())));
            } finally {
              this.pending.delete(key);
            }
          })();
          this.pending.set(key, p);
        }
        jobs.push(p);
      }
    await Promise.all(jobs);
  }

  /** Persons in the 30" cell containing the point; null = outside dataset or tile not loaded. */
  cellAt(lat: number, lng: number): number | null {
    if (!this.meta || !this.covers(lat, lng)) return null;
    const la = Math.floor(lat), lo = Math.floor(lng), key = (la + 90) * 360 + (lo + 180);
    let t: Float32Array | null | undefined;
    if (key === this.lastK) t = this.lastT;
    else { t = this.tiles.get(key); if (t !== undefined) { this.lastK = key; this.lastT = t; } }
    if (t === undefined) return null;
    if (!t) return 0;                                       // tile without people (sea, desert, ice)
    const n = this.meta.n;
    const row = Math.min(n - 1, Math.floor((la + 1 - lat) * n)), col = Math.min(n - 1, Math.floor((lng - lo) * n));
    return t[row * n + col];
  }
  /** Population density (persons / km²) at a point; null when not covered. */
  density(lat: number, lng: number): number | null {
    const c = this.cellAt(lat, lng);
    return c === null ? null : c / cellAreaKm2(lat, this.meta!.res_arcsec);
  }
  /** People within rKm of the point. Cells fully inside count whole, cells cut by the circle count by the share of
   *  their area inside it (5x5 sub-samples, i.e. people assumed evenly spread inside one 30" cell). */
  sumCircle(lat: number, lng: number, rKm: number): { pop: number; partial: boolean } {
    const m = this.meta;
    if (!m) return { pop: 0, partial: true };
    const d = m.res_arcsec / 3600, cosl = Math.cos((lat * Math.PI) / 180);
    const kx = KM_LON * cosl, ky = KM_LAT, hw = (d * kx) / 2, hh = (d * ky) / 2, diag = Math.hypot(hw, hh);
    const dLat = rKm / KM_LAT, dLng = rKm / (KM_LON * Math.max(0.05, cosl));
    let pop = 0, partial = false;
    for (let y = Math.floor((lat - dLat) / d); y <= Math.floor((lat + dLat) / d); y++) {
      const cy = (y + 0.5) * d, py = (cy - lat) * ky;
      for (let x = Math.floor((lng - dLng) / d); x <= Math.floor((lng + dLng) / d); x++) {
        const cx = (x + 0.5) * d, px = (cx - lng) * kx, dist = Math.hypot(px, py);
        if (dist - diag > rKm) continue;
        let f = 1;
        if (dist + diag > rKm) {
          let n = 0;
          for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (Math.hypot(px - hw + ((i + 0.5) * 2 * hw) / 5, py - hh + ((j + 0.5) * 2 * hh) / 5) <= rKm) n++;
          if (!n) continue;
          f = n / 25;
        }
        const v = this.cellAt(cy, cx);
        if (v === null) partial = true; else pop += v * f;
      }
    }
    return { pop, partial };
  }
}
