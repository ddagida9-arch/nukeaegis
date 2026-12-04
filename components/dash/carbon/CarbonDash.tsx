'use client';
// Dashboard ③ 탄소배출 — annual emissions from Our World in Data (Global Carbon Budget 2025 for CO2,
// Jones et al. 2025 for CH4 / N2O / total GHG in CO2e GWP100). These are yearly inventories, not live readings.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, Printer } from 'lucide-react';
import DashShell, { useDashTheme } from '../DashShell';
import s from '../dash.module.css';
import ReportPurchase from '../ReportPurchase';
import ShareButton from '../ShareButton';
import { urlParams } from '@/lib/dash/share';
import { trackSim, type ReportContent } from '@/lib/site/siteApi';
import EChart, { chartColors } from '../EChart';
import { useGlobe } from '../useGlobe';
import { BIN_COLORS, CountryLayer, type Bins } from './countryLayer';
import { FUELS, FUEL_KO, REGION_KO, change, fuels, latestYear, ranking, reductionScenario, regions, series, val, type CarbonData } from '@/lib/dash/carbonCalc';
import { countryAt } from '@/lib/pop/country';

type Menu = 'global' | 'co2' | 'methane' | 'ranking' | 'sources' | 'satellite' | 'simulator' | 'ai' | 'reports';
const MENUS: { k: Menu; en: string; ko: string }[] = [
  { k: 'global', en: 'GLOBAL EMISSIONS', ko: '글로벌 배출량' }, { k: 'co2', en: 'CO₂ MONITOR', ko: '이산화탄소 모니터' }, { k: 'methane', en: 'METHANE MONITOR', ko: '메탄 모니터' },
  { k: 'ranking', en: 'COUNTRY RANKING', ko: '국가별 순위' }, { k: 'sources', en: 'INDUSTRIAL SOURCES', ko: '연료·산업 배출원' }, { k: 'satellite', en: 'SATELLITE OBSERVATION', ko: '위성 관측' },
  { k: 'simulator', en: 'EMISSION SIMULATOR', ko: '배출 시뮬레이터' }, { k: 'ai', en: 'AI CARBON ANALYSIS', ko: '자동 탄소 분석' }, { k: 'reports', en: 'REPORTS', ko: '보고서' },
];
type Layer = 'co2' | 'co2_per_capita' | 'methane' | 'nitrous_oxide' | 'total_ghg';
const LAYERS: { k: Layer; t: string; bins: Bins }[] = [
  { k: 'co2', t: 'CO₂ 배출량 (총량)', bins: { edges: [1, 10, 100, 1000], unit: 'Mt CO₂' } },
  { k: 'co2_per_capita', t: 'CO₂ 1인당 배출량', bins: { edges: [1, 3, 6, 10], unit: 't CO₂/인' } },
  { k: 'methane', t: 'CH₄ 배출량 (메탄)', bins: { edges: [1, 10, 50, 200], unit: 'Mt CO₂e' } },
  { k: 'nitrous_oxide', t: 'N₂O 배출량 (아산화질소)', bins: { edges: [0.5, 5, 20, 80], unit: 'Mt CO₂e' } },
  { k: 'total_ghg', t: '온실가스 총량', bins: { edges: [2, 20, 150, 1500], unit: 'Mt CO₂e' } },
];
const CENTROID: Record<string, [number, number]> = { Asia: [34, 95], 'North America': [45, -100], Europe: [52, 15], 'South America': [-15, -60], Africa: [5, 20], Oceania: [-25, 135] };
type ClimateJson = { observed: { co2_mlo: { data: [number, number][]; latest_month: [string, number]; url: string } } };
const nf = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const gt = (mt: number | null) => (mt == null ? '—' : mt >= 1000 ? `${(mt / 1000).toFixed(1)} Gt` : `${nf.format(mt)} Mt`);
const pct = (v: number | null) => (v == null ? '—' : `${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(1)}%`);

