// Country choropleth on the Cesium globe (Natural Earth 1:110m borders, ISO numeric → ISO3 via the site gazetteer)
// plus continent labels. Colours come from fixed bins so the legend matches exactly.
import type * as CesiumNS from 'cesium';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { EarthEngine } from '@/components/earth/engine';

export const BIN_COLORS = ['#1fa95b', '#7cc843', '#f2d03b', '#f28c28', '#e5383b'];
export type Bins = { edges: [number, number, number, number]; unit: string };
export const binOf = (v: number, b: Bins) => (v < b.edges[0] ? 0 : v < b.edges[1] ? 1 : v < b.edges[2] ? 2 : v < b.edges[3] ? 3 : 4);

type Poly = { iso3: string; rings: number[][][] };
let shapes: Promise<Poly[]> | null = null;
async function loadShapes(): Promise<Poly[]> {
  const [topo, gaz] = await Promise.all([fetch('/geo/countries-110m.json').then((r) => r.json() as Promise<Topology>), fetch('/geo/gazetteer.json').then((r) => r.json() as Promise<{ countries: (string | number)[][] }>)]);
  const num2iso = new Map(gaz.countries.map((c) => [String(c[2]).padStart(3, '0'), String(c[1])]));
  const fc = feature(topo, topo.objects.countries as GeometryCollection) as unknown as { features: { id: string; geometry: { type: string; coordinates: unknown } | null }[] };
  const out: Poly[] = [];
  for (const f of fc.features) {
    const iso3 = num2iso.get(String(f.id).padStart(3, '0'));
    if (!iso3 || !f.geometry) continue;
    const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates as number[][][]] : (f.geometry.coordinates as number[][][][]);
    for (const rings of parts) out.push({ iso3, rings });
  }
  return out;
}

export class CountryLayer {
  private ents: CesiumNS.Entity[] = [];
  private labels: CesiumNS.Entity[] = [];
  constructor(private eng: EarthEngine) {}
  async draw(values: Map<string, number>, bins: Bins, selected: string | null, alpha = 0.7) {
    const { C, v } = this.eng;
    shapes ??= loadShapes();
    const polys = await shapes;
    this.ents.forEach((e) => v.entities.remove(e));
    this.ents = [];
    for (const p of polys) {
      const val = values.get(p.iso3);
      if (val == null) continue;
      const outer = p.rings[0];
      if (outer.length < 4) continue;
      const pos = C.Cartesian3.fromDegreesArray(outer.flat());
      const holes = p.rings.slice(1).map((h) => new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(h.flat())));
      const sel = p.iso3 === selected;
      this.ents.push(v.entities.add({
        name: p.iso3,
        polygon: { hierarchy: new C.PolygonHierarchy(pos, holes), material: C.Color.fromCssColorString(BIN_COLORS[binOf(val, bins)]).withAlpha(sel ? 0.95 : alpha), outline: true, outlineColor: sel ? C.Color.WHITE : C.Color.BLACK.withAlpha(0.35), height: 0 },
      }));
    }
    v.scene.requestRender();
  }
  labelRegions(items: { name: string; lat: number; lon: number; text: string }[]) {
    const { C, v } = this.eng;
    this.labels.forEach((e) => v.entities.remove(e));
    this.labels = items.map((it) => v.entities.add({
      position: C.Cartesian3.fromDegrees(it.lon, it.lat, 50_000),
      label: { text: `${it.name}\n${it.text}`, font: '600 13px sans-serif', fillColor: C.Color.WHITE, showBackground: true, backgroundColor: C.Color.fromCssColorString('rgba(6,13,25,0.78)'), backgroundPadding: new C.Cartesian2(8, 6), scaleByDistance: new C.NearFarScalar(2e6, 1, 3e7, 0.7) },
    }));
    v.scene.requestRender();
  }
  destroy() { const v = this.eng.v; [...this.ents, ...this.labels].forEach((e) => v.entities.remove(e)); this.ents = []; this.labels = []; }
}
