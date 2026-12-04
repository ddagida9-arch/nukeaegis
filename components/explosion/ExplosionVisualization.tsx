'use client';
// Conceptual explosion animation with FIXED educational presets (same size/duration for every mass
// and height). Airburst: glowing sphere + smoke at altitude. Surface burst: hemisphere + dust ring +
// dust and smoke from the ground. Not a physical simulation.
import { useEffect, useRef } from 'react';
import type * as CesiumNS from 'cesium';
import { EFFECT_PRESET, dustRingRadius, effectiveAgl, isFinished, lightIntensity, lightRadius } from '@/lib/explosion/logic';
import type { CesiumCtx, ExplosionState } from './types';

type Props = {
  ctx: CesiumCtx | null;
  state: ExplosionState;
  terrainHeight: number;
  /** increments on every fresh start; 0 = reset (nothing shown) */
  runId: number;
  isPlaying: boolean;
  onTime: (t: number) => void;
  onFinished: () => void;
};

function particleImage(rgb: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},1)`);
  gr.addColorStop(0.5, `rgba(${rgb},0.55)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export default function ExplosionVisualization({ ctx, state, terrainHeight, runId, isPlaying, onTime, onFinished }: Props) {
  const tRef = useRef(0);
  const playRef = useRef(isPlaying);
  playRef.current = isPlaying;
  const cb = useRef({ onTime, onFinished });
  cb.current = { onTime, onFinished };

  // build effects for a run; the location/type/height are captured at start
  useEffect(() => {
    if (!ctx || runId === 0) return;
    const { C, viewer } = ctx;
    const type = state.explosionType;
    const P = EFFECT_PRESET[type];
    const centreH = terrainHeight + effectiveAgl(state);
    const centre = C.Cartesian3.fromDegrees(state.longitude, state.latitude, centreH);
    const ground = C.Cartesian3.fromDegrees(state.longitude, state.latitude, terrainHeight);
    const ents: CesiumNS.Entity[] = [];
    const systems: CesiumNS.ParticleSystem[] = [];
    tRef.current = 0;

    // light: sphere for an airburst, ground hemisphere for a surface burst
    ents.push(
      viewer.entities.add({
        position: type === 'airburst' ? centre : ground,
        ellipsoid: {
          radii: new C.CallbackProperty(() => {
            const r = lightRadius(tRef.current, type);
            return new C.Cartesian3(r, r, r);
          }, false) as unknown as CesiumNS.Property,
          maximumCone: type === 'airburst' ? Math.PI : Math.PI / 2,
          material: new C.ColorMaterialProperty(
            new C.CallbackProperty(() => C.Color.fromCssColorString('#fff1c4').withAlpha(0.92 * lightIntensity(tRef.current, type)), false),
          ),
          show: new C.CallbackProperty(() => lightIntensity(tRef.current, type) > 0.01, false) as unknown as CesiumNS.Property,
        },
      }),
    );
    if (type === 'surface') {
      ents.push(
        viewer.entities.add({
          position: ground,
          ellipse: {
            semiMajorAxis: new C.CallbackProperty(() => Math.max(1, dustRingRadius(tRef.current)), false) as unknown as CesiumNS.Property,
            semiMinorAxis: new C.CallbackProperty(() => Math.max(1, dustRingRadius(tRef.current)), false) as unknown as CesiumNS.Property,
            material: new C.ColorMaterialProperty(
              new C.CallbackProperty(() => C.Color.fromCssColorString('#8a6a48').withAlpha(Math.max(0, 0.55 * (1 - tRef.current / P.durationS))), false),
            ),
            classificationType: C.ClassificationType.BOTH,
          },
        }),
      );
    }

    const enu = C.Transforms.eastNorthUpToFixedFrame(type === 'airburst' ? centre : ground);
    const up = C.Cartesian3.normalize(centre, new C.Cartesian3());
    const rise = (mps: number) => (p: CesiumNS.Particle, dt: number) => {
      const v = C.Cartesian3.multiplyByScalar(up, mps * dt, new C.Cartesian3());
      C.Cartesian3.add(p.position, v, p.position);
      C.Cartesian3.multiplyByScalar(p.velocity, 0.985, p.velocity); // drag
    };
    // smoke (both types)
    systems.push(
      new C.ParticleSystem({
        image: particleImage('120,124,132'),
        modelMatrix: enu,
        emitter: new C.SphereEmitter(type === 'airburst' ? 180 : 120),
        emissionRate: 0,
        bursts: [new C.ParticleBurst({ time: 0.2, minimum: Math.round(P.smokeParticles * 0.6), maximum: P.smokeParticles }), new C.ParticleBurst({ time: 1.5, minimum: 40, maximum: 60 })],
        lifetime: P.durationS,
        loop: false,
        minimumParticleLife: P.smokeLifeS[0],
        maximumParticleLife: P.smokeLifeS[1],
        minimumSpeed: 15,
        maximumSpeed: 55,
        sizeInMeters: true,
        minimumImageSize: new C.Cartesian2(90, 90),
        maximumImageSize: new C.Cartesian2(170, 170),
        startScale: 1,
        endScale: 4.5,
        startColor: C.Color.fromCssColorString('#9aa0a8').withAlpha(0.75),
        endColor: C.Color.fromCssColorString('#5a5f66').withAlpha(0),
        updateCallback: rise(P.riseMps),
      }),
    );
    if (type === 'surface') {
      // dust thrown up from the ground
      systems.push(
        new C.ParticleSystem({
          image: particleImage('150,118,84'),
          modelMatrix: enu,
          emitter: new C.CircleEmitter(260),
          emissionRate: 0,
          bursts: [new C.ParticleBurst({ time: 0.1, minimum: Math.round(EFFECT_PRESET.surface.dustParticles * 0.7), maximum: EFFECT_PRESET.surface.dustParticles })],
          lifetime: P.durationS,
          loop: false,
          minimumParticleLife: 4,
          maximumParticleLife: 9,
          minimumSpeed: 30,
          maximumSpeed: 110,
          sizeInMeters: true,
          minimumImageSize: new C.Cartesian2(70, 70),
          maximumImageSize: new C.Cartesian2(140, 140),
          startScale: 1,
          endScale: 3.5,
          startColor: C.Color.fromCssColorString('#a07c56').withAlpha(0.8),
          endColor: C.Color.fromCssColorString('#6a5440').withAlpha(0),
          updateCallback: rise(8),
        }),
      );
    }
    systems.forEach((s) => viewer.scene.primitives.add(s));

    // drive time while playing; particles follow the viewer clock
    let raf = 0, last = performance.now(), lastReport = 0, finished = false;
    const prevRRM = viewer.scene.requestRenderMode;
    viewer.scene.requestRenderMode = false;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      viewer.clock.shouldAnimate = playRef.current;
      if (playRef.current && !finished) {
        tRef.current += dt;
        if (now - lastReport > 100) { lastReport = now; cb.current.onTime(tRef.current); }
        if (isFinished(tRef.current, type)) { finished = true; cb.current.onTime(tRef.current); cb.current.onFinished(); }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      viewer.clock.shouldAnimate = false;
      viewer.scene.requestRenderMode = prevRRM;
      ents.forEach((e) => viewer.entities.remove(e));
      systems.forEach((s) => viewer.scene.primitives.remove(s));
      viewer.scene.requestRender();
    };
    // a run is fixed to the inputs at the moment it started
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, runId]);

  return null;
}
