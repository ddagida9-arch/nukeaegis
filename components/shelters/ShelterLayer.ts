// Cesium layers for /shelters: national / grid clusters, facility markers (type glyph + internal-grade colour),
// selection, search radius, approved entrances, schematic underground volume, approved BIM / 3D models.
// Nothing here draws internal protection drawings — only approved public data.
import type * as CesiumNS from 'cesium';
import type { EarthEngine } from '@/components/earth/engine';
import { clusterRadius, GRADE_COLOR, schematicBox, TYPE_GLYPH } from '@/lib/shelters/logic';
import type { FC, GradeCode, ShelterDetail } from '@/lib/shelters/types';

export type ShelterPick = { kind: 'shelter'; id: number } | { kind: 'cluster'; lat: number; lon: number; level: 'sido' | 'grid' };

function marker(fill: string, glyph: string, ring: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 56;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(28, 28, 22, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = ring;
  g.stroke();
  g.fillStyle = '#0b1220';
  g.font = 'bold 22px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(glyph, 28, 29);
  return c;
}

function bubble(r: number, text: string) {
  const c = document.createElement('canvas');
  c.width = c.height = r * 2 + 8;
  const g = c.getContext('2d')!;
  const m = r + 4;
  g.beginPath();
  g.arc(m, m, r + 3, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0, 212, 255, 0.22)';
  g.fill();
  g.beginPath();
  g.arc(m, m, r - 1, 0, Math.PI * 2);
  g.fillStyle = '#0b3a52';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#00d4ff';
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = `600 ${text.length > 4 ? 11 : 13}px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, m, m + 1);
  return c;
}

export class ShelterLayer {
  private C: typeof CesiumNS;
  private v: CesiumNS.Viewer;
  private ds: CesiumNS.CustomDataSource;
  private sel: CesiumNS.CustomDataSource;
  private icons = new Map<string, HTMLCanvasElement>();
  private bubbles = new Map<string, HTMLCanvasElement>();
  private tiles: CesiumNS.Cesium3DTileset[] = [];
  private underground = false;

  constructor(eng: EarthEngine) {
    this.C = eng.C;
    this.v = eng.v;
    this.ds = new this.C.CustomDataSource('shelters');
    this.sel = new this.C.CustomDataSource('shelter-selection');
    this.v.dataSources.add(this.ds);
    this.v.dataSources.add(this.sel);
  }

  private req() {
    if (!this.v.isDestroyed()) this.v.scene.requestRender();
  }

  private icon(grade: GradeCode, type: string, underground: boolean | null | undefined, chosen = false) {
    const k = `${grade}|${type}|${underground}|${chosen}`;
    let c = this.icons.get(k);
    if (!c) {
      c = marker(GRADE_COLOR[grade] ?? '#94a3b8', TYPE_GLYPH[type] ?? '•', chosen ? '#ffffff' : underground ? '#0b1220' : '#f8fafc');
      this.icons.set(k, c);
    }
    return c;
  }

  setData(fc: FC | null, chosen: number | null) {
    const C = this.C;
    this.ds.entities.suspendEvents();
    this.ds.entities.removeAll();
    for (const f of fc?.features ?? []) {
      const [lon, lat] = f.geometry.coordinates;
      const p = f.properties;
      if (p.cluster) {
        const r = clusterRadius(p.count ?? 1);
        const txt = (p.count ?? 0).toLocaleString('ko-KR');
        let img = this.bubbles.get(`${r}|${txt}`);
        if (!img) this.bubbles.set(`${r}|${txt}`, (img = bubble(r, txt)));
        this.ds.entities.add({
          position: C.Cartesian3.fromDegrees(lon, lat),
          billboard: { image: img, width: img.width, height: img.height, disableDepthTestDistance: Number.POSITIVE_INFINITY, heightReference: C.HeightReference.CLAMP_TO_GROUND },
          label: p.level === 'sido' && p.key ? { text: p.key, font: '600 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fillColor: C.Color.WHITE, horizontalOrigin: C.HorizontalOrigin.CENTER,
            verticalOrigin: C.VerticalOrigin.TOP, pixelOffset: new C.Cartesian2(0, r + 6), disableDepthTestDistance: Number.POSITIVE_INFINITY, heightReference: C.HeightReference.CLAMP_TO_GROUND,
            showBackground: true, backgroundColor: C.Color.fromCssColorString('#04121f').withAlpha(0.75), backgroundPadding: new C.Cartesian2(5, 2) } : undefined,
          properties: { pick: { kind: 'cluster', lat, lon, level: p.level } },
        });
      } else if (p.id) {
        const g = (p.grade ?? 'U') as GradeCode;
        this.ds.entities.add({
          id: `sh-${p.id}`,
          position: C.Cartesian3.fromDegrees(lon, lat),
          billboard: { image: this.icon(g, p.type_group ?? 'other', p.underground, p.id === chosen), width: p.id === chosen ? 40 : 30, height: p.id === chosen ? 40 : 30,
            heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
            scaleByDistance: new C.NearFarScalar(1500, 1.1, 40000, 0.6) },
          label: p.name ? { text: p.name, font: '600 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', pixelOffset: new C.Cartesian2(0, -26), showBackground: true,
            backgroundColor: C.Color.fromCssColorString('#0b1220').withAlpha(0.82), heightReference: C.HeightReference.CLAMP_TO_GROUND,
            distanceDisplayCondition: new C.DistanceDisplayCondition(0, 4500), disableDepthTestDistance: Number.POSITIVE_INFINITY } : undefined,
          properties: { pick: { kind: 'shelter', id: p.id } },
        });
      }
    }
    this.ds.entities.resumeEvents();
    this.req();
  }

  /** Search radius and user position. */
  setRadius(c: { lat: number; lon: number; km: number } | null) {
    const C = this.C;
    ['radius', 'me'].forEach((id) => this.sel.entities.removeById(id));
    if (c) {
      this.sel.entities.add({ id: 'radius', position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        ellipse: { semiMajorAxis: c.km * 1000, semiMinorAxis: c.km * 1000, material: C.Color.fromCssColorString('#00d4ff').withAlpha(0.06), outline: false, classificationType: C.ClassificationType.BOTH } });
      this.sel.entities.add({ id: 'me', position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        point: { pixelSize: 14, color: C.Color.fromCssColorString('#38bdf8'), outlineColor: C.Color.WHITE, outlineWidth: 3, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    }
    this.req();
  }

  /** Selected facility: entrances, schematic underground volume, approved models. */
  setDetail(d: ShelterDetail | null, opts: { schematic: boolean; models: boolean }) {
    const C = this.C;
    this.sel.entities.values.filter((e) => e.id.startsWith('d-')).forEach((e) => this.sel.entities.remove(e));
    this.tiles.forEach((t) => this.v.scene.primitives.remove(t));
    this.tiles = [];
    if (!d || d.lat == null || d.lon == null) return this.req();
    for (const en of d.entrances) {
      this.sel.entities.add({ id: `d-en-${en.id}`, position: C.Cartesian3.fromDegrees(en.lon, en.lat),
        point: { pixelSize: 11, color: C.Color.fromCssColorString(en.step_free ? '#22c55e' : '#f8fafc'), outlineColor: C.Color.fromCssColorString('#0b1220'), outlineWidth: 2,
          heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        label: { text: `${en.label}${en.step_free ? ' · 단차 없음' : ''}`, font: '600 11px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', pixelOffset: new C.Cartesian2(0, -18), showBackground: true,
          backgroundColor: C.Color.fromCssColorString('#0b1220').withAlpha(0.8), heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 3000) } });
    }
    const s = d.underground.schematic;
    if (opts.schematic && s) {
      const b = schematicBox(s.area_m2, s.floors, s.assumed_floor_height_m);
      const col = C.Color.fromCssColorString(GRADE_COLOR[d.grade.code]);
      this.sel.entities.add({ id: 'd-ug', position: C.Cartesian3.fromDegrees(d.lon, d.lat, b.centerZ),
        box: { dimensions: new C.Cartesian3(b.side, b.side, b.depth), material: col.withAlpha(0.25), outline: true, outlineColor: col },
        label: { text: `개략 도식 · 지하 ${s.floors}층 · ${Math.round(s.area_m2).toLocaleString('ko-KR')}㎡ (실제 구조 아님)`, font: '600 12px "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
          showBackground: true, backgroundColor: C.Color.fromCssColorString('#3b2f0b').withAlpha(0.85), pixelOffset: new C.Cartesian2(0, 30), disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    }
    if (opts.models) {
      for (const m of d.models.filter((x) => x.status === 'approved')) {
        if (m.format === 'glb') {
          this.sel.entities.add({ id: `d-m-${m.id}`, position: C.Cartesian3.fromDegrees(d.lon, d.lat, m.height_offset_m),
            model: { uri: m.url, heightReference: C.HeightReference.RELATIVE_TO_GROUND, minimumPixelSize: 0 } });
        } else {
          C.Cesium3DTileset.fromUrl(m.url).then((t) => {
            if (this.v.isDestroyed()) return;
            this.tiles.push(t);
            this.v.scene.primitives.add(t);
            this.req();
          }).catch(() => {});
        }
      }
    }
    this.req();
  }

  /** See-through ground for underground facilities (the camera may go below the surface). */
  setUnderground(on: boolean) {
    const g = this.v.scene.globe;
    this.underground = on;
    g.translucency.enabled = on;
    g.translucency.frontFaceAlphaByDistance = new this.C.NearFarScalar(400, 0.35, 8000, 1.0);
    this.v.scene.screenSpaceCameraController.enableCollisionDetection = !on;
    this.req();
  }

  pick(id: unknown): ShelterPick | null {
    const e = id as CesiumNS.Entity | undefined;
    const p = e?.properties?.pick?.getValue(this.C.JulianDate.now());
    return p && typeof p === 'object' && 'kind' in p ? (p as ShelterPick) : null;
  }

  viewRect() {
    const r = this.v.camera.computeViewRectangle();
    if (!r) return null;
    const d = this.C.Math.toDegrees;
    return { west: d(r.west), south: d(r.south), east: d(r.east), north: d(r.north) };
  }

  destroy() {
    if (this.v.isDestroyed()) return;
    if (this.underground) this.setUnderground(false);
    this.tiles.forEach((t) => this.v.scene.primitives.remove(t));
    this.v.dataSources.remove(this.ds, true);
    this.v.dataSources.remove(this.sel, true);
  }
}
