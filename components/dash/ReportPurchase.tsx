'use client';
// Paid analysis report (건당 3,000원). Flow: analysis done → preview (partly hidden, watermarked) → buy → payment
// window (Toss Payments, or the DEMO checkout when the server has no PG keys) → /pay/success → the server re-checks
// amount and approval with the PG → download grant → server renders the PDF from the same content (hash-checked).
// The report content stays in this browser (localStorage); the server keeps only the order and the content hash.
import { useEffect, useState } from 'react';
import { FileText, Lock, ShoppingCart, X } from 'lucide-react';
import s from './dash.module.css';
import { reportSalesAllowed, SITE_OFF } from '@/lib/site/config';
import { paidStore, saveBlob, site, SiteError, trackSim, type PayConfig, type ReportContent } from '@/lib/site/siteApi';

type TossPayment = { requestPayment: (o: Record<string, unknown>) => Promise<void> };
type TossFactory = ((clientKey: string) => { payment: (o: { customerKey: unknown }) => TossPayment }) & { ANONYMOUS: unknown };
declare global { interface Window { TossPayments?: TossFactory } }

const MODE_KO: Record<string, string> = { demo: 'DEMO 결제 — 실제 결제가 일어나지 않습니다', test: '토스페이먼츠 테스트 결제 — 실제 돈이 나가지 않습니다', live: '토스페이먼츠 결제' };

function loadToss(): Promise<TossFactory> {
  if (window.TossPayments) return Promise.resolve(window.TossPayments);
  return new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'https://js.tosspayments.com/v2/standard';   // Toss Payments JavaScript SDK v2 (docs.tosspayments.com)
    sc.onload = () => (window.TossPayments ? res(window.TossPayments) : rej(new Error('Toss SDK not loaded')));
    sc.onerror = () => rej(new Error('토스페이먼츠 결제 모듈을 불러오지 못했습니다.'));
    document.head.appendChild(sc);
  });
}

