'use client';
// GLOBAL WATCH 글로벌 재난·안보 관제 — 관제 대시보드의 네 번째 서브메뉴.
// GLOBAL WATCH는 별도 Vercel 사이트(자체 수집 서버: USGS·GDACS·NASA EONET·WHO·ACLED·뉴스 RSS)라서
// 여기서는 그 화면을 그대로 품고(iframe), 언어·테마만 넘겨 줍니다. 주소는 aegis-config.js의 globalWatchUrl로 바꿀 수 있습니다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import DashShell, { useDashTheme } from '../DashShell';
import s from '../dash.module.css';
import g from './gw.module.css';

const DEFAULT_URL = 'https://global-watch-rho.vercel.app/';
// NUKE AEGIS 번역 코드 → GLOBAL WATCH 언어 코드 (GLOBAL WATCH에 없는 언어는 영어로)
const GW_LANGS = ['ko', 'en', 'ja', 'zh', 'zh-TW', 'es', 'fr', 'de', 'ru', 'pt', 'it', 'ar', 'hi', 'vi', 'th', 'id', 'tr', 'pl', 'nl', 'uk'];
function gwLang(code: string | null | undefined): string {
  if (!code) return 'ko';
  if (code === 'zh-CN') return 'zh';
  if (GW_LANGS.includes(code)) return code;
  const base = code.split('-')[0];
  return GW_LANGS.includes(base) ? base : 'en';
}
function baseUrl(): string {
  try {
    const u = (window as unknown as { AEGIS_CONFIG?: { globalWatchUrl?: string } }).AEGIS_CONFIG?.globalWatchUrl;
    if (u && /^https:\/\//.test(u)) return u.endsWith('/') ? u : u + '/';
  } catch { /* no config */ }
  return DEFAULT_URL;
}
function currentLang(): string {
  try {
    const api = (window as unknown as { AegisI18n?: { get: () => string } }).AegisI18n;
    if (api) return api.get();
    return localStorage.getItem('aegis-lang') || 'ko';
  } catch { return 'ko'; }
}

const ITEMS = [
  ['USGS', '규모 4.5 이상 지진'], ['GDACS', '재난경보 최대 200건'], ['NASA EONET', '산불·화산·폭풍'],
  ['WHO', '감염병 발생 소식'], ['ACLED', '무력충돌·공습·시위 (키 설정 시)'], ['뉴스 6곳', '연합뉴스·BBC·Al Jazeera 등'],
];

export default function GlobalWatchDash() {
  const { theme, toggle } = useDashTheme('dark');
  const [lang, setLang] = useState('ko');
  const [base, setBase] = useState(DEFAULT_URL);
  const [state, setState] = useState<'loading' | 'ready' | 'slow'>('loading');
  const [nonce, setNonce] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setBase(baseUrl());
    setLang(gwLang(currentLang()));
    // 사이트 언어를 바꾸면 GLOBAL WATCH 언어도 따라갑니다.
    const mo = new MutationObserver(() => setLang(gwLang(document.documentElement.getAttribute('data-aegis-lang'))));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-aegis-lang'] });
    return () => mo.disconnect();
  }, []);

  const src = useMemo(() => `${base}?lang=${encodeURIComponent(lang)}&from=nukeaegis`, [base, lang]);
  useEffect(() => {
    setState('loading');
    const t = setTimeout(() => setState((st) => (st === 'loading' ? 'slow' : st)), 15000);
    return () => clearTimeout(t);
  }, [src, nonce]);

  const sub = (
    <div className={g.bar}>
      <span className={g.title}><b>GLOBAL WATCH</b> 글로벌 재난·안보 종합관제</span>
      <ul className={g.chips} aria-label="수집 출처">
        {ITEMS.map(([k, v]) => <li key={k} title={v}><b>{k}</b><small>{v}</small></li>)}
      </ul>
      <span className={s.spacer} />
      <button type="button" className={g.btn} onClick={() => setNonce((n) => n + 1)} title="GLOBAL WATCH 다시 불러오기">
        <RefreshCw size={15} aria-hidden="true" />새로고침
      </button>
      <a className={g.btn} href={src} target="_blank" rel="noopener" title="GLOBAL WATCH를 새 창에서 전체 화면으로 열기">
        <ExternalLink size={15} aria-hidden="true" />새 창으로 열기
      </a>
    </div>
  );

  return (
    <DashShell active="globalwatch" theme={theme} onTheme={toggle} sub={sub} subtitle="GLOBAL WATCH · 글로벌 재난·안보 종합관제">
      <main className={g.wrap}>
        <iframe
          key={nonce}
          ref={frame}
          className={g.frame}
          src={src}
          title="GLOBAL WATCH 글로벌 재난·안보 종합관제"
          loading="eager"
          allow="geolocation; fullscreen; clipboard-write"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setState('ready')}
        />
        {state !== 'ready' && (
          <div className={g.overlay} role="status" aria-live="polite">
            {state === 'loading'
              ? <p>GLOBAL WATCH 불러오는 중…</p>
              : <>
                  <p>GLOBAL WATCH가 아직 열리지 않았습니다. 인터넷 연결을 확인하거나 새 창으로 열어 보세요.</p>
                  <p><a className={g.btn} href={src} target="_blank" rel="noopener"><ExternalLink size={15} aria-hidden="true" />새 창으로 열기</a></p>
                </>}
          </div>
        )}
      </main>
    </DashShell>
  );
}
