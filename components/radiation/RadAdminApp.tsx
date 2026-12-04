'use client';
// /radiation/admin — operators import observation CSVs and model-result files; admins review runs, register official
// notices and control the clearly-labelled sample mode.
import AdminNav from '@/components/ops/AdminNav';
import { useCallback, useEffect, useState } from 'react';
import styles from '../scenario/review.module.css';
import { api, getToken, setToken } from '@/lib/monitor/client';
import { radApi } from '@/lib/radiation/client';
import type { Run } from '@/lib/radiation/types';

const QTY: [string, string][] = [['ambient_dose_equivalent_rate', '주변선량당량률 (공간선량률, Sv/h 계열)'], ['air_concentration', '공기 중 방사능 농도 (Bq/m³)'],
  ['time_integrated_concentration', '시간적분 농도 (Bq·s/m³)'], ['deposition', '지표 침적량 (Bq/m²)'], ['dose', '누적 선량 (Sv)'], ['trajectory', '공기 이동 궤적'], ['other', '기타']];
const FMT: [string, string][] = [['netcdf', 'NetCDF (CF, 예: HYSPLIT con2cdf4·FLEXPART)'], ['grib', 'GRIB1/2'], ['geojson', 'GeoJSON (valid_start·value 속성)'],
  ['hysplit_cdump', 'HYSPLIT cdump (packed 이진)'], ['hysplit_tdump', 'HYSPLIT tdump (궤적)']];
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const errText = (x: unknown) => {
  const m = (x as Error).message;
  try {
    const j = JSON.parse(m);
    return Array.isArray(j.errors) ? j.errors.join(' / ') : m;
  } catch {
    return m;
  }
};

