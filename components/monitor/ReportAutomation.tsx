'use client';
// 보고서 자동화 (operator): schedules (scenario / training comparison), run now, generated files, training results table.
import { useCallback, useEffect, useState } from 'react';
import styles from './admin.module.css';
import { api, ApiError, getToken, req, setToken } from '@/lib/monitor/client';
import { scenarioApi } from '@/lib/scenario/client';
import type { Scenario } from '@/lib/scenario/types';
import AdminNav from '@/components/ops/AdminNav';

type Sched = { id: number; title: string; kind: 'scenario' | 'training'; scenario_id: number | null; scenario_title: string | null; formats: string[]; every: string;
  hour_kst: number; weekday: number | null; enabled: boolean; next_run_at: string; last_run_at: string | null };
type Gen = { id: number; schedule_id: number | null; kind: string; title: string; report_no: string | null; format: string; filename: string | null; size_bytes: number | null;
  sha256: string | null; status: 'ok' | 'error'; error: string | null; created_at: string; available: boolean };
type TR = { id: number; session_code: string; title: string; org: string; ended_at: string; participants: number; completed: number; avg_score: string | null;
  step_stats: { step: number; title: string; answered: number; correct_rate: number | null }[] };
const EVERY: Record<string, string> = { daily: '매일', weekly: '매주', monthly: '매월 1일' };
const WD = ['월', '화', '수', '목', '금', '토', '일'];
const dt = (s: string | null) => (s ? new Date(s).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—');

export default function ReportAutomation() {
  const [me, setMe] = useState<{ email?: string; role: string } | null>(null);
  const [scheds, setScheds] = useState<Sched[]>([]);
  const [gens, setGens] = useState<Gen[]>([]);
  const [results, setResults] = useState<TR[]>([]);
  const [scens, setScens] = useState<Scenario[]>([]);
  const [msg, setMsg] = useState('');
  const [kind, setKind] = useState<'scenario' | 'training'>('training');
  const [every, setEvery] = useState('weekly');

  const load = useCallback(async () => {
    try {
      const [s, g, r, sc] = await Promise.all([req<Sched[]>('/admin/report-schedules'), req<Gen[]>('/admin/generated-reports'), req<TR[]>('/training/results'), scenarioApi.list()]);
      setScheds(s); setGens(g); setResults(r); setScens(sc.items);
    } catch (e) { setMsg((e as Error).message); }
  }, []);
  useEffect(() => { if (getToken()) api.me().then(setMe).catch(() => setToken(null)); }, []);
  useEffect(() => { if (me && me.role !== 'viewer') load(); }, [me, load]);

  const act = async (f: () => Promise<unknown>, ok: string) => {
    setMsg('');
    try { await f(); setMsg(ok); await load(); } catch (e) { setMsg(e instanceof ApiError ? `${e.status}: ${e.message}` : String(e)); }
  };
  const download = async (g: Gen) => {
    try {
      const r = await fetch(`/api/monitor/admin/generated-reports/${g.id}/download`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? `HTTP ${r.status}`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await r.blob());
      a.download = g.filename ?? `report.${g.format}`;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    } catch (e) { setMsg(`내려받지 못했습니다: ${(e as Error).message}`); }
  };

  if (!me || me.role === 'viewer') {
    return (
      <main className={styles.root}>
        <h1>보고서 자동화</h1>
        <AdminNav current="/monitor/admin/reports" />
        <p className={styles.warn}>운영자(operator) 이상 계정으로 로그인해야 합니다. <a href="/monitor/admin">관리자 로그인</a></p>
      </main>
    );
  }
  return (
    <main className={styles.root}>
      <header><h1>보고서 자동화 · 훈련 결과</h1><span>{me.email}</span></header>
      <AdminNav current="/monitor/admin/reports" />
      {msg && <p className={styles.msg} role="status">{msg}</p>}

      <section>
        <h2>새 일정</h2>
        <p className={styles.mute}>수집 워커가 정해진 시각(한국 시간)에 보고서를 만들어 보관합니다. 시나리오 보고서는 저장된 시나리오와 그 시각의 승인된 자료로 만들며, 브라우저 화면 캡처가 없어 지도 그림 대신 그 사유를 적습니다.</p>
        <form className={styles.login} onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const body = { title: String(f.get('title')), kind, scenario_id: kind === 'scenario' ? Number(f.get('scenario')) : null, every, hour_kst: Number(f.get('hour')),
            weekday: every === 'weekly' ? Number(f.get('weekday')) : null, formats: f.getAll('fmt').map(String) };
          act(() => req('/admin/report-schedules', { method: 'POST', body: JSON.stringify(body) }), '일정을 만들었습니다');
        }} data-sched-form>
          <input name="title" placeholder="보고서 제목" required minLength={2} maxLength={120} />
          <select value={kind} onChange={(e) => setKind(e.target.value as 'scenario' | 'training')} aria-label="종류"><option value="training">훈련 결과 비교</option><option value="scenario">시나리오 보고서</option></select>
          {kind === 'scenario' && <select name="scenario" aria-label="시나리오" required>{scens.map((s) => <option key={s.id} value={s.id}>{s.title_ko}</option>)}</select>}
          <select value={every} onChange={(e) => setEvery(e.target.value)} aria-label="주기"><option value="daily">매일</option><option value="weekly">매주</option><option value="monthly">매월 1일</option></select>
          {every === 'weekly' && <select name="weekday" defaultValue="0" aria-label="요일">{WD.map((w, i) => <option key={w} value={i}>{w}요일</option>)}</select>}
          <select name="hour" defaultValue="8" aria-label="시각">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}시</option>)}</select>
          <label><input type="checkbox" name="fmt" value="pdf" defaultChecked /> PDF</label>
          <label><input type="checkbox" name="fmt" value="docx" /> Word</label>
          <button type="submit">일정 추가</button>
        </form>
      </section>

      <section>
        <h2>일정</h2>
        <div className={styles.scroll}>
          <table>
            <thead><tr><th>제목</th><th>종류</th><th>주기</th><th>형식</th><th>다음 생성</th><th>마지막 생성</th><th>사용</th><th /></tr></thead>
            <tbody>
              {scheds.map((s) => (
                <tr key={s.id} data-sched={s.id}>
                  <td>{s.title}{s.scenario_title && <small>{s.scenario_title}</small>}</td>
                  <td>{s.kind === 'training' ? '훈련 결과 비교' : '시나리오'}</td>
                  <td>{EVERY[s.every]}{s.every === 'weekly' && s.weekday != null ? ` ${WD[s.weekday]}요일` : ''} {s.hour_kst}시</td>
                  <td>{s.formats.join(', ').toUpperCase()}</td>
                  <td>{s.enabled ? dt(s.next_run_at) : '—'}</td>
                  <td>{dt(s.last_run_at)}</td>
                  <td><input type="checkbox" checked={s.enabled} aria-label="사용" onChange={(e) => act(() => req(`/admin/report-schedules/${s.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: e.target.checked }) }), e.target.checked ? '켰습니다' : '껐습니다')} /></td>
                  <td>
                    <button type="button" onClick={() => act(() => req(`/admin/report-schedules/${s.id}/run`, { method: 'POST' }), `${s.title} 지금 생성 완료`)} data-run>지금 생성</button>
                    <button type="button" onClick={() => act(() => req(`/admin/report-schedules/${s.id}`, { method: 'DELETE' }), '삭제했습니다')}>삭제</button>
                  </td>
                </tr>
              ))}
              {!scheds.length && <tr><td colSpan={8} className={styles.mute}>일정이 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>생성된 보고서</h2>
        <div className={styles.scroll}>
          <table>
            <thead><tr><th>생성 시각</th><th>제목</th><th>보고서 번호</th><th>형식</th><th>크기</th><th>상태</th><th /></tr></thead>
            <tbody>
              {gens.map((g) => (
                <tr key={g.id} data-gen={g.id}>
                  <td>{dt(g.created_at)}</td><td>{g.title}</td><td>{g.report_no ?? '—'}</td><td>{g.format.toUpperCase()}</td>
                  <td>{g.size_bytes ? `${Math.round(g.size_bytes / 1024)} KB` : '—'}</td>
                  <td className={g.status === 'ok' ? styles.ok : styles.err}>{g.status === 'ok' ? (g.available ? '완료' : '보관 기간 지나 삭제됨') : `실패${g.error ? `: ${g.error}` : ''}`}{g.sha256 && <small>SHA-256 {g.sha256.slice(0, 16)}…</small>}</td>
                  <td>{g.status === 'ok' && g.available && <button type="button" onClick={() => download(g)} data-download>내려받기</button>}</td>
                </tr>
              ))}
              {!gens.length && <tr><td colSpan={7} className={styles.mute}>아직 생성된 보고서가 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>훈련 결과 비교</h2>
        <p className={styles.mute}>교관 진행 훈련이 끝날 때 저장된 익명 요약입니다 (참가자 이름은 저장하지 않음).</p>
        <div className={styles.scroll}>
          <table data-training-results>
            <thead><tr><th>종료</th><th>훈련</th><th>기관</th><th>참가</th><th>완료</th><th>평균 정답률</th>{results[0]?.step_stats.map((s) => <th key={s.title}>{s.title}</th>)}</tr></thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.id}>
                  <td>{dt(r.ended_at)}</td><td>{r.title}</td><td>{r.org || '—'}</td><td>{r.participants}</td><td>{r.completed}</td><td>{r.avg_score != null ? `${Number(r.avg_score).toFixed(1)}%` : '—'}</td>
                  {results[0]?.step_stats.map((h) => { const x = r.step_stats.find((s) => s.title === h.title); return <td key={h.title}>{x?.correct_rate != null ? `${x.correct_rate}%` : '—'}</td>; })}
                </tr>
              ))}
              {!results.length && <tr><td colSpan={6} className={styles.mute}>저장된 훈련 결과가 없습니다. <a href="/training">대피 훈련 → 교관으로 진행</a></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
