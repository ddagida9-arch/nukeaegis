'use client';
// 10 생존 자료실 (명령서 §15): 20 documents — PDF (made in this browser), print view, mobile reading.
import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import Safe72Shell from './Safe72Shell';
import DocButton from './DocButton';
import { Head, MetaBox } from './ui';
import { DOCS, type Doc } from '@/lib/safe72/library';
import { logDownload } from '@/lib/safe72/store';
import s from './safe72.module.css';

function DocView({ d }: { d: Doc }) {
  return (
    <div data-doc-view={d.id}>
      {d.sections.map((sec) => (
        <div key={sec.h} style={{ marginTop: 12 }}>
          <h3 className={s.h3}>{sec.h}</h3>
          {sec.items && <ul className={s.ul} style={sec.check ? { listStyle: '"☐  "' } : undefined}>{sec.items.map((x) => <li key={x}>{x}</li>)}</ul>}
          {sec.blanks && <ul className={s.ul}>{sec.blanks.map((x) => <li key={x}>{x}: ______________________</li>)}</ul>}
          {sec.table && <div className={s.scrollX}><table className={s.table}><thead><tr>{sec.table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{sec.table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={{ height: 28 }}>{c}</td>)}</tr>)}</tbody></table></div>}
        </div>
      ))}
      <MetaBox m={d.meta} />
    </div>
  );
}

export default function Library() {
  const [open, setOpen] = useState<string | null>(null);
  const [printing, setPrinting] = useState<string | null>(null);
  useEffect(() => { const h = location.hash.slice(1); if (DOCS.some((d) => d.id === h)) setOpen(h); }, []);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 60);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);
  return (
    <Safe72Shell page="library">
      <Head eyebrow="10 · 생존 자료실" title="생존 자료실 — 무료 자료 20종" lead="모든 자료는 SAFE72가 공식 자료를 바탕으로 직접 만든 양식입니다. PDF는 이 브라우저에서 만들어지며(한글 깨짐 방지), 인쇄·모바일 열람이 됩니다." />
      <p className={s.note}>오프라인: 한 번 열어 둔 자료실 페이지는 앱 설치(홈 화면에 추가) 후 인터넷 없이 다시 열 수 있습니다. 내려받은 PDF는 기기에 저장되어 언제든 열립니다.</p>
      {printing ? (
        <div className={s.card} data-print-view><h1 className={s.h1}>{DOCS.find((d) => d.id === printing)!.title}</h1><DocView d={DOCS.find((d) => d.id === printing)!} /></div>
      ) : (
        <div className={s.grid3}>
          {DOCS.map((d) => (
            <article key={d.id} id={d.id} className={s.card} data-doc={d.id} style={{ scrollMarginTop: 80 }}>
              <p className={s.eyebrow}>{String(d.no).padStart(2, '0')}</p>
              <h2 className={s.h3}>{d.title}</h2>
              {d.desc && <p className={s.dim}>{d.desc}</p>}
              <div className={s.row} style={{ marginTop: 8 }}>
                <DocButton id={d.id} label="PDF" small />
                <button type="button" className={`${s.btn2} ${s.btnSm}`} onClick={() => { logDownload(d.id); setPrinting(d.id); }} data-print={d.id}><Printer size={14} aria-hidden="true" />인쇄</button>
                <button type="button" className={`${s.btn2} ${s.btnSm}`} aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)} data-open={d.id}>{open === d.id ? '접기' : '보기'}</button>
              </div>
              {open === d.id && <DocView d={d} />}
            </article>
          ))}
        </div>
      )}
    </Safe72Shell>
  );
}
