'use client';
// /monitor/admin/newsletter — 뉴스레터 및 SNS 관리 (명령서 §16). Admin only (same login as 사이트 운영).
// Statistics come from this server's database only — no follower counts or invented numbers. Content is written as
// items in the 12 categories, saved as a draft, checked and approved by an admin, then sent now or scheduled (KST).
import { useCallback, useEffect, useMemo, useState } from 'react';
import DashShell, { useDashTheme } from '@/components/dash/DashShell';
import EChart, { chartColors } from '@/components/dash/EChart';
import s from '@/components/dash/dash.module.css';
import AdminNav from '@/components/ops/AdminNav';
import { ApiError, getToken, req, setToken } from '@/lib/monitor/client';
import { ChannelGlyph } from '@/components/brand/Social';
import { CHANNELS, validSnsUrl, type SnsKey } from '@/lib/site/social';
import MediaImport from '@/components/site/MediaImport';

type Cat = { key: string; ko: string; en: string };
type Meta = { categories: Cat[]; kinds: Record<string, string>; consent_version: string; send_time: string; timezone: string; provider: string; mail_mode: string; next_slot: string };
type Item = { category: string; kind: string; title: string; summary: string; source_name: string; source_url: string; event_date: string; ai_summary: boolean; fact_checked: boolean };
type Camp = { id: number; subject: string; intro: string; items: Item[]; is_ad: boolean; status: string; created_by: string | null; created_at: string; approved_by: string | null;
  approved_at: string | null; scheduled_at: string | null; sent_at: string | null; recipients: number; delivered: number; failed: number; mode: string; problems: string[] };
type Series = { period: string; signups: number; confirms: number; unsubscribes: number; marketing_consents: number; marketing_withdrawals: number };
type Stats = { days: number; subscribers: Record<string, number>; daily: Series[]; weekly: Series[]; monthly: Series[];
  send: { campaigns: number; recipients: number; delivered: number; failed: number; success_rate: number | null };
  sns_clicks: { channel: string; place: string; n: number }[]; mail_mode: string; notes: string[] };
type Settings = Record<SnsKey, { url: string; enabled: boolean }> & { newsletter_enabled: boolean; send_time: string };

const EMPTY_ITEM: Item = { category: 'nuclear-security', kind: 'fact', title: '', summary: '', source_name: '', source_url: '', event_date: '', ai_summary: false, fact_checked: false };
const STATUS: Record<string, string> = { draft: '작성 중', approved: '승인·예약됨', sending: '발송 중', sent: '발송 완료', canceled: '취소' };
const PLACE: Record<string, string> = { header: '상단', footer: '푸터', menu: '모바일 메뉴', modal: 'QR 창' };
const nf = new Intl.NumberFormat('ko-KR');
const kst = (v: string | null) => (v ? new Date(v).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }) + ' KST' : '—');
const errText = (e: unknown) => {
  if (!(e instanceof ApiError)) return String(e);
  try { const d = JSON.parse(e.message); if (d?.problems) return `${d.message}\n· ${d.problems.join('\n· ')}`; } catch { /* plain text */ }
  return `${e.status}: ${e.message}`;
};

