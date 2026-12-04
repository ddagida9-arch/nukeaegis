'use client';
// Moves the camera when the location changes or "Camera Focus" is pressed, and toggles tracking.
import { useEffect, useRef } from 'react';
import { cameraRange, cameraTargetAgl, effectiveAgl } from '@/lib/explosion/logic';
import { BOMB_ENTITY_ID } from './Bomb3DModel';
import type { CesiumCtx, ExplosionState } from './types';

type Props = { ctx: CesiumCtx | null; state: ExplosionState; terrainHeight: number; focusToken: number; locationKey: string; track: boolean };

export default function ExplosionCameraController({ ctx, state, terrainHeight, focusToken, locationKey, track }: Props) {
  const live = useRef({ state, terrainHeight });
  live.current = { state, terrainHeight };

  const focus = (duration: number) => {
    if (!ctx) return;
    const { C, viewer } = ctx;
    const { state: s, terrainHeight: g } = live.current;
    const agl = effectiveAgl(s);
    const target = C.Cartesian3.fromDegrees(s.longitude, s.latitude, g + cameraTargetAgl(agl));
    viewer.trackedEntity = undefined;
    viewer.camera.flyToBoundingSphere(new C.BoundingSphere(target, agl / 2 + 150), {
      offset: new C.HeadingPitchRange(C.Math.toRadians(35), C.Math.toRadians(-22), cameraRange(agl)),
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duration,
      easingFunction: C.EasingFunction.QUADRATIC_IN_OUT,
    });
  };

  // automatic camera move on location change (keeps the entered height and mass)
  useEffect(() => {
    if (ctx && locationKey) focus(3.2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, locationKey]);
  useEffect(() => {
    if (ctx && focusToken > 0) focus(1.6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusToken]);
  useEffect(() => {
    if (!ctx) return;
    const e = ctx.viewer.entities.getById(BOMB_ENTITY_ID);
    ctx.viewer.trackedEntity = track && e ? e : undefined;
  }, [ctx, track]);
  return null;
}
