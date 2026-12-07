'use client';
// 우주기상 패널 — NOAA SWPC 공개 JSON(키 없음, 브라우저 직접 호출 허용)으로 지자기 폭풍(G)·전파 두절(R)·태양 방사선 폭풍(S),
// Kp 3일(관측·추정·예보), GOES X선 6시간, 최근 경보를 보여 줍니다. 10분마다 새로 받습니다.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Zap } from 'lucide-react';
import {
  G_IMPACT, R_IMPACT, S_IMPACT, SWPC_ATTRIB, parseAlerts, parseKp, parseScales, parseXray, swSummary,
  type KpPoint, type XrayNow,
} from '@/lib/sat/logic';
import { VIA_KO, ago, fmtKst, getSwpc, type Got, type SwpcRaw } from '@/lib/sat/client';
import c from './sat.module.css';

const LEVEL_COLOR = ['var(--d-safe)', '#facc15', 'var(--d-warn)', 'var(--d-nuke)'];
const G_COLOR = ['#22c55e', '#facc15', '#fb923c', '#f97316', '#ef4444', '#b91c1c'];

function KpChart({ pts, now }: { pts: KpPoint[]; now: number }) {
  if (!pts.length) return <p className={c.fine}>Kp 자료가 없습니다.</p>;
  const W = 640, H = 170, P = { l: 26, r: 8, t: 10, b: 26 };
  const bw = (W - P.l - P.r) / pts.length;
  const y = (kp: number) => P.t + (H - P.t - P.b) * (1 - kp / 9);
  const nowIdx = pts.findIndex((p) => p.t > now);
  const days = pts.map((p, i) => ({ i, d: new Date(p.t + 9 * 3600_000).toISOString().slice(5, 10) })).filter((x, i, a) => i === 0 || x.d !== a[i - 1].d);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={c.chart} role="img" aria-label={`Kp 지수 ${pts.length}구간, 최댓값 ${Math.max(...pts.map((p) => p.kp)).toFixed(2)}`}>
      {[0, 3, 5, 7, 9].map((k) => (
        <g key={k}>
          <line x1={P.l} x2={W - P.r} y1={y(k)} y2={y(k)} className={k === 5 ? c.gridWarn : c.grid} />
          <text x={P.l - 6} y={y(k) + 4} className={c.axis} textAnchor="end">{k}</text>
        </g>
      ))}
      <text x={W - P.r} y={y(5) - 4} className={c.axis} textAnchor="end">G1 폭풍 기준 (Kp 5)</text>
      {pts.map((p, i) => (
        <rect key={p.t} x={P.l + i * bw + 1} y={y(p.kp)} width={Math.max(1, bw - 2)} height={Math.max(1, y(0) - y(p.kp))} fill={G_COLOR[p.g]}
          opacity={p.kind === 'observed' ? 1 : p.kind === 'estimated' ? 0.75 : 0.45}>
          <title>{`${fmtKst(p.t)} · Kp ${p.kp.toFixed(2)} · ${p.kind === 'observed' ? '관측' : p.kind === 'estimated' ? '추정' : '예보'}${p.g ? ` · G${p.g}` : ''}`}</title>
        </rect>
      ))}
      {nowIdx > 0 && <line x1={P.l + nowIdx * bw} x2={P.l + nowIdx * bw} y1={P.t} y2={H - P.b} className={c.nowLine} />}
      {nowIdx > 0 && <text x={P.l + nowIdx * bw + 4} y={P.t + 10} className={c.axis}>지금 → 예보</text>}
      {days.map((d) => <text key={d.i} x={P.l + d.i * bw + 2} y={H - 8} className={c.axis}>{d.d}</text>)}
    </svg>
  );
}

