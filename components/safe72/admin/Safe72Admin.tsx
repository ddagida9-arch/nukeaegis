'use client';
// SAFE72 관리자 (명령서 §18) — server edition only (/monitor/admin/safe72). Every permission is checked again by the API
// (operator: write + submit for review; admin: approve / schedule / archive / delete). Forms are generated from simple
// field templates so content can be managed without a developer.
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminNav from '@/components/ops/AdminNav';
import { api, getToken, req, setToken } from '@/lib/monitor/client';
import { MAG_CATS } from '@/lib/safe72/magazine';
import { PRODUCTS } from '@/lib/safe72/products';
import { ITEMS } from '@/lib/safe72/items';
import { QUESTIONS } from '@/lib/safe72/diagnosis';
import { COURSES } from '@/lib/safe72/academy';
import { DOCS } from '@/lib/safe72/library';
import { CMS_KINDS, type CmsKind } from '@/lib/safe72/cms';
import s from '../safe72.module.css';

type F = { k: string; label: string; t: 'text' | 'area' | 'num' | 'url' | 'lines' | 'select' | 'date'; opts?: string[]; help?: string };
const T: Record<CmsKind, { name: string; keyHelp: string; fields: F[]; keys?: string[] }> = {
  product: { name: '상품', keyHelp: 'basic, standard, premium, nuclear, family, kids, senior, vehicle, corporate 또는 새 상품 키', keys: PRODUCTS.map((p) => p.id), fields: [
    { k: 'name', label: '제품명', t: 'text' }, { k: 'tagline', label: '한 줄 설명', t: 'text' }, { k: 'status', label: '상태', t: 'select', opts: ['planned', 'on-sale', 'discontinued'], help: '판매 중은 공식 구매처가 있어야 합니다' },
    { k: 'photo', label: '제품 사진 URL', t: 'url', help: '이미지 탭에서 올린 주소' }, { k: 'size', label: '배낭 규격', t: 'text' }, { k: 'volumeL', label: '용량 (L)', t: 'num' }, { k: 'weightKg', label: '전체 중량 (kg)', t: 'num' },
    { k: 'price', label: '가격 (원)', t: 'num' }, { k: 'stock', label: '재고', t: 'select', opts: ['', 'in', 'out'] }, { k: 'officialUrl', label: '공식 구매처 URL', t: 'url' }, { k: 'inquiry', label: '구매 문의 (이메일 또는 URL)', t: 'text' },
    { k: 'certifications', label: '인증 (줄마다 하나, 실제 인증서 보유 시에만)', t: 'lines' }] },
  price: { name: '물품 가격', keyHelp: '물품 ID (예: radio, flashlight)', keys: ITEMS.map((i) => i.id), fields: [{ k: 'price', label: '가격 (원)', t: 'num' }, { k: 'seller', label: '판매처', t: 'text' }, { k: 'checked', label: '가격 확인일', t: 'date' }] },
  item: { name: '생존 물품', keyHelp: '물품 ID (기존 덮어쓰기 또는 새 ID)', keys: ITEMS.map((i) => i.id), fields: [
    { k: 'name', label: '물품명', t: 'text' }, { k: 'photo', label: '제품 사진 URL', t: 'url' }, { k: 'buyUrl', label: '구매처 URL', t: 'url' }, { k: 'howTo', label: '사용방법', t: 'area' }, { k: 'caution', label: '주의사항', t: 'area' }, { k: 'sources', label: '검증 출처 키 (줄마다)', t: 'lines' }] },
  article: { name: '매거진 기사', keyHelp: '주소용 영문 키 (예: winter-blackout)', fields: [
    { k: 'title', label: '제목', t: 'text' }, { k: 'lead', label: '요약', t: 'area' }, { k: 'cat', label: '분류', t: 'select', opts: MAG_CATS.map((c) => c.key) }, { k: 'image', label: '대표 이미지 URL', t: 'url' },
    { k: 'body', label: '본문 (빈 줄로 문단 구분)', t: 'area' }, { k: 'author', label: '작성자', t: 'text' }, { k: 'published', label: '작성일', t: 'date' }, { k: 'reviewed', label: '최종 검토일', t: 'date' },
    { k: 'sources', label: '공식 출처 (줄마다)', t: 'lines' }, { k: 'scope', label: '적용 범위', t: 'text' }, { k: 'limits', label: '한계', t: 'text' }] },
  course: { name: '교육 과정·강의', keyHelp: '과정 키 (예: intro)', keys: COURSES.map((c) => c.key), fields: [{ k: 'title', label: '과정명', t: 'text' }, { k: 'summary', label: '요약', t: 'area' }, { k: 'videos', label: '강의 영상 URL (강의 순서대로 줄마다, 없는 강의는 빈 줄)', t: 'lines' }] },
  doc: { name: '자료실 자료', keyHelp: '자료 ID', keys: DOCS.map((d) => d.id), fields: [{ k: 'title', label: '자료명', t: 'text' }, { k: 'url', label: '공식 원문 링크', t: 'url' }, { k: 'reviewed', label: '검토일', t: 'date' }] },
  question: { name: '진단 문항 문구', keyHelp: '문항 ID (w1~t4). 배점·분야는 100점 체계 보호를 위해 코드에서만 변경', keys: QUESTIONS.map((q) => q.id), fields: [{ k: 'text', label: '문항', t: 'area' }, { k: 'tip', label: '개선 팁', t: 'text' }] },
  rule: { name: '추천 규칙', keyHelp: 'carry-defaults (기본 휴대 중량)', keys: ['carry-defaults'], fields: [{ k: 'adult', label: '성인 기본 휴대 중량 (kg)', t: 'num' }, { k: 'child', label: '어린이 (kg)', t: 'num' }, { k: 'senior', label: '고령자 (kg)', t: 'num' }] },
  notice: { name: '공지사항', keyHelp: '영문 키', fields: [{ k: 'title', label: '제목', t: 'text' }, { k: 'body', label: '내용', t: 'area' }, { k: 'date', label: '날짜', t: 'date' }] },
  faq: { name: 'FAQ', keyHelp: '영문 키', fields: [{ k: 'q', label: '질문', t: 'text' }, { k: 'a', label: '답변', t: 'area' }] },
  book: { name: '도서', keyHelp: '예: nuclear-bunker', fields: [{ k: 'title', label: '도서명', t: 'text' }, { k: 'author', label: '저자', t: 'text' }, { k: 'publisher', label: '출판사', t: 'text' }, { k: 'published', label: '출간일', t: 'date' }, { k: 'isbn', label: 'ISBN', t: 'text' }, { k: 'image', label: '표지 URL', t: 'url' }, { k: 'url', label: '도서 정보·구매처 URL', t: 'url' }, { k: 'desc', label: '소개', t: 'area' }] },
  program: { name: '교육 프로그램', keyHelp: '영문 키', fields: [{ k: 'title', label: '프로그램명', t: 'text' }, { k: 'desc', label: '소개', t: 'area' }, { k: 'schedule', label: '일정', t: 'text' }, { k: 'url', label: '신청 URL', t: 'url' }, { k: 'contact', label: '문의', t: 'text' }] },
  setting: { name: '사이트 설정', keyHelp: 'hero (메인 이미지)', keys: ['hero'], fields: [{ k: 'heroImage', label: '메인 히어로 제품 사진 URL', t: 'url' }] },
};
const STATUS: Record<string, string> = { draft: '임시저장', review: '검토 요청', published: '공개', archived: '보관' };
type Row = { id: number; kind: CmsKind; key: string; data: Record<string, unknown>; status: string; publish_at: string | null; updated_by: string | null; approved_by: string | null; updated_at: string };
type Inq = { id: number; topic: string; product: string | null; name: string; contact: string; message: string; status: string; created_at: string };