export default function NewsletterAdmin() {
  const { theme, toggle } = useDashTheme('light');
  const col = chartColors(theme);
  const [me, setMe] = useState<{ role: string; email?: string } | null | undefined>(undefined);
  const [tab, setTab] = useState<'stats' | 'write' | 'list' | 'settings'>('stats');
  const [days, setDays] = useState(30);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [camps, setCamps] = useState<Camp[]>([]);
  const [set, setSet] = useState<Settings | null>(null);
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<{ id: number | null; subject: string; intro: string; is_ad: boolean; items: Item[] }>({ id: null, subject: '', intro: '', is_ad: false, items: [{ ...EMPTY_ITEM }] });
  const [when, setWhen] = useState<{ mode: 'next' | 'now' | 'at'; at: string }>({ mode: 'next', at: '' });
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  useEffect(() => {
    if (!getToken()) { setMe(null); return; }
    req<{ role: string; email: string }>('/auth/me').then(setMe).catch(() => { setToken(null); setMe(null); });
  }, []);
  const load = useCallback(async () => {
    try {
      const [m, st, cp, se] = await Promise.all([req<Meta>('/site/admin/newsletter/meta'), req<Stats>(`/site/admin/newsletter/stats?days=${days}`),
        req<Camp[]>('/site/admin/campaigns'), req<Settings>('/site/admin/settings')]);
      setMeta(m); setStats(st); setCamps(cp); setSet(se);
    } catch (e) { setMsg(errText(e)); }
  }, [days]);
  useEffect(() => { if (me?.role === 'admin') void load(); }, [me, load]);

  const chart = useMemo(() => {
    if (!stats) return null;
    const rows = stats[period];
    const ax = { axisLabel: { color: col.text }, axisLine: { lineStyle: { color: col.line } } };
    const line = (name: string, key: keyof Series, c: string) => ({ name, type: 'line', data: rows.map((r) => r[key]), lineStyle: { color: c, width: 2 }, itemStyle: { color: c }, showSymbol: rows.length < 20 });
    return { textStyle: { color: col.text }, tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { color: col.text, fontSize: 11 } }, grid: { left: 40, right: 12, top: 40, bottom: 26 },
      xAxis: { type: 'category', data: rows.map((r) => r.period.slice(period === 'monthly' ? 0 : 5, period === 'monthly' ? 7 : 10)), ...ax },
      yAxis: { type: 'value', minInterval: 1, ...ax, splitLine: { lineStyle: { color: col.line } } },
      series: [line('신청', 'signups', '#2563eb'), line('인증', 'confirms', '#0d9488'), line('해지', 'unsubscribes', '#dc2626'), line('광고 동의', 'marketing_consents', '#7c3aed'), line('광고 철회', 'marketing_withdrawals', '#b45309')] };
  }, [stats, period, col]);

  const act = async (f: () => Promise<unknown>, ok: string) => { setMsg(''); try { await f(); await load(); setMsg(ok); return true; } catch (e) { setMsg(errText(e)); return false; } };
  const saveDraft = async () => {
    const body = JSON.stringify({ subject: draft.subject, intro: draft.intro, is_ad: draft.is_ad, items: draft.items });
    return act(async () => {
      const r = draft.id ? await req<{ id: number }>(`/site/admin/campaigns/${draft.id}`, { method: 'PUT', body }) : await req<{ id: number }>('/site/admin/campaigns', { method: 'POST', body });
      setDraft((d) => ({ ...d, id: r.id }));
    }, '초안을 저장했습니다. 아래 점검 결과를 확인한 뒤 승인하세요.');
  };
  const approve = async (id: number) => {
    const w = when.mode === 'at' ? `${when.at}:00+09:00` : when.mode;
    const label = when.mode === 'now' ? '지금 바로 발송' : when.mode === 'next' ? `다음 정기 발송(${kst(meta?.next_slot ?? null)})에 예약` : `${when.at} KST에 예약`;
    if (!confirm(`승인하고 ${label}할까요? 승인 후에는 고칠 수 없습니다(취소 후 새로 작성).`)) return;
    if (await act(() => req(`/site/admin/campaigns/${id}/approve`, { method: 'POST', body: JSON.stringify({ when: w }) }), when.mode === 'now' ? '승인하고 발송했습니다.' : '승인하고 예약했습니다.')) {
      setDraft({ id: null, subject: '', intro: '', is_ad: false, items: [{ ...EMPTY_ITEM }] }); setTab('list');
    }
  };
  const cur = camps.find((c) => c.id === draft.id);
  const upd = (i: number, p: Partial<Item>) => setDraft((d) => ({ ...d, items: d.items.map((x, k) => (k === i ? { ...x, ...p } : x)) }));

  const shell = (body: React.ReactNode) => (
    <DashShell active="site" theme={theme} onTheme={toggle} subtitle="뉴스레터 및 SNS 관리">
      <main style={{ overflowY: 'auto', minHeight: 0 }}><div style={{ maxWidth: 1180, margin: '0 auto', padding: '14px 16px 48px', display: 'grid', gap: 12 }}>
        <AdminNav current="/monitor/admin/newsletter" />{body}</div></main>
    </DashShell>
  );
  if (me === undefined) return shell(<p className={s.muted}>불러오는 중…</p>);
  if (!me || me.role !== 'admin') return shell(<div className={s.unavail}>관리자 로그인이 필요합니다. <a href="/monitor/admin/site" style={{ color: 'var(--d-active)' }}>사이트 운영</a>에서 로그인한 뒤 다시 여세요.</div>);

  const sub = stats?.subscribers ?? {};
  const kpi = (label: string, v: number | string | undefined, note: string) => <div className={s.kpi} key={label}><span>{label}</span><b>{v == null ? '—' : typeof v === 'number' ? nf.format(v) : v}</b><small>{note}</small></div>;
  return shell(<>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <h1 style={{ margin: 0, fontSize: 22 }}>뉴스레터 및 SNS 관리</h1>
      <span className={s.muted} style={{ fontSize: 13 }}>{meta ? `발송 방식: ${meta.mail_mode === 'smtp' ? 'SMTP 발송' : '테스트 모드(SMTP 미설정, 실제 메일 안 나감)'} · 정기 발송 ${meta.send_time} KST · 동의 문구 ${meta.consent_version}` : ''}</span>
      <span className={s.spacer} />
      <select className={s.sel} value={days} onChange={(e) => setDays(+e.target.value)} aria-label="기간">{[7, 30, 90, 365].map((d) => <option key={d} value={d}>최근 {d}일</option>)}</select>
    </div>
    <div className={s.seg} role="tablist" aria-label="뉴스레터 관리 메뉴">
      {([['stats', '통계'], ['write', '작성 · 승인'], ['list', '발행 목록'], ['settings', 'SNS · 발행 설정']] as const).map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)} data-nl-tab={k}>{l}</button>))}
    </div>
    {msg && <p role="status" className={s.panel} style={{ whiteSpace: 'pre-line', margin: 0 }} data-nl-msg>{msg}</p>}

    {tab === 'stats' && stats && <>
      <div className={s.kpis} data-nl-kpis>
        {kpi('전체 구독자', sub.total, '해지 포함 전체 기록')}
        {kpi('신규 구독자', sub.new_in_period, `최근 ${stats.days}일 신청`)}
        {kpi('활성 구독자', sub.active, '이메일 인증 완료 · 발송 대상')}
        {kpi('이메일 미인증', sub.pending, '확인 링크를 아직 누르지 않음')}
        {kpi('구독 해지', sub.unsubscribed, '주소 삭제됨')}
        {kpi('광고 수신 동의', sub.marketing_active, `철회 누적 ${nf.format(sub.marketing_withdrawn ?? 0)}명`)}
        {kpi('발송 성공률', stats.send.success_rate == null ? '—' : `${(stats.send.success_rate * 100).toFixed(1)}%`, `발송 ${nf.format(stats.send.recipients)} · 실패 ${nf.format(stats.send.failed)}`)}
        {kpi('반송률', '집계 안 됨', 'SMTP만으로는 나중 반송을 알 수 없음')}
      </div>
      <section className={s.panel}><h3>구독 추이 <small>
        <span className={s.seg} style={{ display: 'inline-flex' }}>{(['daily', 'weekly', 'monthly'] as const).map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === 'daily' ? '일별' : p === 'weekly' ? '주별' : '월별'}</button>)}</span></small></h3>
        {stats[period].length ? <EChart option={chart!} className={s.chart} label="뉴스레터 구독 추이" /> : <p className={s.muted}>이 기간에 기록이 없습니다.</p>}</section>
      <section className={s.panel}><h3>SNS 채널별 클릭 <small>이 사이트 아이콘 클릭 수 (IP·쿠키 없음)</small></h3>
        <table className={s.table} data-nl-clicks><thead><tr><th>채널</th><th>상단</th><th>푸터</th><th>모바일 메뉴</th><th>QR 창</th><th>합계</th></tr></thead>
          <tbody>{CHANNELS.map((c) => { const r = stats.sns_clicks.filter((x) => x.channel === c.key); const by = (p: string) => r.filter((x) => x.place === p).reduce((a, x) => a + x.n, 0);
            return <tr key={c.key}><td><span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><ChannelGlyph ch={c.key} size={18} />{c.label}</span></td>
              {Object.keys(PLACE).map((p) => <td key={p}>{nf.format(by(p))}</td>)}<td><b>{nf.format(r.reduce((a, x) => a + x.n, 0))}</b></td></tr>; })}</tbody></table></section>
      <section className={s.panel}><h3>집계 기준</h3><ul className={s.fine}>{stats.notes.map((x) => <li key={x}>{x}</li>)}</ul></section>
    </>}

    {tab === 'write' && meta && <section className={s.panel} data-nl-write>
      <h3>{draft.id ? `초안 #${draft.id} 편집` : '새 뉴스레터'} <small>관리자가 승인한 내용만 발송됩니다</small></h3>
      <div style={{ display: 'grid', gap: 8 }}>
        <input className={s.inp} placeholder="제목" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} maxLength={150} aria-label="제목" data-nl-subject />
        <textarea className={s.inp} placeholder="머리말 (선택)" rows={2} value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} aria-label="머리말" />
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={draft.is_ad} onChange={(e) => setDraft({ ...draft, is_ad: e.target.checked })} />광고성 정보 포함 — 광고 수신 동의자에게만 발송, 제목 앞에 &quot;(광고)&quot; 자동 표시</label>
      </div>
      {draft.items.map((it, i) => (
        <fieldset key={i} style={{ border: '1px solid var(--d-line)', borderRadius: 12, padding: 12, marginTop: 12, display: 'grid', gap: 8 }} data-nl-item={i}>
          <legend style={{ padding: '0 6px', fontWeight: 700 }}>기사 {i + 1}</legend>
          <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            <label>분야<select className={s.sel} value={it.category} onChange={(e) => upd(i, { category: e.target.value })} style={{ width: '100%' }} data-nl-cat>
              {meta.categories.map((c, k) => <option key={c.key} value={c.key}>{String(k + 1).padStart(2, '0')}. {c.ko}{c.ko !== c.en ? ` ${c.en}` : ''}</option>)}</select></label>
            <label>구분<select className={s.sel} value={it.kind} onChange={(e) => upd(i, { kind: e.target.value })} style={{ width: '100%' }} data-nl-kind>
              {Object.entries(meta.kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>실제 사건 발생일<input type="date" className={s.inp} value={it.event_date} onChange={(e) => upd(i, { event_date: e.target.value })} data-nl-date /></label>
          </div>
          <input className={s.inp} placeholder="기사 제목" value={it.title} onChange={(e) => upd(i, { title: e.target.value })} maxLength={200} aria-label={`기사 ${i + 1} 제목`} data-nl-title />
          <textarea className={s.inp} placeholder="본문·요약 (원문을 그대로 옮기지 말고 요약하세요)" rows={4} value={it.summary} onChange={(e) => upd(i, { summary: e.target.value })} maxLength={4000} aria-label={`기사 ${i + 1} 본문`} data-nl-summary />
          <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            <input className={s.inp} placeholder="출처 (기관·매체명)" value={it.source_name} onChange={(e) => upd(i, { source_name: e.target.value })} aria-label="출처" data-nl-src />
            <input className={s.inp} placeholder="원문 링크 https://…" value={it.source_url} onChange={(e) => upd(i, { source_url: e.target.value })} aria-label="원문 링크" data-nl-url />
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 14 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={it.ai_summary} onChange={(e) => upd(i, { ai_summary: e.target.checked, fact_checked: e.target.checked ? it.fact_checked : false })} />AI가 작성한 요약</label>
            {it.ai_summary && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={it.fact_checked} onChange={(e) => upd(i, { fact_checked: e.target.checked })} data-nl-factcheck />원문과 대조해 사실을 확인함</label>}
            {draft.items.length > 1 && <button type="button" className={s.btn} onClick={() => setDraft({ ...draft, items: draft.items.filter((_, k) => k !== i) })}>기사 삭제</button>}
          </div>
        </fieldset>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <button type="button" className={s.btn} onClick={() => setDraft({ ...draft, items: [...draft.items, { ...EMPTY_ITEM }] })} disabled={draft.items.length >= 40}>기사 추가</button>
        <button type="button" className={s.btnPri} onClick={() => void saveDraft()} disabled={draft.subject.trim().length < 2} data-nl-save>초안 저장</button>
        {draft.items.length < 40 && <MediaImport onImport={(it, warnings) => {
          setDraft((d) => {
            const blank = (x: Item) => !x.title.trim() && !x.summary.trim() && !x.source_url.trim();
            const items = d.items.length === 1 && blank(d.items[0]) ? [it] : [...d.items, it];
            return { ...d, items, subject: d.subject || it.title };
          });
          setMsg(`AI MEDIA CENTER 영상을 기사로 가져왔습니다.${warnings.length ? `\n· ${warnings.join('\n· ')}` : ''}\n초안 저장 후 승인 전 점검을 확인하세요.`);
        }} />}
      </div>
      <p className={s.fine}>NUKE AEGIS NEWS(공지) 외의 기사는 출처·https 원문 링크·실제 사건 발생일이 있어야 승인됩니다. 메일 아래에는 구독 해지 · 광고성 정보 수신 철회 · 개인정보처리방침 · 홈페이지 링크와 &quot;공식 재난경보가 아님&quot; 안내가 자동으로 붙습니다.</p>
      {cur && <div className={s.panel} style={{ marginTop: 8 }} data-nl-check>
        <h3 style={{ marginTop: 0 }}>승인 전 점검</h3>
        {cur.problems.length ? <ul className={s.warnTxt}>{cur.problems.map((p) => <li key={p}>{p}</li>)}</ul> : <p className={s.safeTxt}>점검 통과 — 승인할 수 있습니다.</p>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <label><input type="radio" name="when" checked={when.mode === 'next'} onChange={() => setWhen({ ...when, mode: 'next' })} /> 다음 정기 발송 ({kst(meta.next_slot)})</label>
          <label><input type="radio" name="when" checked={when.mode === 'at'} onChange={() => setWhen({ ...when, mode: 'at' })} /> 날짜·시각 지정 (KST)</label>
          {when.mode === 'at' && <input type="datetime-local" className={s.inp} value={when.at} onChange={(e) => setWhen({ ...when, at: e.target.value })} aria-label="예약 시각 (KST)" />}
          <label><input type="radio" name="when" checked={when.mode === 'now'} onChange={() => setWhen({ ...when, mode: 'now' })} data-nl-now /> 지금 바로</label>
          <button type="button" className={s.btnPri} disabled={!!cur.problems.length || (when.mode === 'at' && !when.at)} onClick={() => void approve(cur.id)} data-nl-approve>승인</button>
        </div>
      </div>}
    </section>}

    {tab === 'list' && <section className={s.panel}><h3>발행 목록</h3>
      <table className={s.table} data-nl-list><thead><tr><th>제목</th><th>상태</th><th>기사</th><th>구분</th><th>승인</th><th>예약·발송</th><th>대상</th><th>성공</th><th>실패</th><th /></tr></thead>
        <tbody>{camps.map((c) => <tr key={c.id} data-nl-row={c.status}>
          <td>{c.subject}</td><td>{STATUS[c.status] ?? c.status}</td><td>{c.items.length}</td><td>{c.is_ad ? '광고' : '일반'}</td><td>{c.approved_by ?? '—'}</td>
          <td>{c.status === 'sent' ? kst(c.sent_at) : kst(c.scheduled_at)}</td><td>{c.recipients}</td><td>{c.delivered}</td><td>{c.failed}</td>
          <td style={{ whiteSpace: 'nowrap' }}>
            {c.status === 'draft' && <button type="button" className={s.btn} onClick={() => { setDraft({ id: c.id, subject: c.subject, intro: c.intro, is_ad: c.is_ad, items: c.items.length ? c.items : [{ ...EMPTY_ITEM }] }); setTab('write'); }}>편집·승인</button>}
            {(c.status === 'draft' || c.status === 'approved') && <button type="button" className={s.btn} onClick={() => { if (confirm('이 뉴스레터를 취소할까요?')) void act(() => req(`/site/admin/campaigns/${c.id}/cancel`, { method: 'POST' }), '취소했습니다.'); }}>취소</button>}
          </td></tr>)}</tbody></table>
      {!camps.length && <p className={s.muted}>아직 작성한 뉴스레터가 없습니다.</p>}</section>}

    {tab === 'settings' && set && <section className={s.panel} data-nl-settings>
      <h3>SNS 공식 채널 <small>공식 주소가 없으면 비워 두세요 — 아이콘은 &quot;준비 중&quot;으로 표시되고 임의의 주소로 연결하지 않습니다</small></h3>
      <form style={{ display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); void act(async () => setSet(await req<Settings>('/site/admin/settings', { method: 'PUT', body: JSON.stringify(set) })), '설정을 저장했습니다.'); }}>
        {(['kakao', 'youtube', 'instagram', 'tiktok'] as SnsKey[]).map((k) => { const c = CHANNELS.find((x) => x.key === k)!; const bad = !!set[k].url && !validSnsUrl(k, set[k].url); return (
          <div key={k} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 180px) 1fr auto', gap: 8, alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><ChannelGlyph ch={k} size={22} />{c.label}</span>
            <input className={s.inp} value={set[k].url} onChange={(e) => setSet({ ...set, [k]: { ...set[k], url: e.target.value } })} aria-label={`${c.label} 공식 주소`} aria-invalid={bad}
              placeholder={k === 'kakao' ? 'https://pf.kakao.com/_…' : k === 'youtube' ? 'https://www.youtube.com/@…' : k === 'instagram' ? 'https://www.instagram.com/…' : 'https://www.tiktok.com/@…'} data-sns-url={k} />
            <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={set[k].enabled} onChange={(e) => setSet({ ...set, [k]: { ...set[k], enabled: e.target.checked } })} />표시</label>
            {bad && <small className={s.warnTxt} style={{ gridColumn: '2 / -1' }}>{c.label} 공식 도메인의 https 주소만 등록할 수 있습니다.</small>}
          </div>); })}
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={set.newsletter_enabled} onChange={(e) => setSet({ ...set, newsletter_enabled: e.target.checked })} />뉴스레터 신청 받기 (끄면 아이콘을 숨기고 신청을 받지 않음)</label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>정기 발송 시각 (KST, 매일 1회)<input type="time" className={s.inp} value={set.send_time} onChange={(e) => setSet({ ...set, send_time: e.target.value })} style={{ width: 130 }} required data-send-time /></label>
        <button type="submit" className={s.btnPri} style={{ justifySelf: 'start' }} data-settings-save>저장</button>
      </form>
      <p className={s.fine}>정적판(일반 웹호스팅)은 이 설정 대신 aegis-config.js의 sns 항목을 씁니다. 외부 SNS의 팔로워 수·영상 목록은 공식 API를 연동하지 않았으므로 표시하지 않습니다.</p>
    </section>}
  </>);
}
