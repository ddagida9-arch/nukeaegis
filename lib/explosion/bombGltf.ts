// Procedural glTF 2.0 for a GENERIC educational bomb shape: cylinder body, rounded nose,
// four tail fins. Unit length 1 (scaled at runtime). Dark-grey metallic PBR material.
// No internal structure, mechanism or real dimensions are modelled.

type Mesh = { pos: number[]; nrm: number[]; idx: number[] };

function addCylinder(m: Mesh, r: number, y0: number, y1: number, seg: number) {
  const base = m.pos.length / 3;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    m.pos.push(r * c, y0, r * s, r * c, y1, r * s);
    m.nrm.push(c, 0, s, c, 0, s);
  }
  for (let i = 0; i < seg; i++) {
    const a = base + i * 2;
    m.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}
function addHemisphere(m: Mesh, r: number, y: number, dir: 1 | -1, seg: number, rings: number, stretch: number) {
  const base = m.pos.length / 3;
  for (let j = 0; j <= rings; j++) {
    const phi = (j / rings) * (Math.PI / 2); // 0 at equator → π/2 at tip
    const cr = Math.cos(phi), sr = Math.sin(phi);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      m.pos.push(r * cr * c, y + dir * r * sr * stretch, r * cr * s);
      const nx = cr * c, ny = (dir * sr) / stretch, nz = cr * s, l = Math.hypot(nx, ny, nz);
      m.nrm.push(nx / l, ny / l, nz / l);
    }
  }
  const w = seg + 1;
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < seg; i++) {
      const a = base + j * w + i, b = a + w;
      if (dir === 1) m.idx.push(a, b, a + 1, a + 1, b, b + 1);
      else m.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
}
function addDisc(m: Mesh, r: number, y: number, dir: 1 | -1, seg: number) {
  const base = m.pos.length / 3;
  m.pos.push(0, y, 0);
  m.nrm.push(0, dir, 0);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    m.pos.push(r * Math.cos(a), y, r * Math.sin(a));
    m.nrm.push(0, dir, 0);
  }
  for (let i = 0; i < seg; i++) dir === 1 ? m.idx.push(base, base + 2 + i, base + 1 + i) : m.idx.push(base, base + 1 + i, base + 2 + i);
}
/** Thin box fin: rotated around the long axis by `ang`. */
function addFin(m: Mesh, ang: number, r0: number, r1: number, y0: number, y1: number, th: number) {
  const c = Math.cos(ang), s = Math.sin(ang);
  // local fin: x = radial (r0..r1), y = axial (y0..y1, tapered), z = thickness
  const corners: [number, number, number][] = [];
  for (const [x, y] of [[r0, y0], [r1, y0], [r1, y0 + (y1 - y0) * 0.45], [r0, y1]] as [number, number][])
    for (const z of [-th / 2, th / 2]) corners.push([x, y, z]);
  const rot = ([x, y, z]: [number, number, number]): [number, number, number] => [x * c - z * s, y, x * s + z * c];
  const faces: [number[], [number, number, number]][] = [
    [[0, 2, 4, 6], [0, 0, -1]],
    [[1, 7, 5, 3], [0, 0, 1]],
    [[0, 1, 3, 2], [0, -1, 0]],
    [[2, 3, 5, 4], [1, 0, 0]],
    [[4, 5, 7, 6], [0.3, 0.95, 0]],
    [[6, 7, 1, 0], [-1, 0, 0]],
  ];
  for (const [q, n] of faces) {
    const base = m.pos.length / 3, rn = rot(n), l = Math.hypot(...rn);
    for (const k of q) {
      m.pos.push(...rot(corners[k]));
      m.nrm.push(rn[0] / l, rn[1] / l, rn[2] / l);
    }
    m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

export function buildBombMesh(): Mesh {
  // Long axis = +Y (glTF up). Total length 1: tail at y=-0.5, nose tip at y=+0.5.
  const m: Mesh = { pos: [], nrm: [], idx: [] };
  const R = 0.11, seg = 40;
  addCylinder(m, R, -0.42, 0.28, seg);
  addHemisphere(m, R, 0.28, 1, seg, 14, 2.0); // rounded, slightly elongated nose
  addCylinder(m, R * 0.72, -0.5, -0.42, seg); // tail cone section
  addDisc(m, R * 0.72, -0.5, -1, seg);
  addDisc(m, R, -0.42, -1, seg);
  for (let k = 0; k < 4; k++) addFin(m, (k * Math.PI) / 2 + Math.PI / 4, R * 0.6, R * 2.3, -0.5, -0.22, 0.012);
  return m;
}

const b64 = (u8: Uint8Array) => {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64');
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};

/** glTF JSON with an embedded buffer. Returns the JSON object (and a data URI helper). */
export function buildBombGltf(color: [number, number, number] = [0.16, 0.17, 0.19]) {
  const m = buildBombMesh();
  const pos = new Float32Array(m.pos), nrm = new Float32Array(m.nrm), idx = new Uint16Array(m.idx);
  const idxPad = (4 - (idx.byteLength % 4)) % 4;
  const total = pos.byteLength + nrm.byteLength + idx.byteLength + idxPad;
  const buf = new Uint8Array(total);
  buf.set(new Uint8Array(pos.buffer), 0);
  buf.set(new Uint8Array(nrm.buffer), pos.byteLength);
  buf.set(new Uint8Array(idx.buffer), pos.byteLength + nrm.byteLength);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], m.pos[i + k]); max[k] = Math.max(max[k], m.pos[i + k]); }
  const gltf = {
    asset: { version: '2.0', generator: 'NUKE AEGIS (educational generic model)' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'generic-educational-model' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0, mode: 4 }] }],
    materials: [{ name: 'dark-grey-metal', pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0.85, roughnessFactor: 0.38 } }],
    buffers: [{ byteLength: total, uri: `data:application/octet-stream;base64,${b64(buf)}` }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength, target: 34962 },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: nrm.byteLength, target: 34962 },
      { buffer: 0, byteOffset: pos.byteLength + nrm.byteLength, byteLength: idx.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count: nrm.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
  };
  return gltf;
}

export function bombGltfDataUri() {
  const json = JSON.stringify(buildBombGltf());
  const u8 = new TextEncoder().encode(json);
  return `data:model/gltf+json;base64,${b64(u8)}`;
}