function XrayChart({ x }: { x: XrayNow }) {
  const W = 640, H = 150, P = { l: 34, r: 8, t: 8, b: 22 };
  const s = x.series;
  const t0 = s[0].t, t1 = s[s.length - 1].t;
  const lx = (t: number) => P.l + ((W - P.l - P.r) * (t - t0)) / Math.max(1, t1 - t0);
  const ly = (f: number) => { const v = Math.log10(Math.min(1e-2, Math.max(1e-9, f))); return P.t + ((H - P.t - P.b) * (-3 - v)) / 6; };  // 1e-3 … 1e-9
  const d = s.map((p, i) => `${i ? 'L' : 'M'}${lx(p.t).toFixed(1)},${ly(p.flux).toFixed(1)}`).join('');
  const bands: [string, number][] = [['X', 1e-4], ['M', 1e-5], ['C', 1e-6], ['B', 1e-7], ['A', 1e-8]];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={c.chart} role="img" aria-label={`GOES X선 6시간, 현재 ${x.cls}, 최고 ${x.peak6h?.cls}`}>
      {bands.map(([k, f]) => (
        <g key={k}>
          <line x1={P.l} x2={W - P.r} y1={ly(f)} y2={ly(f)} className={k === 'M' ? c.gridWarn : c.grid} />
          <text x={P.l - 6} y={ly(f) - 3} className={c.axis} textAnchor="end">{k}</text>
        </g>
      ))}
      <path d={d} className={c.xline} />
      <text x={P.l} y={H - 6} className={c.axis}>{fmtKst(t0)}</text>
      <text x={W - P.r} y={H - 6} className={c.axis} textAnchor="end">{fmtKst(t1)}</text>
    </svg>
  );
}

