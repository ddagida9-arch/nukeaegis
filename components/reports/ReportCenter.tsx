'use client';
// Report generation for the nuclear-disaster scenario module: menu bar (run · results · preview · PDF · Word · print),
// settings panel (title, target, time, chapters, map, format), progress and notifications, preview dialog.
// The browser sends only the scenario the user is looking at, the map capture and the options; every result in the
// report is read by the server from the database.
import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './reports.module.css';
import Icon from '@/components/earth/Icon';
import type { EarthEngine } from '@/components/earth/engine';
import { captureMap, type LegendItem } from '@/lib/reports/capture';
import { exportReport, previewReport, printHtml, ReportError } from '@/lib/reports/client';
import { CHAPTERS, fmtBytes, PHASE_KO, simulationId } from '@/lib/reports/logic';
import type { Chapter, Preview, Progress, ReportFormat, ReportOptions, ReportRequest } from '@/lib/reports/types';

export type ReportContext = {
  eng: EarthEngine | null;
  scenario: { id: number | null; slug: string | null; title: string; summary: string } | null;
  settings: Record<string, unknown> & { location?: { lat: number; lon: number; name: string; virtual_city?: boolean } } | null;
  t: number;
  ground: number | null;
  shownModelOutputs: { id: number; title: string; color?: string }[];
};

const KST = (d: Date) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

export function useReports(ctx: ReportContext) {
  const [opts, setOpts] = useState<ReportOptions>({
    title: '핵재난 대응 시나리오 분석 보고서', chapters: CHAPTERS.map((c) => c.key), include_map: true, a3_map_appendix: false,
    shelter_radius_km: 2, evac_instruction: 'unknown', evac_profile: 'walk', dispersion_run_id: null,
  });
  const [format, setFormat] = useState<ReportFormat>('pdf');
  const [progress, setProgress] = useState<Progress>({ phase: 'idle', pct: null, message: '' });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [simId, setSimId] = useState(() => simulationId(ctx.scenario?.slug));
  const abort = useRef<AbortController | null>(null);
  const busy = !['idle', 'done', 'error'].includes(progress.phase);

  // a new simulation id whenever another scenario is chosen
  useEffect(() => setSimId(simulationId(ctx.scenario?.slug)), [ctx.scenario?.slug, ctx.scenario?.id]);

  const build = useCallback(async (): Promise<ReportRequest | null> => {
    if (!ctx.scenario || !ctx.settings?.location) {
      setProgress({ phase: 'error', pct: null, message: '먼저 시나리오를 선택하세요.' });
      return null;
    }
    const loc = ctx.settings.location;
    let map_image: string | null = null, map_meta: ReportRequest['map_meta'] = null, map_error: string | null = null;
    if (opts.include_map) {
      setProgress({ phase: 'capture', pct: null, message: PHASE_KO.capture });
      if (!ctx.eng) map_error = '3D 지도가 준비되지 않았습니다.';
      else {
        const legend: LegendItem[] = [{ label: '분석 대상 위치', kind: '기준 자료', color: '#0369a1' }, { label: '섬광·구름·충격파 연출', kind: '교육용 시각화(계산 아님)', color: '#b45309' },
          ...ctx.shownModelOutputs.map((m) => ({ label: m.title, kind: '모델 결과(승인됨)', color: m.color ?? '#eab308' }))];
        const r = await captureMap(ctx.eng, { target: { lat: loc.lat, lon: loc.lon, name: loc.name, height: ctx.ground ?? 0 }, legend, title: `${ctx.scenario.title} · NUKE AEGIS` });
        if (r.image) {
          map_image = r.image;
          map_meta = r.meta;
        } else map_error = 'error' in r ? r.error : '지도 캡처 실패';
      }
    }
    return {
      simulation_id: simId,
      scenario: { ...ctx.scenario, settings: ctx.settings },
      simulation_time_s: Math.round(ctx.t), ground_height_m: ctx.ground, shown_model_output_ids: ctx.shownModelOutputs.map((m) => m.id),
      map_image, map_meta, map_error, options: opts,
    };
  }, [ctx, opts, simId]);

  const doPreview = useCallback(async () => {
    abort.current?.abort();
    abort.current = new AbortController();
    try {
      const body = await build();
      if (!body) return;
      setProgress({ phase: 'generate', pct: null, message: '미리보기를 만드는 중' });
      const p = await previewReport(body, abort.current.signal);
      setPreview(p);
      setProgress({ phase: 'done', pct: 100, message: `미리보기 준비 완료${p.map.status === 'failed' ? ` · 지도 이미지 생성 실패: ${p.map.note}` : ''}` });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setProgress({ phase: 'error', pct: null, message: (e as Error).message });
    }
  }, [build]);

  const doExport = useCallback(async (fmt: ReportFormat) => {
    abort.current?.abort();
    abort.current = new AbortController();
    try {
      const body = await build();
      if (!body) return;
      setProgress({ phase: 'generate', pct: null, message: `${PHASE_KO.generate} (${fmt === 'pdf' ? 'PDF' : 'Word'})` });
      const r = await exportReport(fmt, body, (pct) => setProgress({ phase: 'download', pct, message: PHASE_KO.download }), abort.current.signal);
      setProgress({ phase: 'done', pct: 100, reportNo: r.reportNo, file: r.name,
        message: `다운로드 완료: ${r.name} (${fmtBytes(r.size)})${body.map_error ? ` · 지도 이미지 생성 실패 — ${body.map_error}` : ''}` });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setProgress({ phase: 'error', pct: null, message: e instanceof ReportError ? e.message : `보고서를 만들지 못했습니다: ${(e as Error).message}` });
    }
  }, [build]);

  const doPrint = useCallback(async () => {
    let html = preview?.html;
    if (!html) {
      await doPreview();
      return;   // the preview dialog opens; its [인쇄] button prints
    }
    setProgress({ phase: 'done', pct: 100, message: '인쇄 창을 여는 중' });
    await printHtml(html);
    html = undefined;
  }, [preview, doPreview]);

  const cancel = () => {
    abort.current?.abort();
    setProgress({ phase: 'idle', pct: null, message: '취소했습니다.' });
  };
  return { opts, setOpts, format, setFormat, progress, preview, setPreview, busy, doPreview, doExport, doPrint, cancel, simId };
}

