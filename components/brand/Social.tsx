'use client';
// 공식 SNS·뉴스레터 아이콘 (명령서 §04–05, §11–14, §19).
// Order: 뉴스레터 → 카카오톡 채널 → 유튜브 → 인스타그램 → 틱톡. Brand glyphs come from the simple-icons package (CC0 path
// data that follows each brand's published mark); colours: YouTube #FF0000, Kakao #FEE500 tile, Instagram and TikTok in
// their single-colour (black) version, which their guidelines allow. Newsletter envelope is our own #2563EB icon.
// No URL registered → the icon stays visible but says "준비 중" and links nowhere. No autoplay, no third-party scripts.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { siInstagram, siKakaotalk, siTiktok, siYoutube } from 'simple-icons';
import { X } from 'lucide-react';
import { CHANNELS, UNSUB_HREF, loadSns, trackClick, type Channel, type Place, type SnsConfig, type SnsKey } from '@/lib/site/social';
import NewsletterForm from './NewsletterForm';
import AegisMark from './AegisMark';
import n from './social.module.css';

// ── glyphs ────────────────────────────────────────────────────────────────────────────────────────────────────
export function ChannelGlyph({ ch, size = 24 }: { ch: Channel; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true as const, focusable: 'false' as const };
  switch (ch) {
    case 'newsletter':
      return (<svg {...common}><rect x="2.5" y="5" width="19" height="14" rx="3" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.9" />
        <path d="m3.5 7 8.5 6.2L20.5 7" fill="none" stroke="#2563EB" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>);
    case 'kakao':
      return (<svg {...common}><rect width="24" height="24" rx="6" fill="#FEE500" />
        <g transform="translate(4.2 4.2) scale(0.65)"><path d={siKakaotalk.path} fill="#000000" fillOpacity="0.85" /></g></svg>);
    case 'youtube':
      return <svg {...common}><path d={siYoutube.path} fill="#FF0000" /></svg>;
    case 'instagram':
      return <svg {...common}><path d={siInstagram.path} fill="#000000" /></svg>;
    case 'tiktok':
      return <svg {...common}><path d={siTiktok.path} fill="#000000" /></svg>;
  }
}

