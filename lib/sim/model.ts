// Korean nuclear-disaster simulation model (educational approximation).
// Framework-free so it runs in the browser and in Node tests.
// Sources of method: Glasstone & Dolan (1977) cube-root scaling, NUKEMAP's published approach,
// simple Gaussian fallout plume with Way–Wigner decay (t^-1.2). Not for real-world decisions.

export type Scenario = { lat: number; lng: number; Y: number; air: boolean; windFrom: number; wind: number };
export type Effects = { fb: number; p20: number; p5: number; th: number; rad: number; p1: number; cloud: number };
export type ShelterType = 'pf5' | 'pf4' | 'mall' | 'pf3' | 'gov';
export type Resources = { area: number; occ: number; water: number; food: number; vent: number; fuel: number; burn: number; toil: number; med: number; radio: number; door: number };
export type Shelter = { x: number; z: number; type: ShelterType; area: number; cap: number; name: string; res: Resources | null; st: 0 | 1 | 2; eff: number; occ: number; over: number };
export type ObserverResult = {
  r: number; ta: number; psi: number; q: number; ir: number; R1: number; fa: number;
  doseBy: number[]; dose: number; lv: number;
  near: { i: number; d: number; s: Shelter }[];
  best: { i: number; d: number; s: Shelter; walkH: number; pf: number } | null;
};
export type Analysis = { dead: number; inj: number; pop1: number; fNo: number; fYes: number; need: number; placed: number; unsh: number; capTot: number; cnt: [number, number, number]; overN: number; O: ObserverResult };
/** Where population density comes from: a real gridded dataset, the built-in Korean city approximation, or nothing. */
export type PopMode = 'grid' | 'approx' | 'none';
export type PopSource = { density(lat: number, lng: number): number | null; sumCircle?(lat: number, lng: number, rKm: number): { pop: number; partial: boolean } };
/** The built-in approximation only describes South Korea's 30 largest cities. */
export const inKoreaApprox = (lat: number, lng: number) => lat >= 33 && lat <= 38.7 && lng >= 124.5 && lng <= 131;
export type Eval72 = { water: number; food: number; power: number; air: number; space: number; sanit: number; life: number; bott: [string, number] };
type Geo = { world: number[][]; kr: { n: string; r: number[][] }[] };