export type Reports = ReturnType<typeof useReports>;

export function ReportMenu({ r, onRun, onResults, running }: { r: Reports; onRun: () => void; onResults: () => void; running: boolean }) {
  return (
    <div className={styles.menu} role="toolbar" aria-label="시뮬레이션·보고서 메뉴">
      <button type="button" onClick={onRun} aria-pressed={running}><Icon name={running ? 'pause' : 'play'} size={14} />{running ? '일시정지' : '시뮬레이션 실행'}</button>
      <button type="button" onClick={onResults}><Icon name="layers" size={14} />분석 결과</button>
      <button type="button" onClick={r.doPreview} disabled={r.busy} data-report="preview"><Icon name="search" size={14} />보고서 미리보기</button>
      <button type="button" onClick={() => r.doExport('pdf')} disabled={r.busy} data-report="pdf"><Icon name="external" size={14} />PDF 다운로드</button>
      <button type="button" onClick={() => r.doExport('docx')} disabled={r.busy} data-report="docx"><Icon name="external" size={14} />Word 다운로드</button>
      <button type="button" onClick={r.doPrint} disabled={r.busy} data-report="print"><Icon name="tours" size={14} />보고서 인쇄</button>
      <ReportStatus r={r} />
    </div>
  );
}

export function ReportStatus({ r }: { r: Reports }) {
  const p = r.progress;
  if (p.phase === 'idle' && !p.message) return null;
  return (
    <div className={`${styles.status} ${p.phase === 'error' ? styles.err : p.phase === 'done' ? styles.ok : ''}`} role={p.phase === 'error' ? 'alert' : 'status'} aria-live="polite" data-report-status={p.phase}>
      <span>{p.message}</span>
      {r.busy && (
        <>
          <span className={styles.bar} aria-hidden="true"><i style={p.pct != null ? { width: `${p.pct}%` } : undefined} className={p.pct == null ? styles.indet : ''} /></span>
          <button type="button" onClick={r.cancel}>취소</button>
        </>
      )}
    </div>
  );
}

