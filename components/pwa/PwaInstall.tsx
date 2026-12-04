'use client';
// Registers the site-wide service worker and offers "install to home screen":
// - Chrome / Edge / Samsung Internet (Android, desktop): the browser's beforeinstallprompt → our 설치 button.
// - iPhone / iPad Safari: no install event exists, so a one-line hint (공유 → 홈 화면에 추가).
// Hidden when already running as an installed app, inside an iframe, or after the user closed it (14 days).
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import styles from './pwa.module.css';

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const KEY = 'nuke-aegis-install-dismissed';
const QUIET_DAYS = 14;

function dismissedRecently() {
  try {
    const t = Number(localStorage.getItem(KEY) || 0);
    return Date.now() - t < QUIET_DAYS * 86400_000;
  } catch {
    return false;
  }
}
function remember() {
  try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ }
}
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: minimal-ui)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function isIos() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export default function PwaInstall() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const path = usePathname() || '/';
  const cls = path.startsWith('/monitor') ? `${styles.bar} ${styles.overTabs}` : styles.bar;   // /monitor has a fixed bottom tab bar on phones

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => { /* site still works without it */ });
    }
    if (isStandalone() || window.self !== window.top) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();               // keep the browser's own mini-infobar from racing ours
      if (!dismissedRecently()) setEvt(e as BIPEvent);
    };
    const onInstalled = () => { setEvt(null); setIos(false); setMsg('NUKE AEGIS가 설치되었습니다. 홈 화면이나 앱 목록에서 열 수 있습니다.'); setTimeout(() => setMsg(null), 6000); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    if (isIos() && !dismissedRecently()) {
      const t = setTimeout(() => setIos(true), 4000);
      return () => { clearTimeout(t); window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
    }
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  const close = () => { remember(); setEvt(null); setIos(false); };
  const install = async () => {
    if (!evt) return;
    const e = evt;
    setEvt(null);                       // a prompt event can be used only once
    try {
      await e.prompt();
      const { outcome } = await e.userChoice;
      if (outcome === 'dismissed') remember();
    } catch {
      setMsg('설치 창을 열지 못했습니다. 브라우저 메뉴의 "앱 설치" 또는 "홈 화면에 추가"를 사용하세요.');
      setTimeout(() => setMsg(null), 8000);
    }
  };

  if (msg) return <div className={cls} role="status" data-pwa="message"><span>{msg}</span></div>;
  if (evt) {
    return (
      <div className={cls} role="dialog" aria-label="앱 설치" data-pwa="install">
        <img src="/icons/icon-192.png" alt="" width={32} height={32} />
        <span><b>NUKE AEGIS 앱 설치</b>홈 화면에서 바로 열고, 상황실은 연결이 끊겨도 열립니다.</span>
        <button type="button" className={styles.pri} onClick={install}>설치</button>
        <button type="button" onClick={close} aria-label="닫기">닫기</button>
      </div>
    );
  }
  if (ios) {
    return (
      <div className={cls} role="dialog" aria-label="홈 화면에 추가" data-pwa="ios">
        <img src="/icons/icon-192.png" alt="" width={32} height={32} />
        <span><b>홈 화면에 추가</b>Safari 아래쪽의 공유 버튼(□↑) → &lsquo;홈 화면에 추가&rsquo;를 누르세요.</span>
        <button type="button" onClick={close} aria-label="닫기">닫기</button>
      </div>
    );
  }
  return null;
}
