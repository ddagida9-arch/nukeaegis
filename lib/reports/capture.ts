// Cesium map capture for reports: snapshot of the shared viewer + target marker + legend / attribution / time strip,
// as a PNG data URL that is inserted identically into the PDF and the Word file.
// Failures (tainted canvas from a non-CORS tile, WebGL context loss, size) are returned as a message — the report is
// then generated without the image and says "지도 이미지 생성 실패".
import type { EarthEngine } from '@/components/earth/engine';
import { dataUrlBytes, fit } from './logic';
import type { MapMeta } from './types';

export type LegendItem = { label: string; kind: string; color: string };
export type CaptureResult = { image: string; meta: MapMeta } | { image: null; error: string };

const MAX_BYTES = 7.5 * 1024 * 1024;

function kstNow(d = new Date()) {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + ' KST';
}

export async function captureMap(eng: EarthEngine, o: { target: { lat: number; lon: number; name: string; height?: number }; legend: LegendItem[]; title: string; maxWidth?: number }): Promise<CaptureResult> {
  let maxWidth = o.maxWidth ?? 1800;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const shot = await eng.capture({ maxWidth, target: o.target });
      const W = shot.canvas.width, H = shot.canvas.height;
      const strip = Math.round(Math.max(54, W * 0.045));
      const out = document.createElement('canvas');
      out.width = W;
      out.height = H + strip;
      const g = out.getContext('2d')!;
      g.drawImage(shot.canvas, 0, 0);
      const fs = Math.max(11, Math.round(strip * 0.24));
      // analysis target
      if (shot.target) {
        const { x, y } = shot.target;
        g.lineWidth = Math.max(2, W / 600);
        g.strokeStyle = '#ffffff';
        g.fillStyle = 'rgba(34, 211, 238, 0.25)';
        g.beginPath();
        g.arc(x, y, fs * 1.4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.strokeStyle = '#22d3ee';
        g.beginPath();
        g.moveTo(x - fs * 2.2, y); g.lineTo(x + fs * 2.2, y); g.moveTo(x, y - fs * 2.2); g.lineTo(x, y + fs * 2.2);
        g.stroke();
        g.font = `600 ${fs}px "IBM Plex Sans KR", "Malgun Gothic", sans-serif`;
        const label = `분석 대상: ${o.target.name}`;
        const tw = g.measureText(label).width;
        g.fillStyle = 'rgba(11, 18, 32, 0.85)';
        g.fillRect(x + fs * 1.8, y - fs * 1.9, tw + fs, fs * 1.6);
        g.fillStyle = '#ffffff';
        g.fillText(label, x + fs * 2.3, y - fs * 0.7);
      }
      // legend / attribution / capture time strip
      g.fillStyle = '#0b1f3a';
      g.fillRect(0, H, W, strip);
      g.font = `600 ${fs}px "IBM Plex Sans KR", "Malgun Gothic", sans-serif`;
      g.fillStyle = '#ffffff';
      g.fillText(o.title, fs * 0.8, H + fs * 1.35);
      let lx = fs * 0.8;
      g.font = `${Math.round(fs * 0.85)}px "IBM Plex Sans KR", "Malgun Gothic", sans-serif`;
      for (const it of o.legend.slice(0, 6)) {
        g.fillStyle = it.color;
        g.fillRect(lx, H + strip - fs * 1.35, fs * 0.8, fs * 0.8);
        g.fillStyle = '#e2e8f0';
        const t = `${it.label} (${it.kind})`;
        g.fillText(t, lx + fs * 1.1, H + strip - fs * 0.62);
        lx += g.measureText(t).width + fs * 2.2;
        if (lx > W * 0.62) break;
      }
      const captured = new Date();
      g.textAlign = 'right';
      g.fillStyle = '#cbd5e1';
      g.fillText(`캡처 ${kstNow(captured)}`, W - fs * 0.8, H + fs * 1.35);
      g.fillText(shot.attribution.join(' · ').slice(0, 140), W - fs * 0.8, H + strip - fs * 0.62);
      g.textAlign = 'left';
      const image = out.toDataURL('image/png');   // SecurityError here when a tile was served without CORS
      if (dataUrlBytes(image) > MAX_BYTES) {
        maxWidth = fit(W, H, maxWidth * 0.7).w;
        continue;
      }
      return {
        image,
        meta: { captured_at: captured.toISOString(), width: out.width, height: out.height, camera: shot.camera, basemap: String(shot.basemap), terrain: shot.terrain,
          buildings: shot.buildings, attribution: shot.attribution, legend: o.legend, target_marked: !!shot.target },
      };
    } catch (e) {
      const err = e as Error;
      return { image: null, error: err.name === 'SecurityError' ? '지도 타일의 CORS 정책 때문에 화면을 캡처할 수 없습니다 (SecurityError).' : `지도 캡처 실패: ${err.message}`.slice(0, 280) };
    }
  }
  return { image: null, error: '지도 이미지가 너무 커서 넣지 못했습니다.' };
}
