'use client';
// 뉴스레터 신청 폼 (명령서 §06–08). E-mail only; required personal-information consent and optional advertising consent
// are separate, both unticked by default. Used in the popup (NewsletterModal) and on /newsletter.
// Static edition: there is no newsletter server, so the form says so and does not pretend to accept the address.
import { useId, useState } from 'react';
import { SITE_OFF } from '@/lib/site/config';
import { site, SiteError } from '@/lib/site/siteApi';
import { UNSUB_HREF } from '@/lib/site/social';
import n from './social.module.css';

export const CONSENT_PRIVACY = '이메일 주소, 동의 여부, 신청 일시 및 신청 경로를 뉴스레터 발송과 구독 관리 목적으로 수집·이용하며, 구독 해지 시까지 보유합니다. 동의를 거부할 권리가 있으며, 거부 시 뉴스레터 구독이 제한됩니다.';
export const CONSENT_MARKETING = '광고성 정보(신규 서비스, 신간, 교육, 행사 및 상품 안내 등)가 포함된 NUKE AEGIS 뉴스레터의 이메일 수신에 동의합니다. 수신 동의는 언제든지 철회할 수 있습니다.';
export const CONSENT_NOTE = '뉴스레터 미구독 및 수신 동의 거부에 따른 다른 웹사이트 서비스 이용 제한은 없습니다.';

export default function NewsletterForm({ source, compact = false }: { source: string; compact?: boolean }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string; test?: boolean } | null>(null);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (SITE_OFF) return;
    if (!emailOk) { setRes({ ok: false, text: '이메일 주소 형식을 확인하세요.' }); return; }
    if (!privacy) { setRes({ ok: false, text: '개인정보 수집·이용 동의(필수)에 체크해 주세요.' }); return; }
    if (!marketing) { setRes({ ok: false, text: '광고성 정보 이메일 수신 동의(필수)에 체크해 주세요.' }); return; }
    setBusy(true); setRes(null);
    try {
      const r = await site.subscribe({ email: email.trim(), consent_privacy: true, consent_marketing: true, source });
      setRes({ ok: true, text: r.message, test: r.mail_mode === 'outbox' });
    } catch (x) {
      setRes({ ok: false, text: x instanceof SiteError && (x.status === 502 || x.status === 404) ? '뉴스레터 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' : (x as Error).message });
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} noValidate className={compact ? n.form : `${n.form} ${n.card}`} data-newsletter-form>
      {SITE_OFF && (
        <p className={n.off} role="note" data-newsletter-off>
          이 사이트(정적판)에는 뉴스레터 서버가 연결되어 있지 않아 지금은 신청을 받을 수 없습니다. 이메일 주소를 입력해도 저장되거나 전송되지 않습니다.
        </p>
      )}
      <label className={n.field} htmlFor={`${id}-email`}>
        <span className="sr-only">이메일 주소</span>
        <input id={`${id}-email`} className={n.input} type="email" inputMode="email" autoComplete="email" placeholder="이메일 주소를 입력하세요."
          value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required disabled={SITE_OFF}
          aria-invalid={email !== '' && !emailOk} aria-describedby={`${id}-emailhint`} data-newsletter-email />
        <small id={`${id}-emailhint`} className={n.hint}>{email !== '' && !emailOk ? '이메일 형식을 확인하세요.' : '이메일 주소 외의 개인정보(이름·전화번호·주소)는 받지 않습니다.'}</small>
      </label>
      <div className={n.consents}>
        <label className={n.check}>
          <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} disabled={SITE_OFF} data-consent-privacy />
          <span><b>개인정보 수집·이용 동의 (필수)</b>{!compact && <small>{CONSENT_PRIVACY}</small>}</span>
        </label>
        {compact && <details className={n.more}><summary>필수 동의 내용 보기</summary><p>{CONSENT_PRIVACY}</p></details>}
        <label className={n.check}>
          <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} disabled={SITE_OFF} data-consent-marketing />
          <span><b>광고성 정보 이메일 수신 동의 (필수)</b>{!compact && <small>{CONSENT_MARKETING}</small>}</span>
        </label>
        {compact && <details className={n.more}><summary>필수 동의 내용 보기</summary><p>{CONSENT_MARKETING}</p></details>}
      </div>
      <button type="submit" className={n.submit} disabled={busy || SITE_OFF} data-newsletter-submit>{busy ? '보내는 중…' : '무료 뉴스레터 신청'}</button>
      {res && (
        <p role="status" className={res.ok ? n.ok : n.err} data-newsletter-result={res.ok ? 'ok' : 'err'}>
          {res.text}
          {res.ok && res.test && <><br /><small>테스트 모드: 이 서버에는 메일 발송(SMTP)이 설정되어 있지 않아 실제 메일은 나가지 않고 관리자 발송함에만 기록됩니다.</small></>}
        </p>
      )}
      <p className={n.fine} data-consent-note>{CONSENT_NOTE}</p>
      <p className={n.fine}>무료 구독 · 언제든지 구독 해지·광고 수신 철회 가능</p>
      <p className={n.links}><a href="/privacy/#newsletter">개인정보처리방침</a><span aria-hidden="true">|</span><a href={UNSUB_HREF}>뉴스레터 구독 해지</a></p>
    </form>
  );
}