// ── modal ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function Modal({ open, onClose, labelledBy, children, wide = false }: { open: boolean; onClose: () => void; labelledBy: string; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement as HTMLElement | null;
    const f = box.current?.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled]), a[href]');
    (f ?? box.current)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const els = [...box.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex="0"]')];
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    const ov = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = ov; back.current?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className={n.backdrop} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className={`${n.modal} ${wide ? n.modalWide : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1}>
        <button type="button" className={n.close} onClick={onClose} aria-label="닫기"><X size={20} aria-hidden="true" /></button>
        {children}
      </div>
    </div>
  );
}

export function NewsletterModal({ open, onClose, source }: { open: boolean; onClose: () => void; source: string }) {
  return (
    <Modal open={open} onClose={onClose} labelledBy="nl-title">
      <div className={n.nlHead} data-newsletter-modal>
        <p className={n.brandRow}><AegisMark size={22} /> NUKE AEGIS</p>
        <h2 id="nl-title" className={n.nlTitle}>뉴스레터 신청</h2>
        <p className={n.nlSlogan}>세상의 위협을 이해하고, 생존을 준비하다.</p>
        <p className={n.nlTopics}>핵안보 · 전쟁 · 기후위기 · 국제정세 · 재난안전 · 생존정보</p>
        <p className={n.nlLead}>급변하는 세계의 위협과 생존에 필요한 정보를 매일 이메일로 받아보세요.</p>
      </div>
      <NewsletterForm source={source} compact />
      <div className={n.nlFoot}>
        <b>생존은 운이 아니라 시스템이다.</b>
        <span lang="en">GLOBAL NUCLEAR SAFETY &amp; SURVIVAL PLATFORM</span>
      </div>
    </Modal>
  );
}

function KakaoModal({ open, onClose, url }: { open: boolean; onClose: () => void; url: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !url) return;
    let live = true;
    void import('qrcode').then((Q) => Q.toDataURL(url, { margin: 1, width: 220, color: { dark: '#0F172A', light: '#FFFFFF' } })).then((d) => { if (live) setQr(d); }).catch(() => setQr(null));
    return () => { live = false; };
  }, [open, url]);
  return (
    <Modal open={open} onClose={onClose} labelledBy="kk-title">
      <div className={n.kakao} data-kakao-modal>
        <ChannelGlyph ch="kakao" size={40} />
        <h2 id="kk-title" className={n.nlTitle}>카카오톡 채널 추가</h2>
        <p className={n.nlLead}>휴대폰 카메라나 카카오톡으로 QR코드를 스캔하면 NUKE AEGIS 공식 채널로 이동합니다.</p>
        {qr ? <img src={qr} width={220} height={220} alt="NUKE AEGIS 카카오톡 채널 QR코드" className={n.qr} data-kakao-qr /> : <div className={n.qr} aria-hidden="true" />}
        <a className={n.submit} href={url} target="_blank" rel="noopener noreferrer" onClick={() => trackClick('kakao', 'modal')}>채널 페이지 열기<span className="sr-only"> (새 창)</span></a>
        <p className={n.fine}>{url}</p>
      </div>
    </Modal>
  );
}

// ── icon row ──────────────────────────────────────────────────────────────────────────────────────────────────
export function useSns() {
  const [cfg, setCfg] = useState<SnsConfig | null>(null);
  useEffect(() => { let live = true; void loadSns().then((c) => { if (live) setCfg(c); }); return () => { live = false; }; }, []);
  return cfg;
}

const isTouch = () => typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760);

export function SocialIcons({ place, size = 24, showLabels = false, onAfter }: { place: Place; size?: number; showLabels?: boolean; onAfter?: () => void }) {
  const cfg = useSns();
  const [nl, setNl] = useState(false);
  const [kk, setKk] = useState(false);
  const source = typeof window !== 'undefined' ? `${place}:${window.location.pathname}`.slice(0, 120) : place;
  const list = CHANNELS.filter((c) => (c.key === 'newsletter' ? cfg?.newsletter.enabled !== false : cfg?.[c.key as SnsKey]?.enabled !== false));
  const close = useCallback(() => { setNl(false); setKk(false); onAfter?.(); }, [onAfter]);
  return (
    <>
      <ul className={`${n.row} ${showLabels ? n.rowLabels : ''}`} data-social={place}>
        {list.map((c) => {
          const glyph = <ChannelGlyph ch={c.key} size={size} />;
          const label = showLabels ? <span className={n.lbl}>{c.label}</span> : null;
          if (c.key === 'newsletter') {
            return (<li key={c.key}><button type="button" className={n.btn} data-tip={c.tip} aria-label={c.tip} aria-haspopup="dialog" data-channel="newsletter"
              onClick={() => { trackClick('newsletter', place); setNl(true); }}>{glyph}{label}</button></li>);
          }
          const url = cfg?.[c.key as SnsKey]?.url ?? '';
          if (!url) {
            return (<li key={c.key}><button type="button" className={`${n.btn} ${n.pending}`} aria-disabled="true" data-tip={`${c.label} 공식 채널 준비 중`}
              aria-label={`${c.label} — 공식 채널 준비 중`} data-channel={c.key} data-pending>{glyph}{label}</button></li>);
          }
          return (
            <li key={c.key}>
              <a className={n.btn} href={url} target="_blank" rel="noopener noreferrer" data-tip={c.tip} aria-label={`${c.tip} (새 창)`} data-channel={c.key}
                onClick={(e) => { trackClick(c.key, place); if (c.key === 'kakao' && !isTouch()) { e.preventDefault(); setKk(true); } }}>{glyph}{label}</a>
            </li>
          );
        })}
      </ul>
      <NewsletterModal open={nl} onClose={close} source={source} />
      {cfg?.kakao.url ? <KakaoModal open={kk} onClose={close} url={cfg.kakao.url} /> : null}
    </>
  );
}

/** Header: icons on wide screens, one "SNS" button with a menu on narrow ones (명령서 §05). */
// roomy: the icon row needs 1536px in the crowded dashboard header (measured); other headers fit it from 1280px
export function SocialHeader({ roomy = false }: { roomy?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node) && !document.querySelector('[role="dialog"]')) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) setOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className={`${n.header} ${roomy ? n.roomy : ''}`} ref={wrap} data-social-header>
      <div className={n.wide}><SocialIcons place="header" /></div>
      <div className={n.narrow}>
        <button type="button" className={n.menuBtn} aria-expanded={open} aria-controls="sns-menu" onClick={() => setOpen((v) => !v)} data-social-menu-btn>
          <ChannelGlyph ch="newsletter" size={20} /><span>소식 받기</span>
        </button>
        {open && <div id="sns-menu" className={n.menu} data-social-menu><SocialIcons place="menu" showLabels /></div>}
      </div>
    </div>
  );
}

/** 최종 푸터 (명령서 §19). `children` = page-specific fine print (data sources, attribution). */
export function SiteFooter({ children }: { children?: ReactNode }) {
  const [nl, setNl] = useState(false);
  const year = new Date().getFullYear();
  return (
    <footer className={n.footer} data-site-footer>
      <SocialIcons place="footer" size={26} />
      <nav className={n.fnav} aria-label="사이트 정보">
        <a href="/privacy/">개인정보처리방침</a><span aria-hidden="true">|</span>
        <a href="/terms/">이용약관</a><span aria-hidden="true">|</span>
        <button type="button" onClick={() => { trackClick('newsletter', 'footer'); setNl(true); }} data-footer-newsletter>뉴스레터 신청</button><span aria-hidden="true">|</span>
        <a href={UNSUB_HREF}>구독 해지</a>
      </nav>
      <div className={n.fbrand}>
        <b><AegisMark size={20} /> NUKE AEGIS</b>
        <span lang="en">GLOBAL NUCLEAR SAFETY &amp; SURVIVAL PLATFORM</span>
        <b className={n.fslogan}>생존은 운이 아니라 시스템이다.</b>
        <small suppressHydrationWarning>© {year} NUKE AEGIS. All Rights Reserved.</small>
      </div>
      {children}
      <NewsletterModal open={nl} onClose={() => setNl(false)} source={typeof window !== 'undefined' ? `footer:${window.location.pathname}` : 'footer'} />
    </footer>
  );
}
