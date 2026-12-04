// Report API client: preview (JSON + HTML), PDF / DOCX export with progress, and printing of the preview HTML.
import { getToken } from '@/lib/monitor/client';
import { errorMessage, filenameFrom } from './logic';
import type { Preview, ReportFormat, ReportRequest } from './types';

const BASE = '/api/monitor/reports';

export class ReportError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function post(path: string, body: ReportRequest, signal?: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  let r: Response;
  try {
    r = await fetch(BASE + path, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store', signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ReportError(0, errorMessage(0, null, null));
  }
  if (!r.ok) {
    let detail: string | null = null;
    try {
      const j = await r.json();
      detail = typeof j.detail === 'string' ? j.detail : j.detail ? JSON.stringify(j.detail).slice(0, 300) : null;
    } catch {
      /* not JSON */
    }
    throw new ReportError(r.status, errorMessage(r.status, detail, r.headers.get('retry-after')));
  }
  return r;
}

export async function previewReport(body: ReportRequest, signal?: AbortSignal): Promise<Preview> {
  return (await post('/preview', body, signal)).json();
}

/** Generate on the server, stream the file with progress, then trigger the browser download. */
export async function exportReport(fmt: ReportFormat, body: ReportRequest, onProgress: (pct: number | null) => void, signal?: AbortSignal) {
  const r = await post(`/export/${fmt}`, body, signal);
  const total = Number(r.headers.get('content-length')) || 0;
  const chunks: Uint8Array[] = [];
  let got = 0;
  if (r.body) {
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onProgress(total ? Math.min(100, Math.round((got / total) * 100)) : null);
    }
  } else {
    chunks.push(new Uint8Array(await r.arrayBuffer()));
  }
  const type = fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const blob = new Blob(chunks as BlobPart[], { type });
  const reportNo = r.headers.get('x-report-no') ?? '';
  const name = filenameFrom(r.headers.get('content-disposition'), `nuke-aegis-report-${reportNo || 'export'}.${fmt}`, true);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  // keep the anchor until the browser has read its download name (removing it synchronously loses the name in Chromium)
  setTimeout(() => a.remove(), 2000);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { name, size: blob.size, reportNo, sha256: r.headers.get('x-report-sha256') };
}

/** Print the preview HTML through a hidden iframe (the browser's print dialog / "Save as PDF"). */
export function printHtml(html: string): Promise<void> {
  return new Promise((resolve) => {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    f.srcdoc = html;
    f.onload = () => {
      const w = f.contentWindow;
      const imgs = Array.from(f.contentDocument?.images ?? []);
      Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = i.onerror = r; })))).then(() => {
        w?.focus();
        w?.print();
        setTimeout(() => {
          f.remove();
          resolve();
        }, 1000);
      });
    };
    document.body.appendChild(f);
  });
}
