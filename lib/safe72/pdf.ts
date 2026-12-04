// SAFE72 PDF (명령서 §7 결과보고서, §8 배낭 구성표, §15 자료실). Same technique as the NUKE AEGIS report
// (lib/guide/report.ts): each A4 page is drawn on a canvas with the system's Korean fonts and placed in a jsPDF file as
// an image, so Hangul never turns into empty boxes and no font file has to be shipped. Made in the browser only.
import { DISCLAIMER, srcLine, type Meta } from './sources';
import type { Doc } from './library';

export type Block =
  | { kind: 'h1' | 'h2' | 'p' | 'li' | 'small' | 'check'; text: string; color?: string }
  | { kind: 'blank'; text: string }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'img'; src: string; h: number }
  | { kind: 'gap' };

const FONT = '"IBM Plex Sans KR","Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR","Noto Sans KR",sans-serif';
const W = 1240, H = 1754, M = 90;
const BRAND = { bg: '#141A17', khaki: '#4B5740', gold: '#C7A46B', orange: '#EF842C' };

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    const t = line + ch;
    if (ctx.measureText(t).width > width && line) {
      const sp = line.lastIndexOf(' ');
      if (sp > line.length * 0.6) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; } else { out.push(line); line = ch; }
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}
const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = src; });

export async function renderPages(blocks: Block[], title: string): Promise<HTMLCanvasElement[]> {
  if (document.fonts?.ready) await document.fonts.ready;
  const pages: HTMLCanvasElement[] = [];
  let ctx!: CanvasRenderingContext2D;
  let y = 0;
  const page = () => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    ctx = c.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = BRAND.bg; ctx.fillRect(0, 0, W, 96);
    ctx.fillStyle = BRAND.orange; ctx.fillRect(0, 96, W, 5);
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#ffffff'; ctx.font = `800 30px ${FONT}`; ctx.fillText('SAFE72', M, 30);
    ctx.fillStyle = BRAND.gold; ctx.font = `600 16px ${FONT}`; ctx.fillText('SURVIVAL · SAFETY · PREPAREDNESS', M + 140, 40);
    ctx.fillStyle = '#c9cfc9'; ctx.font = `16px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText(title.slice(0, 40), W - M, 40); ctx.textAlign = 'left';
    ctx.fillStyle = '#6b7369'; ctx.font = `15px ${FONT}`;
    ctx.fillText(`${pages.length + 1}`, W - M - 20, H - 60);
    ctx.fillText('SAFE72 · NUKE AEGIS — 실제 비상 시 정부 공식 안내를 따르세요 · 119 · 112', M, H - 60);
    pages.push(c);
    y = 140;
  };
  page();
  const st: Record<string, { size: number; weight: number; gap: number; color: string; indent: number }> = {
    h1: { size: 40, weight: 800, gap: 18, color: BRAND.bg, indent: 0 }, h2: { size: 27, weight: 700, gap: 12, color: BRAND.khaki, indent: 0 },
    p: { size: 21, weight: 500, gap: 8, color: '#1f2620', indent: 0 }, li: { size: 20, weight: 400, gap: 5, color: '#1f2620', indent: 28 },
    check: { size: 20, weight: 400, gap: 7, color: '#1f2620', indent: 40 }, small: { size: 16, weight: 400, gap: 6, color: '#5a625a', indent: 0 },
    blank: { size: 20, weight: 500, gap: 16, color: '#1f2620', indent: 0 },
  };
  const room = (h: number) => { if (y + h > H - 110) page(); };
  for (const b of blocks) {
    if (b.kind === 'gap') { y += 16; continue; }
    if (b.kind === 'img') {
      try { const im = await loadImg(b.src); const h = b.h; const w = Math.min(W - 2 * M, (im.width / im.height) * h); room(h); ctx.drawImage(im, M, y, w, h); y += h + 12; } catch { /* skip */ }
      continue;
    }
    if (b.kind === 'table') {
      const cols = b.head.length, cw = (W - 2 * M) / cols, rh = 44;
      const drawRow = (cells: string[], head: boolean) => {
        room(rh);
        ctx.fillStyle = head ? '#eef0ea' : '#ffffff'; ctx.fillRect(M, y, W - 2 * M, rh);
        ctx.strokeStyle = '#c9cec6'; ctx.lineWidth = 1;
        for (let i = 0; i < cols; i++) {
          ctx.strokeRect(M + i * cw, y, cw, rh);
          ctx.fillStyle = '#1f2620'; ctx.font = `${head ? 700 : 400} 17px ${FONT}`;
          const t = wrap(ctx, cells[i] ?? '', cw - 16)[0] ?? '';
          ctx.fillText(t, M + i * cw + 8, y + 12);
        }
        y += rh;
      };
      drawRow(b.head, true);
      for (const r of b.rows) drawRow(r, false);
      y += 14;
      continue;
    }
    const s = st[b.kind];
    ctx.font = `${s.weight} ${s.size}px ${FONT}`;
    const lh = Math.round(s.size * 1.45);
    if (b.kind === 'h2') y += 16;
    if (b.kind === 'blank') {
      room(lh + 10);
      ctx.fillStyle = s.color; ctx.fillText(`${b.text}:`, M, y);
      const x = M + ctx.measureText(`${b.text}: `).width + 8;
      ctx.strokeStyle = '#8a9187'; ctx.beginPath(); ctx.moveTo(x, y + lh - 4); ctx.lineTo(W - M, y + lh - 4); ctx.stroke();
      y += lh + s.gap;
      continue;
    }
    const prefix = b.kind === 'li' ? '• ' : '';
    const lines = wrap(ctx, prefix + b.text, W - 2 * M - s.indent);
    lines.forEach((ln, i) => {
      if (y + lh > H - 110) { page(); ctx.font = `${s.weight} ${s.size}px ${FONT}`; }
      if (b.kind === 'check' && i === 0) { ctx.strokeStyle = BRAND.khaki; ctx.lineWidth = 2; ctx.strokeRect(M + 6, y + 4, 22, 22); }
      if ('color' in b && b.color) { ctx.fillStyle = b.color; ctx.fillRect(M + s.indent - 14, y + 4, 5, lh - 10); }
      ctx.fillStyle = s.color; ctx.fillText(ln, M + s.indent, y);
      y += lh;
    });
    y += s.gap;
  }
  return pages;
}

export async function toPdf(blocks: Block[], title: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pages = await renderPages(blocks, title);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title, subject: 'SAFE72 생존 준비', creator: 'SAFE72 · NUKE AEGIS (browser)' });
  pages.forEach((c, i) => { if (i) pdf.addPage(); pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297); });
  return pdf.output('blob');
}

export function metaBlocks(m: Meta): Block[] {
  const out: Block[] = [{ kind: 'small', text: `작성일 ${m.written} · 최종 검토일 ${m.reviewed}${m.scope ? ` · 적용 범위: ${m.scope}` : ''}` }];
  if (m.limits) out.push({ kind: 'small', text: `한계: ${m.limits}` });
  for (const s of m.sources) out.push({ kind: 'small', text: `출처: ${srcLine(s)}` });
  return out;
}

export function docBlocks(d: Doc): Block[] {
  const b: Block[] = [{ kind: 'h1', text: `${String(d.no).padStart(2, '0')}. ${d.title}` }];
  if (d.desc) b.push({ kind: 'p', text: d.desc });
  for (const s of d.sections) {
    b.push({ kind: 'h2', text: s.h });
    for (const t of s.items ?? []) b.push({ kind: s.check ? 'check' : 'li', text: t });
    for (const t of s.blanks ?? []) b.push({ kind: 'blank', text: t });
    if (s.table) b.push({ kind: 'table', head: s.table.head, rows: s.table.rows });
  }
  b.push({ kind: 'gap' }, ...metaBlocks(d.meta), { kind: 'small', text: DISCLAIMER });
  return b;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
