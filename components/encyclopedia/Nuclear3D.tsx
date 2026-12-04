'use client';
// 3D 핵폭발 교육 장면 (Three.js / WebGL) — a VIRTUAL environment: flat ground, generic blocks, no map, no coordinates,
// no real city. Timing and sizes are staging for education, not physics (지시서 2 §05·§06). Effects: flash, fireball
// (shader), rising stem + cap particles (GPU points, additive), ground shock ring, dust, sky light change, orbit camera.
// Photosensitivity: `flashReduce` caps the flash and fireball brightness; `reduceMotion` freezes the timeline at the
// formed cloud and stops auto-rotation.
import { useEffect, useRef, useState } from 'react';
import type * as T3 from 'three';

export type Quality = 'low' | 'high';
type Props = { playing: boolean; startAt?: number; restartKey?: number; quality: Quality; flashReduce: boolean; reduceMotion: boolean; autoRotate?: boolean; onTime?: (t: number) => void; height?: number | string };

export const TIMELINE = { flash: [0, 1.2], fireball: [0.3, 5], shock: [1.5, 7], cloud: [3, 18], end: 20 } as const;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

export default function Nuclear3D({ playing, startAt = 0, restartKey = 0, quality, flashReduce, reduceMotion, autoRotate = true, onTime, height = '100%' }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef({ t: startAt, playing, flashReduce, reduceMotion, autoRotate });
  const [err, setErr] = useState('');
  state.current.playing = playing; state.current.flashReduce = flashReduce; state.current.reduceMotion = reduceMotion; state.current.autoRotate = autoRotate;
  useEffect(() => { state.current.t = reduceMotion ? 14 : startAt; }, [startAt, restartKey, reduceMotion]);

  useEffect(() => {
    let disposed = false; let raf = 0;
    const el = host.current!;
    let cleanup = () => {};
    (async () => {
      try {
        const THREE = await import('three');
        const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
        if (disposed) return;
        const probe = document.createElement('canvas');
        if (!probe.getContext('webgl2') && !probe.getContext('webgl')) throw new Error('WebGL을 쓸 수 없는 브라우저입니다.');
        const hi = quality === 'high';
        const renderer = new THREE.WebGLRenderer({ antialias: hi, powerPreference: hi ? 'high-performance' : 'low-power' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, hi ? 2 : 1));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        el.appendChild(renderer.domElement);
        renderer.domElement.setAttribute('aria-hidden', 'true');
        renderer.domElement.style.display = 'block';
        const scene = new THREE.Scene();
        const skyDay = new THREE.Color('#1c2c48'), skyFlash = new THREE.Color('#ffe9c4'), skyAfter = new THREE.Color('#3a2418');
        scene.background = skyDay.clone();
        scene.fog = new THREE.Fog(skyDay.clone(), 120, 520);
        const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 2000);
        camera.position.set(150, 60, 200);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 45, 0); controls.enableDamping = true; controls.minDistance = 60; controls.maxDistance = 520; controls.maxPolarAngle = Math.PI * 0.49;

        // light
        const hemi = new THREE.HemisphereLight('#9fb6d9', '#1a1a1a', 0.7); scene.add(hemi);
        const blastLight = new THREE.PointLight('#ffb36b', 0, 900, 1.2); blastLight.position.set(0, 40, 0); scene.add(blastLight);

        // virtual ground + generic blocks (no real place)
        const ground = new THREE.Mesh(new THREE.CircleGeometry(600, 64), new THREE.MeshStandardMaterial({ color: '#2b3340', roughness: 1 }));
        ground.rotation.x = -Math.PI / 2; scene.add(ground);
        const grid = new THREE.GridHelper(1000, 50, '#3c4a5e', '#313b4a'); (grid.material as T3.Material).transparent = true; (grid.material as T3.Material).opacity = 0.35; scene.add(grid);
        const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#56606e', roughness: 0.85 }), hi ? 420 : 160);
        const m4 = new THREE.Matrix4(); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < blocks.count; i++) {
          const r = 70 + rnd() * 330, a = rnd() * Math.PI * 2, h = 4 + rnd() * (r < 160 ? 26 : 14), w = 5 + rnd() * 8;
          m4.compose(new THREE.Vector3(Math.cos(a) * r, h / 2, Math.sin(a) * r), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 3), new THREE.Vector3(w, h, w));
          blocks.setMatrixAt(i, m4);
        }
        scene.add(blocks);

        // fireball: noise shader, brightness controlled by uniform
        const fireMat = new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 }, uHeat: { value: 1 }, uAlpha: { value: 0 } },
          transparent: true, depthWrite: false,
          vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(normalMatrix*normal); vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
          fragmentShader: `uniform float uTime; uniform float uHeat; uniform float uAlpha; varying vec3 vN; varying vec3 vP;
            float h(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
            float n(vec3 p){vec3 i=floor(p);vec3 f=fract(p);f=f*f*(3.0-2.0*f);
              return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                         mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
            void main(){ float k=n(vP*2.4+vec3(0.0,uTime*0.8,0.0))*0.6+n(vP*5.5-uTime*0.5)*0.4;
              float rim=pow(1.0-abs(dot(vN,vec3(0,0,1))),2.0);
              vec3 hot=vec3(1.0,0.95,0.8), mid=vec3(1.0,0.55,0.15), cool=vec3(0.45,0.12,0.05);
              vec3 c=mix(mix(cool,mid,k),hot,clamp(uHeat-0.2*rim,0.0,1.0)*k);
              c=mix(c,cool*0.6,rim*0.5); gl_FragColor=vec4(c*(0.75+uHeat*0.9),uAlpha*(0.8+0.2*k)); }`,
        });
        const fire = new THREE.Mesh(new THREE.SphereGeometry(1, hi ? 64 : 32, hi ? 48 : 24), fireMat); scene.add(fire);

        // particles (stem + cap + dust) — one Points cloud, positions computed on the CPU per frame from fixed seeds
        const N = hi ? 9000 : 3000;
        const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), seedA = new Float32Array(N * 4);
        for (let i = 0; i < N; i++) { seedA[i * 4] = rnd(); seedA[i * 4 + 1] = rnd(); seedA[i * 4 + 2] = rnd(); seedA[i * 4 + 3] = rnd(); }
        const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
        // soft round sprite for every particle (smoke puff look instead of squares)
        const sc = document.createElement('canvas'); sc.width = sc.height = 64;
        const g2 = sc.getContext('2d')!; const gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
        const sprite = new THREE.CanvasTexture(sc);
        const pm = new THREE.PointsMaterial({ map: sprite, alphaTest: 0.01, size: hi ? 5 : 6.5, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
        pm.toneMapped = false;
        const points = new THREE.Points(pg, pm); points.frustumCulled = false; scene.add(points);   // positions move every frame

        // shock ring on the ground
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 96), new THREE.MeshBasicMaterial({ color: '#ffd9a8', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.4; scene.add(ring);

        const resize = () => { const w = el.clientWidth || 640, h = el.clientHeight || 360; renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / h; camera.updateProjectionMatrix(); };
        const ro = new ResizeObserver(resize); ro.observe(el); resize();

        const tmpC = new THREE.Color(), gray = new THREE.Color().setRGB(0.5, 0.45, 0.41, THREE.SRGBColorSpace), dust = new THREE.Color().setRGB(0.48, 0.43, 0.38, THREE.SRGBColorSpace);
        let last = performance.now(); let frames = 0, slowFrames = 0;
        const frame = (now: number) => {
          raf = requestAnimationFrame(frame);
          const dt = Math.min(0.1, (now - last) / 1000); last = now;
          const S = state.current;
          if (S.playing && !S.reduceMotion) S.t = Math.min(TIMELINE.end, S.t + dt);
          const t = S.t; onTime?.(t);
          // auto quality: many slow frames on "high" → fewer pixels
          frames++; if (dt > 0.05) slowFrames++; if (frames === 120 && slowFrames > 60) renderer.setPixelRatio(1);
          const flashMax = S.flashReduce ? 0.18 : 0.9;
          const fl = t < TIMELINE.flash[1] ? (1 - t / TIMELINE.flash[1]) : 0;
          const after = clamp((t - 2) / 10);
          (scene.background as T3.Color).copy(skyDay).lerp(skyAfter, after * 0.7).lerp(skyFlash, fl * flashMax);
          (scene.fog as T3.Fog).color.copy(scene.background as T3.Color);
          blastLight.intensity = (fl * (S.flashReduce ? 30 : 160) + clamp(1 - (t - 1) / 8) * (S.flashReduce ? 10 : 40)) * (t > 0 ? 1 : 0);
          hemi.intensity = 0.7 + fl * (S.flashReduce ? 0.2 : 1.2);
          // fireball rises and cools
          const fb = clamp((t - TIMELINE.fireball[0]) / (TIMELINE.fireball[1] - TIMELINE.fireball[0]));
          const r = 6 + 26 * ease(fb * 1.4);
          fire.scale.setScalar(r); fire.position.set(0, 40 + 55 * ease(clamp((t - 1) / 12)), 0);
          fireMat.uniforms.uTime.value = t; fireMat.uniforms.uHeat.value = (0.35 + 0.65 * (1 - fb)) * (S.flashReduce ? 0.8 : 1);
          fireMat.uniforms.uAlpha.value = t <= 0.05 ? 0 : clamp(1.2 - clamp((t - 6) / 8)) * 0.95;
          // ring
          const sk = clamp((t - TIMELINE.shock[0]) / (TIMELINE.shock[1] - TIMELINE.shock[0]));
          ring.scale.setScalar(10 + 420 * ease(sk)); (ring.material as T3.MeshBasicMaterial).opacity = sk > 0 && sk < 1 ? (1 - sk) * 0.7 : 0;
          // particles
          const cl = clamp((t - TIMELINE.cloud[0]) / (TIMELINE.cloud[1] - TIMELINE.cloud[0]));
          const capY = 40 + 70 * ease(cl * 1.2), capR = 20 + 45 * ease(cl);
          for (let i = 0; i < N; i++) {
            const a = seedA[i * 4], b = seedA[i * 4 + 1], c = seedA[i * 4 + 2], d = seedA[i * 4 + 3];
            let x = 0, y = -999, z = 0; let k = 0;
            if (i < N * 0.55) {            // cap: torus-like roll
              const th = a * Math.PI * 2, ph = b * Math.PI * 2 + t * 0.6 * (c > 0.5 ? 1 : -1);
              const R = capR * (0.55 + 0.3 * c), rr = capR * 0.38 * (0.6 + 0.6 * d);
              x = Math.cos(th) * (R + Math.cos(ph) * rr); z = Math.sin(th) * (R + Math.cos(ph) * rr); y = capY + Math.sin(ph) * rr * 0.75;
              if (cl <= 0) y = -999; k = 1 - cl * 0.8;
            } else if (i < N * 0.82) {     // stem
              const h = b * capY, w = 4 + 10 * (1 - b) * cl + 3 * c;
              const th = a * Math.PI * 2 + t * 0.4; x = Math.cos(th) * w; z = Math.sin(th) * w; y = h * clamp(cl * 1.5);
              if (cl <= 0) y = -999; k = 0.6 - b * 0.3;
            } else {                       // dust skirt pushed by the shock
              const th = a * Math.PI * 2, rr = (10 + 380 * ease(sk) * (0.4 + 0.6 * b)); x = Math.cos(th) * rr; z = Math.sin(th) * rr; y = 1 + c * 12 * ease(sk);
              if (sk <= 0) y = -999; k = 0.15;
            }
            pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
            tmpC.setRGB(1, 0.5 + 0.35 * k, 0.18 + 0.3 * k, THREE.SRGBColorSpace).lerp(gray, clamp(cl * 1.1 - k * 0.4));
            if (i >= N * 0.82) tmpC.copy(dust);
            // additive phase adds up → dimmer per particle
            const br = cl > 0.45 ? 0.95 : (S.flashReduce ? 0.32 : 0.45);
            col[i * 3] = tmpC.r * br; col[i * 3 + 1] = tmpC.g * br; col[i * 3 + 2] = tmpC.b * br;
          }
          pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true;
          const blend = cl > 0.45 ? THREE.NormalBlending : THREE.AdditiveBlending;   // glowing early, smoky later
          if (pm.blending !== blend) { pm.blending = blend; pm.opacity = cl > 0.45 ? 0.55 : 0.85; pm.needsUpdate = true; }
          controls.autoRotate = S.autoRotate && !S.reduceMotion; controls.autoRotateSpeed = 0.5; controls.update();
          renderer.render(scene, camera);
        };
        raf = requestAnimationFrame(frame);
        el.setAttribute('data-3d-ready', '1');
        cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); pg.dispose(); pm.dispose(); sprite.dispose(); fireMat.dispose(); renderer.domElement.remove(); };
      } catch (e) {
        if (!disposed) setErr((e as Error).message || '3D 장면을 시작하지 못했습니다.');
      }
    })();
    return () => { disposed = true; cancelAnimationFrame(raf); cleanup(); };
  }, [quality]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={host} style={{ position: 'relative', width: '100%', height, minHeight: 240, background: '#0b1220', borderRadius: 12, overflow: 'hidden', touchAction: 'none' }}
      role="img" aria-label="가상의 지면 위에서 핵폭발 섬광, 화구, 충격파, 버섯구름이 생기는 과정을 보여 주는 교육용 3D 장면. 실제 장소·규모가 아님" data-3d>
      {err && <p style={{ position: 'absolute', inset: 0, margin: 0, display: 'grid', placeItems: 'center', padding: 16, color: '#e2e8f0', textAlign: 'center' }} data-3d-error>3D 교육 장면을 표시할 수 없습니다: {err} — 2D 이미지 모드를 이용하세요.</p>}
    </div>
  );
}
