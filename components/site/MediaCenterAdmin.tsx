'use client';
// /monitor/admin/media — AI MEDIA CENTER (v5.7.0). Admin only (same login as 사이트 운영).
// The Media Center is a separate program (admin PC or render server). This page shows whether this server can reach it,
// its production counts, and a button that opens its own screen in a new tab. Making / reviewing / approving videos
// happens there; this server only reads (token kept in MEDIA_CENTER_TOKEN on the server, never in the browser).
import { useCallback, useEffect, useState } from 'react';
import DashShell, { useDashTheme } from '@/components/dash/DashShell';
import s from '@/components/dash/dash.module.css';
import AdminNav from '@/components/ops/AdminNav';
import { getToken, req, setToken } from '@/lib/monitor/client';

type Status = {
  configured: boolean; url_set: boolean; token_set: boolean; open_url: string | null; reachable: boolean; version: string | null; error: string | null;
  jobs: Record<string, number | null> | null; cost?: { budget_krw: number | null; spent_krw: number | null }; generated_at?: string;
};
const nf = new Intl.NumberFormat('ko-KR');
const KPI: [string, string, string][] = [
  ['review', '검수 대기', '대본·영상 검수가 필요한 작업'], ['running', '제작 중', '지금 렌더링 중'], ['queued', '대기·예약', '차례를 기다리는 작업'],
  ['approved', '최종 승인', '게시·뉴스레터에 쓸 수 있음'], ['failed', '실패', 'Media Center에서 원인 확인'], ['today_created', '오늘 요청', '오늘 만든 작업'],
  ['today_completed', '오늘 완료', '오늘 제작을 마친 작업'], ['total_completed', '누적 완료', '검수·승인·게시 포함'],
];