export default function SpaceWeather({ active }: { active: boolean }) {
  const [got, setGot] = useState<Got<SwpcRaw> | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try { setGot(await getSwpc()); setNow(Date.now()); }
    catch { setErr('NOAA 우주기상 자료를 받지 못했습니다. 인터넷 연결을 확인하거나 잠시 뒤 다시 시도하세요.'); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => {
    if (!active) return;
    if (!got) void load();
    const t = setInterval(() => void load(), 10 * 60_000);
    return () => clearInterval(t);
  }, [active, got, load]);

  const v = useMemo(() => {
    const raw = got?.data || {};
    const scales = parseScales(raw.scales);
    const kp = parseKp(raw.kpForecast).length ? parseKp(raw.kpForecast) : parseKp(raw.kp);
    const kpObs = parseKp(raw.kp);
    const lastKp = [...kpObs, ...kp.filter((p) => p.kind !== 'predicted')].sort((a, b) => a.t - b.t).pop() || null;
    const xray = parseXray(raw.xray);
    const alerts = parseAlerts(raw.alerts, 6);
    const win = kp.filter((p) => p.t >= now - 36 * 3600_000);
    const maxPred = kp.filter((p) => p.kind === 'predicted').reduce((m, p) => Math.max(m, p.g), 0);
    // 현재 등급: NOAA 발표값, 없으면 Kp·X선에서 계산
    const g = scales?.g ?? lastKp?.g ?? 0, r = scales?.r ?? xray?.r ?? 0, s = scales?.s ?? 0;
    return { scales, kp: win, lastKp, xray, alerts, g, r, s, maxPred, sum: swSummary(g, r, s) };
  }, [got, now]);

  return (
    <section className={c.space} aria-label="우주기상">
      <header className={c.spaceHead}>
        <div>
          <h2><Zap size={18} aria-hidden="true" /> 우주기상 — 태양 활동이 전력망·통신·위성항법에 미치는 영향</h2>
          <p className={c.fine}>{SWPC_ATTRIB} 공개 자료 · {got ? `${VIA_KO[got.via]} · ${fmtKst(got.fetchedAt)} (${ago(got.fetchedAt)})` : '불러오는 중…'}</p>
        </div>
        <button type="button" className={c.btn} onClick={() => void load()} disabled={busy}><RefreshCw size={15} aria-hidden="true" />{busy ? '받는 중…' : '새로 받기'}</button>
      </header>
      {err && <p className={c.err} role="alert">{err}</p>}
      {got && (
        <>
          <div className={c.summary} style={{ borderColor: LEVEL_COLOR[v.sum.level] }} data-sw-level={v.sum.level}>
            <b style={{ color: LEVEL_COLOR[v.sum.level] }}>지금 상태: {v.sum.text}</b>
            <span>{v.lastKp ? `최근 Kp ${v.lastKp.kp.toFixed(2)} (${fmtKst(v.lastKp.t)})` : ''}{v.xray ? ` · X선 ${v.xray.cls}` : ''}{v.maxPred ? ` · 3일 예보 최대 G${v.maxPred}` : ' · 3일 예보: 지자기 폭풍 기준 미만'}</span>
          </div>
          <div className={c.tiles}>
            {([['G', '지자기 폭풍', v.g, G_IMPACT, '전력망·위성·GPS'], ['R', '전파 두절', v.r, R_IMPACT, '단파(HF)통신·항법'], ['S', '태양 방사선 폭풍', v.s, S_IMPACT, '우주인·항공·위성']] as const).map(([k, t, lv, imp, who]) => (
              <article key={k} className={c.tile} data-scale={k} data-level={lv}>
                <header><span className={c.scale} style={{ background: lv ? G_COLOR[Math.min(5, lv)] : 'var(--d-chip)', color: lv ? '#111' : 'var(--d-text)' }}>{k}{lv}</span><b>{t}</b><small>{who}</small></header>
                <p>{imp[lv]}</p>
              </article>
            ))}
          </div>
          <div className={c.grid2}>
            <article className={c.card}>
              <h3>Kp 지수 — 관측·추정·예보 <small>3시간 간격, 막대 진하기: 관측 &gt; 추정 &gt; 예보</small></h3>
              <KpChart pts={v.kp} now={now} />
            </article>
            <article className={c.card}>
              <h3>GOES X선 (0.1–0.8 nm) — 최근 6시간 <small>태양 플레어 등급, M 이상이면 전파 두절 가능</small></h3>
              {v.xray ? <><XrayChart x={v.xray} /><p className={c.fine}>현재 {v.xray.cls} · 6시간 최고 {v.xray.peak6h?.cls} ({fmtKst(v.xray.peak6h?.t)})</p></> : <p className={c.fine}>X선 자료가 없습니다.</p>}
            </article>
          </div>
          <div className={c.grid2}>
            <article className={c.card}>
              <h3>앞으로 3일 확률 (NOAA 발표)</h3>
              {v.scales?.days.length ? (
                <table className={c.table}>
                  <thead><tr><th>날짜(UTC)</th><th>R1–R2 전파 두절</th><th>R3 이상</th><th>S1 이상 방사선</th><th>예상 G</th></tr></thead>
                  <tbody>{v.scales.days.map((d) => <tr key={d.date}><td>{d.date}</td><td>{d.r12 ?? '—'}%</td><td>{d.r35 ?? '—'}%</td><td>{d.s1 ?? '—'}%</td><td>G{d.g ?? 0}</td></tr>)}</tbody>
                </table>
              ) : <p className={c.fine}>예보 표가 없습니다.</p>}
            </article>
            <article className={c.card}>
              <h3>최근 NOAA 경보·주의보 <small>원문(영어)</small></h3>
              {v.alerts.length ? (
                <ul className={c.alerts}>
                  {v.alerts.map((a) => (
                    <li key={a.id}>
                      <details>
                        <summary><span className={c.kind} data-kind={a.kind}>{a.kind === 'ALERT' ? '경보' : a.kind === 'WARNING' ? '주의보' : a.kind === 'WATCH' ? '예비 주의' : a.kind === 'SUMMARY' ? '요약' : '알림'}</span> {a.title} <small>{fmtKst(a.t)}</small></summary>
                        <pre>{a.body}</pre>
                      </details>
                    </li>
                  ))}
                </ul>
              ) : <p className={c.fine}>최근 경보가 없습니다.</p>}
            </article>
          </div>
          <article className={c.card + ' ' + c.edu}>
            <h3>NUKE AEGIS 교육 메모 — 왜 핵재난 사이트에서 우주기상을 볼까요?</h3>
            <ul>
              <li><b>정전·통신 두절 대비가 같습니다.</b> 강한 지자기 폭풍(G4–G5)은 긴 송전선에 유도전류를 흘려 변압기를 손상시키고 넓은 정전을 일으킬 수 있습니다. 1989년 3월 캐나다 퀘벡에서 약 9시간 정전이 있었습니다.</li>
              <li><b>고고도 핵폭발 전자기펄스(HEMP)와 닮은 점:</b> HEMP의 느린 성분(E3)은 지자기 폭풍처럼 송전망에 유도전류를 일으키는 것으로 알려져 있습니다. 다만 HEMP의 빠른 성분(E1)은 전자기기를 직접 망가뜨릴 수 있어 지자기 폭풍보다 피해 양상이 넓습니다.</li>
              <li><b>준비 방법:</b> 72시간 정전에 대비한 식수·조명·배터리 라디오, 휴대전화 보조 배터리, 종이 지도. <a href="/safe72/">SAFE 72 생존 준비</a> · <a href="/guide/">안전 지도</a></li>
            </ul>
            <p className={c.fine}>이 화면은 교육용 요약입니다. 공식 정보는 NOAA SWPC와 국립전파연구원 우주전파센터 발표를 따르세요.</p>
          </article>
        </>
      )}
    </section>
  );
}
