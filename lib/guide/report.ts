// Browser report (NUKE AEGIS 2.0 §13-E): PDF (jsPDF) and Word (docx.js), made entirely in this page — no server call.
// Korean text in the PDF: each A4 page is drawn on a canvas with the system's Korean fonts and added as an image, so
// Hangul can never turn into empty boxes (jsPDF's built-in fonts have no Hangul; embedding a font would add MBs).
// The Word file carries real, editable text (East-Asian font 맑은 고딕, resolved on the reader's PC).
import { KIT, type Household } from '@/lib/safety/kit';
import { ACTIONS, SOURCES } from '@/lib/safety/guidance';
import { BURST_DEFS, EXTRA_SOURCES, LEVELS, TOPIC_DEFS } from './content';
import type { Near, ShelterSource } from './shelters';
import type { Weather } from './live';
import { compass, freshness } from './live';
import { fmtDistance } from './geo';
import type { Burst, Topic } from './share';

export type ReportInput = {
  region: string; topic: Topic; burst: Burst; shelters: Near[]; shelterSource: ShelterSource | null; shelterStatus: string;
  weather: Weather | null; mapImage: string | null; mapAttribution: string; household?: Household; created?: Date;
};

export const DISCLAIMER = 'NUKE AEGIS는 교육·훈련용 공익 플랫폼입니다. 이 보고서는 공개 자료에 근거한 일반 안전정보이며, 실제 재난 예측·대피시설 성능 인증·비상 의사결정의 근거가 아닙니다. 실제 상황에서는 행정안전부·지자체의 공식 재난문자와 방송 안내를 따르세요. 긴급 신고 119 · 112.';

type Block = { kind: 'h1' | 'h2' | 'p' | 'li' | 'small' | 'img' | 'gap'; text?: string; color?: string; src?: string };

const fmtTime = (t: number) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false });
const src = (k: string) => { const s = SOURCES[k] ?? EXTRA_SOURCES[k]; return s ? `${s.org}, 「${s.title}」${s.year ? ` (${s.year})` : ''} ${s.url}` : k; };

/** One ordered list of report blocks, shared by the PDF and the Word builder (same content in both files). */
export function reportBlocks(r: ReportInput): Block[] {
  const created = r.created ?? new Date();
  const topic = TOPIC_DEFS.find((t) => t.key === r.topic) ?? TOPIC_DEFS[0];
  const burst = BURST_DEFS.find((b) => b.key === r.burst) ?? BURST_DEFS[0];
  const hh: Household = r.household ?? { adults: 2, children: 0, seniors: 0, infants: 0, pets: 0, medication: false, mobility: false };
  const refs = new Set<string>([...topic.cards.flatMap((c) => c.refs), ...burst.refs, ...ACTIONS.flatMap((a) => a.refs), 'safekorea']);
  const b: Block[] = [
    { kind: 'h1', text: 'NUKE AEGIS 재난안전 교육 보고서' },
    { kind: 'small', text: `작성일 ${created.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })} · 조회 지역 ${r.region || '선택 안 함'} · 브라우저에서 생성(서버 저장 없음)` },
    { kind: 'p', text: '이 보고서는 가상의 교육 시나리오와 공개된 일반 안전정보로 구성됩니다. 실제 도시의 피해를 산정하지 않습니다.', color: LEVELS.info.color },
    { kind: 'h2', text: `1. 재난안전 교육정보 — ${topic.title}` },
  ];
  for (const c of topic.cards) {
    b.push({ kind: 'p', text: `[${LEVELS[c.level].label}] ${c.title}`, color: LEVELS[c.level].color });
    for (const t of c.body) b.push({ kind: 'li', text: t });
  }
  b.push({ kind: 'p', text: `폭발 유형 교육: ${burst.title} (${burst.en})` });
  for (const p of burst.points) b.push({ kind: 'li', text: `[${LEVELS[p.level].label}] ${p.text}` });
  b.push({ kind: 'h2', text: '2. 대피시설 현황' });
  b.push({ kind: 'small', text: r.shelterStatus });
  if (r.shelterSource) b.push({ kind: 'small', text: `출처: ${r.shelterSource.org} 「${r.shelterSource.title}」 · ${r.shelterSource.license} · 기준 ${r.shelterSource.published_at ?? '미상'} · 수집 ${r.shelterSource.fetched_at}` });
  for (const s of r.shelters.slice(0, 10)) {
    b.push({ kind: 'li', text: `${s.name} — ${fmtDistance(s.distance)} · ${s.type}${s.capacity != null ? ` · 공개 수용인원 ${s.capacity.toLocaleString('ko-KR')}명` : ''}${s.area != null ? ` · 면적 ${s.area.toLocaleString('ko-KR')}㎡` : ''} · ${s.address}` });
  }
  if (r.shelters.length) b.push({ kind: 'small', text: '일반 민방위 대피시설은 핵폭발·방사선 방호성능이 검증된 시설이 아닙니다(공식 검증 자료가 있는 시설만 별도 표시). 실시간 수용 현황은 공개되지 않아 표시하지 않습니다.', color: LEVELS.caution.color });
  b.push({ kind: 'h2', text: '3. 일반 기상정보' });
  if (r.weather) {
    const w = r.weather;
    const st = freshness(w) === 'live' ? '최신' : '지연(마지막 정상 수집값)';
    b.push({ kind: 'li', text: `기온 ${w.temp ?? '—'}℃ · 습도 ${w.humidity ?? '—'}% · ${compass(w.windDir)}풍 ${w.windSpeed ?? '—'} m/s · 강수 ${w.precip ?? '—'} mm · 기압 ${w.pressure ?? '—'} hPa` });
    b.push({ kind: 'small', text: `관측 ${fmtTime(w.observedAt)} · 수집 ${fmtTime(w.fetchedAt)} · ${st} · 제공 ${w.provider}. 기상특보는 기상청 날씨누리(weather.go.kr)에서 확인하세요.` });
  } else b.push({ kind: 'small', text: '기상정보 없음 (수신하지 못했거나 지역을 선택하지 않음).' });
  b.push({ kind: 'h2', text: '4. 국민 행동요령' });
  for (const a of ACTIONS) {
    b.push({ kind: 'p', text: a.title_ko });
    for (const t of a.items_ko) b.push({ kind: 'li', text: t });
  }
  b.push({ kind: 'h2', text: '5. 생존물자 체크리스트 (SAFE 72)' });
  for (const k of KIT.filter((x) => !x.when || x.when(hh))) b.push({ kind: 'li', text: `□ ${k.name}${k.qty(hh) ? ` — ${k.qty(hh)}` : ''}` });
  if (r.mapImage) {
    b.push({ kind: 'h2', text: '6. 지도' });
    b.push({ kind: 'img', src: r.mapImage });
    b.push({ kind: 'small', text: `지도: ${r.mapAttribution}` });
  }
  b.push({ kind: 'h2', text: `${r.mapImage ? 7 : 6}. 데이터 출처` });
  for (const k of refs) b.push({ kind: 'small', text: src(k) });
  if (r.weather) b.push({ kind: 'small', text: `기상: ${r.weather.provider} ${r.weather.providerUrl}` });
  b.push({ kind: 'h2', text: '면책사항' });
  b.push({ kind: 'p', text: DISCLAIMER });
  return b;
}

