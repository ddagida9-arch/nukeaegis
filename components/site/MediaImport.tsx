'use client';
// v5.7.0 — "영상에서 가져오기" in 뉴스레터 작성: lists videos the AI MEDIA CENTER has finally approved and turns one into
// a newsletter item (category mapped to the 12 newsletter categories). Nothing is approved automatically: source, event
// date and the AI fact check are still checked by the same approval rules.
import { useState } from 'react';
import s from '@/components/dash/dash.module.css';
import { ApiError, req } from '@/lib/monitor/client';

export type ImportedItem = { category: string; kind: string; title: string; summary: string; source_name: string; source_url: string; event_date: string; ai_summary: boolean; fact_checked: boolean };
type Job = { id: string; title: string | null; category: string; status: string; updated_at: number | null; duration_sec: number | null };

const errMsg = (e: unknown) => (e instanceof ApiError ? (() => { try { return JSON.parse(e.message).detail ?? e.message; } catch { return e.message; } })() : String(e));
const when = (t: number | null) => (t ? new Date(t * 1000).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }) : '');

export default function MediaImport({ onImport }: { onImport: (it: ImportedItem, warnings: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const load = async (query = q) => {
    setErr(''); setBusy('list');
    try { setJobs((await req<{ items: Job[] }>(`/site/admin/media/jobs?q=${encodeURIComponent(query)}`)).items); }
    catch (e) { setJobs(null); setErr(errMsg(e)); }
    finally { setBusy(''); }
  };
  const take = async (id: string) => {
    setErr(''); setBusy(id);
    try { const r = await req<{ item: ImportedItem; warnings: string[] }>(`/site/admin/media/export/${id}`); onImport(r.item, r.warnings); setOpen(false); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(''); }
  };

  if (!open) return <button type="button" className={s.btn} onClick={() => { setOpen(true); void load(); }} data-nl-media>영상에서 가져오기</button>;
  return (
    <div className={s.panel} style={{ flexBasis: '100%', display: 'grid', gap: 8 }} data-nl-media-panel>
      <h3 style={{ margin: 0 }}>AI MEDIA CENTER 영상에서 가져오기 <small>최종 승인된 영상만 · 가져온 뒤 출처와 사실 확인을 꼭 점검하세요</small></h3>
      <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <input className={s.inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목 또는 작업 번호" aria-label="영상 검색" style={{ flex: 1 }} />
        <button type="submit" className={s.btn} disabled={busy === 'list'}>검색</button>
        <button type="button" className={s.btn} onClick={() => setOpen(false)}>닫기</button>
      </form>
      {err && <p role="alert" className={s.warnTxt} style={{ margin: 0 }} data-nl-media-err>{err}</p>}
      {busy === 'list' && <p className={s.muted} style={{ margin: 0 }}>불러오는 중…</p>}
      {jobs && !jobs.length && <p className={s.muted} style={{ margin: 0 }}>최종 승인된 영상이 없습니다. AI MEDIA CENTER에서 검수·승인한 뒤 다시 여세요.</p>}
      {jobs && jobs.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {jobs.map((j) => (
          <li key={j.id} style={{ display: 'flex', gap: 10, alignItems: 'center', border: '1px solid var(--d-line)', borderRadius: 10, padding: '8px 10px' }} data-nl-media-job={j.id}>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.title || '(제목 없음)'}</b>
              <small className={s.muted}>{j.id} · {j.status === 'published' ? '게시됨' : '승인됨'}{j.duration_sec ? ` · ${Math.round(j.duration_sec)}초` : ''} · {when(j.updated_at)}</small></span>
            <button type="button" className={s.btnPri} onClick={() => void take(j.id)} disabled={!!busy}>{busy === j.id ? '가져오는 중…' : '기사로 가져오기'}</button>
          </li>))}
      </ul>}
    </div>
  );
}
