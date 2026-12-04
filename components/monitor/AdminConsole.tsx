'use client';
// Admin console: data sources (enable, interval, API keys, run now), users & roles, shelter CSV import, audit log.
import { useCallback, useEffect, useState } from 'react';
import styles from './admin.module.css';
import { api, ApiError, getToken, setToken } from '@/lib/monitor/client';
import AdminNav from '@/components/ops/AdminNav';
import ConnectionStatus from '@/components/ops/ConnectionStatus';

type Src = Awaited<ReturnType<typeof api.sources>>[number];
type U = Awaited<ReturnType<typeof api.users>>[number];
type A = Awaited<ReturnType<typeof api.audit>>[number];

export default function AdminConsole() {
  const [me, setMe] = useState<{ email?: string; role: string } | null>(null);
  const [mode, setMode] = useState<'full' | 'lite' | null>(null);
  const [src, setSrc] = useState<Src[]>([]);
  const [users, setUsers] = useState<U[]>([]);
  const [audit, setAudit] = useState<A[]>([]);
  const [msg, setMsg] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [otp, setOtp] = useState('');
  const [needOtp, setNeedOtp] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, u, a] = await Promise.all([api.sources(), api.users(), api.audit()]);
      setSrc(s);
      setUsers(u);
      setAudit(a);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }, []);

  useEffect(() => {
    api.health().then((h) => setMode(h.mode)).catch(() => setMode(null));
    if (getToken()) api.me().then((u) => setMe(u)).catch(() => setToken(null));
  }, []);
  useEffect(() => {
    if (me?.role === 'admin') load();
  }, [me, load]);

  const act = async (f: () => Promise<unknown>, ok: string) => {
    setMsg('');
    try {
      const r = await f();
      setMsg(ok + (r && typeof r === 'object' && 'status' in (r as object) ? ` → ${JSON.stringify(r)}` : ''));
      await load();
    } catch (e) {
      setMsg(e instanceof ApiError ? `${e.status}: ${e.message}` : String(e));
    }
  };

  if (mode === 'lite') return <main className={styles.root}><h1>관리자</h1><p className={styles.warn}>경량 모드에서는 관리자 기능이 없습니다. docker compose(전체 백엔드)로 배포하고 MONITOR_API_URL을 설정하세요.</p><a href="/monitor">← 상황실</a></main>;
  if (!me || me.role !== 'admin')
    return (
      <main className={styles.root}>
        <h1>관리자 로그인</h1>
        <form className={styles.login} onSubmit={async (e) => { e.preventDefault(); try { const r = await api.login(email, pw, needOtp ? otp : undefined); setToken(r.token); setMe(r.user); } catch (x) { if ((x as Error).message === 'otp required') { setNeedOtp(true); setMsg('인증 앱의 6자리 코드를 입력하세요.'); } else setMsg((x as Error).message); } }}>
          <input type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          <input type="password" placeholder="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
          {needOtp && <input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="인증 코드 6자리" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} autoComplete="one-time-code" required />}
          <button type="submit">로그인</button>
        </form>
        {me && me.role !== 'admin' && <p className={styles.warn}>관리자 권한이 필요합니다 (현재: {me.role}).</p>}
        {msg && <p className={styles.warn}>{msg}</p>}
        <a href="/monitor">← 상황실</a>
      </main>
    );

  return (
    <main className={styles.root}>
      <header><h1>NUKE AEGIS 관리자</h1><span>{me.email}</span><a href="/monitor">← 상황실</a><button type="button" onClick={() => { setToken(null); setMe(null); }}>로그아웃</button></header>
      <AdminNav current="/monitor/admin" />
      {msg && <p className={styles.msg}>{msg}</p>}

      <ConnectionStatus />

      <section>
        <h2>데이터 제공기관 · 수집 주기 · API Key</h2>
        <div className={styles.scroll}>
          <table>
            <thead><tr><th>소스</th><th>사용</th><th>주기(초)</th><th>보존(일)</th><th>API Key</th><th>최근 상태</th><th>라이선스</th><th /></tr></thead>
            <tbody>
              {src.map((s) => (
                <tr key={s.key}>
                  <td><b>{s.name}</b><small>{s.key} · {s.provider}</small></td>
                  <td><input type="checkbox" checked={s.enabled} onChange={(e) => act(() => api.patchSource(s.key, { enabled: e.target.checked }), `${s.key} 사용 변경`)} /></td>
                  <td><input type="number" min={60} defaultValue={s.interval_s} onBlur={(e) => +e.target.value !== s.interval_s && act(() => api.patchSource(s.key, { interval_s: +e.target.value }), `${s.key} 주기 변경`)} /></td>
                  <td><input type="number" min={1} defaultValue={s.retention_days} onBlur={(e) => +e.target.value !== s.retention_days && act(() => api.patchSource(s.key, { retention_days: +e.target.value }), `${s.key} 보존기간 변경`)} /></td>
                  <td>
                    {s.requires_key || s.has_key ? (s.has_key ? <span className={styles.ok}>설정됨</span> : <span className={styles.warnTxt}>필요</span>) : <span className={styles.mute}>불필요</span>}
                    <button type="button" onClick={() => { const k = window.prompt(`${s.name} API Key`); if (k) act(() => api.setKey(s.key, k), `${s.key} 키 저장 (암호화)`); }}>설정</button>
                    {s.has_key && <button type="button" onClick={() => act(() => api.delKey(s.key), `${s.key} 키 삭제`)}>삭제</button>}
                  </td>
                  <td className={s.last_status === 'ok' ? styles.ok : s.last_status === 'error' ? styles.err : styles.mute}>
                    {s.last_status ?? '—'} {s.last_count != null ? `· ${s.last_count}건` : ''} {s.last_latency_ms != null ? `· ${s.last_latency_ms}ms` : ''}
                    <small>{s.last_run_at ? new Date(s.last_run_at).toLocaleString('ko-KR') : ''}</small>
                    {s.last_error && <small className={styles.err}>{s.last_error}</small>}
                  </td>
                  <td><small>{s.license}</small>{s.terms_url && <a href={s.terms_url} target="_blank" rel="noopener noreferrer">약관</a>}</td>
                  <td><button type="button" onClick={() => act(() => api.runSource(s.key), `${s.key} 즉시 수집`)}>즉시 수집</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>민방위 대피시설 CSV 등록</h2>
        <p className={styles.mute}>공공데이터포털의 민방위대피시설 CSV(UTF-8 또는 CP949)를 올리세요. 위도·경도(WGS84)가 있는 시설만 지도에 표시됩니다. 등록된 시설은 모두 <b>A형 · 핵방호 성능 미확인</b>으로 시작하며, B/C형은 검증 근거와 함께 운영자가 지정합니다.</p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) act(() => api.importShelters(f), `${f.name} 등록`); }} />
      </section>

      <section>
        <h2>사용자 · 권한 (RBAC)</h2>
        <table>
          <thead><tr><th>이메일</th><th>권한</th><th>활성</th><th>최근 로그인</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td><select value={u.role} onChange={(e) => act(() => api.patchUser(u.id, { role: e.target.value }), `${u.email} 권한 변경`)}>{['viewer', 'operator', 'admin'].map((r) => <option key={r}>{r}</option>)}</select></td>
                <td><input type="checkbox" checked={u.is_active} onChange={(e) => act(() => api.patchUser(u.id, { is_active: e.target.checked }), `${u.email} 활성 변경`)} /></td>
                <td>{u.last_login_at ? new Date(u.last_login_at).toLocaleString('ko-KR') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form className={styles.login} onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); act(() => api.createUser({ email: String(f.get('e')), password: String(f.get('p')), role: String(f.get('r')) }), '사용자 추가'); e.currentTarget.reset(); }}>
          <input name="e" type="email" placeholder="새 사용자 이메일" required />
          <input name="p" type="password" placeholder="비밀번호 (10자 이상)" minLength={10} required />
          <select name="r" defaultValue="viewer"><option>viewer</option><option>operator</option><option>admin</option></select>
          <button type="submit">추가</button>
        </form>
      </section>

      <section>
        <h2>감사로그</h2>
        <div className={styles.scroll}>
          <table>
            <thead><tr><th>시각</th><th>사용자</th><th>작업</th><th>대상</th><th>IP</th><th>세부</th></tr></thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id}><td>{new Date(a.at).toLocaleString('ko-KR')}</td><td>{a.actor}</td><td>{a.action}</td><td>{a.target}</td><td>{a.ip}</td><td><small>{JSON.stringify(a.detail)}</small></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