// ---------------- PDF ----------------
const FONT = '"IBM Plex Sans KR","Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR","Noto Sans KR","Noto Serif CJK KR",sans-serif';
const W = 1240, H = 1754, M = 90; // A4 @150 dpi

export function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  // approved NUKE AEGIS mark (shield + A + orbit), same geometry as components/brand/AegisMark.tsx (64-unit grid)
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 64, s / 64);
  ctx.fillStyle = '#2563eb';
  ctx.fill(new Path2D('M32 4 55 12v18c0 15-9.6 25.6-23 30C18.6 55.6 9 45 9 30V12z'));
  ctx.fillStyle = '#ffffff';
  ctx.fill(new Path2D('M32 17 43.5 46h-6.2l-2.3-6.4h-6.1L26.7 46h-6.2zM30.6 34.6h2.8L32 30.4z'), 'evenodd');
  ctx.lineWidth = 2.2; ctx.strokeStyle = '#7c3aed'; ctx.lineCap = 'round'; ctx.setLineDash([120, 14]);
  ctx.beginPath(); ctx.ellipse(32, 33, 28, 9.5, (-18 * Math.PI) / 180, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#0d9488'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(56.5, 25, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    const t = line + ch;
    if (ctx.measureText(t).width > width && line) {
      // break at the last space when there is one in the line (keeps Korean words together)
      const sp = line.lastIndexOf(' ');
      if (sp > line.length * 0.6) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; } else { out.push(line); line = ch; }
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = src; });

