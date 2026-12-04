// Pure helpers for report export (unit-tested in scripts/test-reports.cjs).
import type { Chapter, Phase } from './types';

export const CHAPTERS: { key: Chapter; label: string; desc: string }[] = [
  { key: 'map', label: '3D 공간정보 (지도 캡처)', desc: '제3장' },
  { key: 'impact', label: '피해평가 자료 (승인된 외부 모델)', desc: '제4장' },
  { key: 'weather', label: '기상정보 (관측·예보)', desc: '제5장' },
  { key: 'radiation', label: '방사성 낙진·환경방사선', desc: '제6장' },
  { key: 'shelters', label: '대피시설', desc: '제7장' },
  { key: 'evacuation', label: 'AI 대피 지원', desc: '제8장' },
];

export const PHASE_KO: Record<Phase, string> = {
  idle: '', capture: '3D 지도 화면 캡처 중', upload: '보고서 요청 전송 중', generate: '서버에서 보고서 생성 중', download: '파일 내려받는 중', done: '완료', error: '오류',
};

/**
 * File name from Content-Disposition. `asciiOnly` uses the plain `filename=` (ASCII) part: some Chromium builds ignore a
 * non-ASCII `download` attribute on blob links and save the file as "download", so the browser link uses the ASCII name.
 */
export function filenameFrom(cd: string | null, fallback: string, asciiOnly = false): string {
  if (!cd) return fallback;
  if (asciiOnly) {
    const plain = cd.match(/filename\s*=\s*"([^"]+)"/i) || cd.match(/filename\s*=\s*([^;\s]+)/i);
    return plain && /^[\x20-\x7e]+$/.test(plain[1]) ? plain[1].trim() : fallback;
  }
  const star = cd.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* fall through */
    }
  }
  const plain = cd.match(/filename\s*=\s*"?([^";]+)"?/i);
  return plain ? plain[1].trim() : fallback;
}

/** User-facing message for an HTTP failure of the report API. */
export function errorMessage(status: number, detail: string | null, retryAfter: string | null): string {
  if (status === 401) return '보고서를 만들려면 로그인이 필요합니다. 상단의 [로그인]을 이용하세요.';
  if (status === 403) return '보고서를 만들 권한이 없습니다.';
  if (status === 413) return detail || '요청이 너무 큽니다. 지도 이미지를 빼거나 화면 크기를 줄여 다시 시도하세요.';
  if (status === 422) return `보고서 요청 값이 올바르지 않습니다${detail ? `: ${detail}` : '.'}`;
  if (status === 429) return `보고서 생성 한도를 넘었습니다.${retryAfter ? ` 약 ${Math.ceil(Number(retryAfter) / 60)}분 뒤 다시 시도하세요.` : ''}`;
  if (status === 503) return '보고서 생성은 전체 백엔드(서버)가 필요합니다. 현재 경량 모드이거나 서버에 연결할 수 없습니다.';
  if (status === 0) return '서버에 연결하지 못했습니다. 네트워크 상태를 확인하세요.';
  return detail || `보고서를 만들지 못했습니다 (HTTP ${status}).`;
}

export const simulationId = (slug: string | null | undefined, now = Date.now()) => `sim-${(slug || 'custom').slice(0, 40)}-${now.toString(36)}`;

/** Fit (w, h) inside maxW × maxH keeping the aspect ratio (never upscales). */
export function fit(w: number, h: number, maxW: number, maxH = Infinity): { w: number; h: number; s: number } {
  const s = Math.min(1, maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), s };
}

/** Approximate decoded byte size of a base64 data URL. */
export const dataUrlBytes = (u: string) => Math.floor(((u.length - u.indexOf(',') - 1) * 3) / 4);

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
