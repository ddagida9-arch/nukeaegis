'use client';
// /shelters/admin — public-data sync, facility registration, corrections, photos, protection documents, entrances,
// verified models, capacity / operating status, review & approval (by someone other than the submitter), data quality,
// change history (audit log).
import AdminNav from '@/components/ops/AdminNav';
import { useCallback, useEffect, useState } from 'react';
import styles from '../scenario/review.module.css';
import { api, getToken, setToken } from '@/lib/monitor/client';
import { shelterAdmin, type SyncOut } from '@/lib/shelters/client';
import { fmtTime, ORIGIN_KO } from '@/lib/shelters/logic';
import type { AdminDoc, ShelterDetail, ShelterItem } from '@/lib/shelters/types';

type Tab = 'sync' | 'queue' | 'facility' | 'register' | 'quality';
const KIND_KO: Record<string, string> = { facility: '신규 시설', change: '정보 수정', document: '방호성능·지정 문서', photo: '사진', entrance: '출입구', model: 'BIM·3D 모델' };
const DOC_KO: [string, string][] = [['protection_full', '방호성능 검증 자료 (전체) → A'], ['protection_partial', '방호성능 자료 (일부) → B'], ['designation', '민방위 대피시설 지정 근거 → C'],
  ['survey', '현장조사 보고서'], ['other', '기타']];
const EDIT: [string, string, 'bool' | 'num' | 'text'][] = [['underground_floors', '지하 층수', 'num'], ['total_area_m2', '시설 전체 면적 ㎡', 'num'], ['shelter_area_m2', '대피 가능 면적 ㎡', 'num'],
  ['capacity_verified', '현장 검증 수용인원', 'num'], ['access_open', '접근 가능 여부', 'bool'], ['accessible', '장애인 접근성', 'bool'], ['emergency_power', '비상전원', 'bool'],
  ['ventilation', '환기설비', 'bool'], ['water_supply', '급수설비', 'bool'], ['toilet', '화장실', 'bool'], ['is_underground', '지상(false)/지하(true)', 'bool'],
  ['manager_org', '운영기관', 'text'], ['manager_tel', '연락처', 'text'], ['name', '시설명 정정', 'text'], ['address_road', '도로명주소 정정', 'text']];
const msgOf = (x: unknown) => (x as Error).message;

export default function ShelterAdminApp() {
  const [user, setUser] = useState<{ email?: string; role: string } | null>(null);
  const [cred, setCred] = useState({ email: '', pw: '' });
  const [tab, setTab] = useState<Tab>('sync');
  const [msg, setMsg] = useState<Record<string, string>>({});
  const say = (k: string, v: string) => setMsg((m) => ({ ...m, [k]: v }));

  useEffect(() => {
    if (getToken()) api.me().then((u) => setUser(u.role === 'anonymous' ? null : u)).catch(() => {});
  }, []);
  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.login(cred.email, cred.pw);
      setToken(r.token);
      setUser(r.user);
    } catch (x) {
      say('login', msgOf(x));
    }
  };

  if (!user) {
    return (
      <div className={styles.root}>
        <div className={styles.head}><h1>NUKE AEGIS · 대피시설 통합관리</h1><a href="/monitor?m=shelters">시민용 화면</a></div>
        <AdminNav current="/shelters/admin" />
        <form className={styles.card} onSubmit={login}>
          <h2>운영자 로그인</h2>
          <div className={styles.grid}>
            <label className={styles.f}><span>이메일</span><input value={cred.email} onChange={(e) => setCred({ ...cred, email: e.target.value })} autoComplete="username" /></label>
            <label className={styles.f}><span>비밀번호</span><input type="password" value={cred.pw} onChange={(e) => setCred({ ...cred, pw: e.target.value })} autoComplete="current-password" /></label>
          </div>
          <button className={styles.pri} type="submit">로그인</button>
          {msg.login && <p className={styles.err}>{msg.login}</p>}
        </form>
      </div>
    );
  }
  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <h1>NUKE AEGIS · 대피시설 통합관리</h1>
        <span className={styles.who}>{user.email} ({user.role}) <button type="button" onClick={() => { setToken(null); setUser(null); }}>로그아웃</button> · <a href="/monitor?m=shelters">시민용 화면</a></span>
      </div>
      <AdminNav current="/shelters/admin" />
      <p className={styles.lead}>
        공공데이터(동기화)와 관리자 입력은 분리 저장됩니다. 관리자 입력은 <b>다른 관리자가 승인한 뒤에만</b> 시민 화면에 반영되고 &lsquo;관리자 확인&rsquo;으로 표시됩니다.
        내부 관리등급 A·B는 승인된 방호성능 문서로만 정해지며 <b>국가 공식 인증이 아닙니다</b>. 내부 방호 도면·보안정보는 등록하지 마세요.
      </p>
      <nav className={styles.rv} role="tablist" style={{ margin: '0.8em 0' }}>
        {([['sync', '공공데이터 동기화'], ['queue', '검증·승인'], ['facility', '시설 관리'], ['register', '시설 등록'], ['quality', '데이터 품질']] as [Tab, string][]).map(([k, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} style={tab === k ? { borderColor: '#2563eb', color: '#2563eb' } : undefined} onClick={() => setTab(k)}>{n}</button>
        ))}
      </nav>
      {tab === 'sync' && <SyncTab />}
      {tab === 'queue' && <QueueTab me={user.email} />}
      {tab === 'facility' && <FacilityTab />}
      {tab === 'register' && <RegisterTab />}
      {tab === 'quality' && <QualityTab />}
    </div>
  );
}

