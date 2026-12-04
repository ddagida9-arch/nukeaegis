// Browser-side exports of PUBLIC safety data: CSV (Excel-friendly UTF-8 BOM), KML 2.2, GeoJSON (RFC 7946).
// Nothing is uploaded: the file is made in the page and handed to the browser's download.

export type ExportPoint = { name: string; lat: number; lon: number; props: Record<string, string | number | boolean | null> };

/** CSV cell: quotes, doubled quotes, and a leading apostrophe for cells a spreadsheet would run as a formula. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const lines = [cols.map(csvCell).join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

const xml = (s: unknown) => String(s ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] as string);

export function toKml(title: string, points: ExportPoint[], note: string): string {
  const pm = points.map((p) => {
    const data = Object.entries(p.props).map(([k, v]) => `<Data name="${xml(k)}"><value>${xml(v)}</value></Data>`).join('');
    return `<Placemark><name>${xml(p.name)}</name><ExtendedData>${data}</ExtendedData><Point><coordinates>${p.lon},${p.lat},0</coordinates></Point></Placemark>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(title)}</name><description>${xml(note)}</description>\n${pm}\n</Document></kml>\n`;
}

export function toGeoJson(points: ExportPoint[], meta: Record<string, string>): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    // foreign member with provenance (allowed by RFC 7946 §6.1)
    metadata: meta,
    features: points.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { name: p.name, ...p.props } })),
  }, null, 1);
}

export function download(name: string, data: string | Blob, type = 'text/plain;charset=utf-8') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

export const stamp = () => new Date().toISOString().slice(0, 10);