export default function ReportPurchase({ build, label }: { build: () => ReportContent | null; label: string }) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState<ReportContent | null>(null);
  const [cfg, setCfg] = useState<PayConfig | null>(null);
  const [cfgErr, setCfgErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // ZERO COST MODE (policy read after mount so the prerendered HTML and the first client render agree)
  const [sales, setSales] = useState(false);
  useEffect(() => { setSales(reportSalesAllowed()); }, []);

  useEffect(() => {
    if (!open || cfg) return;
    site.payConfig().then(setCfg).catch((e) => setCfgErr((e as Error).message));
  }, [open, cfg]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);

  if (!SITE_OFF && !sales) {
    return <p className={s.fine} data-zero-cost="report">ZERO COST MODE: 유료 분석 보고서 판매가 꺼져 있습니다. 화면 인쇄(Ctrl+P → PDF로 저장)로 무료 저장하세요.</p>;
  }
  if (SITE_OFF) {
    return <p className={s.fine}>유료 분석 보고서(3,000원, PDF)는 결제 서버(전체 백엔드)가 연결된 서버판에서만 결제할 수 있습니다. 이 배포에서는 화면 인쇄로 저장하세요.</p>;
  }

  const preview = () => {
    const c = build();
    if (!c) { setMsg('먼저 분석을 실행하세요.'); return; }
    setMsg(null); setContent(c); setOpen(true); trackSim('report_preview');
  };

  const buy = async () => {
    if (!content || !cfg) return;
    setBusy(true); setMsg(null);
    try {
      const o = await site.createOrder(content);
      paidStore.setPending({ orderId: o.order_id, content, amount: o.amount });
      const back = window.location.origin;
      if (o.provider === 'toss' && cfg.client_key) {
        const T = await loadToss();
        const pay = T(cfg.client_key).payment({ customerKey: T.ANONYMOUS });
        try {
          await pay.requestPayment({ method: 'CARD', amount: { currency: 'KRW', value: o.amount }, orderId: o.order_id, orderName: o.order_name,
            successUrl: `${back}/pay/success`, failUrl: `${back}/pay/fail` });
        } catch (e) {   // window closed by the buyer, or an SDK error before redirect
          const er = e as { code?: string; message?: string };
          await site.fail(o.order_id, er.code ?? 'USER_CANCEL', er.message ?? '결제창이 닫혔습니다').catch(() => {});
          setMsg(`결제가 진행되지 않았습니다: ${er.message ?? er.code ?? ''}`);
        }
      } else {
        const q = new URLSearchParams({ orderId: o.order_id, amount: String(o.amount), orderName: o.order_name });
        window.location.href = `/pay/demo?${q}`;
      }
    } catch (e) {
      if (e instanceof SiteError && e.code === 'ALREADY_PAID') {
        const mine = paidStore.list().find((r) => r.orderId === e.extra.order_id);
        if (mine) {
          try { saveBlob(await site.pdf(mine.orderId, mine.token, mine.content), `NUKE-AEGIS-${mine.kind}-${mine.orderId}.pdf`); setMsg('이미 결제한 보고서라 결제 없이 다시 내려받았습니다.'); }
          catch (x) { setMsg((x as Error).message); }
        } else setMsg(e.message);
      } else setMsg(e instanceof SiteError && e.status === 503 ? '결제 서버(전체 백엔드)가 연결되어 있지 않습니다.' : (e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <section className={s.panel} data-report-buy>
      <h3><FileText size={15} aria-hidden="true" /> 분석 보고서 PDF <small>{label}</small></h3>
      <div className={s.priceRow}>
        <span className={s.price}>3,000원</span>
        <button type="button" className={`${s.btn} ${s.btnReport}`} onClick={preview} data-report-preview>보고서 미리보기</button>
      </div>
      <ol className={s.steps}><li>1 분석</li><li>2 미리보기</li><li>3 결제</li><li>4 서버 승인 확인</li><li>5 PDF 다운로드</li></ol>
      {msg && <p className={s.fine} role="status">{msg}</p>}
      <p className={s.fine}>결과는 이 브라우저에서 만들어지고 서버에는 주문 정보와 내용 확인값(해시)만 남습니다. <a href="/pay/orders" style={{ color: 'var(--d-active)' }}>내 보고서</a></p>

      {open && content && (
        <div className={s.modalBack} role="dialog" aria-modal="true" aria-labelledby="rp-title" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className={s.modal}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <div><h2 id="rp-title">보고서 미리보기</h2><p className={s.muted} style={{ margin: 0, fontSize: 13 }}>앞부분만 보여 줍니다. 결제가 승인되면 전체 내용이 담긴 PDF를 내려받습니다.</p></div>
              <button type="button" className={s.iconBtn} onClick={() => setOpen(false)} aria-label="닫기"><X size={16} aria-hidden="true" /></button>
            </div>
            <div className={s.paper} data-preview-paper>
              <div className={s.watermark} aria-hidden="true">PREVIEW</div>
              <b style={{ fontSize: 17 }}>{content.title}</b>
              {content.subtitle && <div style={{ color: '#475569', fontSize: 12.5 }}>{content.subtitle}</div>}
              <div style={{ color: '#475569', fontSize: 12 }}>분석 시각 {content.generated_at}</div>
              {content.sections.map((sec, i) => (
                <div key={sec.heading}>
                  <h4>{sec.heading}</h4>
                  <table><tbody>
                    {sec.rows.map(([a, b], j) => (
                      <tr key={a + j} className={i > 0 || j > 1 ? s.locked : undefined}><td>{a}</td><td>{i > 0 || j > 1 ? '••••••' : b}</td></tr>
                    ))}
                  </tbody></table>
                </div>
              ))}
              <p style={{ display: 'flex', gap: 6, alignItems: 'center', color: '#475569', fontSize: 12, marginTop: 10 }}><Lock size={13} aria-hidden="true" /> 가린 부분, 해석 유의사항 {content.caveats.length}개, 자료 출처 {content.sources.length}개는 PDF에 들어 있습니다.</p>
            </div>
            {cfgErr ? <div className={s.unavail}><b>결제 서버 미연결</b> — {cfgErr}</div> : cfg && (
              <>
                <div className={s.priceRow}>
                  <div><span className={s.price}>{cfg.price.toLocaleString('ko-KR')}원</span> <span className={`${s.badge} ${cfg.mode === 'live' ? s.badgeSafe : s.badgeWarn}`} data-pay-mode={cfg.mode}>{MODE_KO[cfg.mode]}</span></div>
                  <button type="button" className={`${s.btn} ${s.btnReport}`} onClick={buy} disabled={busy} data-buy><ShoppingCart size={15} aria-hidden="true" /> {busy ? '결제 준비 중…' : '결제하고 PDF 받기'}</button>
                </div>
                <p className={s.fine}>디지털 콘텐츠 특성상 PDF를 내려받은 뒤에는 청약철회가 제한될 수 있습니다(전자상거래법 제17조 제2항). 내려받기 전 환불은 운영자에게 요청하세요. 결제 후 {cfg.download_days}일 동안 최대 {cfg.download_max}회 내려받을 수 있습니다.</p>
              </>
            )}
            {msg && <p className={s.fine} role="status">{msg}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
