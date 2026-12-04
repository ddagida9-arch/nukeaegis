'use client';
// Payment pages: /pay/demo (DEMO checkout, only when the server has no PG keys), /pay/success, /pay/fail, /pay/orders.
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleX, Download, FileText, Receipt } from 'lucide-react';
import SitePage, { s } from './SitePage';
import { paidStore, saveBlob, site, SiteError, type StoredReport } from '@/lib/site/siteApi';

const qp = () => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams());
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const dt = (v: string | null) => (v ? new Date(v).toLocaleString('ko-KR') : '—');
const fileName = (r: { kind: string; orderId: string }) => `NUKE-AEGIS-${r.kind}-${r.orderId}.pdf`;

export function DemoCheckout() {
  const [p, setP] = useState<{ orderId: string; amount: string; orderName: string } | null>(null);
  useEffect(() => { const q = qp(); setP({ orderId: q.get('orderId') ?? '', amount: q.get('amount') ?? '', orderName: q.get('orderName') ?? '' }); }, []);
  if (!p) return null;
  const go = (kind: 'ok' | 'fail' | 'cancel') => {
    if (kind === 'ok') window.location.href = `/pay/success?${new URLSearchParams({ paymentKey: `demo_${crypto.randomUUID().replace(/-/g, '')}`, orderId: p.orderId, amount: p.amount })}`;
    else window.location.href = `/pay/fail?${new URLSearchParams({ orderId: p.orderId, code: kind === 'cancel' ? 'PAY_PROCESS_CANCELED' : 'DEMO_REJECTED', message: kind === 'cancel' ? '사용자가 결제를 취소했습니다' : 'DEMO: 결제 실패 시험' })}`;
  };
  return (
    <SitePage subtitle="DEMO 결제창" width={520}>
      <section className={s.panel} data-demo-checkout>
        <span className={`${s.badge} ${s.badgeWarn}`}>DEMO 결제창 · 실제 결제가 일어나지 않습니다</span>
        <h1 style={{ margin: '10px 0 4px', fontSize: 22 }}>{p.orderName || '분석 보고서'}</h1>
        <div className={s.price} style={{ fontSize: 30 }}>{won(Number(p.amount) || 0)}</div>
        <p className={s.fine}>주문번호 {p.orderId}</p>
        <p className={s.muted} style={{ fontSize: 13 }}>서버에 토스페이먼츠 키(TOSS_CLIENT_KEY·TOSS_SECRET_KEY)가 없어서 시험용 결제창이 열렸습니다. 운영 전환 방법은 운영자 매뉴얼에 있습니다. 아래에서 결과를 골라 결제 흐름(승인 → 서버 재검증 → PDF)을 시험할 수 있습니다.</p>
        <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          <button type="button" className={`${s.btn} ${s.btnReport}`} onClick={() => go('ok')} data-demo="ok">결제 성공으로 시험</button>
          <button type="button" className={s.btn} onClick={() => go('fail')} data-demo="fail">결제 실패로 시험 (카드 거절)</button>
          <button type="button" className={s.btn} onClick={() => go('cancel')} data-demo="cancel">결제 취소</button>
        </div>
      </section>
    </SitePage>
  );
}

