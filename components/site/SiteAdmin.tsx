'use client';
// /monitor/admin/site — site operation for administrators: visitors (total, country, daily, monthly, returning, pages,
// simulation runs, paid reports), newsletter (subscribers, sending, outbox), payments & refunds, API / error status,
// admin security (2-step login). Other admin menus (data sources, users & roles) stay on /monitor/admin.
import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import DashShell, { useDashTheme } from '@/components/dash/DashShell';
import EChart, { chartColors } from '@/components/dash/EChart';
import s from '@/components/dash/dash.module.css';
import AdminNav from '@/components/ops/AdminNav';
import { api, ApiError, getToken, req, setToken } from '@/lib/monitor/client';

type Overview = {
  days: number; visitors: number; pageviews: number; reloads: number; bot_hits: number; country_unknown_share: number | null;
  daily: { day: string; visitors: number; pageviews: number; returning: number }[];
  monthly: { month: string; visitor_days: number; pageviews: number }[];
  countries: { country: string; visitors: number; pageviews: number }[];
  pages: { path: string; pageviews: number; visitors: number }[];
  simulations: { kind: string; n: number }[];
  payments: { paid: number; revenue: number; refunded: number; failed: number; pending: number };
  newsletter: { active: number; pending: number; unsubscribed: number; marketing: number };
  notes: string[];
};
type Sub = { id: number; email: string; name: string; country: string; status: string; consent_marketing: boolean; consent_newsletter_at: string; confirmed_at: string | null; created_at: string };
type Order = { order_id: string; kind: string; title: string; amount: number; provider: string; status: string; method: string | null; approved_at: string | null; receipt_url: string | null;
  fail_code: string | null; fail_message: string | null; downloads: number; canceled_at: string | null; cancel_reason: string | null; cancel_amount: number | null; created_at: string; retain_until: string };
type Mail = { id: number; at: string; kind: string; to_masked: string; subject: string; body: string | null; mode: string; ok: boolean; error: string | null };
type Camp = { id: number; subject: string; is_ad: boolean; created_by: string; sent_at: string | null; recipients: number; delivered: number; failed: number; mode: string };
type Disk = { path: string; total_bytes: number | null; used_bytes: number | null; free_bytes: number | null };
type Cost = { zero_cost_mode: boolean; flags: Record<string, boolean>; effective: { paid_api: boolean; external_ai: boolean; report_sales: boolean };
  paid_keys_present: Record<string, boolean>; warnings: string[]; cloud_usage: { cloudflare: null; oracle_billing: null; note: string };
  monthly_cost_estimate_krw: number | null; database_bytes?: number | null;
  resources?: { cpu_count: number | null; load_avg: number[] | null; memory: { total_bytes: number | null; available_bytes: number | null }; disks: Disk[] } };
const NA = '조회 불가';
const gb = (b: number | null | undefined) => (b == null ? NA : `${(b / 1073741824).toFixed(1)} GB`);
type Sys = { payment: { provider: string; environment: string; price: number }; mail: { mode: string; from: string }; require_2fa: boolean; visits_country_known: { known: number; total: number };
  sources: { key: string; name: string; enabled: boolean; last_status: string | null; last_error: string | null; last_success_at: string | null; last_run_at: string | null }[];
  mail_errors: { at: string; kind: string; to_masked: string; error: string }[]; payment_errors: { at: string; order_id: string; fail_code: string; fail_message: string }[] };