export default function MediaCenterAdmin() {
  const { theme, toggle } = useDashTheme('light');
  const [me, setMe] = useState<{ role: string } | null | undefined>(undefined);
  const [st, setSt] = useState<Status | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!getToken()) { setMe(null); return; }
    req<{ role: string }>('/auth/me').then(setMe).catch(() => { setToken(null); setMe(null); });
  }, []);
  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try { setSt(await req<Status>('/site/admin/media/status')); } catch (e) { setErr(String((e as Error).message || e)); } finally { setBusy(false); }
  }, []);
  useEffect(() => { if (me?.role === 'admin') void load(); }, [me, load]);

  const shell = (body: React.ReactNode) => (
    <DashShell active="site" theme={theme} onTheme={toggle} subtitle="AI MEDIA CENTER">
      <main style={{ overflowY: 'auto', minHeight: 0 }}><div style={{ maxWidth: 1180, margin: '0 auto', padding: '14px 16px 48px', display: 'grid', gap: 12 }}>
        <AdminNav current="/monitor/admin/media" />{body}</div></main>
    </DashShell>
  );
  if (me === undefined) return shell(<p className={s.muted}>불러오는 중…</p>);
  if (!me || me.role !== 'admin') return shell(<div className={s.unavail}>관리자 로그인이 필요합니다. <a href="/monitor/admin/site" style={{ color: 'var(--d-active)' }}>사이트 운영</a>에서 로그인한 뒤 다시 여세요.</div>);

  const state = !st ? null : !st.url_set ? ['설정 필요', 'warn'] : !st.reachable ? ['연결 안 됨', 'warn'] : !st.token_set || !st.jobs ? ['일부 연결', 'warn'] : ['연결됨', 'safe'];
  return shell(<>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <h1 style={{ margin: 0, fontSize: 22 }}>AI MEDIA CENTER</h1>
      <span className={s.muted} style={{ fontSize: 13 }}>뉴스·교육·홍보 영상을 만드는 별도 프로그램 (관리자 PC 또는 렌더링 서버)</span>
      <span className={s.spacer} />
      <button type="button" className={s.btn} onClick={() => void load()} disabled={busy}>{busy ? '확인 중…' : '다시 확인'}</button>
      {st?.open_url && <a className={s.btnPri} href={st.open_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }} data-media-open>AI MEDIA CENTER 열기 ↗</a>}
    </div>
    {err && <p role="alert" className={s.panel} style={{ margin: 0 }}>{err}</p>}

    {st && <section className={s.panel} data-media-status>
      <h3>연결 상태 <span data-media-state style={{ marginLeft: 8, padding: '2px 10px', borderRadius: 999, fontSize: 13, fontWeight: 700,
        color: state?.[1] === 'safe' ? 'var(--d-safe)' : 'var(--d-warn)', border: `1px solid ${state?.[1] === 'safe' ? 'var(--d-safe)' : 'var(--d-warn)'}` }}>{state?.[0]}</span></h3>
      <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8, fontSize: 14 }}>
        <li>주소(MEDIA_CENTER_URL): {st.url_set ? '설정됨' : '비어 있음'}{st.reachable ? ` · 응답함${st.version ? ` (v${st.version})` : ''}` : ''}</li>
        <li>접근 토큰(MEDIA_CENTER_TOKEN): {st.token_set ? '설정됨 (서버에만 보관)' : '비어 있음'}</li>
        {st.generated_at && <li>현황 기준: {st.generated_at} (Media Center 컴퓨터 시각)</li>}
      </ul>
      {st.error && <p className={s.warnTxt} style={{ margin: '8px 0 0' }} data-media-error>{st.error}</p>}
    </section>}

    {st?.jobs && <div className={s.kpis} data-media-kpis>
      {KPI.map(([k, label, note]) => <div className={s.kpi} key={k}><span>{label}</span><b>{st.jobs?.[k] == null ? '—' : nf.format(st.jobs[k] as number)}</b><small>{note}</small></div>)}
      <div className={s.kpi}><span>이번 달 유료 사용</span><b>{st.cost?.spent_krw == null ? '—' : `${nf.format(st.cost.spent_krw)}원`}</b><small>월 한도 {st.cost?.budget_krw == null ? '—' : `${nf.format(st.cost.budget_krw)}원`} (기본 0원)</small></div>
    </div>}

    <section className={s.panel}>
      <h3>이 메뉴에서 할 수 있는 일</h3>
      <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8, fontSize: 14 }}>
        <li><b>영상 만들기·검수·최종 승인</b>은 오른쪽 위 &quot;AI MEDIA CENTER 열기&quot;로 Media Center 화면에서 합니다. 그 화면은 Media Center 관리자 토큰으로 따로 로그인합니다.</li>
        <li><b>뉴스레터</b>: <a href="/monitor/admin/newsletter" style={{ color: 'var(--d-active)' }}>뉴스레터 및 SNS 관리</a> → 작성 · 승인 → &quot;영상에서 가져오기&quot;로 최종 승인된 영상의 제목·요약·출처를 기사에 넣습니다. 승인 규칙(출처·원문 링크·사건 발생일·AI 사실 확인)은 그대로입니다.</li>
        <li>이 서버는 Media Center의 상태와 승인된 영상 정보만 <b>읽습니다</b>. 영상 파일은 Media Center 쪽에만 있습니다.</li>
      </ul>
    </section>

    {st && !st.configured && <section className={s.panel} data-media-setup>
      <h3>연결 방법 (서버 관리자)</h3>
      <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8, fontSize: 14 }}>
        <li>Media Center에서 &quot;보기&quot; 권한 사용자 토큰을 만듭니다 (사용자 관리 → 역할 (사용자 관리 → 역할 &quot;뷰어&quot;)quot;일반 조회 사용자(사용자 관리 → 역할 &quot;뷰어&quot;)quot;).</li>
        <li>이 서버의 <code>.env</code>에 넣습니다: <code>MEDIA_CENTER_URL=https://media.도메인</code> (같은 PC면 <code>http://127.0.0.1:8790</code>), <code>MEDIA_CENTER_TOKEN=…</code>. 관리자가 브라우저로 여는 주소가 다르면 <code>MEDIA_CENTER_PUBLIC_URL</code>도 넣습니다.</li>
        <li>Media Center의 <code>AMC_ALLOWED_ORIGINS</code>에 이 사이트 주소를 넣고, 서버를 다시 시작합니다. 자세한 내용은 소스의 <code>docs/MEDIA_CENTER_KO.md</code>.</li>
      </ol>
    </section>}
  </>);
}
