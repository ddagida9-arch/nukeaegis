'use client';
// 공식 재난문자·경보 알림 — choose regions, read recent official messages (source + issue time on every item),
// and turn on push notifications for those regions. This page never creates an alert: it relays 행정안전부 긴급재난문자.
import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Info, Plus, RefreshCcw, Send, X } from 'lucide-react';
import SafetyShell from '@/components/safety/SafetyShell';
import ReadAloud from '@/components/safety/ReadAloud';
import s from '@/components/safety/safety.module.css';
import { req } from '@/lib/monitor/client';
import { usePrefs } from '@/lib/prefs/usePrefs';

const SIDO = ['서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도',
  '충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도', '경상남도', '제주특별자치도'];
const KEY = 'nuke-aegis-alert-regions';
type Item = { id: number; title: string; body: string; area: string; level: string | null; issued_at: string; collected_at: string; source: string; provider: string; license: string | null };
type Feed = { items: Item[]; source: { name: string; provider: string; configured: boolean; last_success_at: string | null; last_status: string | null; last_error: string | null }; note: string | null; notice: string };
type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on' | 'busy';

const kst = (iso: string | null) => (iso ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—');
const LEVEL_COLOR: Record<string, string> = { 위급재난: '#ff8b9a', 긴급재난: '#ffb547', 안전안내: '#64c7ff' };
const b64ToU8 = (b: string) => {
  const raw = atob((b + '='.repeat((4 - (b.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export default function AlertsApp() {
  const [p] = usePrefs();
  const [regions, setRegions] = useState<string[]>([]);
  const [sido, setSido] = useState(SIDO[0]);
  const [sgg, setSgg] = useState('');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [push, setPush] = useState<PushState>('off');
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [subRegions, setSubRegions] = useState<string[]>([]);

  useEffect(() => {
    try { setRegions(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* */ }
  }, []);
  const save = (r: string[]) => { setRegions(r); try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* */ } };

  const load = useCallback(async () => {
    setErr(null);
    try {
      setFeed(await req<Feed>(`/alerts/disaster?hours=168&regions=${encodeURIComponent(regions.join(','))}`));
    } catch (e) {
      setErr((e as { status?: number }).status === 503 ? '이 사이트는 서버 기능이 꺼져 있어 재난문자를 불러올 수 없습니다.' : `재난문자를 불러오지 못했습니다: ${(e as Error).message}`);
    }
  }, [regions]);
  useEffect(() => { void load(); }, [load]);

  // push support + current subscription
  const registration = async () => (await navigator.serviceWorker.getRegistration('/')) ?? (await navigator.serviceWorker.register('/sw.js', { scope: '/' }));
  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setPush(ios && !standalone ? 'ios-install' : 'unsupported'); return; }
      if (Notification.permission === 'denied') { setPush('denied'); return; }
      try {
        const sub = await (await registration()).pushManager.getSubscription();
        if (!sub) { setPush('off'); return; }
        const st = await req<{ subscribed: boolean; regions: string[] }>('/alerts/push/status', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
        setPush(st.subscribed ? 'on' : 'off');
        setSubRegions(st.regions);
      } catch { setPush('off'); }
    })();
  }, []);

  const subscribe = async () => {
    if (!regions.length) { setPushMsg('알림 받을 지역을 먼저 하나 이상 추가하세요.'); return; }
    setPush('busy');
    setPushMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setPush(perm === 'denied' ? 'denied' : 'off'); setPushMsg('알림 권한이 허용되지 않았습니다.'); return; }
      const { publicKey } = await req<{ publicKey: string }>('/alerts/push/key');
      const reg = await registration();
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) }));
      const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const r = await req<{ regions: string[]; privacy: string }>('/alerts/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: { endpoint: j.endpoint, keys: j.keys }, regions, lang: 'ko' }) });
      setSubRegions(r.regions);
      setPush('on');
      setPushMsg(`알림을 켰습니다: ${r.regions.join(', ')}. ${r.privacy}`);
    } catch (e) {
      setPush('off');
      setPushMsg(`알림을 켜지 못했습니다: ${(e as Error).message}`);
    }
  };
  const unsubscribe = async () => {
    setPush('busy');
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      if (sub) {
        await req('/alerts/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => null);
        await sub.unsubscribe();
      }
      setPush('off');
      setSubRegions([]);
      setPushMsg('알림을 껐습니다. 서버에 저장된 알림 주소도 지웠습니다.');
    } catch (e) {
      setPush('on');
      setPushMsg(`알림을 끄지 못했습니다: ${(e as Error).message}`);
    }
  };
  const test = async () => {
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      if (!sub) return;
      await req('/alerts/push/test', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
      setPushMsg('시험 알림을 보냈습니다. 몇 초 안에 기기 알림으로 와야 합니다.');
    } catch (e) {
      setPushMsg((e as Error).message);
    }
  };

  const add = () => {
    const r = `${sido}${sgg.trim() ? ' ' + sgg.trim().replace(/\s+/g, ' ') : ''}`;
    if (!regions.includes(r) && regions.length < 20) save([...regions, r]);
    setSgg('');
  };
  const changed = push === 'on' && regions.join('|') !== subRegions.join('|');

  return (
    <SafetyShell page="alerts">
      <div>
        <h1 className={s.h1}>공식 재난문자 · 경보 알림</h1>
        <p className={s.lead}>{p.easy ? '정부가 보낸 재난문자를 내 지역만 골라서 보여 주고, 알림으로도 보내 줘요. 이 앱이 경보를 만들지는 않아요.'
          : '행정안전부 긴급재난문자를 고른 지역만 모아 보여 주고, 휴대폰 푸시 알림으로도 전달합니다. 모든 알림에 출처와 발송 시각이 붙으며, 이 앱은 경보를 직접 만들지 않습니다.'}</p>
      </div>

      <section className={s.card} aria-label="알림 받을 지역">
        <h2><Plus size={20} aria-hidden="true" /> 알림 받을 지역</h2>
        <div className={s.grid2}>
          <label className={s.field}>시·도<select value={sido} onChange={(e) => setSido(e.target.value)} data-alert-sido>{SIDO.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className={s.field}>시·군·구 (선택, 비우면 시·도 전체)<input value={sgg} onChange={(e) => setSgg(e.target.value)} placeholder="예: 강남구, 수원시" maxLength={20} data-alert-sgg /></label>
        </div>
        <div className={s.row}><button type="button" className={s.btn} onClick={add} disabled={regions.length >= 20} data-alert-add><Plus size={16} aria-hidden="true" /> 지역 추가</button></div>
        {regions.length > 0 ? (
          <ul className={s.chips} style={{ listStyle: 'none', padding: 0 }} data-alert-regions>
            {regions.map((r) => <li key={r} className={s.chip}>{r}<button type="button" aria-label={`${r} 빼기`} onClick={() => save(regions.filter((x) => x !== r))}><X size={14} aria-hidden="true" /></button></li>)}
          </ul>
        ) : <p className={s.muted}>지역을 고르지 않으면 전국 재난문자를 보여 줍니다.</p>}
        <p className={s.fine}>시·도를 고르면 그 안의 시·군·구 문자도 함께 받습니다. 지역 목록은 이 기기에 저장됩니다.</p>
      </section>

      <section className={s.card} aria-label="푸시 알림">
        <h2><BellRing size={20} aria-hidden="true" /> 휴대폰 알림</h2>
        {push === 'unsupported' && <p className={s.note}>이 브라우저는 웹 푸시 알림을 지원하지 않습니다. 최신 Chrome·Edge·Samsung Internet·Firefox를 쓰세요.</p>}
        {push === 'ios-install' && <p className={s.note}>iPhone·iPad는 이 사이트를 홈 화면에 추가한 뒤(공유 → 홈 화면에 추가) 그 앱에서 알림을 켤 수 있습니다 (iOS 16.4 이상).</p>}
        {push === 'denied' && <p className={s.note}>알림 권한이 차단되어 있습니다. 브라우저 주소창의 사이트 설정에서 알림을 허용한 뒤 다시 시도하세요.</p>}
        {(push === 'off' || push === 'busy') && (
          <div className={s.row}><button type="button" className={s.btnPri} onClick={subscribe} disabled={push === 'busy'} data-push-on><Bell size={18} aria-hidden="true" /> 알림 켜기</button></div>
        )}
        {push === 'on' && (
          <>
            <p className={s.ok} data-push-state="on">알림 켜짐 — {subRegions.join(', ')}</p>
            <div className={s.row}>
              {changed && <button type="button" className={s.btnPri} onClick={subscribe}>지역 변경 저장</button>}
              <button type="button" className={s.btn} onClick={test} data-push-test><Send size={16} aria-hidden="true" /> 시험 알림 받기</button>
              <button type="button" className={s.btn} onClick={unsubscribe} data-push-off><BellOff size={16} aria-hidden="true" /> 알림 끄기</button>
            </div>
          </>
        )}
        {pushMsg && <p className={s.muted} role="status">{pushMsg}</p>}
        <p className={s.fine}><Info size={13} aria-hidden="true" /> 이 알림은 보조 수단입니다. 휴대폰의 재난문자(긴급재난문자 수신) 설정은 끄지 마세요. 서버에는 브라우저 알림 주소와 고른 지역 이름만 저장되고, 위치·계정은 저장하지 않습니다.</p>
      </section>

      <section className={s.card} aria-label="최근 재난문자">
        <div className={s.row} style={{ justifyContent: 'space-between' }}>
          <h2><BellRing size={20} aria-hidden="true" /> 최근 7일 재난문자 {feed ? `${feed.items.length}건` : ''}</h2>
          <div className={s.row}>
            {feed && feed.items.length > 0 && <ReadAloud text={() => feed.items.slice(0, 3).map((i) => `${i.level ?? ''} ${i.area}. ${i.body}`).join(' ')} label="최근 3건 읽어 주기" />}
            <button type="button" className={s.iconBtn} onClick={load} aria-label="새로 고침"><RefreshCcw size={18} aria-hidden="true" /></button>
          </div>
        </div>
        {err && <p className={s.err} role="alert">{err}</p>}
        {feed?.note && <p className={s.note} data-alert-unconfigured>{feed.note}</p>}
        {feed && feed.source.configured && feed.source.last_status && feed.source.last_status !== 'ok' && (
          <p className={s.note}>마지막 수집이 실패했습니다 ({feed.source.last_status}). 목록이 최신이 아닐 수 있습니다. 마지막 성공: {kst(feed.source.last_success_at)}</p>
        )}
        {feed && feed.items.length === 0 && !feed.note && <p className={s.muted}>고른 지역에 최근 7일 동안 재난문자가 없습니다.</p>}
        <ul className={s.list} data-alert-list>
          {feed?.items.map((i) => (
            <li key={i.id}>
              <div className={s.row}>
                <span className={s.badge} style={{ ['--bc' as string]: LEVEL_COLOR[i.level ?? ''] ?? '#9dafc7' }}>{i.level ?? '재난문자'}</span>
                <b>{i.area}</b>
              </div>
              <span style={{ whiteSpace: 'pre-wrap' }}>{i.body}</span>
              <span className={s.fine}>발송 {kst(i.issued_at)} · 출처 {i.source} ({i.provider}){i.license ? ` · ${i.license}` : ''}</span>
            </li>
          ))}
        </ul>
        {feed && <p className={s.fine}>{feed.notice}</p>}
      </section>
    </SafetyShell>
  );
}
