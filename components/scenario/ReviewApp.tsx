'use client';
// /scenario/review — operators register external model outputs (GeoJSON, KML/KMZ, 3D Tiles) with full
// provenance; admins approve or reject. Nothing is public until approved by someone other than the uploader.
import AdminNav from '@/components/ops/AdminNav';
import { useCallback, useEffect, useState } from 'react';
import styles from './review.module.css';
import { api, getToken, setToken } from '@/lib/monitor/client';
import { scenarioApi } from '@/lib/scenario/client';
import type { LayerKind, ModelOutput, Scenario } from '@/lib/scenario/types';
import { KIND_NAME } from './ModelLayers';

const KINDS = Object.keys(KIND_NAME) as LayerKind[];
const STATUS = { pending: '검토 대기', approved: '승인', rejected: '반려' } as const;
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export default function ReviewApp() {
  const [user, setUser] = useState<{ email?: string; role: string } | null>(null);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState<string[]>([]);
  const [items, setItems] = useState<ModelOutput[]>([]);
  const [scen, setScen] = useState<Scenario[]>([]);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    title: '', layer_kind: 'fallout' as LayerKind, scenario_id: '', format: 'file' as 'file' | '3dtiles', tileset_url: '',
    model_name: '', model_version: '', organization: '', source_url: '', license: '', run_at: '', validation: '', input_summary: '', contact: '',
    assumptions: '', limitations: '', uncertainty: '', uncertainty_range: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      setItems((await scenarioApi.outputs('all')).items);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (getToken()) api.me().then((u) => setUser(u.role === 'anonymous' ? null : u)).catch(() => setUser(null));
    scenarioApi.list(true).then((r) => setScen(r.items)).catch(() => {});
  }, []);
  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.login(email, pw);
      setToken(r.token);
      setUser(r.user);
      setMsg('');
    } catch (x) {
      setMsg((x as Error).message);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr([]);
    setMsg('');
    setBusy(true);
    const provenance = {
      model_name: f.model_name, model_version: f.model_version, organization: f.organization, source_url: f.source_url, license: f.license,
      assumptions: lines(f.assumptions), limitations: lines(f.limitations),
      uncertainty: f.uncertainty ? { description: f.uncertainty, ...(f.uncertainty_range ? { range: f.uncertainty_range } : {}) } : '',
      run_at: f.run_at, validation: f.validation, input_summary: f.input_summary, contact: f.contact,
    };
    const base = { title: f.title, layer_kind: f.layer_kind, scenario_id: f.scenario_id ? Number(f.scenario_id) : null, provenance };
    try {
      let r: { id: number; warnings: string[] };
      if (f.format === '3dtiles') {
        if (!file) throw new Error('tileset.json 파일을 선택하세요 (구조 검사용).');
        r = await scenarioApi.upload({ ...base, format: '3dtiles', tileset_url: f.tileset_url, tileset: JSON.parse(await file.text()) });
      } else {
        if (!file) throw new Error('GeoJSON 또는 KML/KMZ 파일을 선택하세요.');
        const n = file.name.toLowerCase();
        if (n.endsWith('.kml') || n.endsWith('.kmz')) r = await scenarioApi.uploadKml(file, base);
        else r = await scenarioApi.upload({ ...base, format: 'geojson', geojson: JSON.parse(await file.text()) });
      }
      setMsg(`등록됨 #${r.id} — 검토 대기${r.warnings.length ? ` · 경고: ${r.warnings.join(' / ')}` : ''}`);
      load();
    } catch (x) {
      const m = (x as Error).message;
      try {
        const j = JSON.parse(m);
        setErr(Array.isArray(j.errors) ? j.errors : [m]);
      } catch {
        setErr([m]);
      }
    } finally {
      setBusy(false);
    }
  };

  const review = async (id: number, d: 'approve' | 'reject') => {
    try {
      await scenarioApi.review(id, d, notes[id] ?? '');
      load();
    } catch (x) {
      setMsg((x as Error).message);
    }
  };

  const inp = (k: keyof typeof f, label: string, opt: { req?: boolean; ph?: string; area?: boolean } = {}) => (
    <label className={styles.f}>
      <span>{label}{opt.req && <i>*</i>}</span>
      {opt.area
        ? <textarea value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={opt.ph} rows={3} required={opt.req} />
        : <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={opt.ph} required={opt.req} />}
    </label>
  );

  return (
    <div className={styles.root}>
      <header className={styles.head}>
        <h1>모델 결과 등록·검토</h1>
        <a href="/monitor?m=scenario">← 교육 시나리오</a>
      </header>
      <AdminNav current="/scenario/review" />
      <p className={styles.lead}>
        공공기관·학술기관 등이 이미 검증한 피해평가 모델의 <b>출력 파일</b>을 등록합니다. 이 시스템은 피해를 계산하지 않습니다.
        모델 이름·버전·기관·출처·가정·불확실성·적용 한계·라이선스는 모두 필수입니다. 등록 직후에는 비공개(검토 대기) 상태이고,
        <b> 올린 사람이 아닌 관리자</b>가 승인해야 공개 지도에 표시됩니다.
      </p>

      {!user && (
        <form className={styles.card} onSubmit={login}>
          <h2>로그인 (운영자·관리자)</h2>
          <label className={styles.f}><span>이메일</span><input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
          <label className={styles.f}><span>비밀번호</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
          <button className={styles.pri} type="submit">로그인</button>
          {msg && <p className={styles.err}>{msg}</p>}
        </form>
      )}

      {user && (
        <>
          <p className={styles.who}>{user.email} · {user.role} <button type="button" onClick={() => { setToken(null); setUser(null); }}>로그아웃</button></p>
          <form className={styles.card} onSubmit={submit}>
            <h2>새 모델 결과 등록</h2>
            <div className={styles.grid}>
              {inp('title', '레이어 제목', { req: true })}
              <label className={styles.f}><span>위험 유형<i>*</i></span>
                <select value={f.layer_kind} onChange={(e) => setF({ ...f, layer_kind: e.target.value as LayerKind })}>{KINDS.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}</select>
              </label>
              <label className={styles.f}><span>연결할 시나리오</span>
                <select value={f.scenario_id} onChange={(e) => setF({ ...f, scenario_id: e.target.value })}>
                  <option value="">(모든 시나리오 공통)</option>
                  {scen.map((s) => <option key={s.id} value={s.id}>{s.title_ko}</option>)}
                </select>
              </label>
              <label className={styles.f}><span>형식<i>*</i></span>
                <select value={f.format} onChange={(e) => setF({ ...f, format: e.target.value as 'file' | '3dtiles' })}>
                  <option value="file">파일 — GeoJSON (RFC 7946) · KML/KMZ</option>
                  <option value="3dtiles">OGC 3D Tiles 1.0/1.1 (tileset URL)</option>
                </select>
              </label>
              {f.format === '3dtiles' && inp('tileset_url', 'tileset.json URL (https, CORS 허용)', { req: true, ph: 'https://…/tileset.json' })}
              <label className={styles.f}><span>{f.format === '3dtiles' ? 'tileset.json 사본 (구조 검사)' : '파일'}<i>*</i></span>
                <input type="file" accept={f.format === '3dtiles' ? '.json' : '.geojson,.json,.kml,.kmz'} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            </div>
            <h3>출처 정보 (전부 필수 — 빈 칸은 거부됩니다)</h3>
            <div className={styles.grid}>
              {inp('model_name', '모델 이름', { req: true, ph: '예: HotSpot' })}
              {inp('model_version', '모델 버전', { req: true, ph: '예: 3.0' })}
              {inp('organization', '산출 기관', { req: true })}
              {inp('source_url', '모델·보고서 URL', { req: true, ph: 'https://' })}
              {inp('license', '이용 조건·라이선스', { req: true })}
              {inp('run_at', '모델 실행 일시')}
              {inp('assumptions', '가정 (한 줄에 하나)', { req: true, area: true, ph: '기상 조건, 지형 가정 등' })}
              {inp('limitations', '적용 한계 (한 줄에 하나)', { req: true, area: true, ph: '적용 거리·시간 범위, 모델 단순화 등' })}
              {inp('uncertainty', '불확실성 설명', { req: true, area: true })}
              {inp('uncertainty_range', '불확실성 범위 (선택)', { ph: '예: ±30 % 또는 신뢰구간' })}
              {inp('validation', '검증 근거 (선택)', { ph: '검증 보고서, 승인 문서 등' })}
              {inp('input_summary', '입력 요약 (선택)')}
              {inp('contact', '담당 연락처 (선택)')}
            </div>
            <button className={styles.pri} type="submit" disabled={busy}>{busy ? '검사 중…' : '검사 후 등록 (검토 대기)'}</button>
            {msg && <p className={styles.ok}>{msg}</p>}
            {err.length > 0 && <ul className={styles.err}>{err.map((x) => <li key={x}>{x}</li>)}</ul>}
          </form>

          <section className={styles.card}>
            <h2>등록된 결과</h2>
            {items.length === 0 && <p className={styles.muted}>아직 없습니다.</p>}
            <table className={styles.tbl}>
              <thead><tr><th>#</th><th>제목 / 유형</th><th>모델</th><th>피처</th><th>상태</th><th>검토</th></tr></thead>
              <tbody>
                {items.map((o) => (
                  <tr key={o.id}>
                    <td>{o.id}</td>
                    <td><b>{o.title}</b><br /><small>{KIND_NAME[o.layer_kind]} · {o.format}</small></td>
                    <td>{o.provenance.model_name} v{o.provenance.model_version}<br /><small>{o.provenance.organization}</small></td>
                    <td>{o.format === 'geojson' ? o.feature_count : '3D'}</td>
                    <td className={styles[o.review_status]}>{STATUS[o.review_status]}{o.review_note ? <><br /><small>{o.review_note}</small></> : null}</td>
                    <td>
                      {user.role === 'admin' && o.review_status === 'pending' ? (
                        <div className={styles.rv}>
                          <input placeholder="검토 메모" value={notes[o.id] ?? ''} onChange={(e) => setNotes({ ...notes, [o.id]: e.target.value })} />
                          <button type="button" onClick={() => review(o.id, 'approve')}>승인</button>
                          <button type="button" onClick={() => review(o.id, 'reject')}>반려</button>
                        </div>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
