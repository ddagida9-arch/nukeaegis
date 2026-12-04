'use client';
// 미사일 과학정보 (/science) — education on concepts made public by arms-control and academic sources:
// range classes, CEP as a statistic, kt/Mt energy units, probability & uncertainty, generic reliability, history,
// arms control and non-proliferation. Design rules (NUKE AEGIS 2.0 §07):
//  - CEP is taught on VIRTUAL points in an abstract grid; no map, launch site, target, real weapon specification,
//    damage radius or kill probability appears or can be combined here.
//  - every public fact names its source, date and how reliable it is.
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowLeft, Dice5, Info } from 'lucide-react';
import { CEP_FACTOR, empiricalCep, estimateSpread, fractionWithin, KT_J, parallel, pWithin, sample, series, theoreticalCep } from '@/lib/science/stats';
import DisplaySettings from '@/components/safety/DisplaySettings';
import s from './science.module.css';
import MobileTabBar from '@/components/brand/MobileTabBar';
import { SiteFooter } from '@/components/brand/Social';

type Src = { org: string; title: string; date: string; url: string; trust: '공식 문서' | '학술·전문기관' | '추정치(기관마다 다름)' };
const SRC: Record<string, Src> = {
  aca: { org: 'Arms Control Association', title: 'Worldwide Ballistic Missile Inventories — Ballistic Missile Basics', date: '사실 확인일 2026-11-24', url: 'https://www.armscontrol.org/factsheets/Missiles', trust: '학술·전문기관' },
  nas: { org: 'U.S. National Academies', title: 'Nuclear Proliferation and Arms Control Monitoring… (2019), Table 2-1', date: '2019', url: 'https://nap.nationalacademies.org/read/24964/chapter/4', trust: '학술·전문기관' },
  glasstone: { org: 'U.S. DoD / ERDA', title: 'The Effects of Nuclear Weapons, 3rd ed. (Glasstone & Dolan)', date: '1977', url: 'https://doi.org/10.2172/6852629', trust: '공식 문서' },
  nist: { org: 'NIST', title: 'Guide for the Use of the SI (SP 811), Appendix B — TNT equivalent', date: '2008', url: 'https://www.nist.gov/pml/special-publication-811', trust: '공식 문서' },
  unoda: { org: 'UN Office for Disarmament Affairs', title: 'Treaties Database (NPT, PTBT, CTBT, TPNW)', date: '사실 확인일 2026-11-24', url: 'https://treaties.unoda.org/', trust: '공식 문서' },
  ctbto: { org: 'CTBTO', title: 'Status of signature and ratification', date: '사실 확인일 2026-11-24', url: 'https://www.ctbto.org/our-mission/states-signatories', trust: '공식 문서' },
  mtcr: { org: 'Missile Technology Control Regime', title: 'MTCR Guidelines', date: '사실 확인일 2026-11-24', url: 'https://www.mtcr.info/en/mtcr-guidelines', trust: '공식 문서' },
  newstart: { org: 'Arms Control Association', title: 'New START Expires As U.S. Urges “Modernized” Treaty (Arms Control Today, 2026-03)', date: '2026-03', url: 'https://www.armscontrol.org/act/2026-03/news/new-start-expires-us-urges-modernized-treaty', trust: '학술·전문기관' },
};