/* ---------------- reference data ---------------- */
type CityRow = [string, string, string, number, number, number, number, 0 | 1];
const CITY_ROWS: CityRow[] = [
  ['seoul', '서울', 'Seoul', 37.5665, 126.978, 9390000, 605, 1], ['busan', '부산', 'Busan', 35.1796, 129.0756, 3270000, 770, 1], ['incheon', '인천', 'Incheon', 37.4563, 126.7052, 3000000, 1067, 1],
  ['daegu', '대구', 'Daegu', 35.8714, 128.6014, 2370000, 1499, 1], ['daejeon', '대전', 'Daejeon', 36.3504, 127.3845, 1440000, 540, 1], ['gwangju', '광주', 'Gwangju', 35.1595, 126.8526, 1410000, 501, 1],
  ['ulsan', '울산', 'Ulsan', 35.5384, 129.3114, 1100000, 1062, 0], ['sejong', '세종', 'Sejong', 36.48, 127.289, 390000, 465, 0], ['suwon', '수원', 'Suwon', 37.2636, 127.0286, 1190000, 121, 1],
  ['changwon', '창원', 'Changwon', 35.2281, 128.6811, 1000000, 748, 0], ['goyang', '고양', 'Goyang', 37.6584, 126.832, 1070000, 268, 1], ['seongnam', '성남', 'Seongnam', 37.4201, 127.1265, 920000, 142, 1],
  ['yongin', '용인', 'Yongin', 37.2411, 127.1776, 1080000, 591, 1], ['bucheon', '부천', 'Bucheon', 37.5034, 126.766, 780000, 53, 1], ['anyang', '안양', 'Anyang', 37.3943, 126.9568, 550000, 58, 1],
  ['ansan', '안산', 'Ansan', 37.3219, 126.8309, 620000, 149, 1], ['namyangju', '남양주', 'Namyangju', 37.636, 127.2165, 730000, 458, 1], ['hwaseong', '화성', 'Hwaseong', 37.1995, 126.8312, 950000, 700, 0],
  ['uijeongbu', '의정부', 'Uijeongbu', 37.7381, 127.0337, 460000, 82, 1], ['gimpo', '김포', 'Gimpo', 37.6153, 126.7156, 490000, 276, 1], ['paju', '파주', 'Paju', 37.76, 126.78, 500000, 673, 0],
  ['cheongju', '청주', 'Cheongju', 36.6424, 127.489, 850000, 940, 0], ['jeonju', '전주', 'Jeonju', 35.8242, 127.148, 640000, 206, 0], ['pohang', '포항', 'Pohang', 36.019, 129.3435, 490000, 1129, 0],
  ['jeju', '제주', 'Jeju', 33.4996, 126.5312, 490000, 978, 0], ['chuncheon', '춘천', 'Chuncheon', 37.8813, 127.7298, 290000, 1116, 0], ['gangneung', '강릉', 'Gangneung', 37.7519, 128.8761, 210000, 1040, 0],
  ['cheonan', '천안', 'Cheonan', 36.8151, 127.1139, 660000, 636, 0], ['gimhae', '김해', 'Gimhae', 35.2285, 128.8894, 530000, 463, 0], ['yeosu', '여수', 'Yeosu', 34.7604, 127.6622, 270000, 512, 0],
];
export const CITIES = CITY_ROWS.map(([id, ko, en, lat, lng, pop, area, sub]) => {
  const rs = Math.sqrt(area / Math.PI) * 0.55;
  return { id, ko, en, lat, lng, pop, area, sub, rs, core: (pop * 1.15) / (2 * Math.PI * rs * rs) };
});
export const DISTRICTS: { ko: string; en: string; lat: number; lng: number }[] = [
  ['서울 용산구 청파동', 'Cheongpa-dong, Yongsan-gu, Seoul', 37.548338, 126.968174], ['서울 용산구', 'Yongsan-gu, Seoul', 37.5384, 126.9654], ['서울 종로구', 'Jongno-gu, Seoul', 37.573, 126.9794],
  ['서울 중구', 'Jung-gu, Seoul', 37.5641, 126.9979], ['서울 강남구', 'Gangnam-gu, Seoul', 37.5172, 127.0473], ['서울 송파구', 'Songpa-gu, Seoul', 37.5145, 127.1059], ['서울 영등포구', 'Yeongdeungpo-gu, Seoul', 37.5264, 126.8962],
  ['서울 마포구', 'Mapo-gu, Seoul', 37.5663, 126.9019], ['서울 서초구', 'Seocho-gu, Seoul', 37.4837, 127.0324], ['서울 노원구', 'Nowon-gu, Seoul', 37.6542, 127.0568], ['서울 강서구', 'Gangseo-gu, Seoul', 37.5509, 126.8495],
  ['부산 해운대구', 'Haeundae-gu, Busan', 35.1631, 129.1636], ['부산 부산진구', 'Busanjin-gu, Busan', 35.163, 129.0532], ['인천 남동구', 'Namdong-gu, Incheon', 37.4475, 126.7313], ['대구 중구', 'Jung-gu, Daegu', 35.8693, 128.6062], ['대전 서구', 'Seo-gu, Daejeon', 36.3554, 127.3838],
].map(([ko, en, lat, lng]) => ({ ko: ko as string, en: en as string, lat: lat as number, lng: lng as number }));

export const YIELDS: [number, string?][] = [[10], [15, 'hiro'], [100], [250, 'dprk'], [1000]];
export const SEASON: Record<string, [number, number]> = { spr: [270, 30], sum: [225, 18], aut: [290, 25], win: [310, 40] };
export const STAY = [{ k: 'pf0', pf: 1 }, { k: 'pf1', pf: 3 }, { k: 'pf2', pf: 20 }, { k: 'pf3', pf: 200 }, { k: 'pf4', pf: 1000 }, { k: 'pf5', pf: 1000 }];
export const STYPES: Record<ShelterType, { pf: number; tol: number; a: [number, number]; w: number; col: string }> = {
  pf5: { pf: 1000, tol: 30, a: [600, 1600], w: 0.08, col: '#3fd0b5' },
  pf4: { pf: 1000, tol: 15, a: [3000, 12000], w: 0.14, col: '#5fb4ff' },
  mall: { pf: 200, tol: 8, a: [3000, 10000], w: 0.12, col: '#9a8cff' },
  pf3: { pf: 200, tol: 5, a: [1800, 9000], w: 0.46, col: '#7fd0ff' },
  gov: { pf: 100, tol: 5, a: [800, 3000], w: 0.2, col: '#c7d2e0' },
};
export const EFFECT_KEYS: (keyof Effects)[] = ['fb', 'p20', 'rad', 'p5', 'th', 'p1'];
export const EFFECT_COLORS: Record<string, string> = { fb: '#ffe08a', p20: '#ff3b2f', rad: '#b98cff', p5: '#ff7a3d', th: '#ffb347', p1: '#9fb7d6' };
export const PLUME_COLORS: [number, [number, number, number]][] = [[10000, [255, 43, 214]], [3000, [255, 59, 59]], [1000, [255, 138, 31]], [100, [255, 210, 63]], [10, [216, 239, 90]], [1, [127, 224, 160]]];
export const T_PROMPT = 120;
export const T_MAX = 72 * 3600;
export const sToT = (s: number) => (s <= 400 ? (s / 400) * T_PROMPT : T_PROMPT * Math.pow(T_MAX / T_PROMPT, (s - 400) / 600));
export const tToS = (t: number) => (t <= T_PROMPT ? (t / T_PROMPT) * 400 : 400 + (600 * Math.log(t / T_PROMPT)) / Math.log(T_MAX / T_PROMPT));

