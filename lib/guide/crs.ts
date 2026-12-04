// EPSG:5174 (Korean 1985 / Modified Central Belt, "보정계수 안들어간 Bessel") → WGS84 lat/lon.
// The national 민방위대피시설 file (행정안전부, localdata) publishes only these metre coordinates.
// Same steps as the EPSG transformation PROJ uses ("Korean 1985 to WGS 84 (1)", stated accuracy 1 m):
//   inverse Transverse Mercator on Bessel 1841 → geocentric → Molodensky-Badekas (coordinate frame) → WGS84.
// Checked against pyproj in scripts/test-guide.cjs (sub-millimetre agreement on points across Korea).
const D = Math.PI / 180;
const AS = D / 3600;                                   // arc-second → radian

const BESSEL = { a: 6377397.155, f: 1 / 299.1528128 };
const WGS84 = { a: 6378137, f: 1 / 298.257223563 };
const TM = { lat0: 38 * D, lon0: 127.002890277778 * D, k0: 1, x0: 200000, y0: 500000 };
// EPSG:1146-family parameters as PROJ prints them (convention=coordinate_frame)
const MB = { tx: -145.907, ty: 505.034, tz: 685.756, rx: -1.162 * AS, ry: 2.347 * AS, rz: 1.592 * AS, s: 6.342e-6,
  px: -3159521.31, py: 4068151.32, pz: 3748113.85 };

function meridianArc(lat: number, a: number, e2: number): number {
  const e4 = e2 * e2, e6 = e4 * e2;
  return a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * lat - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * lat)
    + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * lat) - (35 * e6 / 3072) * Math.sin(6 * lat));
}

/** inverse Transverse Mercator (Snyder 8-7 … 8-12), Bessel ellipsoid → geodetic radians */
function tmInverse(x: number, y: number): [number, number] {
  const { a, f } = BESSEL;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const M = meridianArc(TM.lat0, a, e2) + (y - TM.y0) / TM.k0;
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const s = Math.sin(phi1), c = Math.cos(phi1), t = Math.tan(phi1);
  const C1 = ep2 * c * c, T1 = t * t, N1 = a / Math.sqrt(1 - e2 * s * s), R1 = a * (1 - e2) / (1 - e2 * s * s) ** 1.5;
  const Dd = (x - TM.x0) / (N1 * TM.k0);
  const lat = phi1 - (N1 * t / R1) * (Dd * Dd / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * Dd ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * Dd ** 6 / 720);
  const lon = TM.lon0 + (Dd - (1 + 2 * T1 + C1) * Dd ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * Dd ** 5 / 120) / c;
  return [lat, lon];
}

function toEcef(lat: number, lon: number, el: { a: number; f: number }): [number, number, number] {
  const e2 = el.f * (2 - el.f), s = Math.sin(lat), N = el.a / Math.sqrt(1 - e2 * s * s);
  return [N * Math.cos(lat) * Math.cos(lon), N * Math.cos(lat) * Math.sin(lon), N * (1 - e2) * s];
}

function fromEcef(X: number, Y: number, Z: number, el: { a: number; f: number }): [number, number] {
  const e2 = el.f * (2 - el.f), p = Math.hypot(X, Y), lon = Math.atan2(Y, X);
  let lat = Math.atan2(Z, p * (1 - e2));
  for (let i = 0; i < 6; i++) {
    const s = Math.sin(lat), N = el.a / Math.sqrt(1 - e2 * s * s);
    const h = p / Math.cos(lat) - N;
    lat = Math.atan2(Z, p * (1 - e2 * N / (N + h)));
  }
  return [lat, lon];
}

/** EPSG:5174 metres (x = easting, y = northing) → WGS84 degrees, or null for non-numbers. */
export function epsg5174ToWgs84(x: number, y: number): { lat: number; lon: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const [la, lo] = tmInverse(x, y);
  const [X, Y, Z] = toEcef(la, lo, BESSEL);
  // Molodensky-Badekas, coordinate-frame rotation: V' = T + P + (1+s)·R·(V − P)
  const dx = X - MB.px, dy = Y - MB.py, dz = Z - MB.pz, k = 1 + MB.s;
  const X2 = MB.tx + MB.px + k * (dx + MB.rz * dy - MB.ry * dz);
  const Y2 = MB.ty + MB.py + k * (-MB.rz * dx + dy + MB.rx * dz);
  const Z2 = MB.tz + MB.pz + k * (MB.ry * dx - MB.rx * dy + dz);
  const [lat, lon] = fromEcef(X2, Y2, Z2, WGS84);
  return { lat: lat / D, lon: lon / D };
}