const CLASSES = [
  { k: 'SRBM', ko: '단거리 탄도미사일', range: '1,000 km 미만', w: 18 },
  { k: 'MRBM', ko: '준중거리 탄도미사일', range: '1,000–3,000 km', w: 22 },
  { k: 'IRBM', ko: '중거리 탄도미사일', range: '3,000–5,500 km', w: 25 },
  { k: 'ICBM', ko: '대륙간 탄도미사일', range: '5,500 km 초과', w: 35 },
];
const EVENTS = [
  { label: '1945 히로시마 (약 15 kt)', kt: 15, src: 'glasstone', trust: '추정치(기관마다 다름)' },
  { label: '1945 나가사키 (약 21 kt)', kt: 21, src: 'glasstone', trust: '추정치(기관마다 다름)' },
  { label: '1954 캐슬 브라보 시험 (약 15 Mt)', kt: 15000, src: 'glasstone', trust: '공식 문서' },
  { label: '1961 차르 봄바 시험 (약 50 Mt)', kt: 50000, src: 'glasstone', trust: '추정치(기관마다 다름)' },
];
const HISTORY = [
  { y: '1944', t: '최초의 실전 탄도미사일(V-2) 사용 — 로켓 기술이 무기로 쓰이기 시작' },
  { y: '1957', t: '대륙간 거리를 비행하는 로켓 첫 시험 · 같은 해 인공위성 스푸트니크 발사' },
  { y: '1962', t: '쿠바 미사일 위기 — 핫라인(1963) 등 위기관리 장치의 계기' },
  { y: '1968/70', t: '핵확산금지조약(NPT) 서명 / 발효' },
  { y: '1987', t: '중거리핵전력(INF) 조약 서명 · 미사일기술통제체제(MTCR) 출범' },
  { y: '1996', t: '포괄적 핵실험금지조약(CTBT) 채택 — 2026년 현재 미발효' },
  { y: '2019', t: '미국 INF 조약 탈퇴로 조약 종료' },
  { y: '2021', t: '핵무기금지조약(TPNW) 발효' },
  { y: '2026', t: '미·러 신전략무기감축조약(New START) 2월 5일 만료 — 양국 전략핵 수량 제한 조약 공백' },
];

function Cite({ k }: { k: string }) {
  const c = SRC[k];
  return <span className={s.cite}>출처: <a href={c.url} target="_blank" rel="noopener noreferrer">{c.org}</a>, 「{c.title}」, {c.date} · 신뢰 수준: <b>{c.trust}</b></span>;
}