/** Renders the blocks onto A4 canvases (exported for the test: it checks that Hangul really renders). */
export async function renderPages(blocks: Block[]): Promise<HTMLCanvasElement[]> {
  if (document.fonts?.ready) await document.fonts.ready;
  const pages: HTMLCanvasElement[] = [];
  let ctx!: CanvasRenderingContext2D;
  let y = 0;
  const page = () => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    ctx = c.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    drawLogo(ctx, M, 40, 44);
    ctx.fillStyle = '#0a1729'; ctx.font = `600 22px ${FONT}`; ctx.textBaseline = 'top';
    ctx.fillText('NUKE AEGIS', M + 56, 52);
    ctx.fillStyle = '#6b7a8c'; ctx.font = `16px ${FONT}`;
    ctx.fillText(`${pages.length + 1}`, W - M - 20, H - 60);
    ctx.fillText('교육·훈련용 · 공식 재난 안내를 대체하지 않습니다', M, H - 60);
    pages.push(c);
    y = 120;
  };
  page();
  const style: Record<string, { size: number; weight: number; gap: number; color: string; indent: number }> = {
    h1: { size: 40, weight: 700, gap: 18, color: '#0a1729', indent: 0 }, h2: { size: 28, weight: 700, gap: 14, color: '#0a1729', indent: 0 },
    p: { size: 21, weight: 500, gap: 8, color: '#1d2b3a', indent: 0 }, li: { size: 20, weight: 400, gap: 6, color: '#1d2b3a', indent: 28 },
    small: { size: 16, weight: 400, gap: 6, color: '#55606e', indent: 0 },
  };
  for (const bl of blocks) {
    if (bl.kind === 'img' && bl.src) {
      try {
        const im = await loadImg(bl.src);
        const w = W - 2 * M, h = Math.min(700, (im.height / im.width) * w);
        if (y + h > H - 110) page();
        ctx.drawImage(im, M, y, w, h);
        y += h + 12;
      } catch { /* map image unavailable: skip */ }
      continue;
    }
    if (bl.kind === 'gap') { y += 16; continue; }
    const st = style[bl.kind];
    ctx.font = `${st.weight} ${st.size}px ${FONT}`;
    const lh = Math.round(st.size * 1.45);
    if (bl.kind === 'h2') y += 18;
    const lines = wrap(ctx, (bl.kind === 'li' ? '• ' : '') + (bl.text ?? ''), W - 2 * M - st.indent);
    for (const ln of lines) {
      if (y + lh > H - 110) { page(); ctx.font = `${st.weight} ${st.size}px ${FONT}`; }
      if (bl.color) { ctx.fillStyle = bl.color; ctx.fillRect(M + st.indent - 14, y + 4, 5, lh - 10); }
      ctx.fillStyle = st.color;
      ctx.fillText(ln, M + st.indent, y);
      y += lh;
    }
    y += st.gap;
  }
  return pages;
}

export async function buildPdf(r: ReportInput): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pages = await renderPages(reportBlocks(r));
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: 'NUKE AEGIS 재난안전 교육 보고서', subject: '교육·훈련용', creator: 'NUKE AEGIS 2.0 (browser)' });
  pages.forEach((c, i) => {
    if (i) pdf.addPage();
    pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
  });
  return pdf.output('blob');
}

// ---------------- Word ----------------
const dataUrlBytes = (u: string) => Uint8Array.from(atob(u.split(',')[1] ?? ''), (c) => c.charCodeAt(0));

export async function buildDocx(r: ReportInput): Promise<Blob> {
  const d = await import('docx');
  const font = { ascii: 'Arial', hAnsi: 'Arial', eastAsia: '맑은 고딕', cs: 'Arial' };
  const logo = document.createElement('canvas');
  logo.width = 80; logo.height = 80;
  drawLogo(logo.getContext('2d') as CanvasRenderingContext2D, 0, 0, 80);
  const children: InstanceType<typeof d.Paragraph>[] = [
    new d.Paragraph({ children: [new d.ImageRun({ type: 'png', data: dataUrlBytes(logo.toDataURL('image/png')), transformation: { width: 40, height: 40 }, altText: { name: 'logo', description: 'NUKE AEGIS 로고', title: 'NUKE AEGIS' } }),
      new d.TextRun({ text: '  NUKE AEGIS', bold: true, size: 28, font })] }),
  ];
  for (const bl of reportBlocks(r)) {
    if (bl.kind === 'gap') continue;
    if (bl.kind === 'img' && bl.src) {
      const im = await loadImg(bl.src).catch(() => null);
      if (!im) continue;
      const w = 600, h = Math.round((im.height / im.width) * w);
      const t: 'png' | 'jpg' = bl.src.startsWith('data:image/png') ? 'png' : 'jpg';
      children.push(new d.Paragraph({ children: [new d.ImageRun({ type: t, data: dataUrlBytes(bl.src), transformation: { width: w, height: h }, altText: { name: 'map', description: '조회 지역 지도', title: '지도' } })] }));
      continue;
    }
    const color = bl.color ? bl.color.replace('#', '') : undefined;
    if (bl.kind === 'h1') children.push(new d.Paragraph({ heading: d.HeadingLevel.TITLE, children: [new d.TextRun({ text: bl.text ?? '', font, bold: true, size: 40 })] }));
    else if (bl.kind === 'h2') children.push(new d.Paragraph({ heading: d.HeadingLevel.HEADING_2, spacing: { before: 240 }, children: [new d.TextRun({ text: bl.text ?? '', font, bold: true, size: 28 })] }));
    else children.push(new d.Paragraph({ bullet: bl.kind === 'li' ? { level: 0 } : undefined,
      children: [new d.TextRun({ text: bl.text ?? '', font, size: bl.kind === 'small' ? 18 : 21, color: bl.kind === 'small' ? '55606E' : undefined }),
        ...(color && bl.kind === 'p' ? [new d.TextRun({ text: '', font, color })] : [])] }));
  }
  const doc = new d.Document({ creator: 'NUKE AEGIS 2.0', title: 'NUKE AEGIS 재난안전 교육 보고서', description: '교육·훈련용', styles: { default: { document: { run: { font } } } },
    sections: [{ children }] });
  return d.Packer.toBlob(doc);
}
