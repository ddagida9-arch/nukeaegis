'use client';
// One button that makes a SAFE72 자료실 PDF in the browser and downloads it.
import { useState } from 'react';
import { Download } from 'lucide-react';
import { DOCS } from '@/lib/safe72/library';
import { logDownload } from '@/lib/safe72/store';
import s from './safe72.module.css';

export default function DocButton({ id, label, small }: { id: string; label?: string; small?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const d = DOCS.find((x) => x.id === id);
  if (!d) return null;
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const { docBlocks, toPdf, download } = await import('@/lib/safe72/pdf');
      download(await toPdf(docBlocks(d), d.title), `SAFE72_${String(d.no).padStart(2, '0')}_${d.title.replace(/\s+/g, '_')}.pdf`);
      logDownload(d.id);
    } catch { setErr('PDF를 만들지 못했습니다. 인쇄 보기에서 "PDF로 저장"을 쓰세요.'); } finally { setBusy(false); }
  };
  return (
    <span style={{ display: 'inline-grid', gap: 4 }}>
      <button type="button" className={`${s.btn2} ${small ? s.btnSm : ''}`} onClick={go} disabled={busy} data-doc-pdf={id}>
        <Download size={16} aria-hidden="true" />{busy ? '만드는 중…' : label ?? `${d.title} PDF`}
      </button>
      {err && <small role="alert" className={s.dim}>{err}</small>}
    </span>
  );
}
