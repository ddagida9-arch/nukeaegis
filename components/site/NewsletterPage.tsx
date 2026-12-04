'use client';
// /newsletter — 뉴스레터 신청 (same form as the popup), 12 content areas, 구독 해지 / 개인정보 삭제 요청.
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import SitePage, { s } from './SitePage';
import NewsletterForm from '@/components/brand/NewsletterForm';
import { site } from '@/lib/site/siteApi';
import { SITE_OFF } from '@/lib/site/config';

const AREAS: [string, string, string][] = [
  ['01', '핵안보', 'NUCLEAR SECURITY'], ['02', '전쟁', 'WAR & CONFLICT'], ['03', '기후위기', 'CLIMATE CRISIS'], ['04', '국제정세', 'GEOPOLITICS'],
  ['05', '재난안전', 'DISASTER SAFETY'], ['06', '생존정보', 'SURVIVAL INFORMATION'], ['07', '화생방 대응', 'CBRN SAFETY'],
  ['08', '핵대피시설 및 핵벙커', 'SHELTER & BUNKER'], ['09', '생존기술 및 생존장비', 'SURVIVAL TECHNOLOGY'], ['10', '글로벌 생존정책', 'GLOBAL PREPAREDNESS'],
  ['11', '연구보고서 및 전문교육', 'RESEARCH & EDUCATION'], ['12', 'NUKE AEGIS NEWS', ''],
];

export default function NewsletterPage() {
  const [del, setDel] = useState('');
  const [delRes, setDelRes] = useState<string | null>(null);
  const requestDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    try { const r = await site.deleteRequest(del.trim()); setDelRes(r.message + (r.mail_mode === 'outbox' ? ' (테스트 모드: 메일은 관리자 발송함에만 기록됩니다)' : '')); }
    catch (x) { setDelRes((x as Error).message); }
  };
  return (
    <SitePage subtitle="뉴스레터">
      <header>
        <p className={s.muted} style={{ margin: '0 0 4px', fontWeight: 700, color: 'var(--d-active)' }}>NUKE AEGIS</p>
        <h1 style={{ margin: '0 0 6px', fontSize: 28 }}>뉴스레터 신청</h1>
        <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>세상의 위협을 이해하고, 생존을 준비하다.</p>
        <p className={s.muted} style={{ margin: '6px 0 0' }}>급변하는 세계의 위협과 생존에 필요한 정보를 매일 이메일로 받아보세요. 신청 후 확인 메일의 링크를 열고 [신청 확인]을 눌러야 완료됩니다.</p>
      </header>
      <section className={s.panel} aria-label="뉴스레터 신청"><NewsletterForm source="page:/newsletter" /></section>
      <section className={s.panel} aria-labelledby="areas-t">
        <h2 id="areas-t" style={{ margin: '0 0 10px', fontSize: 18 }}>다루는 분야</h2>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))' }}>
          {AREAS.map(([no, ko, en]) => <li key={no} style={{ fontSize: 14 }}><b style={{ color: 'var(--d-active)', fontVariantNumeric: 'tabular-nums' }}>{no}</b> {ko} {en && <small className={s.muted} lang="en">{en}</small>}</li>)}
        </ul>
        <p className={s.fine} style={{ marginTop: 10 }}>모든 기사에 출처와 원문 링크, 실제 사건 발생일을 표시하고 사실·분석·의견·전망을 구분합니다. 관리자가 검토·승인한 내용만 발송합니다. 뉴스레터는 공식 재난경보가 아닙니다.</p>
      </section>
      <section className={s.panel} id="unsubscribe">
        <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>구독 해지 · 개인정보 삭제</h2>
        <p className={s.muted} style={{ margin: '0 0 8px', fontSize: 14 }}>모든 뉴스레터 메일 아래 링크로 바로 해지할 수 있고, 웹에서는 <a href="/newsletter/unsubscribe/" style={{ color: 'var(--d-active)' }}>구독 해지</a>에서 이메일 인증 링크로 해지합니다. 로그인·사유 입력은 필요 없습니다. 해지하면 이메일 주소는 바로 지워집니다.</p>
        <p className={s.muted} style={{ margin: '0 0 8px', fontSize: 14 }}>남은 동의 기록(암호화된 식별값)까지 모두 지우려면 이메일을 입력하세요. 확인 메일의 링크를 누르면 삭제됩니다.</p>
        <form onSubmit={requestDelete} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input className={s.inp} type="email" value={del} onChange={(e) => setDel(e.target.value)} placeholder="email@example.com" aria-label="삭제할 이메일" style={{ flex: 1, minWidth: 200 }} disabled={SITE_OFF} />
          <button type="submit" className={s.btn} disabled={SITE_OFF}><Trash2 size={15} aria-hidden="true" /> 삭제 요청</button>
        </form>
        {delRes && <p className={s.fine} role="status">{delRes}</p>}
      </section>
    </SitePage>
  );
}