/* ------------------------------------------------------------------ sync */
function SyncTab() {
  const [sources, setSources] = useState<Awaited<ReturnType<typeof shelterAdmin.sources>>>([]);
  const [runs, setRuns] = useState<Awaited<ReturnType<typeof shelterAdmin.runs>>>([]);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [out, setOut] = useState<Record<string, string>>({});
  const load = useCallback(() => {
    shelterAdmin.sources().then(setSources).catch(() => {});
    shelterAdmin.runs().then(setRuns).catch(() => {});
  }, []);
  useEffect(load, [load]);
  const fmtOut = (r: SyncOut) => r.status === 'ok' || r.status === 'partial'
    ? `${r.status} · 유효 ${r.valid} · 신규 ${r.inserted} · 변경 ${r.updated} · 동일 ${r.unchanged} · 제외(원자료에서 사라짐) ${r.removed} · 좌표변환 ${r.reprojected} · 좌표없음 ${r.no_coordinates} · 거부 ${r.rejected}${r.notes?.length ? ' · ' + r.notes.join(' / ') : ''}`
    : `${r.status}: ${r.error ?? r.reason ?? ''}`;
  const run = async (key: string, withFile: boolean) => {
    setOut((o) => ({ ...o, [key]: '실행 중…' }));
    try {
      const r = await shelterAdmin.sync(key, withFile ? files[key] : null);
      setOut((o) => ({ ...o, [key]: fmtOut(r) }));
      load();
    } catch (x) {
      setOut((o) => ({ ...o, [key]: msgOf(x) }));
    }
  };
  return (
    <>
      <div className={styles.card}>
        <h2>자료원</h2>
        <p className={styles.muted}>공식 API 명세를 확인하지 못한 자료원은 &lsquo;미구현&rsquo;으로 등록만 되어 있고 자동 수집하지 않습니다. 파일 자료원은 설정된 URL에서 받거나, 받은 공식 파일(CSV·ZIP)을 올려 동기화합니다.</p>
        <table className={styles.tbl}>
          <thead><tr><th>자료원</th><th>상태</th><th>게시 시설</th><th>동기화</th></tr></thead>
          <tbody>
            {sources.filter((s) => s.key !== 'shelter_admin').map((s) => {
              const kind = String(s.config.kind ?? '');
              return (
                <tr key={s.key}>
                  <td><b>{s.name}</b><br /><small>{s.provider} · {s.license}{s.config.crs ? ` · 좌표계 ${String(s.config.crs)}` : ''}</small>
                    {kind === 'pending' && <><br /><small className={styles.pending}>{String(s.config.pending_reason ?? '')}</small></>}</td>
                  <td><small>{s.enabled ? '자동 수집' : '수동'} · {s.last_status ?? '실행 전'}<br />{fmtTime(s.last_run_at)}</small>{s.last_error && <><br /><small className={styles.err}>{s.last_error}</small></>}</td>
                  <td>{s.published.toLocaleString('ko-KR')}</td>
                  <td>
                    {kind === 'pending' ? <small>미구현</small> : (
                      <div className={styles.rv}>
                        {s.config.url ? <button type="button" onClick={() => run(s.key, false)}>URL에서 받기</button> : null}
                        <input type="file" accept=".csv,.zip" aria-label={`${s.name} 파일`} onChange={(e) => setFiles((f) => ({ ...f, [s.key]: e.target.files?.[0] ?? null }))} />
                        <button type="button" disabled={!files[s.key]} onClick={() => run(s.key, true)}>파일로 동기화</button>
                      </div>
                    )}
                    {out[s.key] && <p className={styles.muted} style={{ fontSize: '0.8em' }}>{out[s.key]}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={styles.card}>
        <h2>최근 동기화 이력</h2>
        <table className={styles.tbl}>
          <thead><tr><th>#</th><th>자료원</th><th>시각</th><th>결과</th><th>통계</th></tr></thead>
          <tbody>{runs.map((r) => (
            <tr key={r.id}><td>{r.id}</td><td>{r.source_key}<br /><small>{r.triggered_by}</small></td><td><small>{fmtTime(r.started_at)}</small></td>
              <td className={r.status === 'ok' ? styles.approved : r.status === 'error' ? styles.rejected : styles.pending}>{r.status}{r.error && <><br /><small>{r.error}</small></>}</td>
              <td><small>{['valid', 'inserted', 'updated', 'unchanged', 'removed', 'reprojected', 'no_coordinates', 'rejected'].filter((k) => r.stats[k] !== undefined).map((k) => `${k} ${r.stats[k]}`).join(' · ')}</small></td></tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ review queue */
function QueueTab({ me }: { me?: string }) {
  const [q, setQ] = useState<Awaited<ReturnType<typeof shelterAdmin.queue>> | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const load = useCallback(() => shelterAdmin.queue().then(setQ).catch((x) => setMsg(msgOf(x))), []);
  useEffect(() => {
    load();
  }, [load]);
  const act = async (kind: string, id: number, d: 'approve' | 'reject') => {
    try {
      const r = await shelterAdmin.review(kind, id, d, note[`${kind}${id}`]);
      setMsg(`${KIND_KO[kind]} #${id} ${d === 'approve' ? '승인' : '반려'} · 시설 내부 관리등급: ${r.grade.code} ${r.grade.label}`);
      load();
    } catch (x) {
      setMsg(msgOf(x));
    }
  };
  return (
    <div className={styles.card}>
      <h2>검증·승인 대기 {q ? `(${q.total})` : ''}</h2>
      <p className={styles.muted}>제출자 본인은 승인할 수 없습니다. 방호성능 문서를 승인하면 내부 관리등급이 다시 계산됩니다.</p>
      {msg && <p className={styles.ok}>{msg}</p>}
      {q && Object.entries(q.items).map(([kind, items]) => items.length > 0 && (
        <div key={kind}>
          <h3>{KIND_KO[kind]} ({items.length})</h3>
          <table className={styles.tbl}>
            <thead><tr><th>시설</th><th>내용</th><th>제출</th><th>검토</th></tr></thead>
            <tbody>{items.map((it) => (
              <tr key={it.id}>
                <td>#{it.shelter_id} {it.shelter_name}</td>
                <td><small>{it.summary}</small>{kind === 'document' && <><br /><a href={`/api/monitor/admin/shelters/documents/${it.id}/file`} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); openAuthed(`/admin/shelters/documents/${it.id}/file`); }}>문서 열기</a></>}
                  {kind === 'photo' && <><br /><a href="#" onClick={(e) => { e.preventDefault(); openAuthed(`/admin/shelters/photos/${it.id}/file`); }}>사진 보기</a></>}</td>
                <td><small>{it.submitted_by_email ?? '—'}<br />{fmtTime(it.submitted_at)}</small></td>
                <td>
                  {it.submitted_by_email === me ? <small className={styles.pending}>본인 제출 — 다른 관리자 검토 필요</small> : (
                    <div className={styles.rv}>
                      <input placeholder="검토 의견" value={note[`${kind}${it.id}`] ?? ''} onChange={(e) => setNote({ ...note, [`${kind}${it.id}`]: e.target.value })} />
                      <button type="button" onClick={() => act(kind, it.id, 'approve')}>승인</button>
                      <button type="button" onClick={() => act(kind, it.id, 'reject')}>반려</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
      {q && q.total === 0 && <p className={styles.muted}>대기 중인 항목이 없습니다.</p>}
    </div>
  );
}

async function openAuthed(path: string) {
  const r = await fetch('/api/monitor' + path, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) return alertless(`HTTP ${r.status}`);
  const url = URL.createObjectURL(await r.blob());
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
function alertless(m: string) {
  console.warn('[shelters-admin]', m);
}

/* ------------------------------------------------------------------ facility management */
function FacilityTab() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [res, setRes] = useState<{ total: number; items: ShelterItem[] } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const search = (e?: React.FormEvent) => {
    e?.preventDefault();
    shelterAdmin.list({ q: q || undefined, status: status || undefined }).then(setRes).catch((x) => setMsg(msgOf(x)));
  };
  useEffect(() => {
    search();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <form className={styles.card} onSubmit={search}>
        <h2>시설 검색</h2>
        <div className={styles.grid}>
          <label className={styles.f}><span>시설명·주소·관리번호</span><input value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <label className={styles.f}><span>게시 상태</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">전체</option><option value="published">게시</option><option value="pending">승인 대기</option><option value="removed">원자료에서 사라짐</option><option value="rejected">반려</option></select>
          </label>
        </div>
        <button className={styles.pri} type="submit">검색</button>
        {msg && <p className={styles.err}>{msg}</p>}
        {res && (
          <table className={styles.tbl} style={{ marginTop: '0.8em' }}>
            <thead><tr><th>#</th><th>시설</th><th>출처</th><th>등급</th><th>품질</th></tr></thead>
            <tbody>{res.items.map((s) => (
              <tr key={s.id} onClick={() => setSel(s.id)} style={{ cursor: 'pointer', background: s.id === sel ? 'rgba(0,212,255,0.08)' : undefined }}>
                <td>{s.id}</td><td><b>{s.name}</b><br /><small>{s.address_road ?? '—'} · {s.publish_status}</small></td>
                <td><small>{s.origin === 'public' ? '공공데이터' : '관리자 등록'}<br />{s.source_key}</small></td><td>{s.grade.code}</td><td>{s.issues ? <span className={styles.pending}>{s.issues}건</span> : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </form>
      {sel && <FacilityEditor id={sel} key={sel} />}
    </>
  );
}

function FacilityEditor({ id }: { id: number }) {
  const [d, setD] = useState<(ShelterDetail & { documents: AdminDoc[] }) | null>(null);
  const [hist, setHist] = useState<Awaited<ReturnType<typeof shelterAdmin.history>> | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const say = (k: string, v: string) => setMsg((m) => ({ ...m, [k]: v }));
  const [chg, setChg] = useState<Record<string, string>>({});
  const [ev, setEv] = useState({ evidence: '', observed_on: '' });
  const [ops, setOps] = useState({ operating: '', available_now: '', occupancy: '' });
  const [doc, setDoc] = useState({ kind: 'protection_partial', title: '', issuer: '', doc_no: '', issued_on: '', sensitivity: 'restricted' });
  const [docFile, setDocFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState<{ file: File | null; caption: string; pub: boolean }>({ file: null, caption: '', pub: true });
  const [ent, setEnt] = useState({ label: '', lat: '', lon: '', step_free: '' });
  const [mdl, setMdl] = useState({ format: 'glb', url: '', detail_level: 'exterior', producer: '', version: '', verified_by: '', verified_on: '', license: '', internal: false });
  const load = useCallback(() => {
    shelterAdmin.detail(id).then(setD).catch((x) => say('load', msgOf(x)));
    shelterAdmin.history(id).then(setHist).catch(() => {});
  }, [id]);
  useEffect(load, [load]);
  if (!d) return <div className={styles.card}>{msg.load ?? '불러오는 중…'}</div>;

  const propose = async (e: React.FormEvent) => {
    e.preventDefault();
    const changes: Record<string, unknown> = {};
    for (const [k, , t] of EDIT) {
      const v = chg[k];
      if (v === undefined || v === '') continue;
      changes[k] = v === '미확인' ? null : t === 'num' ? Number(v) : t === 'bool' ? v === 'true' : v;
    }
    if (!Object.keys(changes).length) return say('chg', '바꿀 항목을 입력하세요.');
    try {
      const r = await shelterAdmin.propose(id, changes, ev.evidence, ev.observed_on || undefined);
      say('chg', `제안 ${r.change_ids.length}건 등록 — 다른 관리자의 승인을 기다립니다.`);
      setChg({});
      load();
    } catch (x) {
      say('chg', msgOf(x));
    }
  };
  const saveOps = async (e: React.FormEvent) => {
    e.preventDefault();
    const b: Record<string, unknown> = {};
    if (ops.operating) b.operating = ops.operating;
    if (ops.available_now !== '') b.available_now = Number(ops.available_now);
    if (ops.occupancy !== '') b.occupancy = Number(ops.occupancy);
    try {
      const r = await shelterAdmin.operations(id, b);
      say('ops', `저장 · 운영 ${r.operating.label} · 잔여 ${r.remaining.value ?? '계산하지 않음'} (${r.remaining.basis ?? r.remaining.reason})`);
      load();
    } catch (x) {
      say('ops', msgOf(x));
    }
  };
  const clearOcc = async () => {
    try {
      await shelterAdmin.operations(id, { clear: ['occupancy'] });
      say('ops', '실시간 입실 인원을 지웠습니다 (미제공).');
      load();
    } catch (x) {
      say('ops', msgOf(x));
    }
  };
  const upDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) return say('doc', 'PDF·PNG·JPEG 파일을 선택하세요.');
    try {
      const r = await shelterAdmin.document(id, docFile, { ...doc, doc_no: doc.doc_no || undefined, issued_on: doc.issued_on || undefined });
      say('doc', `등록 #${r.id} (SHA-256 ${r.sha256.slice(0, 12)}…) — 승인 후 등급에 반영됩니다.`);
      load();
    } catch (x) {
      say('doc', msgOf(x));
    }
  };
  const upPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photo.file) return say('photo', '사진을 선택하세요.');
    try {
      const r = await shelterAdmin.photo(id, photo.file, photo.caption, photo.pub);
      say('photo', `등록 #${r.id} — 위치·기기 정보(EXIF)를 지우고 저장했습니다. 승인 후 공개됩니다.`);
      load();
    } catch (x) {
      say('photo', msgOf(x));
    }
  };
  const addEnt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await shelterAdmin.entrance(id, { label: ent.label, lat: Number(ent.lat), lon: Number(ent.lon), step_free: ent.step_free === '' ? null : ent.step_free === 'true' });
      say('ent', '출입구 등록 — 승인 대기');
      load();
    } catch (x) {
      say('ent', msgOf(x));
    }
  };
  const addModel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await shelterAdmin.model(id, { format: mdl.format, url: mdl.url, detail_level: mdl.detail_level, internal_protection_detail: mdl.internal,
        provenance: { producer: mdl.producer, version: mdl.version, verified_by: mdl.verified_by, verified_on: mdl.verified_on, license: mdl.license } });
      say('mdl', '모델 등록 — 승인 대기');
      load();
    } catch (x) {
      say('mdl', msgOf(x));
    }
  };

  return (
    <div className={styles.card}>
      <h2>#{d.id} {d.name}</h2>
      <p className={styles.muted}>{d.provenance.origin === 'public' ? '공공데이터' : '관리자 등록'} · {d.provenance.source} · 게시 상태 {d.publish_status} · 내부 관리등급 <b>{d.grade.code} {d.grade.label}</b> ({d.grade.basis})</p>
      {d.quality_issues && d.quality_issues.length > 0 && <p className={styles.pending}>품질 점검: {d.quality_issues.map((q) => q.detail).join(' · ')}</p>}

      <h3>현재 값과 출처</h3>
      <table className={styles.tbl}><tbody>{d.fields.map((f) => <tr key={f.key}><td>{f.label}</td><td>{f.display}{f.public_display !== undefined && <small> (공공데이터: {f.public_display})</small>}</td><td><small>{ORIGIN_KO[f.origin]}</small></td></tr>)}</tbody></table>

      <form onSubmit={propose}>
        <h3>정보 수정 제안 (승인 후 반영 · &lsquo;미확인&rsquo; 입력 시 값 삭제)</h3>
        <p className={styles.muted}>공시 수용인원은 공공데이터 값만 사용합니다. 현장에서 확인한 값은 &lsquo;현장 검증 수용인원&rsquo;으로 제안하세요.</p>
        <div className={styles.grid}>
          {EDIT.map(([k, n, t]) => (
            <label key={k} className={styles.f}><span>{n}</span>
              {t === 'bool' ? (
                <select value={chg[k] ?? ''} onChange={(e) => setChg({ ...chg, [k]: e.target.value })}><option value="">(변경 없음)</option><option value="true">예·있음</option><option value="false">아니오·없음</option><option value="미확인">미확인</option></select>
              ) : <input value={chg[k] ?? ''} inputMode={t === 'num' ? 'decimal' : undefined} onChange={(e) => setChg({ ...chg, [k]: e.target.value })} />}
            </label>
          ))}
          <label className={styles.f}><span>근거 (현장조사·공문 등)<i>*</i></span><input value={ev.evidence} onChange={(e) => setEv({ ...ev, evidence: e.target.value })} required minLength={3} /></label>
          <label className={styles.f}><span>확인 일자</span><input type="date" value={ev.observed_on} onChange={(e) => setEv({ ...ev, observed_on: e.target.value })} /></label>
        </div>
        <button className={styles.pri} type="submit">수정 제안</button>
        {msg.chg && <p className={styles.muted}>{msg.chg}</p>}
      </form>

      <form onSubmit={saveOps}>
        <h3>수용인원·운영 상태 (즉시 반영 · 갱신 시각 기록)</h3>
        <p className={styles.muted}>공시 {d.capacity_info.published.display} · 현장 검증 {d.capacity_info.field_verified.display} · 현재 이용 가능 {d.capacity_info.available_now.display} · 실시간 입실 {d.capacity_info.realtime_occupancy.display}</p>
        <div className={styles.grid}>
          <label className={styles.f}><span>운영 상태</span><select value={ops.operating} onChange={(e) => setOps({ ...ops, operating: e.target.value })}><option value="">(변경 없음)</option><option value="open">개방</option><option value="full">만원</option><option value="closed">운영 중단</option><option value="unknown">미확인</option></select></label>
          <label className={styles.f}><span>현재 이용 가능 인원</span><input inputMode="numeric" value={ops.available_now} onChange={(e) => setOps({ ...ops, available_now: e.target.value })} /></label>
          <label className={styles.f}><span>실시간 입실 인원 (지금 측정한 값만)</span><input inputMode="numeric" value={ops.occupancy} onChange={(e) => setOps({ ...ops, occupancy: e.target.value })} /></label>
        </div>
        <div className={styles.rv}><button className={styles.pri} type="submit">저장</button><button type="button" onClick={clearOcc} style={{ marginTop: '1em' }}>입실 인원 지우기</button></div>
        {msg.ops && <p className={styles.muted}>{msg.ops}</p>}
      </form>

      <form onSubmit={upDoc}>
        <h3>방호성능·지정 문서 등록</h3>
        <div className={styles.grid}>
          <label className={styles.f}><span>종류</span><select value={doc.kind} onChange={(e) => setDoc({ ...doc, kind: e.target.value })}>{DOC_KO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className={styles.f}><span>제목<i>*</i></span><input value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} required /></label>
          <label className={styles.f}><span>발행 기관<i>*</i></span><input value={doc.issuer} onChange={(e) => setDoc({ ...doc, issuer: e.target.value })} required /></label>
          <label className={styles.f}><span>문서 번호</span><input value={doc.doc_no} onChange={(e) => setDoc({ ...doc, doc_no: e.target.value })} /></label>
          <label className={styles.f}><span>발행일</span><input type="date" value={doc.issued_on} onChange={(e) => setDoc({ ...doc, issued_on: e.target.value })} /></label>
          <label className={styles.f}><span>공개 범위</span><select value={doc.sensitivity} onChange={(e) => setDoc({ ...doc, sensitivity: e.target.value })}><option value="restricted">비공개 (건수만 공개)</option><option value="public">제목·기관·일자 공개 (파일은 비공개)</option></select></label>
          <label className={styles.f}><span>파일 (PDF·PNG·JPEG)<i>*</i></span><input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} /></label>
        </div>
        <button className={styles.pri} type="submit">문서 등록</button>
        {msg.doc && <p className={styles.muted}>{msg.doc}</p>}
        {Array.isArray(d.documents) && d.documents.length > 0 && (
          <table className={styles.tbl}><tbody>{d.documents.map((x) => <tr key={x.id}><td>{x.kind}</td><td>{x.title}<br /><small>{x.issuer} · {x.sensitivity} · {x.sha256.slice(0, 12)}…</small></td><td className={styles[x.status as 'pending']}>{x.status}</td></tr>)}</tbody></table>
        )}
      </form>

      <form onSubmit={upPhoto}>
        <h3>사진 업로드 (EXIF 위치정보 제거 후 저장)</h3>
        <div className={styles.grid}>
          <label className={styles.f}><span>사진</span><input type="file" accept="image/*" onChange={(e) => setPhoto({ ...photo, file: e.target.files?.[0] ?? null })} /></label>
          <label className={styles.f}><span>설명</span><input value={photo.caption} onChange={(e) => setPhoto({ ...photo, caption: e.target.value })} /></label>
          <label className={styles.f}><span>공개</span><select value={String(photo.pub)} onChange={(e) => setPhoto({ ...photo, pub: e.target.value === 'true' })}><option value="true">승인 후 공개</option><option value="false">내부 전용</option></select></label>
        </div>
        <button className={styles.pri} type="submit">사진 등록</button>
        {msg.photo && <p className={styles.muted}>{msg.photo}</p>}
      </form>

      <form onSubmit={addEnt}>
        <h3>출입구 위치</h3>
        <div className={styles.grid}>
          <label className={styles.f}><span>이름</span><input value={ent.label} onChange={(e) => setEnt({ ...ent, label: e.target.value })} required /></label>
          <label className={styles.f}><span>위도</span><input value={ent.lat} onChange={(e) => setEnt({ ...ent, lat: e.target.value })} required /></label>
          <label className={styles.f}><span>경도</span><input value={ent.lon} onChange={(e) => setEnt({ ...ent, lon: e.target.value })} required /></label>
          <label className={styles.f}><span>단차 없음</span><select value={ent.step_free} onChange={(e) => setEnt({ ...ent, step_free: e.target.value })}><option value="">미확인</option><option value="true">예</option><option value="false">아니오</option></select></label>
        </div>
        <button className={styles.pri} type="submit">출입구 등록</button>
        {msg.ent && <p className={styles.muted}>{msg.ent}</p>}
      </form>

      <form onSubmit={addModel}>
        <h3>검증된 BIM·3D 모델 (외부·공개 가능 내부만)</h3>
        <div className={styles.grid}>
          <label className={styles.f}><span>형식</span><select value={mdl.format} onChange={(e) => setMdl({ ...mdl, format: e.target.value })}><option value="glb">glTF/GLB</option><option value="3dtiles">3D Tiles (tileset.json)</option></select></label>
          <label className={styles.f}><span>URL (https)</span><input value={mdl.url} onChange={(e) => setMdl({ ...mdl, url: e.target.value })} required /></label>
          <label className={styles.f}><span>상세 수준</span><select value={mdl.detail_level} onChange={(e) => setMdl({ ...mdl, detail_level: e.target.value })}><option value="exterior">외부 형상</option><option value="public_interior">공개 가능한 내부</option></select></label>
          {(['producer', 'version', 'verified_by', 'license'] as const).map((k) => (
            <label key={k} className={styles.f}><span>{{ producer: '제작', version: '버전', verified_by: '검증 기관', license: '이용허락' }[k]}</span><input value={mdl[k]} onChange={(e) => setMdl({ ...mdl, [k]: e.target.value })} required /></label>
          ))}
          <label className={styles.f}><span>검증일</span><input type="date" value={mdl.verified_on} onChange={(e) => setMdl({ ...mdl, verified_on: e.target.value })} required /></label>
          <label className={styles.f}><span>내부 방호 구조·도면 포함</span><select value={String(mdl.internal)} onChange={(e) => setMdl({ ...mdl, internal: e.target.value === 'true' })}><option value="false">아니오</option><option value="true">예 (등록 불가)</option></select></label>
        </div>
        <button className={styles.pri} type="submit">모델 등록</button>
        {msg.mdl && <p className={styles.muted}>{msg.mdl}</p>}
      </form>

      <h3>변경 이력 (감사로그)</h3>
      <table className={styles.tbl}>
        <thead><tr><th>시각</th><th>작업자</th><th>작업</th><th>내용</th></tr></thead>
        <tbody>{hist?.audit.map((a) => <tr key={a.id}><td><small>{fmtTime(a.at)}</small></td><td><small>{a.actor}</small></td><td>{a.action}</td><td><small>{JSON.stringify(a.detail).slice(0, 220)}</small></td></tr>)}</tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ registration */
function RegisterTab() {
  const [b, setB] = useState({ name: '', address_road: '', lat: '', lon: '', facility_type: '', is_underground: '', manager_org: '', manager_tel: '', evidence: '' });
  const [msg, setMsg] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await shelterAdmin.register({ name: b.name, address_road: b.address_road || null, lat: Number(b.lat), lon: Number(b.lon), facility_type: b.facility_type || null,
        is_underground: b.is_underground === '' ? null : b.is_underground === 'true', manager_org: b.manager_org || null, manager_tel: b.manager_tel || null, evidence: b.evidence });
      setMsg(`등록 #${r.id} (${r.publish_status}) — ${r.note}`);
    } catch (x) {
      setMsg(msgOf(x));
    }
  };
  return (
    <form className={styles.card} onSubmit={submit}>
      <h2>시설 등록 (공공데이터에 없는 시설)</h2>
      <p className={styles.muted}>관리자 등록 시설은 &lsquo;공공데이터 아님&rsquo;으로 표시되고, 다른 관리자가 승인해야 공개됩니다. 등급은 U(방호성능 미확인)로 시작합니다.</p>
      <div className={styles.grid}>
        {([['name', '시설명', true], ['address_road', '도로명주소', false], ['lat', '위도 (WGS84)', true], ['lon', '경도 (WGS84)', true], ['facility_type', '시설 구분', false],
          ['manager_org', '운영기관', false], ['manager_tel', '연락처', false]] as [keyof typeof b, string, boolean][]).map(([k, n, r]) => (
          <label key={k} className={styles.f}><span>{n}{r && <i>*</i>}</span><input value={b[k]} onChange={(e) => setB({ ...b, [k]: e.target.value })} required={r} /></label>
        ))}
        <label className={styles.f}><span>지상·지하</span><select value={b.is_underground} onChange={(e) => setB({ ...b, is_underground: e.target.value })}><option value="">미확인</option><option value="true">지하</option><option value="false">지상</option></select></label>
        <label className={styles.f}><span>등록 근거<i>*</i></span><input value={b.evidence} onChange={(e) => setB({ ...b, evidence: e.target.value })} required minLength={3} /></label>
      </div>
      <button className={styles.pri} type="submit">등록 요청</button>
      {msg && <p className={styles.muted}>{msg}</p>}
    </form>
  );
}

/* ------------------------------------------------------------------ data quality */
function QualityTab() {
  const [q, setQ] = useState<Awaited<ReturnType<typeof shelterAdmin.quality>> | null>(null);
  const [code, setCode] = useState<string | undefined>();
  const [msg, setMsg] = useState('');
  useEffect(() => {
    shelterAdmin.quality(code).then(setQ).catch((x) => setMsg(msgOf(x)));
  }, [code]);
  const recheck = async () => {
    try {
      const r = await shelterAdmin.recheck();
      setMsg(`재점검 완료 · 등급 변경 ${r.grade_changes}건`);
      setQ(await shelterAdmin.quality(code));
    } catch (x) {
      setMsg(msgOf(x));
    }
  };
  return (
    <div className={styles.card}>
      <h2>데이터 품질 점검 {q ? `(전체 ${q.total_facilities.toLocaleString('ko-KR')}개 시설)` : ''}</h2>
      <p className={styles.muted}>점검은 동기화마다 다시 실행됩니다. 자동으로 고치지 않으며, 확인이 필요한 항목만 표시합니다. 수용인원 점검 기준: 1인당 0.825㎡.</p>
      <button type="button" className={styles.pri} onClick={recheck}>지금 다시 점검</button>
      {msg && <p className={styles.ok}>{msg}</p>}
      <table className={styles.tbl} style={{ marginTop: '0.8em' }}>
        <thead><tr><th>항목</th><th>심각도</th><th>시설 수</th></tr></thead>
        <tbody>{q?.issues.map((i) => (
          <tr key={i.code} onClick={() => setCode(i.code)} style={{ cursor: 'pointer', background: code === i.code ? 'rgba(0,212,255,0.08)' : undefined }}>
            <td>{i.detail}<br /><small>{i.code}</small></td><td className={i.severity === 'error' ? styles.rejected : i.severity === 'warning' ? styles.pending : ''}>{i.severity}</td><td>{i.n.toLocaleString('ko-KR')}</td>
          </tr>
        ))}</tbody>
      </table>
      {q?.items && (
        <>
          <h3>{code} 해당 시설</h3>
          <table className={styles.tbl}><tbody>{q.items.map((s) => <tr key={s.id}><td>#{s.id}</td><td>{s.name}</td><td><small>{s.address_road} · {s.source_key}</small></td></tr>)}</tbody></table>
        </>
      )}
    </div>
  );
}