export function PaySuccess() {
  const [st, setSt] = useState<{ phase: 'confirm' | 'done' | 'err'; text?: string; rep?: StoredReport; already?: boolean }>({ phase: 'confirm' });
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return; once.current = true;
    const q = qp(), paymentKey = q.get('paymentKey') ?? '', orderId = q.get('orderId') ?? '', amount = Number(q.get('amount'));
    const pend = paidStore.pending(orderId);
    (async () => {
      try {
        const r = await site.confirm(paymentKey, orderId, amount);   // server re-verifies amount and approval with the PG
        const existing = paidStore.list().find((x) => x.orderId === orderId);
        const content = pend?.content ?? existing?.content;
        if (!content) { setSt({ phase: 'err', text: '결제는 승인됐지만 이 브라우저에 보고서 내용이 없습니다. 결제한 기기·브라우저에서 다시 여세요. (주문번호 ' + orderId + ')' }); return; }
        const rep: StoredReport = { orderId, token: r.download_token, expires: r.expires_at, content, title: r.order.title, kind: r.order.kind,
          approved_at: r.order.approved_at, receipt_url: r.order.receipt_url, provider: r.order.provider, amount: r.order.amount };
        paidStore.put(rep); paidStore.clearPending();
        setSt({ phase: 'done', rep, already: r.already_confirmed });
        try { saveBlob(await site.pdf(orderId, rep.token, content), fileName(rep)); } catch (e) { setSt({ phase: 'done', rep, text: `PDF 생성 실패: ${(e as Error).message} — 아래 버튼으로 다시 시도하세요.` }); }
      } catch (e) {
        setSt({ phase: 'err', text: e instanceof SiteError ? `${e.message || e.code} (${e.code})` : (e as Error).message });
      }
    })();
  }, []);
  const again = async () => { if (st.rep) try { saveBlob(await site.pdf(st.rep.orderId, st.rep.token, st.rep.content), fileName(st.rep)); } catch (e) { setSt({ ...st, text: (e as Error).message }); } };
  return (
    <SitePage subtitle="결제 완료" width={600}>
      <section className={s.panel} data-pay-result={st.phase}>
        {st.phase === 'confirm' && <p>결제 승인 정보를 서버에서 확인하는 중입니다… 창을 닫지 마세요.</p>}
        {st.phase === 'err' && <><h1 style={{ fontSize: 22, margin: 0 }}><CircleX size={22} aria-hidden="true" className={s.nukeTxt} /> 결제를 확인하지 못했습니다</h1><p role="alert">{st.text}</p><p className={s.fine}>결제 금액이 빠져나갔는데 이 화면이 보이면 주문번호와 함께 운영자에게 문의하세요. 같은 주문은 두 번 청구되지 않습니다.</p></>}
        {st.phase === 'done' && st.rep && (
          <>
            <h1 style={{ fontSize: 22, margin: 0 }}><CheckCircle2 size={22} aria-hidden="true" className={s.safeTxt} /> 결제 완료 · 보고서를 내려받았습니다</h1>
            {st.already && <p className={s.fine}>이미 승인된 주문입니다(새로고침). 추가 청구는 없습니다.</p>}
            <dl className={s.kv} style={{ marginTop: 10 }}>
              <dt>보고서</dt><dd>{st.rep.title}</dd>
              <dt>주문번호</dt><dd data-order-id>{st.rep.orderId}</dd>
              <dt>결제 금액</dt><dd>{won(st.rep.amount)} {st.rep.provider === 'demo' && <span className={`${s.badge} ${s.badgeWarn}`}>DEMO · 실제 결제 아님</span>}</dd>
              <dt>승인 시각</dt><dd>{dt(st.rep.approved_at)}</dd>
              <dt>다운로드 기한</dt><dd>{dt(st.rep.expires)}</dd>
            </dl>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <button type="button" className={`${s.btn} ${s.btnReport}`} onClick={again} data-download-again><Download size={15} aria-hidden="true" /> PDF 다시 받기</button>
              {st.rep.receipt_url ? <a className={s.btn} href={st.rep.receipt_url} target="_blank" rel="noopener noreferrer"><Receipt size={15} aria-hidden="true" /> 결제 영수증 (토스페이먼츠)</a>
                : <span className={s.fine}>영수증: DEMO 결제는 영수증이 발행되지 않습니다. 실제 결제에서는 토스페이먼츠 영수증 링크가 여기에 표시됩니다.</span>}
              <a className={s.btn} href="/pay/orders">내 보고서</a>
            </div>
            {st.text && <p className={s.warnTxt}>{st.text}</p>}
          </>
        )}
      </section>
    </SitePage>
  );
}