export default function RadAdminApp() {
  const [user, setUser] = useState<{ email?: string; role: string } | null>(null);
  const [cred, setCred] = useState({ email: '', pw: '' });
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [runs, setRuns] = useState<Run[]>([]);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof radApi.status>> | null>(null);
  const [csv, setCsv] = useState({ network: '', source: '', license: '', unit: 'nSv/h', quantity: 'ambient_dose_equivalent_rate', time_format: '', tz: 'Asia/Seoul', period_s: '900',
    m_station_id: '', m_name: '', m_lat: '', m_lon: '', m_time: '', m_value: '', m_unit: '' });
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [run, setRun] = useState({ title: '', format: 'netcdf', quantity: 'ambient_dose_equivalent_rate', unit: '', variable: '', spread_variable: '', species: '', levels: '',
    model_name: '', model_version: '', organization: '', source_url: '', license: '', run_at: '', assumptions: '', limitations: '', uncertainty: '', uncertainty_range: '', validation: '',
    met_model: '', met_run: '', met_resolution: '', release_note: '' });
  const [runFile, setRunFile] = useState<File | null>(null);
  const [off, setOff] = useState({ title: '', issuer: '', source_url: '', severity: 'info', body: '', instruction: '' });
  const [notes, setNotes] = useState<Record<number, string>>({});
  const say = (k: string, v: string) => setMsg((m) => ({ ...m, [k]: v }));

  const load = useCallback(() => {
    radApi.runs('all').then((r) => setRuns(r.items)).catch(() => {});
    radApi.status().then(setStatus).catch(() => {});
  }, []);
  useEffect(() => {
    if (getToken()) api.me().then((u) => setUser(u.role === 'anonymous' ? null : u)).catch(() => {});
  }, []);
  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.login(cred.email, cred.pw);
      setToken(r.token);
      setUser(r.user);
    } catch (x) {
      say('login', (x as Error).message);
    }
  };
  const importCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) return say('csv', 'CSV 파일을 선택하세요.');
    const mapping = Object.fromEntries(Object.entries(csv).filter(([k, v]) => k.startsWith('m_') && v).map(([k, v]) => [k.slice(2), v]));
    try {
      const r = await radApi.importCsv(csvFile, { network: csv.network, source: csv.source, license: csv.license, unit: mapping.unit ? undefined : csv.unit, quantity: csv.quantity,
        time_format: csv.time_format || undefined, tz: csv.tz, period_s: Number(csv.period_s) || null, mapping });
      say('csv', `관측소 ${r.stations} · 저장 ${r.inserted} · 중복 ${r.duplicates} · 주의 ${r.suspect} · 실패 ${r.fail} · 이상 알림 ${r.alerts} · 거부 행 ${r.rejected_count}${r.rejected.length ? ` (${r.rejected.slice(0, 3).join(' / ')})` : ''}`);
      load();
    } catch (x) {
      say('csv', errText(x));
    }
  };
  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runFile) return say('run', '모델 결과 파일을 선택하세요.');
    const meta = {
      title: run.title, format: run.format, quantity: run.quantity, unit: run.unit || undefined, variable: run.variable || undefined, spread_variable: run.spread_variable || undefined,
      species: run.species || undefined, levels: run.levels ? run.levels.split(',').map(Number) : undefined,
      met_data: Object.fromEntries(Object.entries({ model: run.met_model, run: run.met_run, resolution: run.met_resolution }).filter(([, v]) => v)),
      release_info: run.release_note ? { note: run.release_note } : {},
      provenance: { model_name: run.model_name, model_version: run.model_version, organization: run.organization, source_url: run.source_url, license: run.license,
        run_at: run.run_at || undefined, assumptions: lines(run.assumptions), limitations: lines(run.limitations), validation: run.validation || undefined,
        uncertainty: run.uncertainty ? { description: run.uncertainty, ...(run.uncertainty_range ? { range: run.uncertainty_range } : {}) } : '' },
    };
    try {
      const r = await radApi.upload(runFile, meta);
      say('run', `등록 #${r.id} — 프레임 ${r.frames} · 궤적 ${r.trajectories} · 검토 대기${r.warnings.length ? ` · ${r.warnings.join(' / ')}` : ''}`);
      load();
    } catch (x) {
      say('run', errText(x));
    }
  };
  const review = async (id: number, d: 'approve' | 'reject') => {
    try {
      await radApi.review(id, d, notes[id] ?? '');
      load();
    } catch (x) {
      say('review', errText(x));
    }
  };
  const official = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await radApi.official({ ...off, instruction: off.instruction || null });
      say('off', `공식 경보로 등록 #${r.id}`);
    } catch (x) {
      say('off', errText(x));
    }
  };
  const sample = async (a: 'load' | 'clear') => {
    try {
      say('sample', JSON.stringify(await radApi.sample(a)));
      load();
    } catch (x) {
      say('sample', errText(x));
    }
  };

  const f = <T extends Record<string, string>>(obj: T, set: (v: T) => void, k: keyof T & string, label: string, o: { req?: boolean; ph?: string; area?: boolean } = {}) => (
    <label className={styles.f} key={k}>
      <span>{label}{o.req && <i>*</i>}</span>
      {o.area ? <textarea rows={3} value={obj[k]} placeholder={o.ph} onChange={(e) => set({ ...obj, [k]: e.target.value })} />
        : <input value={obj[k]} placeholder={o.ph} onChange={(e) => set({ ...obj, [k]: e.target.value })} />}
    </label>
  );
  const isAdmin = user?.role === 'admin';

  return (
    <div className={styles.root}>
      <header className={styles.head}><h1>환경방사선 · 확산 결과 등록·검토</h1><a href="/monitor?m=radiation">← 모니터링 화면</a></header>
      <AdminNav current="/radiation/admin" />
      <p className={styles.lead}>
        관측값은 <b>기관이 제공한 파일</b>을 열 이름을 직접 지정해 가져옵니다. 단위는 추측하지 않습니다. 확산 결과는 <b>외부 검증 환경에서 계산된 파일</b>만 받으며,
        이 시스템은 계산하지 않습니다. 모든 결과는 올린 사람이 아닌 관리자가 승인해야 공개됩니다.
      </p>
      {!user && (
        <form className={styles.card} onSubmit={login}>
          <h2>로그인</h2>
          <label className={styles.f}><span>이메일</span><input value={cred.email} onChange={(e) => setCred({ ...cred, email: e.target.value })} autoComplete="username" /></label>
          <label className={styles.f}><span>비밀번호</span><input type="password" value={cred.pw} onChange={(e) => setCred({ ...cred, pw: e.target.value })} autoComplete="current-password" /></label>
          <button className={styles.pri} type="submit">로그인</button>
          {msg.login && <p className={styles.err}>{msg.login}</p>}
        </form>
      )}
      {user && (
        <>
          <p className={styles.who}>{user.email} · {user.role} <button type="button" onClick={() => { setToken(null); setUser(null); }}>로그아웃</button></p>

          <form className={styles.card} onSubmit={importCsv}>
            <h2>관측 CSV 가져오기 (공간선량률)</h2>
            <div className={styles.grid}>
              {f(csv, setCsv, 'network', '네트워크 코드', { req: true, ph: '예: IERNET' })}
              {f(csv, setCsv, 'source', '자료 출처', { req: true, ph: '예: KINS IERNet 내려받기 2026-10-29' })}
              {f(csv, setCsv, 'license', '이용 조건', { req: true })}
              <label className={styles.f}><span>물리량</span><select value={csv.quantity} onChange={(e) => setCsv({ ...csv, quantity: e.target.value })}>
                <option value="ambient_dose_equivalent_rate">주변선량당량률 (Sv/h)</option><option value="air_kerma_rate">공기커마율 (Gy/h)</option>
                <option value="exposure_rate">조사선량률 (R/h)</option><option value="gamma_dose_rate">감마선량률 (기관 정의)</option></select></label>
              {f(csv, setCsv, 'unit', '단위 (열이 없을 때)', { ph: 'nSv/h · μSv/h · nGy/h' })}
              {f(csv, setCsv, 'time_format', '시각 형식 (strptime)', { ph: '%Y-%m-%d %H:%M (비우면 ISO 8601)' })}
              {f(csv, setCsv, 'tz', '시간대', { ph: 'Asia/Seoul' })}
              {f(csv, setCsv, 'period_s', '평균 시간 (초)')}
            </div>
            <h3>열 이름 지정 (파일의 머리글 그대로)</h3>
            <div className={styles.grid}>
              {f(csv, setCsv, 'm_station_id', '관측소 코드', { req: true })}{f(csv, setCsv, 'm_name', '관측소 이름')}{f(csv, setCsv, 'm_lat', '위도', { req: true })}
              {f(csv, setCsv, 'm_lon', '경도', { req: true })}{f(csv, setCsv, 'm_time', '관측 시각', { req: true })}{f(csv, setCsv, 'm_value', '값', { req: true })}{f(csv, setCsv, 'm_unit', '단위 열 (선택)')}
              <label className={styles.f}><span>CSV 파일<i>*</i></span><input type="file" accept=".csv,text/csv" onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)} /></label>
            </div>
            <button className={styles.pri} type="submit">검사 후 가져오기</button>
            {msg.csv && <p className={styles.ok}>{msg.csv}</p>}
          </form>

          <form className={styles.card} onSubmit={upload}>
            <h2>확산 모델 결과 등록</h2>
            <div className={styles.grid}>
              {f(run, setRun, 'title', '제목', { req: true })}
              <label className={styles.f}><span>파일 형식<i>*</i></span><select value={run.format} onChange={(e) => setRun({ ...run, format: e.target.value })}>{FMT.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              <label className={styles.f}><span>물리량<i>*</i></span><select value={run.quantity} onChange={(e) => setRun({ ...run, quantity: e.target.value })}>{QTY.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              {f(run, setRun, 'unit', '단위 (파일에 없으면 필수)', { ph: 'Bq/m3 · Bq/m2 · nSv/h' })}
              {(run.format === 'netcdf' || run.format === 'grib') && f(run, setRun, 'variable', '자료 변수 이름', { req: true })}
              {(run.format === 'netcdf' || run.format === 'grib') && f(run, setRun, 'spread_variable', '불확실성 변수 (선택)', { ph: '예: 앙상블 표준편차' })}
              {f(run, setRun, 'species', '핵종 (선택)', { ph: 'Cs-137' })}
              {run.format === 'hysplit_cdump' && f(run, setRun, 'levels', '가져올 고도 (m, 쉼표)', { ph: '100 (0은 침적)' })}
              <label className={styles.f}><span>파일<i>*</i></span><input type="file" onChange={(e) => setRunFile(e.target.files?.[0] ?? null)} /></label>
            </div>
            <h3>출처 · 가정 · 불확실성 (필수)</h3>
            <div className={styles.grid}>
              {f(run, setRun, 'model_name', '모델', { req: true, ph: 'HYSPLIT' })}{f(run, setRun, 'model_version', '버전', { req: true })}{f(run, setRun, 'organization', '산출 기관', { req: true })}
              {f(run, setRun, 'source_url', '출처 URL', { req: true, ph: 'https://' })}{f(run, setRun, 'license', '이용 조건', { req: true })}{f(run, setRun, 'run_at', '실행 시각 (ISO)')}
              {f(run, setRun, 'assumptions', '가정 (줄마다)', { req: true, area: true })}{f(run, setRun, 'limitations', '적용 한계 (줄마다)', { req: true, area: true })}
              {f(run, setRun, 'uncertainty', '불확실성 설명', { req: true, area: true })}{f(run, setRun, 'uncertainty_range', '불확실성 범위')}{f(run, setRun, 'validation', '검증 근거')}
              {f(run, setRun, 'met_model', '기상 입력 모델', { ph: 'ECMWF IFS 0.25° / GFS / KMA' })}{f(run, setRun, 'met_run', '기상 실행 시각')}{f(run, setRun, 'met_resolution', '기상 해상도')}
              {f(run, setRun, 'release_note', '방출 정보 (제공된 그대로)')}
            </div>
            <button className={styles.pri} type="submit">검사 후 등록 (검토 대기)</button>
            {msg.run && <p className={styles.ok}>{msg.run}</p>}
          </form>

          <section className={styles.card}>
            <h2>확산 결과 검토</h2>
            {msg.review && <p className={styles.err}>{msg.review}</p>}
            <table className={styles.tbl}>
              <thead><tr><th>#</th><th>제목</th><th>모델 · 물리량</th><th>유효시간</th><th>상태</th><th>검토</th></tr></thead>
              <tbody>{runs.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td><td><b>{r.is_sample ? '[샘플] ' : ''}{r.title}</b><br /><small>{r.input_format} · QC {String(r.qc_report.ok)}</small></td>
                  <td>{r.model_name} {r.model_version}<br /><small>{r.quantity_ko} · {r.unit}</small></td>
                  <td><small>{r.valid_from?.slice(0, 16)} ~ {r.valid_to?.slice(0, 16)}</small></td>
                  <td className={styles[r.review_status as 'pending']}>{r.review_status}</td>
                  <td>{isAdmin && r.review_status === 'pending' ? (
                    <div className={styles.rv}><input placeholder="검토 메모" value={notes[r.id] ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                      <button type="button" onClick={() => review(r.id, 'approve')}>승인</button><button type="button" onClick={() => review(r.id, 'reject')}>반려</button></div>) : '—'}</td>
                </tr>))}</tbody>
            </table>
          </section>

          {isAdmin && (
            <form className={styles.card} onSubmit={official}>
              <h2>공식 경보 수기 등록</h2>
              <p className={styles.muted}>다른 경로(보도자료, 기관 공지)로 받은 공식 발표만 등록합니다. 발령 기관과 원문 링크는 필수입니다. CAP 피드는 RAD_CAP_URL로 자동 수신합니다.</p>
              <div className={styles.grid}>
                {f(off, setOff, 'title', '제목', { req: true })}{f(off, setOff, 'issuer', '발령 기관', { req: true })}{f(off, setOff, 'source_url', '원문 링크', { req: true, ph: 'https://' })}
                <label className={styles.f}><span>심각도</span><select value={off.severity} onChange={(e) => setOff({ ...off, severity: e.target.value })}>
                  {['info', 'minor', 'moderate', 'severe', 'extreme'].map((s) => <option key={s}>{s}</option>)}</select></label>
                {f(off, setOff, 'body', '내용', { area: true })}{f(off, setOff, 'instruction', '행동 지시 (원문)', { area: true })}
              </div>
              <button className={styles.pri} type="submit">공식 경보로 등록</button>
              {msg.off && <p className={styles.ok}>{msg.off}</p>}
            </form>
          )}

          {isAdmin && (
            <section className={styles.card}>
              <h2>샘플 모드</h2>
              <p className={styles.muted}>시연·시험용 합성 관측소 14곳, 24시간 관측값, 샘플 확산 결과와 궤적을 넣습니다. 모든 화면에 &quot;샘플 — 실측값 아님&quot;으로 표시되고, 상황실 요약과 실제 관측 비교에서는 빠집니다.
                서버 설정 RADIATION_SAMPLE_MODE=true일 때만 넣을 수 있습니다 (현재 {status?.sample_mode_enabled ? '켜짐' : '꺼짐'}).</p>
              <button className={styles.pri} type="button" onClick={() => sample('load')} disabled={!status?.sample_mode_enabled}>샘플 넣기</button>{' '}
              <button className={styles.pri} type="button" onClick={() => sample('clear')}>샘플 모두 지우기</button>
              {msg.sample && <p className={styles.ok}>{msg.sample}</p>}
            </section>
          )}

          <section className={styles.card}>
            <h2>수집 소스 상태</h2>
            <table className={styles.tbl}><thead><tr><th>소스</th><th>상태</th><th>마지막 성공</th></tr></thead>
              <tbody>{status?.sources.map((s) => <tr key={s.key}><td><b>{s.name}</b><br /><small>{s.provider}</small></td><td>{s.enabled ? s.last_status ?? '대기' : '꺼짐'}{s.last_error ? <><br /><small>{s.last_error}</small></> : null}</td><td><small>{s.last_success_at ?? '—'}</small></td></tr>)}</tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
