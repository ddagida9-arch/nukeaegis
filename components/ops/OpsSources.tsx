'use client';
// Data sources of one module with their classified connection state, last successful update and licence.
// "자료 없음 (미연결)" is shown explicitly instead of an empty layer that could look like "nothing happening".
import { freshness, STATE_COLOR, STATE_KO } from '@/lib/ops/logic';
import type { ModuleKey, OpsStatus } from '@/lib/ops/types';

export default function OpsSources({ status, module, title = '데이터 출처 · 연결 상태', className, offline }: {
  status: OpsStatus | null; module: ModuleKey; title?: string; className?: string; offline?: boolean;
}) {
  const items = (status?.sources ?? []).filter((s) => s.module === module);
  return (
    <div className={className} data-ops-sources={module}>
      <h3>{title}</h3>
      {offline && <p style={{ color: '#b91c1c', fontSize: '0.8em', margin: '0.2em 0' }}>서버에 연결할 수 없어 마지막으로 받은 상태를 표시합니다.</p>}
      {!status && !offline && <p style={{ color: 'var(--mute)', fontSize: '0.8em' }}>연결 상태를 확인하는 중…</p>}
      {status && items.length === 0 && <p style={{ color: 'var(--mute)', fontSize: '0.8em' }}>{status.note ?? '등록된 자료원이 없습니다 (미연결).'}</p>}
      {items.map((s) => {
        const f = freshness(s.last_success_at, Date.now(), 24 * 60);
        return (
          <p key={s.key} title={[s.provider, s.license, s.last_error, s.note].filter(Boolean).join(' · ')} style={{ display: 'flex', alignItems: 'center', gap: '0.5em', margin: '0.2em 0', fontSize: '0.8em' }}>
            <i aria-hidden="true" style={{ width: '0.6em', height: '0.6em', borderRadius: '50%', flex: 'none', background: STATE_COLOR[s.state] }} />
            <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span>
            <small style={{ color: s.state === 'connected' ? 'var(--mute)' : STATE_COLOR[s.state], whiteSpace: 'nowrap', fontFamily: 'var(--mono)' }}>
              {s.state === 'connected' || s.state === 'stale' || s.state === 'manual' ? `${s.state_ko || STATE_KO[s.state]} · ${f.label}` : s.state_ko || STATE_KO[s.state]}
            </small>
          </p>
        );
      })}
    </div>
  );
}
