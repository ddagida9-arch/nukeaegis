'use client';
// 11 AI 생존 컨설턴트 (명령서 §16). Two clearly separated modes:
//  - 규칙 기반 안내 (always): lib/safe72/consultant.ts — SAFE72's own sourced content, no AI model.
//  - AI 상담 (server edition only, when the operator has allowed external AI): POST /api/monitor/safe72/consult →
//    FastAPI calls the AI provider with the key kept on the server. When unavailable the page says so; it never pretends.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import Safe72Shell from './Safe72Shell';
import { Head } from './ui';
import { consult, URGENT_LINES, type Reply } from '@/lib/safe72/consultant';
import { IS_STATIC } from '@/lib/site/config';
import { operatorData, type Faq } from '@/lib/safe72/cms';
import s from './safe72.module.css';

type Msg = { who: 'u' | 'a'; text?: string; reply?: Reply; mode?: 'rule' | 'ai' };
const EXAMPLES = ['4명 가족 7일 물은 얼마나 필요해요?', '아이와 어르신이 있는데 배낭에 뭘 넣어요?', '예산 10만원으로 무엇부터 사요?', '핵 경보가 울리면 어디로 가요?', '정전 대비는?', '대피소 찾는 법'];

export default function Consultant() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [ai, setAi] = useState<'checking' | 'on' | 'off'>(IS_STATIC ? 'off' : 'checking');
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  useEffect(() => { void operatorData('faqs', 'faq').then((f) => setFaqs(Array.isArray(f) ? f.filter((x) => x && typeof x.q === 'string' && typeof x.a === 'string') : [])); }, []);
  useEffect(() => {
    if (IS_STATIC) return;
    fetch('/api/monitor/safe72/consult/status', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : { ai: false })).then((j: { ai?: boolean }) => setAi(j.ai ? 'on' : 'off')).catch(() => setAi('off'));
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs]);
  const ask = async (text: string) => {
    const t = text.trim().slice(0, 300);
    if (!t) return;
    setQ('');
    const rule = consult(t);
    if (useAi && ai === 'on' && !rule.urgent) {
      setMsgs((m) => [...m, { who: 'u', text: t }]); setBusy(true);
      try {
        const r = await fetch('/api/monitor/safe72/consult', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: t }), signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as { answer: string; sources?: string[] };
        setMsgs((m) => [...m, { who: 'a', mode: 'ai', reply: { urgent: false, title: 'AI 상담 답변', lines: j.answer.split('\n').filter(Boolean), links: [], sources: j.sources ?? [] } }]);
      } catch {
        setMsgs((m) => [...m, { who: 'a', mode: 'rule', reply: { ...rule, title: `AI 응답 실패 — 규칙 기반 안내로 답합니다 · ${rule.title}` } }]);
      } finally { setBusy(false); }
      return;
    }
    setMsgs((m) => [...m, { who: 'u', text: t }, { who: 'a', mode: 'rule', reply: rule }]);
  };
  return (
    <Safe72Shell page="consultant">
      <Head eyebrow="11 · AI 생존 컨설턴트" title="생존 준비 상담" lead="내 상황에 맞는 배낭 구성, 가족별 대비, 재난 유형별 준비, 예산, 물·식량 비축, 물품 사용법, 대피시설 찾기를 물어보세요." />
      <div className={s.warn} role="note" data-urgent-note><b>긴급 상황이라면</b> — {URGENT_LINES.join(' ')}</div>
      <div className={s.card} data-ai-mode={ai}>
        <b>상담 방식</b>
        <p style={{ margin: '6px 0' }}>
          {ai === 'on' ? 'AI 상담을 쓸 수 있습니다(운영자가 외부 AI를 켰습니다). 답변은 공식 재난안전 자료를 우선 참조하도록 설정되어 있지만 틀릴 수 있습니다.'
            : ai === 'checking' ? 'AI 연결 상태를 확인하는 중…'
              : '현재 AI가 연결되어 있지 않습니다. 아래 답변은 SAFE72의 공식 출처 기반 콘텐츠에서 찾아 주는 “규칙 기반 안내”이며 AI가 아닙니다.'}
        </p>
        {ai === 'on' && <label className={s.chk}><input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} data-use-ai />AI 상담 사용 (질문이 서버의 AI 제공자에게 전송됩니다 · 개인정보를 적지 마세요)</label>}
      </div>
      <div className={s.chat} style={{ margin: '16px 0' }} aria-live="polite" data-chat>
        {!msgs.length && <div className={s.row}>{EXAMPLES.map((e) => <button key={e} type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => void ask(e)} data-example>{e}</button>)}</div>}
        {msgs.map((m, i) => m.who === 'u' ? <div key={i} className={s.msgU}>{m.text}</div> : (
          <div key={i} className={s.msgA} data-reply={m.mode}>
            <span className={`${s.tag} ${m.mode === 'ai' ? s.tagGold : ''}`}>{m.mode === 'ai' ? 'AI 답변' : '규칙 기반 안내 (AI 아님)'}</span>
            <p style={{ fontWeight: 700, margin: '8px 0 4px' }}>{m.reply!.title}</p>
            <ul className={s.ul}>{m.reply!.lines.map((l) => <li key={l} style={m.reply!.urgent && URGENT_LINES.includes(l) ? { color: 'var(--s-orange)', fontWeight: 600 } : undefined}>{l}</li>)}</ul>
            {m.reply!.links.length > 0 && <div className={s.row}>{m.reply!.links.map((l) => <Link key={l.href} href={l.href} className={`${s.btn2} ${s.btnSm}`}>{l.label}</Link>)}</div>}
            {m.reply!.sources.length > 0 && <p className={s.dim} style={{ marginTop: 6 }}>출처: {m.reply!.sources.join(' · ')}</p>}
          </div>
        ))}
        {busy && <div className={s.msgA}>답변을 만드는 중…</div>}
        <div ref={end} />
      </div>
      <form className={`${s.row} ${s.noPrint}`} onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
        <label style={{ flex: '1 1 260px' }}><span className="visually-hidden" style={{ position: 'absolute', left: -9999 }}>질문</span>
          <input className={s.input} style={{ width: '100%' }} value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="예: 반려견이 있는데 무엇을 준비해요?" data-ask /></label>
        <button type="submit" className={s.btn} disabled={busy} data-send>보내기</button>
      </form>
      {faqs.length > 0 && <section className={s.section} data-faq><h2 className={s.h2}>자주 묻는 질문</h2>{faqs.map((f) => <details key={f.q} className={s.card} style={{ marginBottom: 8 }}><summary style={{ cursor: 'pointer', fontWeight: 600 }}>{f.q}</summary><p>{f.a}</p></details>)}</section>}
      <p className={s.dim} style={{ marginTop: 8 }}>질문 내용은 저장하지 않습니다(규칙 기반 안내는 이 브라우저 안에서만 처리).</p>
    </Safe72Shell>
  );
}
