'use client';
// 핵폭발 시네마틱 교육 모드 — 7 scenes (지시서 2 §05) with the full control panel (§07). Dark cinematic design only
// here (§09). Nothing plays until the viewer presses 시작: sound is OFF and the 섬광 감소 모드 is ON by default, and
// prefers-reduced-motion turns on 애니메이션 감소. Times and sizes are staging, not physics.
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import type { Quality } from './Nuclear3D';
import c from './cine.module.css';

const Nuclear3D = dynamic(() => import('./Nuclear3D'), { ssr: false, loading: () => <div className={c.loading}>3D 장면 불러오는 중…</div> });

type Scene = { id: string; title: string; sec: number; text: string; act: string; vis: 'alert' | 'flash' | 'fireball' | 'shock' | 'cloud' | 'fallout' | 'survive'; t3d?: number };
export const SCENES: Scene[] = [
  { id: 's1', title: 'SCENE 01 · 핵재난 경보', sec: 7, vis: 'alert', text: '민방위 공습경보(3분간 파상음 사이렌)나 재난문자로 위험이 알려집니다. 이 화면은 교육용 연출이며 실제 경보가 아닙니다.', act: '경보를 들으면 즉시 가까운 지하시설·건물 안쪽으로 대피하세요.' },
  { id: 's2', title: 'SCENE 02 · 핵폭발 섬광', sec: 6, vis: 'flash', t3d: 0, text: '폭발 순간 매우 강한 빛이 나옵니다. 빛은 충격파보다 먼저 도착합니다.', act: '섬광 쪽을 보지 말고 즉시 엎드려 눈을 가리세요. 창문에서 떨어지세요.' },
  { id: 's3', title: 'SCENE 03 · 화구 형성', sec: 7, vis: 'fireball', t3d: 0.6, text: '아주 뜨거운 공기 덩어리(화구)가 생겨 커지며 떠오릅니다. 강한 열복사가 화상과 화재를 일으킬 수 있습니다.', act: '벽·그늘 뒤에서 피부 노출을 줄이고 머리와 목을 보호하세요.' },
  { id: 's4', title: 'SCENE 04 · 충격파', sec: 7, vis: 'shock', t3d: 2.5, text: '압력이 높은 공기의 벽이 바깥으로 퍼지며 유리창을 깨고 물체를 날립니다. 섬광 뒤 몇 초에서 수십 초 뒤에 올 수 있습니다.', act: '충격파가 지나갈 때까지 엎드린 채 기다리고, 유리·날아오는 물체를 조심하세요.' },
  { id: 's5', title: 'SCENE 05 · 버섯구름', sec: 8, vis: 'cloud', t3d: 6, text: '뜨거운 공기가 솟아오르며 흙·먼지를 끌어올려 버섯구름을 만듭니다. 이 먼지에 방사성 물질이 섞여 낙진이 됩니다.', act: '충격파가 지나면 바로 튼튼한 건물 안쪽이나 지하로 들어가세요.' },
  { id: 's6', title: 'SCENE 06 · 방사성 낙진 교육', sec: 9, vis: 'fallout', text: '낙진은 바람을 타고 멀리까지 떨어질 수 있습니다. 시간이 지나면 방사선 세기가 빠르게 줄어듭니다 (7:10 법칙 — 대략적인 경험칙).', act: '들어가기 · 머무르기 · 안내 듣기. 밖에 있었다면 겉옷을 벗어 봉투에 넣고, 린스 없이 샴푸로 씻으세요.' },
  { id: 's7', title: 'SCENE 07 · 생존 및 대피', sec: 0, vis: 'survive', text: '미리 준비하면 살아남을 가능성이 크게 높아집니다. 대피소 위치, 생존배낭, 가족 연락 계획을 지금 준비하세요.', act: '실제 상황에서는 정부·지자체의 공식 지시를 가장 먼저 따르세요.' },
];