export default function CarbonDash() {
  const { theme, toggle } = useDashTheme('light');
  const col = chartColors(theme);
  const mapEl = useRef<HTMLDivElement>(null);
  const [cd, setCd] = useState<CarbonData | null>(null);
  const [cj, setCj] = useState<ClimateJson | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [init] = useState(() => urlParams());   // shared link (?c=ISO3&menu=)
  const [menu, setMenu] = useState<Menu>(() => (MENUS.some((m) => m.k === init.get('menu')) ? init.get('menu') as Menu : 'global'));
  const [layerK, setLayerK] = useState<Layer>('co2');
  const [alpha, setAlpha] = useState(70);
  const [year, setYear] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<string>(() => (/^[A-Z]{3}$|^World$/.test(init.get('c') ?? '') ? init.get('c')! : 'World'));
  const [rankField, setRankField] = useState<'co2' | 'co2_per_capita' | 'methane' | 'total_ghg'>('co2');
  const [cuts, setCuts] = useState<Record<string, number>>({ coal_co2: 50, oil_co2: 30, gas_co2: 20, cement_co2: 20, flaring_co2: 50, other_industry_co2: 20 });
  const [target, setTarget] = useState(2035);
  const layer = useRef<CountryLayer | null>(null);
  const { eng, ready, warn, cursor } = useGlobe(mapEl, {
    onClick: async (p) => { const c = await countryAt(p.lat, p.lon).catch(() => null); if (c && cd?.entities[c.iso3]) setSel(c.iso3); },
  });

  useEffect(() => {
    fetch('/data/carbon.json').then((r) => r.json()).then((d: CarbonData) => { setCd(d); setYear(latestYear(d, 'co2')); setSel((v) => (d.entities[v] ? v : 'World')); }).catch((e) => setErr(String(e)));
    fetch('/data/climate.json').then((r) => r.json()).then(setCj).catch(() => setCj(null));
  }, []);
  useEffect(() => {
    if (!playing || !cd) return;
    const t = setInterval(() => setYear((y) => { const last = latestYear(cd, 'co2'); if (y == null || y >= last) { setPlaying(false); return last; } return y + 1; }), 700);
    return () => clearInterval(t);
  }, [playing, cd]);

  const L = LAYERS.find((l) => l.k === layerK)!;
  const ly = cd ? Math.min(year ?? 0, latestYear(cd, layerK)) : 0;   // CH4/N2O may end a year earlier than CO2
  /* globe choropleth + continent labels */
  useEffect(() => {
    const e = eng.current;
    if (!ready || !e || !cd || year == null) return;
    layer.current ??= new CountryLayer(e);
    const vals = new Map<string, number>();
    for (const [k, en] of Object.entries(cd.entities)) if (!en.agg && en.iso3) { const v = val(cd, k, layerK, ly); if (v != null) vals.set(en.iso3, v); }
    void layer.current.draw(vals, L.bins, sel !== 'World' ? sel : null, alpha / 100);
    if (layerK !== 'co2_per_capita') {
      layer.current.labelRegions(regions(cd, layerK, ly).filter((r) => r.value != null).map((r) => ({ name: r.ko, lat: CENTROID[r.key][0], lon: CENTROID[r.key][1], text: `${gt(r.value)} · ${r.share?.toFixed(1)}%` })));
    } else layer.current.labelRegions([]);
  }, [ready, cd, year, layerK, sel, alpha, ly, L.bins, eng]);

  const Y = year ?? 0;
  const lastCo2 = cd ? latestYear(cd, 'co2') : 0;
  const ghgY = cd ? Math.min(Y, latestYear(cd, 'total_ghg')) : 0;
  const selName = cd ? (cd.entities[sel]?.agg ? REGION_KO[sel] ?? sel : cd.entities[sel]?.name ?? sel) : sel;

  const trend = useMemo(() => {
    if (!cd) return null;
    const co2 = series(cd, sel, 'co2'), ch4 = series(cd, sel, 'methane'), n2o = series(cd, sel, 'nitrous_oxide');
    return {
      textStyle: { color: col.text }, grid: { left: 48, right: 12, top: 46, bottom: 24 }, tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { color: col.text, fontSize: 11 } },
      xAxis: { type: 'category', data: co2.map(([y]) => y), axisLabel: { color: col.text }, axisLine: { lineStyle: { color: col.line } } },
      yAxis: { type: 'value', name: 'Mt CO₂(e)', axisLabel: { color: col.text }, splitLine: { lineStyle: { color: col.line } } },
      series: [
        { name: 'CO₂ (화석·산업)', type: 'line', data: co2.map(([, v]) => v), showSymbol: false, lineStyle: { color: col.a, width: 2 }, itemStyle: { color: col.a } },
        { name: 'CH₄ (CO₂e)', type: 'line', data: ch4.map(([, v]) => v), showSymbol: false, lineStyle: { color: col.b, width: 2 }, itemStyle: { color: col.b } },
        { name: 'N₂O (CO₂e)', type: 'line', data: n2o.map(([, v]) => v), showSymbol: false, lineStyle: { color: col.c, width: 2 }, itemStyle: { color: col.c } },
      ],
    };
  }, [cd, sel, col]);
  const fuelChart = useMemo(() => {
    if (!cd) return null;
    const yrs = series(cd, sel, 'co2').map(([y]) => y);
    const palette = [col.d, col.c, col.a, col.e, col.f, col.b];
    return {
      textStyle: { color: col.text }, grid: { left: 48, right: 12, top: 46, bottom: 24 }, tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { color: col.text, fontSize: 11 } },
      xAxis: { type: 'category', data: yrs, axisLabel: { color: col.text } }, yAxis: { type: 'value', name: 'Mt CO₂', axisLabel: { color: col.text }, splitLine: { lineStyle: { color: col.line } } },
      series: FUELS.map((f, i) => ({ name: FUEL_KO[f], type: 'bar', stack: 'f', data: yrs.map((y) => val(cd, sel, f, y)), itemStyle: { color: palette[i] } })),
    };
  }, [cd, sel, col]);
  const mloChart = useMemo(() => cj ? {
    textStyle: { color: col.text }, grid: { left: 48, right: 12, top: 20, bottom: 24 }, tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: cj.observed.co2_mlo.data.map(([y]) => y), axisLabel: { color: col.text } },
    yAxis: { type: 'value', name: 'ppm', min: 300, axisLabel: { color: col.text }, splitLine: { lineStyle: { color: col.line } } },
    series: [{ name: '마우나로아 연평균 CO₂', type: 'line', data: cj.observed.co2_mlo.data.map(([, v]) => v), showSymbol: false, lineStyle: { color: col.d, width: 2 }, itemStyle: { color: col.d } }],
  } : null, [cj, col]);

  const baseFuels = useMemo(() => (cd ? Object.fromEntries(fuels(cd, sel, lastCo2).map((f) => [f.key, f.value])) : {}), [cd, sel, lastCo2]);
  const scen = useMemo(() => reductionScenario(baseFuels, cuts, lastCo2, target), [baseFuels, cuts, lastCo2, target]);
  const scenChart = useMemo(() => ({
    textStyle: { color: col.text }, grid: { left: 52, right: 12, top: 46, bottom: 24 }, tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { color: col.text, fontSize: 11 } },
    xAxis: { type: 'category', data: scen.years, axisLabel: { color: col.text } }, yAxis: { type: 'value', name: 'Mt CO₂', axisLabel: { color: col.text }, splitLine: { lineStyle: { color: col.line } } },
    series: [
      { name: `기준 배출량 유지 (${lastCo2}년 수준)`, type: 'line', data: scen.held.map((v) => +v.toFixed(1)), showSymbol: false, lineStyle: { color: col.text, type: 'dashed' }, itemStyle: { color: col.text } },
      { name: '감축 경로 (선형)', type: 'line', data: scen.path.map((v) => +v.toFixed(1)), areaStyle: { opacity: 0.15 }, lineStyle: { color: col.b, width: 2 }, itemStyle: { color: col.b } },
    ],
  }), [scen, col, lastCo2]);

  const aiText = useMemo(() => {
    if (!cd) return [];
    const w = val(cd, 'World', 'co2', lastCo2), w0 = val(cd, 'World', 'co2', 1990), top = ranking(cd, 'co2', lastCo2, 3), reg = regions(cd, 'co2', lastCo2)[0];
    const s1 = sel !== 'World' ? val(cd, sel, 'co2', lastCo2) : null, pc = sel !== 'World' ? val(cd, sel, 'co2_per_capita', lastCo2) : null, wpc = val(cd, 'World', 'co2_per_capita', lastCo2);
    const fs = fuels(cd, sel, lastCo2).filter((f) => f.value != null).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    const tot = fs.reduce((a, f) => a + (f.value ?? 0), 0);
    const out = [
      `${lastCo2}년 세계 화석연료·산업 CO₂ 배출량은 ${gt(w)}로 1990년(${gt(w0)})보다 ${w && w0 ? (((w - w0) / w0) * 100).toFixed(0) : '—'}% 많고, 전년 대비 ${pct(change(cd, 'World', 'co2', lastCo2))}입니다.`,
      `상위 3개국(${top.map((t) => `${t.name} ${t.share?.toFixed(1)}%`).join(', ')})이 세계 배출의 ${top.reduce((a, t) => a + (t.share ?? 0), 0).toFixed(0)}%를 차지하며, 지역별로는 ${REGION_KO[reg.key]}가 ${reg.share?.toFixed(1)}%로 가장 많습니다.`,
    ];
    if (sel !== 'World' && s1 != null) out.push(`${selName}: ${gt(s1)} (전년 대비 ${pct(change(cd, sel, 'co2', lastCo2))}), 1인당 ${pc?.toFixed(1) ?? '—'} t로 세계 평균 ${wpc?.toFixed(1)} t의 ${pc && wpc ? (pc / wpc).toFixed(1) : '—'}배입니다.`);
    if (fs.length && tot) out.push(`${selName}의 가장 큰 배출원은 ${fs[0].ko}(${((fs[0].value! / tot) * 100).toFixed(0)}%)${fs[1] ? `, 다음은 ${fs[1].ko}(${((fs[1].value! / tot) * 100).toFixed(0)}%)` : ''}입니다.`);
    return out;
  }, [cd, sel, lastCo2, selName]);

  useEffect(() => { if (menu === 'simulator') trackSim('sim_carbon'); }, [menu]);   // count only
  const buildReport = (): ReportContent | null => {
    if (!cd) return null;
    const g = (k: string, f: string, y: number) => val(cd, k, f as never, y);
    const fs = fuels(cd, sel, lastCo2);
    return {
      kind: 'carbon', title: `${selName} 탄소배출 분석 (${lastCo2}년)`, subtitle: 'Global Carbon Budget 2025 · Our World in Data 연간 통계',
      generated_at: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
      sections: [
        { heading: `${selName} 요약`, rows: [
          ['CO₂ (화석연료·산업)', gt(g(sel, 'co2', lastCo2))], ['전년 대비', pct(change(cd, sel, 'co2', lastCo2))],
          ['1인당 CO₂', `${g(sel, 'co2_per_capita', lastCo2)?.toFixed(2) ?? '—'} t`], ['세계 비중', `${g(sel, 'share_global_co2', lastCo2)?.toFixed(2) ?? '—'} %`],
          ['CH₄ (CO₂e)', gt(g(sel, 'methane', ghgY))], ['N₂O (CO₂e)', gt(g(sel, 'nitrous_oxide', ghgY))], ['온실가스 총량 (CO₂e, 토지이용 포함)', gt(g(sel, 'total_ghg', ghgY))]] },
        { heading: '연료별 CO₂', rows: fs.map((f) => [f.ko, gt(f.value)] as [string, string]) },
        { heading: '세계 상위 10개국 (CO₂)', rows: ranking(cd, 'co2', lastCo2, 10).map((r, i) => [`${i + 1}. ${r.name}`, `${gt(r.value)} · ${r.share?.toFixed(1)}%`] as [string, string]) },
        { heading: `감축 시뮬레이션 (${lastCo2} → ${target})`, rows: [
          ...Object.entries(cuts).map(([k, v]) => [`${FUEL_KO[k as keyof typeof FUEL_KO] ?? k} 감축률`, `${v}%`] as [string, string]),
          ['기준 배출량', gt(scen.baseline)], ['목표 연도 배출량', gt(scen.after)], ['감축률', `${scen.reductionPct.toFixed(1)}%`], ['누적 감축량 (선형 경로)', gt(scen.cumulativeAvoided)]],
          notes: ['정책·경제 모델이 아닌 단순 산술 시나리오이며, 기준선은 현재 수준 유지 가정입니다.'] },
        { heading: '자동 요약 (규칙 기반, 생성형 AI 아님)', rows: [], notes: aiText },
      ],
      sources: cd.sources.map((x) => `${x.name} ${x.url}${x.licence ? ` (${x.licence})` : ''}`),
      caveats: ['CO₂는 토지이용 변화 제외, CH₄·N₂O·총량은 CO₂ 환산(GWP100)입니다.', '연간 통계이며 실시간 값이 아닙니다.'],
    };
  };
  const downloadCsv = () => {
    if (!cd) return;
    const head = ['entity', 'year', ...cd.fields];
    const rows = [head.join(',')];
    for (let y = cd.years[0]; y <= cd.years[1]; y++) rows.push([`"${selName}"`, y, ...cd.fields.map((f) => val(cd, sel, f, y) ?? '')].join(','));
    rows.push('', `# source: ${cd.sources.map((x) => `${x.name} ${x.url}`).join(' | ')}`, `# units: ${Object.entries(cd.units).map(([k, v]) => `${k}=${v}`).join('; ')}`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `nuke-aegis-carbon-${sel}-${cd.years[0]}-${cd.years[1]}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (err) return <DashShell active="carbon" theme={theme} onTheme={toggle} subtitle="Global Climate Intelligence"><div className={s.unavail} style={{ margin: 20 }}><b>DATA UNAVAILABLE</b> — 배출 자료 파일(/data/carbon.json)을 읽지 못했습니다: {err}</div></DashShell>;

  const w = cd ? { ghg: val(cd, 'World', 'total_ghg', ghgY), co2: val(cd, 'World', 'co2', Y), ch4: val(cd, 'World', 'methane', ghgY), n2o: val(cd, 'World', 'nitrous_oxide', ghgY) } : null;
  const sub = (
    <nav className={s.sub} role="tablist" aria-label="탄소 메뉴">
      {MENUS.map((m) => <button key={m.k} type="button" role="tab" aria-selected={menu === m.k} onClick={() => setMenu(m.k)} data-menu={m.k}><b>{m.en}</b><small>{m.ko}</small></button>)}
    </nav>
  );
  return (
    <DashShell active="carbon" theme={theme} onTheme={toggle} subtitle="Global Climate Intelligence · 연간 배출 통계" sub={sub}>
      <div className={s.body}>
        <aside className={s.left} aria-label="배출 요약과 레이어">
          <section className={s.panel} data-global>
            <h2>GLOBAL EMISSIONS <span className={s.badge}>연간 통계 · 실시간 아님</span></h2>
            <small className={s.muted}>전 세계 온실가스 배출량 ({ghgY}년, CO₂e GWP100)</small>
            <div className={s.big} data-ghg>{w ? gt(w.ghg) : '—'}<small style={{ fontSize: 14 }}> CO₂e</small></div>
            <small className={s.muted}>전년 대비 {cd ? pct(change(cd, 'World', 'total_ghg', ghgY)) : '—'} · 토지이용 포함</small>
            <dl className={s.kv} style={{ marginTop: 8 }}>
              <dt>CO₂ (화석·산업, {Y})</dt><dd>{w ? gt(w.co2) : '—'} <small className={s.muted}>{cd ? pct(change(cd, 'World', 'co2', Y)) : ''}</small></dd>
              <dt>CH₄ ({ghgY}, CO₂e)</dt><dd>{w ? gt(w.ch4) : '—'} <small className={s.muted}>{cd ? pct(change(cd, 'World', 'methane', ghgY)) : ''}</small></dd>
              <dt>N₂O ({ghgY}, CO₂e)</dt><dd>{w ? gt(w.n2o) : '—'} <small className={s.muted}>{cd ? pct(change(cd, 'World', 'nitrous_oxide', ghgY)) : ''}</small></dd>
            </dl>
            <p className={s.fine}>CO₂: Global Carbon Budget 2025 (토지이용 변화 제외). CH₄·N₂O·총량: Jones et al. 2025, 100년 지구온난화지수(GWP100)로 CO₂ 환산 — OWID 정리 (CC BY 4.0).</p>
          </section>
          <section className={s.panel}>
            <h3>데이터 레이어</h3>
            <div className={s.menu}>{LAYERS.map((l) => <button key={l.k} type="button" aria-pressed={layerK === l.k} onClick={() => setLayerK(l.k)} data-layer={l.k}>{l.t}</button>)}</div>
            <label style={{ display: 'grid', gap: 4, marginTop: 8, fontSize: 12.5 }}>투명도 {alpha}%<input type="range" min={20} max={95} value={alpha} onChange={(e) => setAlpha(+e.target.value)} /></label>
            <div className={s.legend} style={{ marginTop: 8 }}>{BIN_COLORS.map((c, i) => <span key={c}><i style={{ background: c }} />{i === 0 ? `< ${L.bins.edges[0]}` : i === 4 ? `> ${L.bins.edges[3]}` : `${L.bins.edges[i - 1]}–${L.bins.edges[i]}`}</span>)}<span>{L.bins.unit}</span></div>
            <p className={s.fine}>국가 단위 연간 값 ({ly}년). 국경은 1:110m 근사입니다. 나라를 누르면 그 나라를 분석합니다.</p>
          </section>
        </aside>

        <section className={s.center} aria-label="3D 지구본 — 국가별 배출">
          <div ref={mapEl} className={s.map} />
          <div className={s.mapTag}>
            <span className={s.badge}>{L.t} · {ly}년</span>
            {sel !== 'World' && <button type="button" className={s.btn} onClick={() => setSel('World')} style={{ minHeight: 26, padding: '2px 8px', fontSize: 12 }}>선택 해제: {selName}</button>}
            {warn === 'noToken' && <span className={`${s.badge} ${s.badgeWarn}`}>지도 토큰 없음 — 저해상도 지도</span>}
          </div>
          <div className={s.coord}>{cursor ? `위도 ${cursor.lat.toFixed(4)}° 경도 ${cursor.lon.toFixed(4)}°` : '—'}</div>
        </section>

        <aside className={s.right} aria-label="분석">
          {menu === 'global' && cd && (
            <>
              <section className={s.panel} data-regions><h3>지역별 배출량 ({Y}) <small>CO₂, 화석·산업</small></h3>
                <ul className={s.list}>{regions(cd, 'co2', Y).map((r, i) => (
                  <li key={r.key} className={s.rankRow}><span>{i + 1}</span><span>{r.ko}</span><div className={s.bar}><i style={{ width: `${Math.min(100, r.share ?? 0) * 1.8}%`, background: BIN_COLORS[4 - Math.min(4, i)] }} /></div><em>{gt(r.value)}</em><small>{r.share?.toFixed(1)}%</small></li>))}</ul></section>
              <section className={s.panel}><h3>연도별 배출 추이 · {selName} <small>{cd.years[0]}–{cd.years[1]}</small></h3>{trend && <EChart option={trend} className={s.chart} label="연도별 CO2·CH4·N2O 배출 추이" />}</section>
            </>
          )}
          {(menu === 'global' || menu === 'ranking') && cd && (
            <section className={s.panel} data-ranking><h3>주요 국가 배출량 ({rankField === 'co2_per_capita' ? Y : rankField === 'co2' ? Y : ghgY})
              <select className={s.sel} value={rankField} onChange={(e) => setRankField(e.target.value as typeof rankField)} aria-label="순위 기준" style={{ minHeight: 28, fontSize: 12 }}>
                <option value="co2">CO₂</option><option value="co2_per_capita">CO₂ 1인당</option><option value="methane">CH₄</option><option value="total_ghg">온실가스 총량</option></select></h3>
              <ul className={s.list}>{ranking(cd, rankField, rankField === 'co2' || rankField === 'co2_per_capita' ? Y : ghgY, menu === 'ranking' ? 25 : 10).map((r) => (
                <li key={r.key} className={s.rankRow} style={{ cursor: 'pointer', fontWeight: r.key === sel ? 700 : 400 }} onClick={() => setSel(r.key)}>
                  <span>{r.rank}</span><span>{r.name}</span><div className={s.bar}><i style={{ width: `${Math.min(100, (r.share ?? 0) * 3)}%`, background: 'var(--d-active)' }} /></div>
                  <em>{rankField === 'co2_per_capita' ? `${r.value.toFixed(1)} t` : gt(r.value)}</em><small>{rankField === 'co2_per_capita' ? '' : `${r.share?.toFixed(1)}%`}</small></li>))}</ul>
              <p className={s.fine}>국가만 포함 (지역 합계 제외). 국가 이름은 한국어 표기(world-countries), 자료는 OWID.</p></section>
          )}
          {menu === 'co2' && (
            <section className={s.panel} data-co2-monitor><h3>대기 CO₂ 농도 <small>관측 · NOAA 마우나로아</small></h3>
              {cj ? <><div className={s.big}>{cj.observed.co2_mlo.latest_month[1]} ppm</div><small className={s.muted}>{cj.observed.co2_mlo.latest_month[0]} 월평균 (최신 수록 월)</small>{mloChart && <EChart option={mloChart} className={s.chart} label="마우나로아 연평균 CO2 농도" />}</> : <div className={s.unavail}><b>DATA UNAVAILABLE</b></div>}
              <p className={s.fine}>NOAA GML 자료(datasets/co2-ppm 경유). 월별 최신값은 자료 재빌드 시점까지입니다.</p></section>
          )}
          {menu === 'co2' && cd && <section className={s.panel}><h3>CO₂ 배출 추이 · {selName}</h3>{trend && <EChart option={trend} className={s.chart} label="CO2 배출 추이" />}</section>}
          {menu === 'methane' && cd && (
            <>
              <section className={s.panel} data-methane><h3>메탄 배출 상위 국가 ({ghgY}) <small>Mt CO₂e, GWP100</small></h3>
                <ul className={s.list}>{ranking(cd, 'methane', ghgY, 10).map((r) => <li key={r.key} className={s.rankRow}><span>{r.rank}</span><span>{r.name}</span><div className={s.bar}><i style={{ width: `${Math.min(100, (r.share ?? 0) * 3)}%`, background: 'var(--d-safe)' }} /></div><em>{gt(r.value)}</em><small>{r.share?.toFixed(1)}%</small></li>)}</ul></section>
              <section className={s.panel}><h3>대기 메탄 농도</h3><div className={s.unavail}><b>DATA UNAVAILABLE</b> — 대기 CH₄ 농도(NOAA 전지구 월평균) 자료는 아직 연결되어 있지 않습니다. 위는 배출 인벤토리입니다.</div></section>
            </>
          )}
          {menu === 'sources' && cd && (
            <section className={s.panel} data-sources><h3>연료·산업 배출원 · {selName} <small>Mt CO₂</small></h3>
              {fuelChart && <EChart option={fuelChart} className={s.chart} label="연료별 CO2 배출 추이" />}
              <ul className={s.list}>{fuels(cd, sel, lastCo2).map((f) => <li key={f.key} className={s.rankRow} style={{ gridTemplateColumns: 'minmax(0,1fr) 90px' }}><span style={{ textAlign: 'left', color: 'inherit' }}>{f.ko}</span><em>{gt(f.value)}</em></li>)}</ul>
              <p className={s.fine}>Global Carbon Budget의 연료별 구분입니다. 발전·수송·건물 같은 부문별 배출(Climate Watch 등)은 연결되어 있지 않습니다.</p></section>
          )}
          {menu === 'satellite' && (
            <section className={s.panel} data-satellite><h3>위성 관측</h3>
              <div className={s.unavail}><b>DATA UNAVAILABLE</b> — 위성 온실가스 관측(NASA OCO-2/3의 XCO₂, ESA Sentinel-5P TROPOMI의 메탄)은 연결되어 있지 않습니다. 연결하려면 NASA Earthdata 또는 Copernicus 계정과 격자 자료 처리 서버가 필요합니다. 지도에 위성 관측처럼 보이는 가상 자료는 표시하지 않습니다.</div></section>
          )}
          {menu === 'simulator' && cd && (
            <section className={s.panel} data-simulator><h3>배출 감축 시뮬레이터 · {selName} <small>사용자 가정</small></h3>
              <p className={s.fine} style={{ marginTop: 0 }}>기준 배출량 = {lastCo2}년 연료별 CO₂ (Global Carbon Budget). 각 연료를 목표 연도까지 선형으로 줄입니다.</p>
              {FUELS.map((f) => (
                <label key={f} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 42px', gap: 6, alignItems: 'center', fontSize: 12.5 }}>
                  <span>{FUEL_KO[f]}</span><input type="range" min={0} max={100} step={5} value={cuts[f]} onChange={(e) => setCuts({ ...cuts, [f]: +e.target.value })} aria-label={`${FUEL_KO[f]} 감축률`} data-cut={f} /><b style={{ textAlign: 'right' }}>{cuts[f]}%</b>
                </label>))}
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, marginTop: 6 }}>목표 연도<select className={s.sel} value={target} onChange={(e) => setTarget(+e.target.value)}>{[2030, 2035, 2040, 2045, 2050].map((y) => <option key={y}>{y}</option>)}</select></label>
              <dl className={s.kv} style={{ marginTop: 8 }}>
                <dt>기준 배출량 ({lastCo2})</dt><dd data-sim-base>{gt(scen.baseline)}</dd>
                <dt>감축 후 ({target})</dt><dd data-sim-after>{gt(scen.after)}</dd>
                <dt>감축률</dt><dd className={s.safeTxt} data-sim-pct>{scen.reductionPct.toFixed(1)}%</dd>
                <dt>누적 감축량 ({lastCo2}–{target})</dt><dd>{gt(scen.cumulativeAvoided)}</dd>
              </dl>
              <EChart option={scenChart} className={s.chart} label="기준 배출량과 감축 경로 비교" />
              <p className={s.fine}>정책·경제 모델이 아닌 단순 산술 시나리오입니다. 기준선은 &quot;현재 수준 유지&quot; 가정이며 예측이 아닙니다.</p></section>
          )}
          {menu === 'ai' && (
            <section className={s.panel} data-ai><h3>자동 탄소 분석 <span className={s.badge}>규칙 기반 요약 · 생성형 AI 아님</span></h3>
              {aiText.map((t) => <p key={t} style={{ margin: '0 0 8px', fontSize: 13.5 }}>{t}</p>)}
              <p className={s.fine}>문장은 위 통계 수치로부터 계산해 만든 것이며 해석·권고를 덧붙이지 않습니다.</p></section>
          )}
          {(menu === 'reports' || menu === 'simulator' || menu === 'ai') && cd && <ReportPurchase build={buildReport} label={`${selName} · 연료별·순위·감축 시뮬레이션`} />}
          {menu === 'reports' && cd && (
            <section className={s.panel} data-reports><h3>보고서 · 자료 내려받기 · {selName}</h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className={s.btnPri} onClick={downloadCsv} data-csv><Download size={15} aria-hidden="true" /> CSV ({cd.years[0]}–{cd.years[1]})</button>
                <button type="button" className={s.btn} onClick={() => window.print()}><Printer size={15} aria-hidden="true" /> 화면 인쇄 · PDF 저장</button>
              </div>
              <p className={s.fine}>CSV에 출처·단위가 함께 들어갑니다.</p>
              <ul className={s.list} style={{ marginTop: 8 }}>{cd.sources.map((x) => <li key={x.url} style={{ fontSize: 12 }}><a href={x.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--d-active)' }}>{x.name}</a>{x.licence ? ` · ${x.licence}` : ''}</li>)}</ul></section>
          )}
        </aside>

        <div className={s.bottom}>
          <section className={s.panel}>
            <div className={s.timeline}>
              <button type="button" className={s.iconBtn} onClick={() => { if (!playing && cd && Y >= lastCo2) setYear(cd.years[0]); setPlaying((p) => !p); }} aria-label={playing ? '일시정지' : '연도 재생'}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}</button>
              <span style={{ fontWeight: 800, fontSize: 18, minWidth: 48 }}>{Y || '—'}</span>
              <input type="range" min={cd?.years[0] ?? 1990} max={lastCo2 || 2024} value={Y || 2024} onChange={(e) => setYear(+e.target.value)} aria-label="연도" data-carbon-year />
              <ShareButton params={() => ({ c: sel, menu })} />
              <span className={s.muted} style={{ fontSize: 12 }}>연간 자료 {cd?.years[0]}–{lastCo2}</span>
            </div>
          </section>
          {cd && (
            <div className={s.kpis}>
              <div className={s.kpi}><span>{selName} CO₂ ({Y})</span><b>{gt(val(cd, sel, 'co2', Y))}</b><small>전년 대비 {pct(change(cd, sel, 'co2', Y))}</small></div>
              <div className={s.kpi}><span>1인당 CO₂</span><b>{val(cd, sel, 'co2_per_capita', Y)?.toFixed(2) ?? '—'} t</b><small>세계 {val(cd, 'World', 'co2_per_capita', Y)?.toFixed(2)} t</small></div>
              <div className={s.kpi}><span>세계 비중</span><b>{sel === 'World' ? '100%' : `${val(cd, sel, 'share_global_co2', Y)?.toFixed(2) ?? '—'}%`}</b><small>화석·산업 CO₂</small></div>
              <div className={s.kpi}><span>온실가스 총량 ({ghgY})</span><b>{gt(val(cd, sel, 'total_ghg', ghgY))}</b><small>CO₂e GWP100 · 토지이용 포함</small></div>
              <div className={s.kpi}><span>토지이용 변화 CO₂</span><b>{gt(val(cd, sel, 'land_use_change_co2', Math.min(Y, latestYear(cd, 'land_use_change_co2'))))}</b><small>Global Carbon Budget</small></div>
            </div>
          )}
        </div>
      </div>
    </DashShell>
  );
}