function toForm(fields: F[], d: Record<string, unknown>) { return Object.fromEntries(fields.map((f) => [f.k, f.t === 'lines' ? ((d[f.k] as string[] | undefined) ?? []).join('\n') : f.k === 'body' && Array.isArray(d.body) ? (d.body as string[]).join('\n\n') : d[f.k] == null ? '' : String(d[f.k])])); }
function fromForm(fields: F[], v: Record<string, string>) {
  const o: Record<string, unknown> = {};
  for (const f of fields) {
    const x = (v[f.k] ?? '').trim();
    if (x === '') continue;
    o[f.k] = f.t === 'num' ? Number(x) : f.t === 'lines' ? x.split('\n').map((l) => l.trim()).filter(Boolean) : f.k === 'body' ? x.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) : x;
  }
  return o;
}

export default function Safe72Admin() {
  const [me, setMe] = useState<{ email?: string; role: string } | null>(null);
  const [login, setLogin] = useState({ email: '', pw: '', otp: '' });
  const [tab, setTab] = useState<'content' | 'media' | 'inq' | 'hist'>('content');
  const [kind, setKind] = useState<CmsKind>('product');
  const [rows, setRows] = useState<Row[]>([]);
  const [edit, setEdit] = useState<{ key: string; v: Record<string, string>; publish_at: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [inq, setInq] = useState<Inq[]>([]);
  const [hist, setHist] = useState<{ id: number; kind: string; key: string; action: string; status: string | null; actor: string | null; at: string }[]>([]);
  const [media, setMedia] = useState<{ url: string; size: number } | null>(null);
  const isAdmin = me?.role === 'admin';
  const run = useCallback(async (f: () => Promise<unknown>, ok?: string) => { setMsg(null); try { await f(); if (ok) setMsg(ok); } catch (e) { setMsg((e as Error).message); } }, []);
  const loadRows = useCallback(() => run(async () => setRows((await req<{ items: Row[] }>(`/safe72/admin/content?kind=${kind}`)).items)), [kind, run]);
  useEffect(() => { if (getToken()) void api.me().then((m) => setMe(m.role === 'anonymous' ? null : m)).catch(() => setMe(null)); }, []);
  useEffect(() => { if (me) void loadRows(); }, [me, loadRows]);
  useEffect(() => {
    if (!me) return;
    if (tab === 'inq') void run(async () => setInq((await req<{ items: Inq[] }>('/safe72/admin/inquiries')).items));
    if (tab === 'hist') void run(async () => setHist((await req<{ items: typeof hist }>('/safe72/admin/history')).items));
  }, [tab, me, run]);
  const t = T[kind];
  const statusOf = useMemo(() => Object.fromEntries(rows.map((r) => [r.key, r])), [rows]);

  if (!me) return (
    <main className={s.root} data-theme="light" style={{ padding: 24 }}>
      <AdminNav current="/monitor/admin/safe72" />
      <div className={s.card} style={{ maxWidth: 420 }}>
        <h1 className={s.h2}>SAFE72 관리자 로그인</h1>
        <form style={{ display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); void run(async () => { const r = await api.login(login.email, login.pw, login.otp || undefined); setToken(r.token); setMe(r.user); }); }}>
          <input className={s.input} type="email" autoComplete="username" placeholder="관리자 이메일" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} data-login-email />
          <input className={s.input} type="password" autoComplete="current-password" placeholder="비밀번호" value={login.pw} onChange={(e) => setLogin({ ...login, pw: e.target.value })} data-login-pw />
          <input className={s.input} inputMode="numeric" placeholder="인증 앱 6자리 (켜져 있으면)" value={login.otp} onChange={(e) => setLogin({ ...login, otp: e.target.value })} />
          <button type="submit" className={s.btn}>로그인</button>
        </form>
        {msg && <p role="alert" className={s.warn}>{msg}</p>}
        <p className={s.dim}>운영자(operator)는 작성·검토 요청, 관리자(admin)는 승인·공개·삭제를 할 수 있습니다. 권한은 서버에서 다시 확인합니다.</p>
      </div>
    </main>
  );

  return (
    <main className={s.root} data-theme="light" style={{ padding: 'clamp(12px,3vw,28px)' }} data-safe72-admin>
      <AdminNav current="/monitor/admin/safe72" />
      <div className={s.row} style={{ justifyContent: 'space-between' }}>
        <h1 className={s.h1} style={{ fontSize: 26 }}>SAFE72 관리</h1>
        <span className={s.dim}>{me.email} · {me.role} · <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => { setToken(null); setMe(null); }}>로그아웃</button></span>
      </div>
      <nav className={s.row} style={{ margin: '10px 0 16px' }} aria-label="SAFE72 관리 메뉴">
        {([['content', '콘텐츠'], ['media', '이미지'], ['inq', '사용자 문의'], ['hist', '변경 이력']] as const).map(([k, l]) => <button key={k} type="button" className={`${tab === k ? s.btn : s.btn2} ${s.btnSm}`} onClick={() => setTab(k)} data-admin-tab={k}>{l}</button>)}
        <Link href="/monitor/admin/site" className={`${s.btn2} ${s.btnSm}`}>방문자 통계 · 뉴스레터</Link>
        <Link href="/monitor/admin" className={`${s.btn2} ${s.btnSm}`}>관리자 권한 · 감사 로그</Link>
      </nav>
      {msg && <p className={s.warn} role="status">{msg}</p>}

      {tab === 'content' && (
        <section>
          <div className={s.row}>
            <label className={s.label}>종류<select className={s.select} value={kind} onChange={(e) => { setKind(e.target.value as CmsKind); setEdit(null); }} data-admin-kind>{CMS_KINDS.map((k) => <option key={k} value={k}>{T[k].name}</option>)}</select></label>
            <button type="button" className={s.btn} onClick={() => setEdit({ key: '', v: toForm(t.fields, {}), publish_at: '' })} data-admin-new>새로 만들기</button>
          </div>
          <p className={s.dim}>{t.keyHelp}. 저장하면 ‘임시저장’이 되고, 검토 요청 → 관리자 승인 후 공개됩니다(예약 공개 가능).</p>
          {edit && (
            <form className={s.card} style={{ margin: '12px 0', display: 'grid', gap: 10 }} data-admin-form onSubmit={(e) => { e.preventDefault(); void run(async () => {
              await req(`/safe72/admin/content/${kind}/${encodeURIComponent(edit.key)}`, { method: 'PUT', body: JSON.stringify({ data: fromForm(t.fields, edit.v), publish_at: edit.publish_at ? new Date(edit.publish_at).toISOString() : null }) });
              setEdit(null); await loadRows();
            }, '저장했습니다 (임시저장). 검토 요청 후 관리자가 승인하면 공개됩니다.'); }}>
              <label className={s.label}>키{t.keys ? <select className={s.select} value={edit.key} onChange={(e) => setEdit({ ...edit, key: e.target.value, v: toForm(t.fields, statusOf[e.target.value]?.data ?? {}) })}><option value="">선택…</option>{t.keys.map((k) => <option key={k} value={k}>{k}</option>)}</select>
                : <input className={s.input} value={edit.key} onChange={(e) => setEdit({ ...edit, key: e.target.value.toLowerCase() })} pattern="[a-z0-9][a-z0-9-]{0,79}" required data-admin-key />}</label>
              {t.fields.map((f) => (
                <label key={f.k} className={s.label}>{f.label}{f.help && <small className={s.dim}>{f.help}</small>}
                  {f.t === 'area' || f.t === 'lines' ? <textarea className={s.input} rows={f.k === 'body' ? 10 : 3} value={edit.v[f.k] ?? ''} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, [f.k]: e.target.value } })} data-field={f.k} />
                    : f.t === 'select' ? <select className={s.select} value={edit.v[f.k] ?? ''} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, [f.k]: e.target.value } })} data-field={f.k}>{f.opts!.map((o) => <option key={o} value={o}>{o || '(비움)'}</option>)}</select>
                      : <input className={s.input} type={f.t === 'num' ? 'number' : f.t === 'date' ? 'date' : f.t === 'url' ? 'text' : 'text'} value={edit.v[f.k] ?? ''} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, [f.k]: e.target.value } })} data-field={f.k} />}
                </label>
              ))}
              <label className={s.label}>예약 공개 시각 (선택)<input className={s.input} type="datetime-local" value={edit.publish_at} onChange={(e) => setEdit({ ...edit, publish_at: e.target.value })} /></label>
              <div className={s.row}><button type="submit" className={s.btn} data-admin-save>임시저장</button><button type="button" className={s.btn2} onClick={() => setEdit(null)}>취소</button></div>
            </form>
          )}
          <div className={s.scrollX}><table className={s.table} data-admin-rows><thead><tr><th>키</th><th>상태</th><th>예약</th><th>수정</th><th>승인</th><th>작업</th></tr></thead><tbody>
            {rows.map((r) => (
              <tr key={r.id} data-row={r.key}>
                <td>{r.key}</td><td><span className={s.tag}>{STATUS[r.status] ?? r.status}</span></td><td className={s.dim}>{r.publish_at?.slice(0, 16).replace('T', ' ') ?? '—'}</td>
                <td className={s.dim}>{r.updated_by} · {r.updated_at.slice(0, 16).replace('T', ' ')}</td><td className={s.dim}>{r.approved_by ?? '—'}</td>
                <td className={s.row}>
                  <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => setEdit({ key: r.key, v: toForm(t.fields, r.data), publish_at: r.publish_at ? r.publish_at.slice(0, 16) : '' })}>수정</button>
                  {r.status === 'draft' && <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => void run(async () => { await req(`/safe72/admin/content/${kind}/${r.key}/submit`, { method: 'POST' }); await loadRows(); }, '검토를 요청했습니다.')} data-submit={r.key}>검토 요청</button>}
                  {isAdmin && r.status !== 'published' && <button type="button" className={`${s.btn} ${s.btnSm}`} onClick={() => void run(async () => { await req(`/safe72/admin/content/${kind}/${r.key}/approve`, { method: 'POST', body: JSON.stringify({ publish_at: r.publish_at }) }); await loadRows(); }, '승인했습니다.')} data-approve={r.key}>승인·공개</button>}
                  {isAdmin && r.status === 'review' && <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => { const reason = window.prompt('반려 사유'); if (reason) void run(async () => { await req(`/safe72/admin/content/${kind}/${r.key}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }); await loadRows(); }, '반려했습니다.'); }}>반려</button>}
                  {isAdmin && r.status === 'published' && <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => void run(async () => { await req(`/safe72/admin/content/${kind}/${r.key}/archive`, { method: 'POST' }); await loadRows(); }, '보관했습니다 (비공개).')}>보관</button>}
                  {isAdmin && <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => { if (window.confirm(`${r.key}을(를) 삭제할까요? 변경 이력은 남습니다.`)) void run(async () => { await req(`/safe72/admin/content/${kind}/${r.key}`, { method: 'DELETE' }); await loadRows(); }, '삭제했습니다.'); }}>삭제</button>}
                </td>
              </tr>
            ))}
          </tbody></table></div>
          {!rows.length && <p className={s.empty}>등록된 {t.name} 콘텐츠가 없습니다. 사이트에는 기본 콘텐츠가 표시됩니다.</p>}
        </section>
      )}
      {tab === 'media' && (
        <section className={s.card} data-admin-media>
          <h2 className={s.h3}>이미지 업로드 (PNG·JPEG·WebP, 2 MB 이하)</h2>
          <p className={s.dim}>실제 SAFE72 제품 사진은 형태·색상·로고를 바꾸지 말고 원본을 올리세요. 올린 이미지는 파일 내용으로 형식을 검사합니다.</p>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); fd.append('alt', f.name); void run(async () => setMedia(await req('/safe72/admin/media', { method: 'POST', body: fd })), '업로드했습니다.'); }} />
          {media && <p>주소: <code>{media.url}</code> ({Math.round(media.size / 1024)} KB) — 상품·기사·설정의 이미지 URL 칸에 붙여 넣으세요.</p>}
        </section>
      )}
      {tab === 'inq' && (
        <section data-admin-inq>
          {!inq.length ? <p className={s.empty}>문의가 없습니다.</p> : <div className={s.scrollX}><table className={s.table}><thead><tr><th>날짜</th><th>주제</th><th>이름·연락처</th><th>내용</th><th>상태</th></tr></thead><tbody>
            {inq.map((x) => <tr key={x.id}><td>{x.created_at.slice(0, 10)}</td><td>{x.topic}{x.product ? ` · ${x.product}` : ''}</td><td>{x.name}<br /><small>{x.contact}</small></td><td style={{ whiteSpace: 'pre-wrap' }}>{x.message}</td>
              <td><select className={s.select} value={x.status} onChange={(e) => void run(async () => { await req(`/safe72/admin/inquiries/${x.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) }); setInq(inq.map((y) => y.id === x.id ? { ...y, status: e.target.value } : y)); })}><option value="new">새 문의</option><option value="answered">답변함</option><option value="closed">종료</option></select>
                {isAdmin && <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => { if (window.confirm('문의와 연락처를 삭제할까요?')) void run(async () => { await req(`/safe72/admin/inquiries/${x.id}`, { method: 'DELETE' }); setInq(inq.filter((y) => y.id !== x.id)); }); }}>삭제</button>}</td></tr>)}
          </tbody></table></div>}
          <p className={s.dim}>연락처는 암호화되어 저장됩니다. 답변이 끝난 문의는 삭제하세요(개인정보 최소 보관).</p>
        </section>
      )}
      {tab === 'hist' && (
        <section data-admin-hist><div className={s.scrollX}><table className={s.table}><thead><tr><th>시각</th><th>대상</th><th>작업</th><th>상태</th><th>작업자</th></tr></thead><tbody>
          {hist.map((h) => <tr key={h.id}><td>{h.at.slice(0, 19).replace('T', ' ')}</td><td>{h.kind}/{h.key}</td><td>{h.action}</td><td>{h.status ?? '—'}</td><td>{h.actor}</td></tr>)}
        </tbody></table></div><p className={s.dim}>모든 변경은 감사 로그(audit_logs)에도 기록됩니다.</p></section>
      )}
    </main>
  );
}
