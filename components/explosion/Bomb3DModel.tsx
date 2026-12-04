'use client';
// Generic educational 3D model (procedural glTF) placed at the chosen location and height AGL,
// plus the ground-to-model height line and its label. Renders nothing in React; it syncs Cesium entities.
import { useEffect, useMemo, useRef } from 'react';
import type * as CesiumNS from 'cesium';
import { bombGltfDataUri } from '@/lib/explosion/bombGltf';
import { effectiveAgl, fmtInt, minimumPixelSize, modelScale, relativeScale } from '@/lib/explosion/logic';
import type { CesiumCtx, ExplosionState, ModelView } from './types';
import type { Dict } from './i18n';

export const BOMB_ENTITY_ID = 'gee3-bomb';

type Props = { ctx: CesiumCtx | null; state: ExplosionState; terrainHeight: number; view: ModelView; hiddenByEffect: boolean; t: Dict; lang: string };

export default function Bomb3DModel({ ctx, state, terrainHeight, view, hiddenByEffect, t, lang }: Props) {
  const uri = useMemo(() => bombGltfDataUri(), []);
  const live = useRef({ state, terrainHeight, view, hiddenByEffect, t, lang });
  live.current = { state, terrainHeight, view, hiddenByEffect, t, lang };
  const t0 = useRef(performance.now());

  useEffect(() => {
    if (!ctx) return;
    const { C, viewer } = ctx;
    const L = () => live.current;
    // model centre AGL: airburst → the chosen height; surface → resting with its nose on the ground
    const centreAgl = () => {
      const s = L().state, agl = effectiveAgl(s);
      return s.explosionType === 'surface' ? modelScale(s.bombMass) / 2 : agl;
    };
    const heading = () => {
      const v = L().view;
      const spin = v.autoRotate ? ((performance.now() - t0.current) / 1000) * 30 : 0;
      return C.Math.toRadians(v.heading + spin);
    };
    const absPos = () => {
      const s = L().state;
      return C.Cartesian3.fromDegrees(s.longitude, s.latitude, L().terrainHeight + centreAgl());
    };
    const ents: CesiumNS.Entity[] = [];
    ents.push(
      viewer.entities.add({
        id: BOMB_ENTITY_ID,
        name: 'Educational generic model',
        // AGL placement via RELATIVE_TO_GROUND: Cesium adds the terrain height under the point
        position: new C.CallbackProperty(() => {
          const s = L().state;
          return C.Cartesian3.fromDegrees(s.longitude, s.latitude, centreAgl());
        }, false) as unknown as CesiumNS.PositionProperty,
        orientation: new C.CallbackProperty(
          () => C.Transforms.headingPitchRollQuaternion(absPos(), new C.HeadingPitchRoll(heading(), 0, Math.PI)), // nose pointing down
          false,
        ) as unknown as CesiumNS.Property,
        model: {
          uri,
          scale: new C.CallbackProperty(() => modelScale(L().state.bombMass), false) as unknown as CesiumNS.Property,
          minimumPixelSize: new C.CallbackProperty(() => minimumPixelSize(L().state.bombMass), false) as unknown as CesiumNS.Property,
          maximumScale: 20000,
          heightReference: C.HeightReference.RELATIVE_TO_GROUND,
          silhouetteColor: C.Color.fromCssColorString('#7fb2e0'),
          silhouetteSize: 1,
          show: new C.CallbackProperty(() => L().state.showBombModel && !L().hiddenByEffect, false) as unknown as CesiumNS.Property,
        },
        label: {
          text: new C.CallbackProperty(() => {
            const s = L().state, d = L().t;
            return `${d.modelName}\n${fmtInt(s.bombMass, L().lang)} kg · ${relativeScale(s.bombMass).toFixed(2)}×`;
          }, false) as unknown as CesiumNS.Property,
          font: '600 13px sans-serif',
          fillColor: C.Color.WHITE,
          outlineColor: C.Color.BLACK,
          outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          showBackground: true,
          backgroundColor: C.Color.fromCssColorString('#0a1426').withAlpha(0.75),
          pixelOffset: new C.Cartesian2(0, -54),
          heightReference: C.HeightReference.RELATIVE_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          show: new C.CallbackProperty(() => L().state.showBombModel && !L().hiddenByEffect, false) as unknown as CesiumNS.Property,
        },
      }),
    );
    // ground point
    ents.push(
      viewer.entities.add({
        position: new C.CallbackProperty(() => C.Cartesian3.fromDegrees(L().state.longitude, L().state.latitude), false) as unknown as CesiumNS.PositionProperty,
        point: { pixelSize: 9, color: C.Color.fromCssColorString('#f2b33d'), outlineColor: C.Color.BLACK, outlineWidth: 2, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      }),
    );
    // vertical height line from terrain to the model (absolute heights from the sampled terrain)
    const lineShow = () => L().state.showHeightLine && L().state.explosionType === 'airburst' && effectiveAgl(L().state) > 0;
    ents.push(
      viewer.entities.add({
        polyline: {
          positions: new C.CallbackProperty(() => {
            const s = L().state, g = L().terrainHeight;
            return [C.Cartesian3.fromDegrees(s.longitude, s.latitude, g), C.Cartesian3.fromDegrees(s.longitude, s.latitude, g + effectiveAgl(s))];
          }, false) as unknown as CesiumNS.Property,
          width: 2,
          material: new C.PolylineDashMaterialProperty({ color: C.Color.fromCssColorString('#f2b33d'), dashLength: 16 }),
          show: new C.CallbackProperty(lineShow, false) as unknown as CesiumNS.Property,
        },
        position: new C.CallbackProperty(() => {
          const s = L().state;
          return C.Cartesian3.fromDegrees(s.longitude, s.latitude, L().terrainHeight + effectiveAgl(s) / 2);
        }, false) as unknown as CesiumNS.PositionProperty,
        label: {
          text: new C.CallbackProperty(() => `${fmtInt(effectiveAgl(L().state), L().lang)} m AGL`, false) as unknown as CesiumNS.Property,
          font: '600 14px monospace',
          fillColor: C.Color.fromCssColorString('#ffd27a'),
          outlineColor: C.Color.BLACK,
          outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(14, 0),
          horizontalOrigin: C.HorizontalOrigin.LEFT,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          show: new C.CallbackProperty(lineShow, false) as unknown as CesiumNS.Property,
        },
      }),
    );
    viewer.scene.requestRender();
    return () => {
      ents.forEach((e) => viewer.entities.remove(e));
    };
  }, [ctx, uri]);

  // ask for a frame whenever inputs change (the scene uses request-render mode)
  useEffect(() => {
    ctx?.viewer.scene.requestRender();
  }, [ctx, state, terrainHeight, view, hiddenByEffect, lang]);

  return null;
}