const PSI = {
  air: [[0.05, 1500], [0.1, 200], [0.218, 20], [0.33, 10], [0.62, 5], [0.85, 3], [1.2, 2], [1.9, 1], [3.3, 0.5], [7, 0.2]],
  surf: [[0.05, 1000], [0.1, 80], [0.18, 20], [0.26, 10], [0.37, 5], [0.5, 3], [0.65, 2], [0.94, 1], [1.6, 0.5], [3.5, 0.2]],
};
export const logi = (d: number, c: number, s: number) => 1 / (1 + Math.exp(-(d - c) / s));
export const lvDose = (d: number) => (d < 25 ? 0 : d < 100 ? 1 : d < 200 ? 2 : d < 600 ? 3 : 4);
export const lvPsi = (p: number) => (p < 1 ? 0 : p < 3 ? 1 : p < 5 ? 2 : p < 10 ? 3 : 4);
export const compass = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function cityAt(lat: number, lng: number) {
  let best = CITIES[0], bd = 1e9;
  for (const c of CITIES) {
    const d = Math.hypot(c.lat - lat, (c.lng - lng) * 0.8);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

/* ---------------- the model ---------------- */
export class SimModel {
  sc: Scenario;
  E!: Effects;
  H = 40; // half-size of the analysis square (km)
  DW = { dx: 1, dz: 0, px: 0, pz: 1 };
  private geo: Geo | null;
  private mask: Uint8Array | null = null;
  readonly N = 512;
  shelters: Shelter[] = [];
  imported = false;
  obs = { x: 3.5, z: -0.8 };
  stay = 2;
  A!: Analysis;
  pop: PopSource | null = null;
  popMode: PopMode = 'approx';

  constructor(sc: Scenario, geo: Geo | null = null, pop?: { src: PopSource | null; mode: PopMode }) {
    this.sc = sc;
    this.geo = geo;
    if (pop) { this.pop = pop.src; this.popMode = pop.mode; }
    this.setScenario(sc);
  }

  /* --- geometry helpers (local km frame centred on ground zero; x = east, z = south) --- */
  toXZ(lat: number, lng: number) {
    return { x: (lng - this.sc.lng) * 111.32 * Math.cos((this.sc.lat * Math.PI) / 180), z: -(lat - this.sc.lat) * 110.574 };
  }
  toLL(x: number, z: number) {
    return { lat: this.sc.lat - z / 110.574, lng: this.sc.lng + x / (111.32 * Math.cos((this.sc.lat * Math.PI) / 180)) };
  }

  setScenario(sc: Scenario, keepShelters = false) {
    const moved = !this.sc || sc.lat !== this.sc.lat || sc.lng !== this.sc.lng;
    this.sc = sc;
    const Y = sc.Y, air = sc.air;
    this.E = { fb: (air ? 0.06 : 0.075) * Math.pow(Y, 0.4), p20: this.rForPsi(20), p5: this.rForPsi(5), th: (air ? 0.67 : 0.5) * Math.pow(Y, 0.41), rad: 0.71 * Math.pow(Y, 0.19), p1: this.rForPsi(1), cloud: 7.5 * Math.pow(Y / 10, 0.25) };
    const b = ((sc.windFrom + 180) * Math.PI) / 180;
    this.DW = { dx: Math.sin(b), dz: -Math.cos(b), px: Math.cos(b), pz: Math.sin(b) };
    const base = Math.max(this.E.p1 * 1.9, this.E.th * 1.5, 10);
    const L1000 = 1.34 * Math.pow(Y, 0.45) * Math.sqrt(sc.wind / 24);
    this.H = air ? Math.min(base, 300) : Math.min(Math.max(base, L1000 * Math.pow(100, 0.4) * 0.9), 260);
    this.buildMask();
    if (moved && !keepShelters) this.imported = false;
    if (!this.imported) this.genShelters();
    this.analyze();
  }

  /* --- blast physics --- */
  psiAt(r: number, Y = this.sc.Y, air = this.sc.air) {
    const Z = Math.max(r, 1e-3) / Math.cbrt(Y), T = air ? PSI.air : PSI.surf;
    if (Z <= T[0][0]) return T[0][1];
    for (let i = 1; i < T.length; i++)
      if (Z <= T[i][0]) {
        const [a, pa] = T[i - 1], [bb, pb] = T[i];
        const f = Math.log(Z / a) / Math.log(bb / a);
        return Math.exp(Math.log(pa) + f * Math.log(pb / pa));
      }
    const [l, pl] = T[T.length - 1];
    return pl * Math.pow(l / Z, 1.3);
  }
  rForPsi(p: number) {
    let lo = 0.001, hi = 500;
    for (let i = 0; i < 60; i++) {
      const m = Math.sqrt(lo * hi);
      if (this.psiAt(m) > p) lo = m;
      else hi = m;
    }
    return lo;
  }
  thermalAt(r: number) {
    const R = this.E.th;
    return 8 * Math.pow(R / Math.max(r, 0.05), 2) * Math.exp(-(r - R) / 18);
  }
  promptRad(r: number) {
    const R = this.E.rad;
    return Math.min(1e5, 500 * Math.pow(R / Math.max(r, 0.05), 2) * Math.exp(-(r - R) / 0.33));
  }
  shockT(r: number) {
    const k = Math.cbrt(this.sc.Y);
    return Math.max(r / 3, r / 0.343 - 0.9 * k * (1 - Math.exp(-r / (0.5 * k))));
  }
  shockR(t: number) {
    if (t <= 0) return 0;
    let lo = 0, hi = 600;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (this.shockT(m) < t) lo = m;
      else hi = m;
    }
    return lo;
  }

  /* --- fallout (H+1 dose rate in R/h; ≈ rem/h, ×10 for mSv/h) --- */
  fallH1(x: number, z: number) {
    const { Y, air, wind: w } = this.sc;
    if (air) return 0;
    const k = Math.cbrt(Y), D = this.DW;
    const xd = x * D.dx + z * D.dz, yc = x * D.px + z * D.pz;
    const L = 1.34 * Math.pow(Y, 0.45) * Math.sqrt(w / 24);
    const xe = Math.hypot(Math.max(xd, 0), 0.6 * k);
    let c = Math.min(3e4, 1000 * Math.pow(L / xe, 2.5));
    if (xd < 0) c *= Math.exp(xd / (0.8 * k));
    const sg = 0.35 * k + 0.085 * Math.max(xd, 0) * Math.sqrt(24 / w);
    return c * Math.exp((-yc * yc) / (2 * sg * sg));
  }
  fallArr(x: number, z: number) {
    const xd = x * this.DW.dx + z * this.DW.dz;
    return Math.max(0.25, Math.max(xd, 0) / this.sc.wind + 0.15);
  }
  static doseInt(R1: number, ta: number, t1: number, t2: number) {
    const a = Math.max(ta, t1);
    if (t2 <= a || R1 <= 0) return 0;
    return R1 * 5 * (Math.pow(a, -0.2) - Math.pow(t2, -0.2));
  }
  /** current dose rate (mSv/h) at a point and time (hours after detonation) */
  rateAt(x: number, z: number, hours: number) {
    const ta = this.fallArr(x, z);
    if (hours < ta) return 0;
    return this.fallH1(x, z) * Math.pow(Math.max(hours, ta), -1.2) * 10;
  }

  /* --- population and land --- */
  /** Choose the population source before the next setScenario()/analyze(). */
  setPopulation(src: PopSource | null, mode: PopMode) {
    this.pop = src;
    this.popMode = mode;
  }
  /** persons / km² at a local point: grid value, the Korean city approximation, or 0 when there is no data. */
  densAt(x: number, z: number) {
    if (this.popMode === 'grid' && this.pop) {
      const ll = this.toLL(x, z);
      return this.pop.density(ll.lat, ll.lng) ?? 0;
    }
    if (this.popMode === 'none') return 0;
    let d = 60;
    for (const c of CITIES) {
      const p = this.toXZ(c.lat, c.lng);
      const r = Math.hypot(x - p.x, z - p.z);
      if (r < c.rs * 9) d += c.core * Math.exp(-r / c.rs);
    }
    return d;
  }
  isLand(x: number, z: number) {
    if (!this.mask) return true;
    const N = this.N, H = this.H;
    const px = Math.floor(((x + H) / (2 * H)) * N), py = Math.floor(((z + H) / (2 * H)) * N);
    if (px < 0 || py < 0 || px >= N || py >= N) return false;
    return this.mask[py * N + px] === 1;
  }
  /** Rasterise coastlines (Korea high-res + world) into an N×N land mask with a scanline fill. */
  private buildMask() {
    if (!this.geo) { this.mask = null; return; }
    const N = this.N, H = this.H, m = new Uint8Array(N * N);
    const dLat = H / 110 + 1, dLng = H / (111 * Math.cos((this.sc.lat * Math.PI) / 180)) + 1;
    const near = (r: number[]) => { for (let i = 0; i < r.length; i += 2) if (Math.abs(r[i] - this.sc.lng) < dLng + 3 && Math.abs(r[i + 1] - this.sc.lat) < dLat + 3) return true; return false; };
    const fill = (r: number[]) => {
      const pts: [number, number][] = [];
      for (let i = 0; i < r.length; i += 2) { const p = this.toXZ(r[i + 1], r[i]); pts.push([((p.x + H) / (2 * H)) * N, ((p.z + H) / (2 * H)) * N]); }
      let y0 = N, y1 = 0;
      for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(N - 1, Math.ceil(y1)); y++) {
        const yc = y + 0.5, xs: number[] = [];
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i], [xj, yj] = pts[j];
          if (yi > yc !== yj > yc) xs.push(xi + ((yc - yi) / (yj - yi)) * (xj - xi));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(N - 1, Math.floor(xs[k + 1] - 0.5));
          for (let x = a; x <= b; x++) m[y * N + x] = 1;
        }
      }
    };
    for (const r of this.geo.world) if (near(r)) fill(r);
    for (const p of this.geo.kr) for (const r of p.r) if (near(r)) fill(r);
    this.mask = m;
  }

  /* --- shelters --- */
  genShelters(nameOf: (type: ShelterType, i: number) => string = (t, i) => `${t} #${i}`) {
    const R = rng(hash('sh' + this.sc.lat.toFixed(2) + this.sc.lng.toFixed(2)));
    const Ra = Math.min(this.H, 20);
    let popIn = 0;
    for (let x = -Ra; x <= Ra; x += 1) for (let z = -Ra; z <= Ra; z += 1) if (Math.hypot(x, z) <= Ra && this.isLand(x, z)) popIn += this.densAt(x, z);
    const N = Math.max(40, Math.min(900, Math.round(popIn / 13000)));
    const city = cityAt(this.sc.lat, this.sc.lng);
    const types = (Object.entries(STYPES) as [ShelterType, (typeof STYPES)[ShelterType]][]).filter(([k]) => k !== 'pf4' || city.sub);
    const wsum = types.reduce((a, [, v]) => a + v.w, 0);
    const out: Shelter[] = [];
    let tries = 0;
    while (out.length < N && tries < N * 80) {
      tries++;
      const x = (R() * 2 - 1) * Ra, z = (R() * 2 - 1) * Ra;
      if (Math.hypot(x, z) > Ra || !this.isLand(x, z)) continue;
      if (R() > Math.min(1, this.densAt(x, z) / 12000)) continue;
      let u = R() * wsum, ty = types[0][0];
      for (const [k, v] of types) if ((u -= v.w) <= 0) { ty = k; break; }
      const T = STYPES[ty], area = Math.round(T.a[0] + R() * (T.a[1] - T.a[0]));
      out.push({ x, z, type: ty, area, cap: Math.floor(area / 0.825), name: nameOf(ty, out.length + 1), res: null, st: 0, eff: 0, occ: 0, over: 0 });
    }
    this.shelters = out;
  }
  renameShelters(nameOf: (type: ShelterType, i: number) => string) {
    if (!this.imported) this.shelters.forEach((s, i) => (s.name = nameOf(s.type, i + 1)));
  }
  shelterStatus(s: Shelter): 0 | 1 | 2 {
    const r = Math.hypot(s.x, s.z);
    if (r < this.E.fb) return 2;
    const p = this.psiAt(r), tol = STYPES[s.type]?.tol ?? 5;
    return p >= tol * 1.6 ? 2 : p >= tol ? 1 : 0;
  }
  importCSV(txt: string, nameOf: (type: ShelterType) => string): number {
    const rows = txt.replace(/\r/g, '').split('\n').filter(Boolean).map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').trim()));
    if (rows.length < 2) return 0;
    const h = rows[0].map((x) => x.toLowerCase());
    const find = (...ks: string[]) => h.findIndex((x) => ks.some((k) => x.includes(k)));
    const iN = find('name', '시설명', '명칭'), iLa = find('lat', '위도'), iLo = find('lng', 'lon', '경도'), iC = find('capacity', '수용', '인원'), iA = find('area', '면적'), iT = find('type', '유형', '구분');
    if (iLa < 0 || iLo < 0) return 0;
    const out: Shelter[] = [];
    for (const r of rows.slice(1)) {
      const la = Number(r[iLa]), lo = Number(r[iLo]);
      if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
      const p = this.toXZ(la, lo);
      if (Math.abs(p.x) > this.H || Math.abs(p.z) > this.H) continue;
      const area = iA >= 0 ? Number(r[iA]) || 0 : 0;
      const cap = iC >= 0 && Number(r[iC]) > 0 ? Number(r[iC]) : Math.floor((area || 1000) / 0.825);
      const tt = (iT >= 0 ? r[iT] : '') || '';
      const type: ShelterType = /지하철|subway|metro|역/.test(tt) ? 'pf4' : /주차|parking/.test(tt) ? 'pf3' : /상가|mall/.test(tt) ? 'mall' : /전용|shelter|정부/.test(tt) ? 'pf5' : 'gov';
      out.push({ x: p.x, z: p.z, type, area: area || Math.round(cap * 0.825), cap, name: (iN >= 0 ? r[iN] : '') || nameOf(type), res: null, st: 0, eff: 0, occ: 0, over: 0 });
    }
    if (!out.length) return 0;
    this.shelters = out;
    this.imported = true;
    this.analyze();
    return out.length;
  }

  /* --- casualties, fallout deaths, shelter allocation --- */
  private pdB = (r: number): [number, number] => {
    const p = this.psiAt(r), q = this.thermalAt(r), D = this.promptRad(r);
    let pd = p >= 20 ? 0.98 : p >= 10 ? 0.85 : p >= 5 ? 0.5 : p >= 3 ? 0.15 : p >= 2 ? 0.05 : p >= 1 ? 0.01 : 0;
    if (r < this.E.fb) pd = 1;
    const pi = p >= 20 ? 0.02 : p >= 10 ? 0.13 : p >= 5 ? 0.4 : p >= 3 ? 0.45 : p >= 2 ? 0.35 : p >= 1 ? 0.2 : p >= 0.5 ? 0.05 : 0;
    const ex = 0.25;
    const td = ex * (q >= 8 ? 0.5 : q >= 5 ? 0.15 : 0), ti = ex * (q >= 3 ? 0.6 : (0.2 * q) / 3);
    const rd = 0.3 * logi(D, 450, 80), ri = 0.3 * logi(D, 200, 50);
    const d = 1 - (1 - pd) * (1 - td) * (1 - rd);
    return [d, Math.min(1 - d, pi + ti + ri)];
  };

  analyze() {
    const E = this.E, H = this.H;
    const Rb = Math.max(E.p1 * 1.35, E.th * 1.15, E.rad * 1.2);
    const nb = 70, cb = (2 * Rb) / nb;
    let dead = 0, inj = 0, pop1 = 0;
    for (let i = 0; i < nb; i++)
      for (let j = 0; j < nb; j++) {
        const x = -Rb + (i + 0.5) * cb, z = -Rb + (j + 0.5) * cb, r = Math.hypot(x, z);
        if (r > Rb || !this.isLand(x, z)) continue;
        const P = this.densAt(x, z) * cb * cb;
        const [d, ij] = this.pdB(r);
        dead += P * d; inj += P * ij;
        if (r <= E.p1) pop1 += P;
      }
    let fNo = 0, fYes = 0;
    if (!this.sc.air) {
      const nf = 110, cf = (2 * H) / nf;
      for (let i = 0; i < nf; i++)
        for (let j = 0; j < nf; j++) {
          const x = -H + (i + 0.5) * cf, z = -H + (j + 0.5) * cf;
          const R1 = this.fallH1(x, z);
          if (R1 < 0.5 || !this.isLand(x, z)) continue;
          const r = Math.hypot(x, z), surv = r < Rb ? 1 - this.pdB(r)[0] : 1;
          const P = this.densAt(x, z) * cf * cf * surv;
          const D = SimModel.doseInt(R1, this.fallArr(x, z), 0, 72);
          fNo += P * logi(D / 3, 450, 80);
          fYes += P * logi(D / 40, 450, 80);
        }
    }
    const SH = this.shelters;
    SH.forEach((s) => { s.st = this.shelterStatus(s); s.eff = s.st === 2 ? 0 : s.st === 1 ? Math.floor(s.cap * 0.5) : s.cap; s.occ = 0; s.over = 0; });
    const Ra = Math.min(H, 20), ca = 0.5, nA = Math.ceil((2 * Ra) / ca), bucket = new Map<string, number[]>();
    const bk = (x: number, z: number) => Math.floor(x / 2) + ',' + Math.floor(z / 2);
    SH.forEach((s, i) => { const k = bk(s.x, s.z); const a = bucket.get(k); if (a) a.push(i); else bucket.set(k, [i]); });
    const cells: { P: number; near: [number, number][] }[] = [];
    let need = 0;
    for (let i = 0; i < nA; i++)
      for (let j = 0; j < nA; j++) {
        const x = -Ra + (i + 0.5) * ca, z = -Ra + (j + 0.5) * ca, r = Math.hypot(x, z);
        if (r > Ra || !this.isLand(x, z)) continue;
        const D = SimModel.doseInt(this.fallH1(x, z), this.fallArr(x, z), 0, 72);
        if (!(D >= 10 || r <= E.p1)) continue;
        const surv = r < Rb ? 1 - this.pdB(r)[0] : 1;
        const P = this.densAt(x, z) * ca * ca * surv;
        if (P < 1) continue;
        need += P;
        const near: [number, number][] = [];
        const bx = Math.floor(x / 2), bz = Math.floor(z / 2);
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++) {
            const L2 = bucket.get(bx + a + ',' + (bz + b));
            if (L2) for (const si of L2) { const s = SH[si]; const d = Math.hypot(s.x - x, s.z - z); if (d <= 2 && s.eff > 0) near.push([d, si]); }
          }
        near.sort((p, q) => p[0] - q[0]);
        cells.push({ P, near });
      }
    cells.sort((a, b) => (a.near[0] ? a.near[0][0] : 9) - (b.near[0] ? b.near[0][0] : 9));
    let placed = 0;
    for (const c of cells) {
      let rem = c.P;
      for (const [, si] of c.near) { const s = SH[si]; const f = Math.min(rem, Math.max(0, s.eff - s.occ)); s.occ += f; rem -= f; if (rem <= 0) break; }
      if (rem > 0 && c.near.length) SH[c.near[0][1]].over += rem;
      placed += c.P - rem;
    }
    const cnt: [number, number, number] = [0, 0, 0];
    SH.forEach((s) => cnt[s.st]++);
    this.A = { dead, inj, pop1, fNo, fYes, need, placed, unsh: Math.max(0, need - placed), capTot: SH.reduce((a, s) => a + s.eff, 0), cnt, overN: SH.filter((s) => s.over > s.eff * 0.05).length, O: this.observer() };
    return this.A;
  }

  /** Resident population inside each effect radius (cumulative, counted from ground zero). */
  ringPop(): { k: keyof Effects; r: number; pop: number; partial: boolean }[] {
    const out: { k: keyof Effects; r: number; pop: number; partial: boolean }[] = [];
    for (const k of EFFECT_KEYS) {
      const r = this.E[k];
      if (this.popMode === 'grid' && this.pop?.sumCircle) {
        const s = this.pop.sumCircle(this.sc.lat, this.sc.lng, r);
        out.push({ k, r, pop: s.pop, partial: s.partial });
        continue;
      }
      const n = 120, c = (2 * r) / n;
      let pop = 0;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const x = -r + (i + 0.5) * c, z = -r + (j + 0.5) * c;
          if (Math.hypot(x, z) <= r && this.isLand(x, z)) pop += this.densAt(x, z) * c * c;
        }
      out.push({ k, r, pop, partial: false });
    }
    return out;
  }

  observer(): ObserverResult {
    const o = this.obs, r = Math.hypot(o.x, o.z);
    const R1 = this.fallH1(o.x, o.z), fa = this.fallArr(o.x, o.z);
    const doseBy = STAY.map((s) => SimModel.doseInt(R1, fa, 0, 72) / s.pf);
    const pf = STAY[this.stay].pf, ir = this.promptRad(r), q = this.thermalAt(r), psi = this.psiAt(r);
    const dose = doseBy[this.stay] + ir / (this.stay === 0 ? 1 : Math.min(pf, 10));
    const lq = this.stay === 0 ? (q >= 8 ? 4 : q >= 5 ? 3 : q >= 3 ? 2 : q >= 1 ? 1 : 0) : q >= 8 ? 1 : 0;
    const near = this.shelters.map((s, i) => ({ i, d: Math.hypot(s.x - o.x, s.z - o.z), s })).filter((n) => n.d <= 3).sort((a, b) => a.d - b.d).slice(0, 8);
    let best: ObserverResult['best'] = null;
    for (const n of near) {
      if (n.s.st === 2 || n.d > 2) continue;
      const pfS = STYPES[n.s.type]?.pf ?? 100;
      if (pfS > pf * 1.5) { best = { ...n, walkH: (n.d * 1.3) / 4.5, pf: pfS }; break; }
    }
    const O: ObserverResult = { r, ta: this.shockT(r), psi, q, ir, R1, fa, doseBy, dose, lv: Math.max(lvPsi(psi), lq, lvDose(dose)), near, best };
    if (this.A) this.A.O = O;
    return O;
  }
  setObserver(x: number, z: number) {
    this.obs = { x, z };
    return this.observer();
  }
  setStay(i: number) {
    this.stay = i;
    return this.observer();
  }

  /* --- 72-hour shelter infrastructure --- */
  static defaultRes(s: Shelter): Resources {
    const c = s.cap, burn = Math.max(2, c * 0.006);
    const D: Record<ShelterType, Omit<Resources, 'area' | 'occ'>> = {
      pf5: { water: 9 * c, food: 3 * c, vent: 6 * c, fuel: Math.round(80 * burn), burn, toil: Math.ceil(c / 40), med: Math.ceil(c / 100), radio: 1, door: 1 },
      pf4: { water: 0.5 * c, food: 0.2 * c, vent: 0, fuel: 0, burn, toil: Math.ceil(c / 200), med: Math.ceil(c / 1000), radio: 1, door: 0 },
      pf3: { water: 0, food: 0, vent: 0, fuel: 0, burn, toil: 2, med: 1, radio: 0, door: 0 },
      mall: { water: 1 * c, food: 1 * c, vent: 0, fuel: 0, burn, toil: Math.ceil(c / 150), med: 2, radio: 0, door: 0 },
      gov: { water: 1.5 * c, food: 0.5 * c, vent: 0, fuel: Math.round(24 * burn), burn, toil: Math.ceil(c / 100), med: Math.ceil(c / 200), radio: 1, door: 0 },
    };
    return { area: s.area, occ: Math.max(1, Math.round(s.occ || c)), ...D[s.type] };
  }
  static eval72(r: Resources, type: ShelterType): Eval72 {
    const NATV: Record<ShelterType, number> = { pf3: 2.4, pf4: 1.5, mall: 1.5, gov: 1, pf5: 0 };
    const o = Math.max(1, r.occ);
    const water = r.water / ((o * 3) / 24), food = (r.food / o) * 24, power = r.burn > 0 ? r.fuel / r.burn : 0;
    const V = r.area * 3, need = o * 2, nat = (NATV[type] || 0) * r.area;
    const sealed = (V * 0.0296) / (o * 0.02);
    const part = (q: number) => (q >= need ? Infinity : sealed / Math.max(0.05, 1 - q / need));
    const withV = part(r.vent + nat), noV = part(nat);
    let air: number;
    if (r.vent > 0 && power < 72) air = withV <= power ? withV : isFinite(noV) ? Infinity : power + noV;
    else air = r.vent > 0 ? withV : noV;
    const space = r.area / o / 0.825, sanit = r.toil > 0 ? o / r.toil : Infinity;
    const items: [string, number][] = [['water', water], ['air2', air], ['power', power]];
    const bott = items.sort((a, b) => a[1] - b[1])[0];
    return { water, food, power, air, space, sanit, life: Math.min(water, air), bott };
  }
}