const TABS = [['dash', '대시보드'], ['cost', 'ZERO COST 운영'], ['visits', '방문 통계'], ['country', '국가별 통계'], ['news', '뉴스레터'], ['pay', '결제 · 환불'], ['system', 'API 상태 · 오류 로그'], ['security', '관리자 보안']] as const;
type Tab = typeof TABS[number][0];
const SIM_KO: Record<string, string> = { sim_nuclear: '핵재난 시뮬레이션', sim_climate: '기후 지점 분석', sim_carbon: '탄소 감축 시뮬레이터', sim_explosion: '폭발 시각화', report_preview: '보고서 미리보기' };
const ST_KO: Record<string, string> = { READY: '결제 대기', DONE: '결제 완료', FAILED: '실패', ABORTED: '취소(구매자)', CANCELED: '환불', PARTIAL_CANCELED: '부분 환불', active: '구독 중', pending: '확인 대기', unsubscribed: '수신 거부' };
const nf = new Intl.NumberFormat('ko-KR');
const regionName = (() => { let d: Intl.DisplayNames | null = null; try { d = new Intl.DisplayNames(['ko'], { type: 'region' }); } catch { /* old browser */ } return (c: string) => (c === 'ZZ' ? '알 수 없음' : d?.of(c) ?? c); })();
function csv(name: string, head: string[], rows: (string | number | boolean | null | undefined)[][]) {
  const esc = (v: unknown) => { const x = v == null ? '' : String(v); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const t = (v: string | null) => (v ? new Date(v).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export default function SiteAdmin() {
  const { theme, toggle } = useDashTheme('light');
  const col = chartColors(theme);
  const [me, setMe] = useState<{ email?: string; role: string; totp_enabled?: boolean } | null>(null);
  const [mode, setMode] = useState<'full' | 'lite' | null>(null);
  const [tab, setTab] = useState<Tab>('dash');
  const [days, setDays] = useState(30);
  const [ov, setOv] = useState<Overview | null>(null);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [mails, setMails] = useState<Mail[]>([]);
  const [camps, setCamps] = useState<Camp[]>([]);
  const [sys, setSys] = useState<Sys | null>(null);
  const [msg, setMsg] = useState('');
  const [login, setLogin] = useState({ email: '', pw: '', otp: '', need: false });
  const [totp, setTotp] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [cost, setCost] = useState<Cost | null>(null);

  const load = useCallback(async () => {
    setMsg('');
    try {
      const [o, sb, or, ml, cp, sy] = await Promise.all([
        req<Overview>(`/site/admin/overview?days=${days}`), req<{ items: Sub[] }>('/site/admin/subscribers'), req<Order[]>('/site/admin/orders'),
        req<Mail[]>('/site/admin/outbox'), req<Camp[]>('/site/admin/campaigns'), req<Sys>('/site/admin/system')]);
      setOv(o); setSubs(sb.items); setOrders(or); setMails(ml); setCamps(cp); setSys(sy);
      // older backends have no /cost: the tab then says so instead of showing invented numbers
      req<Cost>('/site/admin/cost').then(setCost).catch(() => setCost(null));
    } catch (e) { setMsg(e instanceof ApiError ? `${e.status}: ${e.message}` : String(e)); }
  }, [days]);
  useEffect(() => {
    api.health().then((h) => setMode(h.mode)).catch(() => setMode(null));
    if (getToken()) req<{ email: string; role: string; totp_enabled: boolean }>('/auth/me').then(setMe).catch(() => setToken(null));
  }, []);
  useEffect(() => { if (me?.role === 'admin') void load(); }, [me, load]);

  const charts = useMemo(() => {
    if (!ov) return null;
    const ax = { axisLabel: { color: col.text }, axisLine: { lineStyle: { color: col.line } } };
    const base = { textStyle: { color: col.text }, tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { color: col.text, fontSize: 11 } }, grid: { left: 44, right: 14, top: 40, bottom: 26 } };
    return {
      daily: { ...base, xAxis: { type: 'category', data: ov.daily.map((d) => d.day.slice(5)), ...ax }, yAxis: { type: 'value', ...ax, splitLine: { lineStyle: { color: col.line } } },
        series: [{ name: '방문자', type: 'line', data: ov.daily.map((d) => d.visitors), smooth: true, showSymbol: ov.daily.length < 20, lineStyle: { color: col.a, width: 2 }, itemStyle: { color: col.a }, areaStyle: { opacity: 0.12 } },
          { name: '페이지뷰', type: 'line', data: ov.daily.map((d) => d.pageviews), smooth: true, showSymbol: ov.daily.length < 20, lineStyle: { color: col.d, width: 2 }, itemStyle: { color: col.d } }] },
      returning: { ...base, xAxis: { type: 'category', data: ov.daily.map((d) => d.day.slice(5)), ...ax }, yAxis: { type: 'value', max: 100, name: '%', ...ax, splitLine: { lineStyle: { color: col.line } } },
        series: [{ name: '재방문 비율', type: 'bar', data: ov.daily.map((d) => (d.visitors ? Math.round((d.returning / d.visitors) * 100) : 0)), itemStyle: { color: col.b } }] },
      monthly: { ...base, xAxis: { type: 'category', data: ov.monthly.map((m) => m.month), ...ax }, yAxis: { type: 'value', ...ax, splitLine: { lineStyle: { color: col.line } } },
        series: [{ name: '일별 방문자 합', type: 'bar', data: ov.monthly.map((m) => m.visitor_days), itemStyle: { color: col.a } }, { name: '페이지뷰', type: 'bar', data: ov.monthly.map((m) => m.pageviews), itemStyle: { color: col.d } }] },
    };
  }, [ov, col]);

  const act = async (f: () => Promise<unknown>, ok: string) => { setMsg(''); try { await f(); await load(); setMsg(ok); } catch (e) { setMsg(e instanceof ApiError ? `${e.status}: ${e.message}` : String(e)); } };

  const shell = (body: React.ReactNode) => (
    <DashShell active="site" theme={theme} onTheme={toggle} subtitle="사이트 운영 관리자">
      <main style={{ overflowY: 'auto', minHeight: 0 }}><div style={{ maxWidth: 1280, margin: '0 auto', padding: '14px 16px 48px', display: 'grid', gap: 12 }}>
        <AdminNav current="/monitor/admin/site" />{body}</div></main>
    </DashShell>
  );

  if (mode === 'lite') return shell(<div className={s.unavail}><b>전체 백엔드 필요</b> — 방문 통계·뉴스레터·결제 관리는 FastAPI·PostgreSQL 서버(docker compose)가 있어야 합니다. MONITOR_API_URL을 설정하세요.</div>);
  if (!me || me.role !== 'admin') return shell(
    <section className={s.panel} style={{ maxWidth: 420 }}>
      <h1 style={{ margin: '0 0 10px', fontSize: 22 }}>관리자 로그인</h1>
      <form style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => {
        e.preventDefault(); setMsg('');
        try { const r = await api.login(login.email, login.pw, login.need ? login.otp : undefined); setToken(r.token); setMe(await req<{ email: string; role: string; totp_enabled: boolean }>('/auth/me').catch(() => ({ ...r.user }))); setTab('dash'); setLogin({ email: '', pw: '', otp: '', need: false }); }
        catch (x) { const m = (x as Error).message; if (m === 'otp required') { setLogin({ ...login, need: true }); setMsg('인증 앱의 6자리 코드를 입력하세요.'); } else setMsg(m === 'invalid credentials' ? '이메일 또는 비밀번호가 맞지 않습니다.' : m === 'invalid otp' ? '인증 코드가 맞지 않습니다.' : m); }
      }}>
        <input className={s.inp} type="email" placeholder="관리자 이메일" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} autoComplete="username" required />
        <input className={s.inp} type="password" placeholder="비밀번호" value={login.pw} onChange={(e) => setLogin({ ...login, pw: e.target.value })} autoComplete="current-password" required />
        {login.need && <input className={s.inp} inputMode="numeric" maxLength={6} placeholder="인증 코드 6자리" value={login.otp} onChange={(e) => setLogin({ ...login, otp: e.target.value.replace(/\D/g, '') })} autoComplete="one-time-code" required data-otp />}
        <button type="submit" className={`${s.btn} ${s.btnPri}`}>로그인</button>
      </form>
      {me && me.role !== 'admin' && <p className={s.warnTxt}>관리자 권한이 필요합니다 (현재: {me.role}).</p>}
      {msg && <p className={s.fine} role="alert">{msg}</p>}
      <p className={s.fine}>로그인 시도는 IP당 분당 10회로 제한되고 모두 감사 로그에 남습니다.</p>
    </section>);

  const kpi = (label: string, v: string, sub: string, cls = '') => <div className={s.kpi}><span>{label}</span><b className={cls}>{v}</b><small>{sub}</small></div>;
  return shell(<>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <h1 style={{ margin: 0, fontSize: 22 }}>사이트 운영</h1>
      <span className={s.muted} style={{ fontSize: 13 }}>{me.email}{me.totp_enabled ? ' · 2단계 인증 켜짐' : ''}</span>
      <span className={s.spacer} />
      <select className={s.sel} value={days} onChange={(e) => setDays(+e.target.value)} aria-label="기간">{[7, 30, 90, 365].map((d) => <option key={d} value={d}>최근 {d}일</option>)}</select>
      <button type="button" className={s.btn} onClick={() => void load()}>새로고침</button>
      {ov && <button type="button" className={s.btn} data-csv-visits onClick={() => csv(`nuke-aegis-visits-${ov.days}d.csv`, ['day', 'visitors', 'pageviews', 'returning'], ov.daily.map((d) => [d.day, d.visitors, d.pageviews, d.returning]))}>방문 CSV</button>}
      {orders.length > 0 && <button type="button" className={s.btn} data-csv-orders onClick={() => csv('nuke-aegis-orders.csv', ['order_id', 'kind', 'title', 'amount', 'provider', 'status', 'method', 'approved_at', 'cancel_amount', 'created_at'], orders.map((o) => [o.order_id, o.kind, o.title, o.amount, o.provider, o.status, o.method, o.approved_at, o.cancel_amount, o.created_at]))}>결제 CSV</button>}
      <button type="button" className={s.btn} onClick={() => { setToken(null); setMe(null); setTab('dash'); setTotp(null); setCode(''); }}>로그아웃</button>
    </div>
    <nav className={s.sub} role="tablist" aria-label="사이트 운영 메뉴" style={{ borderRadius: 10 }}>
      {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-admin-tab={k}><b>{l}</b></button>)}
    </nav>
    {msg && <p role="status" className={s.warnTxt} style={{ margin: 0 }}>{msg}</p>}

    {tab === 'dash' && ov && <>
      <div className={s.kpis} data-admin-kpis>
        {kpi('방문자', nf.format(ov.visitors), `최근 ${ov.days}일 · 일별 고유 방문자 합`)}
        {kpi('페이지뷰', nf.format(ov.pageviews), `새로고침 ${nf.format(ov.reloads)} · 봇 ${nf.format(ov.bot_hits)} 제외`)}
        {kpi('시뮬레이션 실행', nf.format(ov.simulations.reduce((a, x) => a + (x.kind.startsWith('sim_') ? x.n : 0), 0)), '핵재난·기후·탄소·폭발')}
        {kpi('보고서 결제', `${nf.format(ov.payments.paid)}건`, `${nf.format(ov.payments.revenue)}원 · 환불 ${ov.payments.refunded} · 실패 ${ov.payments.failed}`, s.warnTxt)}
        {kpi('뉴스레터 구독', nf.format(ov.newsletter.active), `확인 대기 ${ov.newsletter.pending} · 광고 동의 ${ov.newsletter.marketing}`)}
      </div>
      {charts && <section className={s.panel}><h3>일별 방문 <small>KST</small></h3><EChart option={charts.daily} className={s.chart} label="일별 방문자와 페이지뷰" /></section>}
      <section className={s.panel}><h3>시뮬레이션 실행 건수 <small>종류·국가만 기록 (입력값·결과 저장 안 함)</small></h3>
        {ov.simulations.length ? <ul className={s.list}>{ov.simulations.map((x) => <li key={x.kind} className={s.rankRow} style={{ gridTemplateColumns: 'minmax(0,1fr) 80px' }}><span style={{ textAlign: 'left', color: 'inherit' }}>{SIM_KO[x.kind] ?? x.kind}</span><em>{nf.format(x.n)}</em></li>)}</ul> : <p className={s.muted}>기간 안 실행 기록이 없습니다.</p>}</section>
    </>}

    {tab === 'visits' && ov && charts && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
        <section className={s.panel}><h3>일별 방문자 · 페이지뷰</h3><EChart option={charts.daily} className={s.chart} label="일별 방문" /></section>
        <section className={s.panel}><h3>재방문 추세 <small>그날 방문자 중 이전 날짜에도 온 비율</small></h3><EChart option={charts.returning} className={s.chart} label="재방문 비율" /></section>
        <section className={s.panel}><h3>월별 방문 <small>최근 13개월</small></h3><EChart option={charts.monthly} className={s.chart} label="월별 방문" /></section>
        <section className={s.panel}><h3>페이지별 방문</h3>
          <table className={s.table} data-admin-pages><thead><tr><th>페이지</th><th>페이지뷰</th><th>방문자</th></tr></thead>
            <tbody>{ov.pages.map((p) => <tr key={p.path}><td>{p.path}</td><td>{nf.format(p.pageviews)}</td><td>{nf.format(p.visitors)}</td></tr>)}</tbody></table></section>
      </div>
      <section className={s.panel}><h3>집계 기준</h3><ul className={s.list}>{ov.notes.map((n) => <li key={n} className={s.fine}>· {n}</li>)}</ul></section>
    </>}

    {tab === 'country' && ov && <section className={s.panel} data-admin-countries>
      <h3>국가별 방문자 <small>호스팅 프록시의 국가 헤더 기준</small></h3>
      {ov.country_unknown_share != null && ov.country_unknown_share > 0.5 && <div className={s.unavail}><b>국가 미확인 {Math.round(ov.country_unknown_share * 100)}%</b> — 서버 앞단에 국가 헤더(Cloudflare CF-IPCountry, Vercel X-Vercel-IP-Country 또는 nginx GeoIP2의 X-Country-Code)가 없습니다. 운영자 매뉴얼의 &quot;국가별 통계 켜기&quot;를 참고하세요.</div>}
      <table className={s.table}><thead><tr><th>국가</th><th>방문자</th><th>페이지뷰</th><th style={{ width: '40%' }}>비중</th></tr></thead>
        <tbody>{ov.countries.map((c) => { const share = ov.visitors ? (c.visitors / ov.visitors) * 100 : 0; return (
          <tr key={c.country}><td>{regionName(c.country)} <small className={s.muted}>{c.country}</small></td><td>{nf.format(c.visitors)}</td><td>{nf.format(c.pageviews)}</td>
            <td><div className={s.bar}><i style={{ left: 0, width: `${share}%`, background: 'var(--d-active)' }} /></div><small className={s.muted}>{share.toFixed(1)}%</small></td></tr>); })}</tbody></table>
    </section>}

    {tab === 'news' && <>
      <section className={s.panel}>
        <h3>뉴스레터 작성·승인·예약 <small>{sys?.mail.mode === 'smtp' ? `SMTP 발송 · ${sys.mail.from}` : '테스트 모드 — SMTP 미설정, 실제 메일 발송 없음 (아래 발송함에만 기록)'}</small></h3>
        <p className={s.muted} style={{ margin: 0 }}>뉴스레터는 12개 분야 기사 단위로 작성하고 관리자 승인 후 발송합니다. <a href="/monitor/admin/newsletter" style={{ color: 'var(--d-active)' }}>뉴스레터 및 SNS 관리</a>에서 작성·승인·예약·통계·SNS 설정을 하세요.</p>
      </section>
      <section className={s.panel}><h3>발송 통계</h3>
        <table className={s.table}><thead><tr><th>제목</th><th>구분</th><th>발송</th><th>대상</th><th>성공</th><th>실패</th><th>방식</th></tr></thead>
          <tbody>{camps.map((c) => <tr key={c.id}><td>{c.subject}</td><td>{c.is_ad ? '광고' : '일반'}</td><td>{t(c.sent_at)}</td><td>{c.recipients}</td><td>{c.delivered}</td><td>{c.failed}</td><td>{c.mode === 'smtp' ? 'SMTP' : '테스트'}</td></tr>)}</tbody></table></section>
      <section className={s.panel}><h3>구독자 <small>이메일·이름은 가려서 표시 (원문은 암호화 저장)</small></h3>
        <table className={s.table} data-admin-subs><thead><tr><th>이메일</th><th>이름</th><th>국가</th><th>상태</th><th>광고 동의</th><th>동의 시각</th><th>확인</th></tr></thead>
          <tbody>{subs.map((x) => <tr key={x.id}><td>{x.email}</td><td>{x.name}</td><td>{x.country}</td><td>{ST_KO[x.status] ?? x.status}</td><td>{x.consent_marketing ? '예' : '아니요'}</td><td>{t(x.consent_newsletter_at)}</td><td>{t(x.confirmed_at)}</td></tr>)}</tbody></table></section>
      <section className={s.panel}><h3>발송함 <small>최근 50건 · 테스트 모드 본문은 30일 뒤 삭제</small></h3>
        <ul className={s.list}>{mails.map((m) => <li key={m.id}><details><summary style={{ cursor: 'pointer', fontSize: 13 }}>{t(m.at)} · {m.kind} · {m.to_masked} · {m.subject} {m.ok ? '' : <b className={s.nukeTxt}>실패</b>}</summary>
          {m.body ? <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: '6px 0' }}>{m.body}</pre> : <p className={s.fine}>{m.mode === 'smtp' ? 'SMTP 발송분은 본문을 보관하지 않습니다.' : '본문 보관 기간 지남'}</p>}{m.error && <p className={s.fine}>{m.error}</p>}</details></li>)}</ul></section>
    </>}

    {tab === 'pay' && <section className={s.panel} data-admin-orders>
      <h3>보고서 주문 <small>{sys ? (sys.payment.provider === 'demo' ? 'DEMO 결제 모드 (PG 키 없음)' : `토스페이먼츠 ${sys.payment.environment === 'test' ? '테스트' : '운영'} 키`) : ''} · 결제 기록은 5년 보관(전자상거래법)</small></h3>
      <div style={{ overflowX: 'auto' }}><table className={s.table}><thead><tr><th>주문번호</th><th>보고서</th><th>금액</th><th>상태</th><th>수단</th><th>승인</th><th>다운로드</th><th>환불</th></tr></thead>
        <tbody>{orders.map((o) => <tr key={o.order_id}><td><code>{o.order_id}</code><br /><small className={s.muted}>{o.provider === 'demo' ? 'DEMO' : 'Toss'} · {t(o.created_at)}</small></td><td>{o.title}</td><td>{nf.format(o.amount)}원</td>
          <td>{ST_KO[o.status] ?? o.status}{o.fail_code ? <><br /><small className={s.muted}>{o.fail_code}: {o.fail_message}</small></> : null}{o.cancel_reason ? <><br /><small className={s.muted}>{o.cancel_reason} ({nf.format(o.cancel_amount ?? 0)}원)</small></> : null}</td>
          <td>{o.method ?? '—'}</td><td>{t(o.approved_at)}{o.receipt_url && <><br /><a href={o.receipt_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--d-active)' }}>영수증</a></>}</td><td>{o.downloads}</td>
          <td>{(o.status === 'DONE' || o.status === 'PARTIAL_CANCELED') && <button type="button" className={s.btn} data-refund={o.order_id} onClick={() => { const r = prompt('환불 사유', '고객 요청'); if (r) void act(() => req(`/site/admin/orders/${o.order_id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: r }) }), `${o.order_id} 환불했습니다.`); }}>전액 환불</button>}</td></tr>)}</tbody></table></div>
    </section>}

    {tab === 'cost' && <section className={s.panel} data-admin-cost>
      <h3>ZERO COST MODE <small>유료 기능 차단 상태 · 이 서버가 직접 읽을 수 있는 값만 표시합니다</small></h3>
      {!cost ? <p className={s.muted}>운영비 상태를 불러오지 못했습니다 (백엔드가 2.0 이전 버전이거나 연결 안 됨) — {NA}</p> : <>
        <div className={s.kpis}>
          {kpi('ZERO COST MODE', cost.zero_cost_mode ? '켜짐' : '꺼짐', cost.zero_cost_mode ? '유료 기능 전부 차단' : '관리자가 유료 기능을 허용함', cost.zero_cost_mode ? s.safeTxt : s.nukeTxt)}
          {kpi('월 예상 운영비', cost.monthly_cost_estimate_krw === 0 ? '0원' : NA, cost.monthly_cost_estimate_krw === 0 ? '유료 API·판매 모두 꺼짐 (무료 한도 안)' : '유료 기능이 켜져 있어 각 콘솔에서 확인해야 합니다', cost.monthly_cost_estimate_krw === 0 ? s.safeTxt : s.warnTxt)}
          {kpi('외부 AI', cost.effective.external_ai ? '사용' : '꺼짐', 'Claude API (과금)')}
          {kpi('유료 보고서 판매', cost.effective.report_sales ? '사용' : '꺼짐', 'ENABLE_SERVER_REPORT')}
        </div>
        {cost.warnings.length > 0 && <ul className={s.list}>{cost.warnings.map((w) => <li key={w} className={s.nukeTxt}>⚠ 과금 경고: {w}</li>)}</ul>}
        <table className={s.table}><thead><tr><th>항목</th><th>값</th></tr></thead><tbody>
          {Object.entries(cost.flags).map(([k, v]) => <tr key={k}><td>{k.toUpperCase()}</td><td>{v ? 'true' : 'false'}</td></tr>)}
          <tr><td>CPU</td><td>{cost.resources ? `${cost.resources.cpu_count ?? NA}코어 · 부하 ${cost.resources.load_avg ? cost.resources.load_avg.map((x) => x.toFixed(2)).join(' / ') : NA}` : NA}</td></tr>
          <tr><td>메모리</td><td>{cost.resources ? `${gb(cost.resources.memory.available_bytes)} 남음 / ${gb(cost.resources.memory.total_bytes)}` : NA}</td></tr>
          {(cost.resources?.disks ?? []).map((d) => <tr key={d.path}><td>디스크 {d.path}</td><td>{d.total_bytes == null ? NA : `${gb(d.used_bytes)} 사용 / ${gb(d.total_bytes)}`}</td></tr>)}
          <tr><td>데이터베이스</td><td>{gb(cost.database_bytes)}</td></tr>
          <tr><td>Cloudflare 사용량</td><td>{NA}</td></tr>
          <tr><td>Oracle 요금</td><td>{NA}</td></tr>
        </tbody></table>
        <p className={s.fine}>{cost.cloud_usage.note} 유료 기능을 켜려면 docs/ZERO-COST-OPERATIONS.md의 승인 절차를 따르세요.</p>
      </>}
    </section>}

    {tab === 'system' && sys && <>
      <div className={s.kpis}>
        {kpi('결제', sys.payment.provider === 'demo' ? 'DEMO' : `Toss ${sys.payment.environment}`, `${nf.format(sys.payment.price)}원/건`, sys.payment.environment === 'live' ? s.safeTxt : s.warnTxt)}
        {kpi('메일', sys.mail.mode === 'smtp' ? 'SMTP' : '테스트 모드', sys.mail.from, sys.mail.mode === 'smtp' ? s.safeTxt : s.warnTxt)}
        {kpi('국가 식별', sys.visits_country_known.total ? `${Math.round((sys.visits_country_known.known / sys.visits_country_known.total) * 100)}%` : '—', '최근 7일 국가 헤더 있는 방문')}
        {kpi('관리자 2단계 인증', sys.require_2fa ? '필수' : '선택', 'ADMIN_REQUIRE_2FA')}
      </div>
      <section className={s.panel}><h3>외부 API · 수집원 상태 <small>설정·즉시 실행은 <a href="/monitor/admin" style={{ color: 'var(--d-active)' }}>시스템 관리</a></small></h3>
        <table className={s.table} data-admin-sources><thead><tr><th>수집원</th><th>사용</th><th>상태</th><th>마지막 성공</th><th>오류</th></tr></thead>
          <tbody>{sys.sources.map((x) => <tr key={x.key}><td>{x.name}<br /><small className={s.muted}>{x.key}</small></td><td>{x.enabled ? '예' : '아니요'}</td><td className={x.last_status === 'ok' ? s.safeTxt : x.last_status === 'error' ? s.nukeTxt : ''}>{x.last_status ?? '미실행'}</td><td>{t(x.last_success_at)}</td><td><small>{x.last_error ?? ''}</small></td></tr>)}</tbody></table></section>
      <section className={s.panel}><h3>오류 로그 <small>결제 실패 · 메일 발송 실패</small></h3>
        {!sys.payment_errors.length && !sys.mail_errors.length ? <p className={s.muted}>기록된 오류가 없습니다.</p> : <ul className={s.list}>
          {sys.payment_errors.map((e) => <li key={e.order_id} className={s.fine}>{t(e.at)} · 결제 {e.order_id} · {e.fail_code}: {e.fail_message}</li>)}
          {sys.mail_errors.map((e, i) => <li key={i} className={s.fine}>{t(e.at)} · 메일 {e.kind} → {e.to_masked} · {e.error}</li>)}</ul>}
        <p className={s.fine}>로그인·관리 작업 전체 기록은 <a href="/monitor/admin" style={{ color: 'var(--d-active)' }}>시스템 관리 → 감사 로그</a>에 있습니다.</p></section>
    </>}

    {tab === 'security' && <section className={s.panel} style={{ maxWidth: 640 }} data-admin-security>
      <h3>관리자 2단계 인증 (인증 앱 코드)</h3>
      <p className={s.muted} style={{ fontSize: 13 }}>Google Authenticator·Microsoft Authenticator 등 TOTP 앱을 씁니다. 켜면 로그인할 때 비밀번호와 6자리 코드가 모두 필요합니다. 서버에서 ADMIN_REQUIRE_2FA=true로 두면 2단계 인증 없이는 이 화면을 쓸 수 없습니다.</p>
      {me.totp_enabled ? <>
        <p className={s.safeTxt}>2단계 인증이 켜져 있습니다.</p>
        <div style={{ display: 'flex', gap: 6 }}><input className={s.inp} inputMode="numeric" maxLength={6} placeholder="현재 코드" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button type="button" className={s.btn} onClick={() => void act(async () => { await req('/auth/totp/disable', { method: 'POST', body: JSON.stringify({ otp: code }) }); setMe({ ...me, totp_enabled: false }); }, '2단계 인증을 껐습니다.')}>끄기</button></div>
      </> : totp ? <>
        <img src={totp.qr} alt="인증 앱으로 찍을 QR 코드" width={180} height={180} style={{ background: '#fff', borderRadius: 8, padding: 6 }} />
        <p className={s.fine}>QR을 찍을 수 없으면 직접 입력: <code data-totp-secret>{totp.secret}</code></p>
        <div style={{ display: 'flex', gap: 6 }}><input className={s.inp} inputMode="numeric" maxLength={6} placeholder="앱에 표시된 6자리" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} data-totp-code />
          <button type="button" className={`${s.btn} ${s.btnPri}`} onClick={() => void act(async () => { const r = await req<{ token: string }>('/auth/totp/enable', { method: 'POST', body: JSON.stringify({ otp: code }) }); setToken(r.token); setMe({ ...me, totp_enabled: true }); setTotp(null); setCode(''); }, '2단계 인증을 켰습니다.')} data-totp-enable>확인하고 켜기</button></div>
      </> : <button type="button" className={`${s.btn} ${s.btnPri}`} data-totp-setup onClick={() => void act(async () => { const r = await req<{ secret: string; otpauth_uri: string }>('/auth/totp/setup', { method: 'POST' }); setTotp({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauth_uri, { margin: 1, width: 360 }) }); }, '인증 앱에 등록한 뒤 코드를 입력하세요.')}>2단계 인증 설정</button>}
      <p className={s.fine}>관리자 계정·역할(관리자/운영자/열람자)은 <a href="/monitor/admin" style={{ color: 'var(--d-active)' }}>시스템 관리 → 사용자</a>에서 관리합니다.</p>
    </section>}
  </>);
}
