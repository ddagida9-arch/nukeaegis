// Colour scales for weather layers (shared by the map rasters, arrows and the legends).
export type Stop = [number, [number, number, number]];
export type Scale = { id: string; name: string; unit: string; stops: Stop[]; alpha?: (v: number) => number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function color(scale: Scale, v: number): [number, number, number, number] {
  const s = scale.stops;
  if (v <= s[0][0]) return [...s[0][1], scale.alpha ? scale.alpha(v) : 1];
  for (let i = 1; i < s.length; i++) {
    if (v <= s[i][0]) {
      const t = (v - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
      const c = s[i - 1][1], d = s[i][1];
      return [lerp(c[0], d[0], t), lerp(c[1], d[1], t), lerp(c[2], d[2], t), scale.alpha ? scale.alpha(v) : 1];
    }
  }
  return [...s[s.length - 1][1], scale.alpha ? scale.alpha(v) : 1];
}
export const css = (scale: Scale, v: number) => {
  const [r, g, b] = color(scale, v);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};

// Beaufort-like wind speed bands (m/s)
export const WIND: Scale = {
  id: 'speed', name: '풍속', unit: 'm/s',
  stops: [[0, [98, 113, 183]], [3, [57, 160, 202]], [6, [66, 199, 147]], [9, [154, 214, 78]], [12, [237, 214, 64]], [16, [241, 151, 52]], [20, [229, 80, 57]], [25, [187, 40, 112]], [32, [120, 40, 160]]],
};
export const TEMP: Scale = {
  id: 't2m_c', name: '기온', unit: '°C',
  stops: [[-40, [130, 60, 180]], [-25, [60, 80, 200]], [-10, [60, 150, 230]], [0, [120, 210, 230]], [10, [130, 210, 120]], [20, [240, 220, 80]], [30, [240, 130, 50]], [40, [200, 40, 40]]],
};
export const PRESSURE: Scale = {
  id: 'msl_hpa', name: '해면기압', unit: 'hPa',
  stops: [[960, [120, 40, 140]], [985, [60, 90, 200]], [1000, [80, 170, 220]], [1013, [220, 230, 230]], [1025, [240, 190, 90]], [1040, [210, 80, 50]]],
};
export const PRECIP: Scale = {
  id: 'tp_mm', name: '누적 강수량', unit: 'mm',
  stops: [[0.1, [160, 210, 250]], [2, [80, 160, 240]], [10, [40, 100, 220]], [25, [120, 60, 200]], [50, [200, 40, 160]], [100, [230, 30, 60]]],
  alpha: (v) => (v < 0.1 ? 0 : 1),
};
export const GUST: Scale = { ...WIND, id: 'gust_ms', name: '최대 돌풍' };
export const SCALES: Record<string, Scale> = { speed10: WIND, t2m_c: TEMP, msl_hpa: PRESSURE, tp_mm: PRECIP, gust_ms: GUST };

/** legend ticks: the scale's own stops */
export const ticks = (s: Scale) => s.stops.map((x) => x[0]);