export function ReportPanel({ r, ctx }: { r: Reports; ctx: ReportContext }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const set = <K extends keyof ReportOptions>(k: K, v: ReportOptions[K]) => r.setOpts((o) => ({ ...o, [k]: v }));
  const toggle = (c: Chapter) => set('chapters', r.opts.chapters.includes(c) ? r.opts.chapters.filter((x) => x !== c) : [...r.opts.chapters, c]);
  const loc = ctx.settings?.location;
  return (
    <section className={styles.panel} aria-label="보고서 생성">
      <label className={styles.f}>보고서 제목<input value={r.opts.title} maxLength={120} onChange={(e) => set('title', e.target.value)} /></label>
      <p className={styles.kv}><span>분석 대상</span><b>{loc ? `${loc.name} (${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)})` : '시나리오 선택 전'}</b></p>
      <p className={styles.kv}><span>생성일시</span><b>{KST(now)} (생성 시점 기준)</b></p>
      <p className={styles.kv}><span>시뮬레이션</span><b>{r.simId}</b></p>
      <fieldset className={styles.fs}>
        <legend>포함할 분석 항목</legend>
        <p className={styles.fine}>제1·2·9장과 부록은 항상 들어갑니다. 자료가 없는 항목은 &lsquo;데이터 미연동&rsquo;으로 표시됩니다.</p>
        {CHAPTERS.map((c) => (
          <label key={c.key} className={styles.check}><input type="checkbox" checked={r.opts.chapters.includes(c.key)} onChange={() => toggle(c.key)} data-chapter={c.key} />{c.label}<small>{c.desc}</small></label>
        ))}
      </fieldset>
      <label className={styles.check}><input type="checkbox" checked={r.opts.include_map} onChange={(e) => set('include_map', e.target.checked)} data-opt="map" />현재 3D 지도 이미지 포함</label>
      <label className={styles.check}><input type="checkbox" checked={r.opts.a3_map_appendix} disabled={!r.opts.include_map} onChange={(e) => set('a3_map_appendix', e.target.checked)} />A3 가로 지도 부록 추가</label>
      <div className={styles.row2}>
        <label className={styles.f}>대피시설 반경 (km)<input type="number" min={0.5} max={20} step={0.5} value={r.opts.shelter_radius_km} onChange={(e) => set('shelter_radius_km', Math.min(20, Math.max(0.5, Number(e.target.value) || 2)))} /></label>
        <label className={styles.f}>공식 대피 지시
          <select value={r.opts.evac_instruction} onChange={(e) => set('evac_instruction', e.target.value as ReportOptions['evac_instruction'])}>
            <option value="unknown">확인 안 됨</option><option value="shelter_in_place">실내 대피 지시</option><option value="evacuate">대피(이동) 지시</option>
          </select>
        </label>
      </div>
      <div className={styles.seg} role="radiogroup" aria-label="파일 형식">
        {(['pdf', 'docx'] as ReportFormat[]).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={r.format === f} className={r.format === f ? styles.on : ''} onClick={() => r.setFormat(f)}>{f === 'pdf' ? 'PDF' : 'Word (DOCX)'}</button>
        ))}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.pri} onClick={() => r.doExport(r.format)} disabled={r.busy}>{r.format === 'pdf' ? 'PDF' : 'Word'} 생성·다운로드</button>
        <button type="button" onClick={r.doPreview} disabled={r.busy}>미리보기</button>
        <button type="button" onClick={r.doPrint} disabled={r.busy}>인쇄</button>
      </div>
      <ReportStatus r={r} />
      <p className={styles.fine}>보고서는 로그인한 사용자만 만들 수 있고, 생성 기록이 감사로그에 남습니다. 피해 수치는 승인된 외부 모델 결과가 있을 때만 원문 그대로 들어가며, 이 시스템은 피해를 계산하지 않습니다.</p>
    </section>
  );
}

export function PreviewDialog({ r }: { r: Reports }) {
  const p = r.preview;
  if (!p) return null;
  const missing = p.outline.flatMap((c) => c.blocks).filter((b) => b.status !== 'ok');
  return (
    <div className={styles.modalBg} role="dialog" aria-modal="true" aria-labelledby="rpt-prev-t" onClick={() => r.setPreview(null)}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <header>
          <h2 id="rpt-prev-t">보고서 미리보기</h2>
          <div className={styles.actions}>
            <button type="button" onClick={() => printHtml(p.html)}>인쇄</button>
            <button type="button" onClick={() => r.doExport('pdf')} disabled={r.busy}>PDF</button>
            <button type="button" onClick={() => r.doExport('docx')} disabled={r.busy}>Word</button>
            <button type="button" onClick={() => r.setPreview(null)} aria-label="닫기">닫기</button>
          </div>
        </header>
        <ReportStatus r={r} />
        {missing.length > 0 && <p className={styles.fine}>자료 없음·미수행·제외 항목 {missing.length}개: {missing.slice(0, 8).map((b) => b.no).join(', ')}{missing.length > 8 ? ' …' : ''}</p>}
        <iframe title="보고서 미리보기" srcDoc={p.html} className={styles.frame} sandbox="allow-same-origin allow-modals" />
      </div>
    </div>
  );
}
