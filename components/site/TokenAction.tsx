'use client';
// /newsletter/confirm · /newsletter/unsubscribe · /newsletter/marketing · /newsletter/delete — the personal link from the mail.
// /newsletter/unsubscribe without a token = web unsubscribe request (an e-mailed link proves the address).
// The action runs only after the visitor presses the button (mail scanners that open links do not trigger it).
import { useEffect, useState } from 'react';
import SitePage, { s } from './SitePage';
import { site } from '@/lib/site/siteApi';
import { SITE_OFF } from '@/lib/site/config';

const TEXT = {
  confirm: { title: '뉴스레터 신청 확인', button: '신청 확인', done: '신청이 완료되었습니다. 메일 아래 링크로 언제든 수신을 거부할 수 있습니다.' },
  unsubscribe: { title: '뉴스레터 구독 해지', button: '구독 해지', done: '구독이 해지되었습니다. 예약된 발송을 포함해 앞으로 뉴스레터와 광고성 메일을 보내지 않으며, 이메일 주소는 삭제했습니다. 다시 받으려면 새로 신청해 주세요.' },
  marketing: { title: '광고성 정보 수신 철회', button: '광고성 정보 수신 철회', done: '광고성 정보 수신 동의를 철회했습니다. 뉴스레터는 계속 받으며, 광고성 메일은 보내지 않습니다.' },
  delete: { title: '개인정보 삭제', button: '이름·이메일·동의 기록 삭제', done: '삭제되었습니다. 서버에 남은 개인정보가 없습니다.' },
} as const;

/** 웹에서 구독 해지: 이메일을 받으면 본인 확인용 해지 링크를 메일로 보냅니다 (로그인·사유 입력 없음). */
function UnsubscribeRequest() {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (SITE_OFF) return;
    setBusy(true);
    try { const r = await site.unsubscribeRequest(email.trim()); setMsg(r.message + (r.mail_mode === 'outbox' ? ' (테스트 모드: 메일은 관리자 발송함에만 기록됩니다)' : '')); }
    catch (x) { setMsg((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} style={{ display: 'grid', gap: 10 }} data-unsubscribe-request>
      <p className={s.muted} style={{ margin: 0 }}>구독한 이메일 주소를 입력하면 구독 해지 링크를 메일로 보내 드립니다. 메일의 링크를 열어 [구독 해지]를 누르면 끝납니다. 로그인이나 해지 사유는 묻지 않습니다.</p>
      {SITE_OFF && <div className={s.unavail}>이 사이트(정적판)에는 뉴스레터 서버가 없어 여기서 해지할 수 없습니다. 받은 메일 아래의 해지 링크를 쓰세요.</div>}
      <input className={s.inp} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="이메일 주소를 입력하세요." aria-label="구독한 이메일 주소" autoComplete="email" required disabled={SITE_OFF} />
      <button type="submit" className={`${s.btn} ${s.btnPri}`} disabled={busy || SITE_OFF}>{busy ? '보내는 중…' : '해지 링크 받기'}</button>
      {msg && <p role="status" className={s.fine} data-unsubscribe-result>{msg}</p>}
    </form>
  );
}

export default function TokenAction({ mode }: { mode: keyof typeof TEXT }) {
  const [token, setToken] = useState('');
  const [st, setSt] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') ?? ''); }, []);
  const t = TEXT[mode];
  const run = async () => {
    setBusy(true);
    try {
      if (mode === 'confirm') await site.confirmSub(token);
      else if (mode === 'unsubscribe') await site.unsubscribe(token);
      else if (mode === 'marketing') await site.marketingWithdraw(token);
      else await site.deleteSub(token);
      setSt({ ok: true, text: t.done });
    } catch (e) { setSt({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  return (
    <SitePage subtitle="뉴스레터" width={560}>
      <section className={s.panel} data-token-action={mode}>
        <h1 style={{ margin: '0 0 8px', fontSize: 22 }}>{t.title}</h1>
        {!token && mode === 'unsubscribe' ? <UnsubscribeRequest /> : !token ? <div className={s.unavail}>링크에 확인 값이 없습니다. 메일의 링크를 그대로 여세요.</div> : st ? (
          <p role="status" className={st.ok ? s.safeTxt : s.warnTxt} data-result={st.ok ? 'ok' : 'err'}>{st.text}</p>
        ) : <button type="button" className={`${s.btn} ${mode === 'delete' ? s.btnDanger : s.btnPri}`} onClick={run} disabled={busy}>{busy ? '처리 중…' : t.button}</button>}
        <p className={s.fine}><a href="/newsletter" style={{ color: 'var(--d-active)' }}>뉴스레터 안내</a> · <a href="/dashboards" style={{ color: 'var(--d-active)' }}>대시보드</a></p>
      </section>
    </SitePage>
  );
}