export default function Cinematic({ onExit, initialScene = 0 }: { onExit: () => void; initialScene?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  const [idx, setIdx] = useState(initialScene);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [sound, setSound] = useState(false);
  const [flashReduce, setFlashReduce] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [quality, setQuality] = useState<Quality>('low');
  const [still, setStill] = useState<'air' | 'cloud' | null>(null);
  const [restartKey, setRestartKey] = useState(0);
  const siren = useRef<HTMLAudioElement | null>(null);
  const scene = SCENES[idx];

  useEffect(() => {
    const rm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (rm) setReduceMotion(true);
    const mobile = window.matchMedia?.('(max-width: 760px)').matches || (navigator.hardwareConcurrency || 4) <= 4;
    setQuality(mobile ? 'low' : 'high');
    const prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    root.current?.querySelector<HTMLElement>('[data-cine-start]')?.focus();
    return () => { document.body.style.overflow = prevOverflow; siren.current?.pause(); };
  }, []);

  // scene clock
  useEffect(() => {
    if (!started || !playing || !scene.sec) return;
    const id = window.setInterval(() => setElapsed((e) => e + 0.25), 250);
    return () => window.clearInterval(id);
  }, [started, playing, scene.sec, idx]);
  useEffect(() => {
    if (scene.sec && elapsed >= scene.sec) { if (idx < SCENES.length - 1) { setIdx(idx + 1); setElapsed(0); } else setPlaying(false); }
  }, [elapsed, scene.sec, idx]);
  useEffect(() => { if (scene.vis === 'survive') setPlaying(false); }, [scene.vis]);

  // educational alert tone only when sound is ON (never autoplays)
  useEffect(() => {
    if (!sound || !started || scene.vis !== 'alert' || !playing) { siren.current?.pause(); return; }
    if (!siren.current) { siren.current = new Audio('/sounds/siren.mp3'); siren.current.volume = 0.35; }
    siren.current.currentTime = 0; void siren.current.play().catch(() => {});
    return () => siren.current?.pause();
  }, [sound, started, scene.vis, playing]);

  const go = useCallback((n: number) => { const i = Math.max(0, Math.min(SCENES.length - 1, n)); setIdx(i); setElapsed(0); setStill(null); setRestartKey((k) => k + 1); }, []);
  const exit = useCallback(() => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); onExit(); }, [onExit]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) { e.preventDefault(); if (still) setStill(null); else exit(); }
      if (!started) return;
      if (e.key === 'ArrowRight') go(idx + 1);
      if (e.key === 'ArrowLeft') go(idx - 1);
      if (e.key === ' ' && (e.target as HTMLElement)?.tagName !== 'BUTTON') { e.preventDefault(); setPlaying((p) => !p); }
    };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [started, idx, go, exit, still]);

  const full = () => {
    const el = root.current; if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void el.requestFullscreen?.().catch(() => {});
  };

  const vid = (src: string, poster: string, from = 0) => reduceMotion
    // eslint-disable-next-line @next/next/no-img-element
    ? <img className={c.media} src={poster} alt="" />
    : <video key={src + idx + restartKey} className={c.media} src={src} poster={poster} muted={!sound} playsInline autoPlay={playing} preload="metadata"
        onLoadedMetadata={(e) => { (e.target as HTMLVideoElement).currentTime = from; }} ref={(v) => { if (v) { if (playing) void v.play().catch(() => {}); else v.pause(); } }} aria-hidden="true" />;

  const visual = () => {
    if (still) return <img className={c.media} src={still === 'air' ? '/img/nx/airburst-1672.webp' : '/img/nx/surfaceburst-1672.webp'} alt={still === 'air' ? '공중폭발 교육용 재현 이미지' : '버섯구름 교육용 재현 이미지'} />; // eslint-disable-line @next/next/no-img-element
    if (mode === '3d' && scene.t3d != null) return <Nuclear3D playing={playing} startAt={scene.t3d} restartKey={restartKey} quality={quality} flashReduce={flashReduce} reduceMotion={reduceMotion} />;
    switch (scene.vis) {
      case 'alert': return <div className={c.alert} data-anim={!reduceMotion && playing ? '1' : '0'}><b>교육용 경보 화면</b><span>실제 경보가 아닙니다 · EDUCATIONAL DRILL</span><strong>공습경보 — 즉시 대피</strong></div>;
      // eslint-disable-next-line @next/next/no-img-element
      case 'flash': return <div className={c.stack}><img className={c.media} src="/img/nx/airburst-1672.webp" alt="" /><div className={c.flash} data-strength={flashReduce ? 'low' : 'high'} data-anim={!reduceMotion && playing ? '1' : '0'} key={restartKey + idx} /></div>;
      case 'fireball': return vid('/video/airburst-fireball.mp4', '/video/airburst-fireball-poster.webp');
      case 'shock': return <div className={c.stack}>{vid('/video/mushroom-shockwave.mp4', '/video/mushroom-shockwave-poster.webp', 2)}{!reduceMotion && <div className={c.wave} data-anim={playing ? '1' : '0'} />}</div>;
      // eslint-disable-next-line @next/next/no-img-element
      case 'cloud': return <img className={`${c.media} ${!reduceMotion && playing ? c.kb : ''}`} src="/img/nx/surfaceburst-1672.webp" alt="" />;
      case 'fallout': return <div className={c.panel}><h3>방사성 낙진 — 이렇게 피하세요</h3><ol><li><b>들어가기</b> 건물 안쪽·지하로</li><li><b>머무르기</b> 문·창문 닫고 환기 끄기</li><li><b>안내 듣기</b> TV·라디오·재난문자</li><li><b>씻기</b> 겉옷 벗어 봉투에, 린스 없이 샴푸</li></ol><p>시간이 7배 지나면 방사선 세기가 약 1/10로 줄어든다는 경험칙이 있지만, 대피를 끝낼 시점은 정부 안내로 정합니다.</p></div>;
      case 'survive': return <div className={c.panel}><h3>지금 준비하세요</h3><div className={c.links}>
        <Link href="/safe72/shelters/">민방위 대피시설 찾기</Link><Link href="/safe72/builder/">SAFE72 생존배낭 만들기</Link><Link href="/prepare/">가족 비상대응계획</Link><Link href="/now/">지금 할 일</Link><Link href="/encyclopedia/survival/">핵재난 생존 및 대피</Link><a href="https://www.safekorea.go.kr" target="_blank" rel="noopener noreferrer">국민재난안전포털 ↗</a></div></div>;
    }
  };

  return (
    <div className={c.root} ref={root} role="dialog" aria-modal="true" aria-label="핵폭발 시네마틱 교육 모드" data-cinematic>
      {!started ? (
        <div className={c.gate} data-cine-gate>
          <h2>핵폭발 시네마틱 교육 모드</h2>
          <p>핵재난 경보부터 섬광·화구·충격파·버섯구름·낙진·대피까지 7개 장면을 순서대로 보여 줍니다. 장면의 시간과 크기는 <b>교육용 연출</b>이며 실제 핵폭발의 진행 시간이나 피해 범위를 예측하는 값이 아닙니다. 사용한 이미지·영상은 실제 사진이 아닌 <b>교육용 재현 이미지</b>입니다.</p>
          <fieldset className={c.opts}>
            <legend>시작 전 설정</legend>
            <label><input type="checkbox" checked={flashReduce} onChange={(e) => setFlashReduce(e.target.checked)} data-opt="flash" /> 섬광 감소 모드 (권장 · 광과민성 사용자 보호)</label>
            <label><input type="checkbox" checked={reduceMotion} onChange={(e) => setReduceMotion(e.target.checked)} data-opt="motion" /> 애니메이션 감소 모드 (영상 대신 정지 이미지)</label>
            <label><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} data-opt="sound" /> 교육용 경보음·영상 소리 켜기 (기본 꺼짐)</label>
          </fieldset>
          <p className={c.small}>번쩍이는 빛에 민감하거나 발작을 겪은 적이 있다면 섬광 감소 모드를 켠 채 보시거나, 아래 &lsquo;행동요령만 보기&rsquo;를 고르세요.</p>
          <div className={c.gateBtns}>
            <button type="button" className={c.primary} onClick={() => { setStarted(true); setPlaying(true); setElapsed(0); }} data-cine-start>시작</button>
            <button type="button" onClick={() => { setStarted(true); go(6); }}>행동요령만 보기</button>
            <button type="button" onClick={exit}>닫기</button>
          </div>
        </div>
      ) : (<>
        <div className={c.stage} data-scene={scene.id} data-mode={mode}>{visual()}
          <span className={c.badge}>교육용 재현 · 실제 사진·시뮬레이션 아님</span>
        </div>
        <div className={c.caption} aria-live="polite">
          <h2>{still ? (still === 'air' ? '공중폭발 이미지' : '버섯구름 이미지') : scene.title}</h2>
          {!still && <><p>{scene.text}</p><p className={c.act}><b>행동</b> {scene.act}</p></>}
          {still && <p>교육용 재현 이미지입니다. 원본 해상도 1672×941. &lsquo;닫기&rsquo;나 장면 버튼을 누르면 돌아갑니다.</p>}
          <div className={c.progress} aria-hidden="true">{SCENES.map((x, i) => <span key={x.id} data-on={i < idx ? 'done' : i === idx ? 'cur' : ''} style={i === idx && x.sec ? { ['--p' as string]: `${Math.min(100, (elapsed / x.sec) * 100)}%` } : undefined} />)}</div>
          <p className={c.small}>장면 {idx + 1}/{SCENES.length} · 시간·규모는 교육용 연출입니다.</p>
        </div>
        <div className={c.bar} role="toolbar" aria-label="시각화 컨트롤">
          <button type="button" onClick={() => setPlaying((p) => !p)} data-ctl="play" aria-label={playing ? '일시정지' : '재생'}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}<span>{playing ? '일시정지' : '재생'}</span></button>
          <button type="button" onClick={() => { go(0); setPlaying(true); }} data-ctl="restart"><RotateCcw size={18} aria-hidden="true" /><span>처음부터</span></button>
          <button type="button" onClick={() => go(idx - 1)} disabled={idx === 0} data-ctl="prev"><ChevronLeft size={18} aria-hidden="true" /><span>이전 장면</span></button>
          <button type="button" onClick={() => go(idx + 1)} disabled={idx === SCENES.length - 1} data-ctl="next"><ChevronRight size={18} aria-hidden="true" /><span>다음 장면</span></button>
          <button type="button" onClick={() => { setStill('air'); setPlaying(false); }} aria-pressed={still === 'air'} data-ctl="air"><span>공중폭발 이미지</span></button>
          <button type="button" onClick={() => { setStill('cloud'); setPlaying(false); }} aria-pressed={still === 'cloud'} data-ctl="cloud"><span>버섯구름 이미지</span></button>
          <button type="button" onClick={() => { setMode('2d'); setStill(null); }} aria-pressed={mode === '2d'} data-ctl="2d"><span>2D 이미지 모드</span></button>
          <button type="button" onClick={() => { setMode('3d'); setStill(null); if (scene.t3d == null) go(1); }} aria-pressed={mode === '3d'} data-ctl="3d"><span>3D 교육 모드</span></button>
          <button type="button" onClick={full} data-ctl="full"><Expand size={18} aria-hidden="true" /><span>전체화면</span></button>
          <button type="button" onClick={() => setSound((v) => !v)} aria-pressed={sound} data-ctl="sound">{sound ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}<span>음향 {sound ? 'ON' : 'OFF'}</span></button>
          <label className={c.sel}><span>그래픽 품질</span><select value={quality} onChange={(e) => setQuality(e.target.value as Quality)} data-ctl="quality"><option value="low">저사양 (모바일)</option><option value="high">고품질 (PC)</option></select></label>
          <button type="button" onClick={() => setFlashReduce((v) => !v)} aria-pressed={flashReduce} data-ctl="flash"><span>섬광 감소 {flashReduce ? 'ON' : 'OFF'}</span></button>
          <button type="button" onClick={() => setReduceMotion((v) => !v)} aria-pressed={reduceMotion} data-ctl="motion"><span>애니메이션 감소 {reduceMotion ? 'ON' : 'OFF'}</span></button>
          <button type="button" onClick={() => { go(6); }} data-ctl="actions"><span>핵재난 행동요령</span></button>
          <button type="button" onClick={exit} className={c.exit} data-ctl="exit"><X size={18} aria-hidden="true" /><span>시각화 종료</span></button>
        </div>
      </>)}
    </div>
  );
}