export default function ScienceApp() {
  const [sigma, setSigma] = useState(40);
  const [n, setN] = useState(200);
  const [seed, setSeed] = useState(7);
  const [bias, setBias] = useState(0);
  const [rel, setRel] = useState([0.95, 0.9, 0.9]);
  const pts = useMemo(() => sample(n, sigma, seed, { x: bias, y: 0 }), [n, sigma, seed, bias]);
  const cepT = theoreticalCep(sigma);
  const cepE = empiricalCep(pts);
  const inside = fractionWithin(pts, cepT);
  const spread10 = useMemo(() => estimateSpread(10, sigma, 300, 11), [sigma]);
  const spread100 = useMemo(() => estimateSpread(100, sigma, 300, 11), [sigma]);
  const view = 200;   // half-width of the virtual board in virtual units
  const sc = (v: number) => 160 + (v / view) * 150;

  return (
    <div className={s.page}>
      <header className={s.top}>
        <Link href="/guide/" className={s.back}><ArrowLeft size={16} aria-hidden="true" />안전 지도</Link>
        <h1>미사일 과학정보 <small>공개 교육자료 · 가상 예제</small></h1>
        <DisplaySettings />
      </header>
      <main className={s.main}>
        <p className={s.notice}><Info size={16} aria-hidden="true" /> 이 화면은 공개된 과학 개념을 설명하는 교육 모듈입니다. 실제 무기 제원·발사지·표적 위치를 결합하거나 파괴 확률을 계산하는 기능은 없으며, 모든 그래프는 가상 좌표를 씁니다.</p>

        <section className={s.sec} aria-labelledby="rng-h">
          <h2 id="rng-h">1. 최대 사거리와 분류</h2>
          <p><b>최대 사거리(km)</b>는 미사일이 날아갈 수 있는 가장 먼 지표면 거리입니다. 같은 미사일이라도 싣는 무게가 가벼우면 더 멀리, 무거우면 덜 멀리 갑니다 — 그래서 사거리는 &ldquo;정해진 하나의 값&rdquo;이 아니라 조건에 따라 달라지는 값입니다.</p>
          <div className={s.classBar} role="list" aria-label="탄도미사일 사거리 분류">
            {CLASSES.map((c) => <div key={c.k} role="listitem" style={{ flexGrow: c.w }}><b>{c.k}</b><span>{c.ko}</span><small>{c.range}</small></div>)}
          </div>
          <p className={s.fine}>분류 경계는 기관마다 조금씩 다릅니다. 예: 미국 국립학술원 자료는 500 km 미만을 단거리, 500–1,000 km를 &ldquo;더 짧은 중거리&rdquo;로 나누기도 합니다. 분류는 편의를 위한 것이며 성능의 우열을 뜻하지 않습니다.</p>
          <Cite k="aca" /><Cite k="nas" />
        </section>

        <section className={s.sec} aria-labelledby="cep-h">
          <h2 id="cep-h">2. CEP(원형공산오차)란 — 가상 점 분포로 배우기</h2>
          <p><b>CEP</b>(Circular Error Probable)는 &ldquo;조준점을 중심으로 그린 원 안에 전체의 50%가 들어오는 원의 반지름&rdquo;입니다. 즉 <b>중앙값</b> 개념의 오차 지표입니다. 아래는 조준점(가운데 +) 주변에 무작위로 흩어진 <b>가상 점</b>들입니다. 단위는 실제 거리가 아닌 &ldquo;가상 단위&rdquo;입니다.</p>
          <div className={s.cepWrap}>
            <svg viewBox="0 0 320 320" className={s.board} role="img" aria-label={`가상 점 ${n}개의 분포와 CEP 원. 원 안 비율 ${(inside * 100).toFixed(0)}%`}>
              <rect width="320" height="320" rx="12" className={s.boardBg} />
              {[-150, -100, -50, 0, 50, 100, 150].map((g) => <g key={g}><line x1={sc(g)} y1="10" x2={sc(g)} y2="310" className={s.grid} /><line x1="10" y1={sc(g)} x2="310" y2={sc(g)} className={s.grid} /></g>)}
              {pts.map((p, i) => <circle key={i} cx={sc(p.x)} cy={sc(p.y)} r="2.2" className={Math.hypot(p.x, p.y) <= cepT ? s.ptIn : s.ptOut} />)}
              <circle cx="160" cy="160" r={(cepT / view) * 150} className={s.cepCircle} />
              <circle cx="160" cy="160" r={(2 * cepT / view) * 150} className={s.cepCircle2} />
              <path d="M152 160h16M160 152v16" className={s.aim} />
              {bias !== 0 && <circle cx={sc(bias)} cy="160" r="4" className={s.biasDot} />}
            </svg>
            <div className={s.ctrls}>
              <label>흩어짐 정도 σ (가상 단위) <b>{sigma}</b><input type="range" min="10" max="80" value={sigma} onChange={(e) => setSigma(Number(e.target.value))} /></label>
              <label>점 개수 <b>{n}</b><input type="range" min="10" max="1000" step="10" value={n} onChange={(e) => setN(Number(e.target.value))} /></label>
              <label>계통 오차(한쪽으로 치우침) <b>{bias}</b><input type="range" min="0" max="80" value={bias} onChange={(e) => setBias(Number(e.target.value))} /></label>
              <button type="button" className={s.btn} onClick={() => setSeed((x) => x + 1)}><Dice5 size={16} aria-hidden="true" />다시 뽑기</button>
              <dl className={s.stats}>
                <div><dt>이론 CEP = {CEP_FACTOR.toFixed(4)} × σ</dt><dd>{cepT.toFixed(1)}</dd></div>
                <div><dt>표본에서 잰 CEP (거리 중앙값)</dt><dd>{cepE.toFixed(1)}</dd></div>
                <div><dt>이론 원 안에 든 비율</dt><dd>{(inside * 100).toFixed(1)}%</dd></div>
              </dl>
              <p className={s.fine}>안쪽 원 = CEP(50%), 바깥 원 = 2×CEP. 치우침이 없는 원형 정규분포에서 k×CEP 안에 들 확률은 1 − 2^(−k²)입니다: 1배 {(pWithin(1) * 100).toFixed(0)}%, 2배 {(pWithin(2) * 100).toFixed(2)}%, 3배 {(pWithin(3) * 100).toFixed(1)}%. 계통 오차를 넣으면 같은 원 안 비율이 떨어집니다 — &ldquo;흩어짐&rdquo;과 &ldquo;치우침&rdquo;은 다른 종류의 오차입니다.</p>
            </div>
          </div>
        </section>

        <section className={s.sec} aria-labelledby="unc-h">
          <h2 id="unc-h">3. 확률과 불확실성</h2>
          <p>통계값은 &ldquo;몇 개를 보고 잰 값인가&rdquo;에 따라 믿을 만한 정도가 달라집니다. 같은 분포(σ = {sigma})에서 CEP를 300번 다시 재 보면:</p>
          <table className={s.table}>
            <thead><tr><th>표본 크기</th><th>하위 10%</th><th>중앙</th><th>상위 10%</th><th>폭</th></tr></thead>
            <tbody>
              {[['점 10개', spread10], ['점 100개', spread100]].map(([l, v]) => { const x = v as { p10: number; p50: number; p90: number }; return <tr key={l as string}><td>{l as string}</td><td>{x.p10.toFixed(1)}</td><td>{x.p50.toFixed(1)}</td><td>{x.p90.toFixed(1)}</td><td>{(x.p90 - x.p10).toFixed(1)}</td></tr>; })}
            </tbody>
          </table>
          <p className={s.fine}>표본이 적으면 같은 대상을 재도 값이 크게 흔들립니다. 공개 자료의 숫자 하나에는 늘 이런 불확실성이 있으며, 그래서 이 사이트는 출처·날짜·신뢰 수준을 함께 표시합니다.</p>
        </section>

        <section className={s.sec} aria-labelledby="rel-h">
          <h2 id="rel-h">4. 시스템 신뢰도의 일반 개념 — 대피소 비상전원 예시</h2>
          <p>여러 부품이 <b>모두</b> 작동해야 하는 구조(직렬)는 부품이 늘수록 전체 신뢰도가 낮아지고, <b>하나만</b> 작동해도 되는 구조(병렬·이중화)는 높아집니다. 예: 대피소의 발전기·축전지·인버터.</p>
          <div className={s.relGrid}>
            {['발전기', '축전지', '인버터'].map((nm, i) => <label key={nm}>{nm} 작동 확률 <b>{(rel[i] * 100).toFixed(0)}%</b>
              <input type="range" min="0.5" max="0.99" step="0.01" value={rel[i]} onChange={(e) => setRel((r) => r.map((v, j) => (j === i ? Number(e.target.value) : v)))} /></label>)}
          </div>
          <dl className={s.stats}>
            <div><dt>직렬: 세 장치가 모두 필요</dt><dd>{(series(rel) * 100).toFixed(1)}%</dd></div>
            <div><dt>병렬: 발전기 또는 축전지 중 하나면 충분</dt><dd>{(parallel([rel[0], rel[1]]) * 100).toFixed(1)}%</dd></div>
          </dl>
          <p className={s.fine}>직렬 R = r₁×r₂×r₃, 병렬 R = 1 − (1−r₁)(1−r₂). 일반 공학 개념이며 특정 장비의 실제 값이 아닙니다.</p>
        </section>

        <section className={s.sec} aria-labelledby="kt-h">
          <h2 id="kt-h">5. 위력 단위 kt · Mt의 의미</h2>
          <p><b>1 kt</b>(킬로톤)는 TNT 1,000톤이 폭발할 때와 같은 에너지로, 정의상 {KT_J.toExponential(3).replace('e+', ' × 10^')} J입니다. <b>1 Mt</b>(메가톤) = 1,000 kt. 이 단위는 에너지의 크기만 나타내며, 실제 영향은 폭발 높이·지형·날씨·건물 등에 크게 좌우됩니다.</p>
          <div className={s.logBar} role="list" aria-label="역사적 사건의 공개 추정 위력 (로그 눈금)">
            {EVENTS.map((e) => <div key={e.label} role="listitem" className={s.logRow}>
              <span className={s.logLabel}>{e.label}</span>
              <span className={s.logTrack}><span className={s.logFill} style={{ width: `${(Math.log10(e.kt) / Math.log10(100000)) * 100}%` }} /></span>
              <small>{e.trust}</small>
            </div>)}
          </div>
          <p className={s.fine}>막대는 로그 눈금(10배마다 같은 길이)입니다. 위력에서 피해 범위를 계산하는 기능은 이 모듈에 없습니다.</p>
          <Cite k="nist" /><Cite k="glasstone" />
        </section>

        <section className={s.sec} aria-labelledby="his-h">
          <h2 id="his-h">6. 역사적으로 공개된 정보</h2>
          <ol className={s.history}>{HISTORY.map((h) => <li key={h.y + h.t}><b>{h.y}</b>{h.t}</li>)}</ol>
          <p className={s.fine}>V-2·스푸트니크·쿠바 미사일 위기는 널리 기록된 일반 역사 사실이며, 조약 연도는 아래 공식 조약 자료를 기준으로 했습니다.</p>
          <Cite k="unoda" /><Cite k="newstart" />
        </section>

        <section className={s.sec} aria-labelledby="arms-h">
          <h2 id="arms-h">7. 핵무기 군축과 비확산</h2>
          <ul className={s.list}>
            <li><b>NPT</b> 핵확산금지조약 — 비확산·군축·원자력의 평화적 이용. IAEA 안전조치로 검증합니다.</li>
            <li><b>CTBT</b> 포괄적 핵실험금지조약 — 모든 핵폭발 시험 금지. 국제감시체제(IMS)가 지진파·공중음파·방사성핵종을 관측합니다. 발효 요건(부속서 2 국가 비준) 미충족.</li>
            <li><b>TPNW</b> 핵무기금지조약 — 2021년 발효. 핵무기 보유국은 가입하지 않았습니다.</li>
            <li><b>MTCR</b> 미사일기술통제체제 — 500 kg 이상을 300 km 이상 운반할 수 있는 미사일·기술의 수출을 엄격히 통제하는 자발적 다자 체제(1987).</li>
            <li><b>New START</b> — 2011년 발효, 2021년 5년 연장, 2026년 2월 5일 만료. 후속 협상은 이 자료 확인일 기준 공개된 합의가 없습니다.</li>
          </ul>
          <Cite k="unoda" /><Cite k="ctbto" /><Cite k="mtcr" /><Cite k="newstart" />
        </section>

        <section className={s.sec} aria-labelledby="lim-h">
          <h2 id="lim-h">자료의 한계</h2>
          <ul className={s.list}>
            <li>국가별 무기 정보는 공개 추정치가 대부분이며 기관마다 다릅니다. 이 화면은 개별 무기 제원을 다루지 않습니다.</li>
            <li>CEP 그래프는 원형 정규분포를 가정한 가상 예제입니다. 실제 오차는 분포 모양이 다르고 계통 오차가 섞일 수 있습니다.</li>
            <li>지도에서 두 지점 사이 거리를 재야 하면 <Link href="/guide/">안전 지도의 일반 거리 재기 도구</Link>를 쓰세요(무기 정보와 연결되지 않음).</li>
          </ul>
        </section>
      </main>
      <SiteFooter><p className={s.foot}>NUKE AEGIS 교육·훈련용 · 실제 비상 시에는 공식 재난 안내를 따르세요.</p></SiteFooter>
      <MobileTabBar />
    </div>
  );
}