export function PayFail() {
  const [st, setSt] = useState<{ code: string; message: string; orderId: string } | null>(null);
  useEffect(() => {
    const q = qp(), v = { code: q.get('code') ?? '', message: q.get('message') ?? '', orderId: q.get('orderId') ?? '' };
    setSt(v);
    if (v.orderId) void site.fail(v.orderId, v.code, v.message).catch(() => {});
    paidStore.clearPending();
  }, []);
  const canceled = st?.code === 'PAY_PROCESS_CANCELED' || st?.code === 'USER_CANCEL';
  return (
    <SitePage subtitle="결제 실패" width={560}>
      <section className={s.panel} data-pay-fail={st?.code}>
        <h1 style={{ fontSize: 22, margin: 0 }}><CircleX size={22} aria-hidden="true" className={s.warnTxt} /> {canceled ? '결제를 취소했습니다' : '결제가 완료되지 않았습니다'}</h1>
        <p>{st?.message}</p>
        <p className={s.fine}>오류 코드 {st?.code || '—'} · 주문번호 {st?.orderId || '—'} · 결제되지 않았으므로 청구되지 않습니다.</p>
        <p><a className={s.btn} href="/dashboards">대시보드로 돌아가기</a></p>
      </section>
    </SitePage>
  );
}

export function MyReports() {
  const [list, setList] = useState<StoredReport[]>([]);
  const [info, setInfo] = useState<Record<string, string>>({});
  useEffect(() => {
    const l = paidStore.list(); setList(l);
    for (const r of l) site.order(r.orderId, r.token).then((o) => setInfo((m) => ({ ...m, [r.orderId]: `${o.order.status === 'DONE' ? '결제 완료' : o.order.status} · 남은 다운로드 ${o.remaining}회` })))
      .catch((e) => setInfo((m) => ({ ...m, [r.orderId]: e instanceof SiteError && e.status === 403 ? '다운로드 권한 없음(환불·만료)' : '서버 확인 불가' })));
  }, []);
  const get = async (r: StoredReport) => { try { saveBlob(await site.pdf(r.orderId, r.token, r.content), fileName(r)); } catch (e) { setInfo((m) => ({ ...m, [r.orderId]: (e as Error).message })); } };
  return (
    <SitePage subtitle="내 보고서">
      <h1 style={{ margin: 0, fontSize: 24 }}><FileText size={22} aria-hidden="true" /> 내 보고서</h1>
      <p className={s.muted} style={{ margin: 0 }}>이 브라우저에서 결제한 보고서입니다. 보고서 내용은 이 기기에만 있고 서버에는 저장되지 않습니다(브라우저 저장소를 지우면 목록도 사라집니다).</p>
      {!list.length ? <div className={s.unavail}>결제한 보고서가 없습니다. 핵재난·기후위기·탄소배출 대시보드에서 분석 후 &quot;보고서 미리보기&quot;를 누르세요.</div> : (
        <ul className={s.list}>{list.map((r) => (
          <li key={r.orderId} className={s.panel} style={{ display: 'grid', gap: 4 }} data-my-report={r.orderId}>
            <b>{r.title}</b>
            <small className={s.muted}>{r.orderId} · {won(r.amount)}{r.provider === 'demo' ? ' (DEMO)' : ''} · 승인 {dt(r.approved_at)} · 기한 {dt(r.expires)}</small>
            <small>{info[r.orderId] ?? '확인 중…'}</small>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className={s.btn} onClick={() => get(r)}><Download size={14} aria-hidden="true" /> PDF</button>
              {r.receipt_url && <a className={s.btn} href={r.receipt_url} target="_blank" rel="noopener noreferrer">영수증</a>}
              <button type="button" className={s.btn} onClick={() => { paidStore.remove(r.orderId); setList(paidStore.list()); }}>목록에서 지우기</button>
            </div>
          </li>))}</ul>
      )}
    </SitePage>
  );
}
