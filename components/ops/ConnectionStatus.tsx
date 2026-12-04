'use client';
// Admin: real API connection monitoring — infrastructure, every data source's classified state, last success / error,
// key configuration (never the key itself) and the run history with success rate from source_runs.
import { useCallback, useEffect, useState } from 'react';
import { opsApi } from '@/lib/ops/client';
import { freshness, MODULES, STATE_COLOR } from '@/lib/ops/logic';
import type { OpsStatus } from '@/lib/ops/types';

type Hist = Awaited<ReturnType<typeof opsApi.history>>;
export default function ConnectionStatus() {
  const [st, setSt] = useState<OpsStatus | null>(null);
  const [h, setH] = useState<Hist | null>(null);
  const [err, setErr] = useState('');
  const [at, setAt] = useState<string | null>(null);
  const load = useCallback(() => {
    Promise.all([opsApi.status(), opsApi.history(undefined, 72)])
      .then(([s, hh]) => {
        setSt(s);
        setH(hh);
        setErr('');
        setAt(new Date().toISOString());
      })
      .catch((e) => setErr((e as Error).message));
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);
  const rate = (k: string) => h?.summary.find((x) => x.source_key === k);
  const dot = (c: string) => <i style={{ display: 'inline-block', width: '0.6em', height: '0.6em', borderRadius: '50%', background: c, marginRight: '0.4em' }} />;
  return (
    <section data-connection-status>
      <h2>API 연결 상태 모니터링 <small style={{ fontWeight: 400, color: '#64748b' }}>1분마다 갱신 · 마지막 {at ? new Date(at).toLocaleTimeString('ko-KR') : '—'}</small></h2>
      {err && <p style={{ color: '#b91c1c' }}>상태를 불러오지 못했습니다: {err}</p>}
      {st && (
        <p>
          {dot('#22c55e')}API {dot(st.infra.db ? '#22c55e' : '#ef4444')}DB {dot(st.infra.redis ? '#22c55e' : '#ef4444')}Redis{' '}
          {dot(st.infra.worker?.alive ? '#22c55e' : '#ef4444')}수집 워커 {st.infra.worker?.last_heartbeat ? `(${freshness(st.infra.worker.last_heartbeat).label})` : '(신호 없음)'}
        </p>
      )}
      {st && MODULES.map((m) => {
        const mine = st.sources.filter((s) => s.module === m.key);
        const ms = st.modules.find((x) => x.key === m.key);
        return (
          <div key={m.key} style={{ marginBottom: '1em' }}>
            <h3 style={{ margin: '0.8em 0 0.3em' }}>{ms && dot(STATE_COLOR[ms.state])}{m.label} <small style={{ color: '#64748b', fontWeight: 400 }}>{ms?.state_ko} · 연결 {ms?.connected}/{ms?.sources}</small></h3>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>자료원</th><th>상태</th><th>마지막 성공</th><th>72시간 성공률</th><th>평균 지연</th><th>API 키</th><th>최근 오류</th></tr></thead>
                <tbody>
                  {mine.map((s) => {
                    const r = rate(s.key);
                    return (
                      <tr key={s.key}>
                        <td><b>{s.name}</b><small style={{ display: 'block', color: '#64748b' }}>{s.key}{s.license ? ` · ${s.license}` : ''}</small></td>
                        <td style={{ color: STATE_COLOR[s.state], whiteSpace: 'nowrap' }}>{dot(STATE_COLOR[s.state])}{s.state_ko}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{s.last_success_at ? `${new Date(s.last_success_at).toLocaleString('ko-KR')} (${freshness(s.last_success_at).label})` : '—'}</td>
                        <td>{r && r.success_rate != null ? `${Math.round(r.success_rate * 100)}% (${r.ok}/${r.runs})` : '—'}</td>
                        <td>{r?.avg_latency_ms != null ? `${r.avg_latency_ms} ms` : s.latency_ms != null ? `${s.latency_ms} ms` : '—'}</td>
                        <td>{s.requires_key ? (s.key_configured ? '설정됨' : <span style={{ color: '#c2410c' }}>미설정</span>) : '불필요'}</td>
                        <td><small style={{ color: '#b91c1c' }}>{s.last_error ?? ''}</small>{s.note && <small style={{ display: 'block', color: '#64748b' }}>{s.note}</small>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      <p style={{ color: '#64748b', fontSize: '0.85em' }}>API 키는 서버에만 저장되며(관리자 입력은 암호화) 이 화면에는 설정 여부만 표시합니다. 브라우저용 Cesium ion·Google Maps 토큰은 공개 토큰이므로 해당 콘솔에서 도메인(Referrer) 제한을 설정하세요.</p>
    </section>
  );
}
