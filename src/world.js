// The lagoon's floor. One function gives the depth of the sand under any spot (m, positive down); it is written
// into a picture the water's shader reads, and the same function shapes the sand bar's own mesh.
//  - a wide pale shelf round the pavilions (flat pads under each, so the steps and piers meet level sand)
//  - slow sand waves, a curved bank that almost reaches the surface, a far sand bar that does
//  - beyond the shelf the sand falls away and the water goes cobalt
import * as THREE from 'three';
import L from './layout.json';

export const LAYOUT = L;
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const SPINE = [L.main, L.p1, L.tower, L.p2];
// the island's other built pads: the hidden lagoon's pavilion and the round landings
const PADS = [...(L.p3 ? [L.p3] : []), ...(L.platforms || []).map((p) => ({ x: p.x, z: p.z, clear: p.R + 3 }))];

function distSeg(x, z, a, b) {
  const vx = b.x - a.x, vz = b.z - a.z, wx = x - a.x, wz = z - a.z;
  const t = Math.min(1, Math.max(0, (wx * vx + wz * vz) / (vx * vx + vz * vz)));
  return Math.hypot(wx - t * vx, wz - t * vz);
}

// how far a spot is outside the built area (m, <= 0 inside it)
export function builtDistance(x, z) {
  let s = Infinity;
  for (let i = 0; i < SPINE.length - 1; i++) s = Math.min(s, distSeg(x, z, SPINE[i], SPINE[i + 1]) - 4.5);
  for (const n of SPINE) s = Math.min(s, Math.hypot(x - n.x, z - n.z) - n.clear);
  for (const n of PADS) s = Math.min(s, Math.hypot(x - n.x, z - n.z) - n.clear);
  return s;
}

// where the rocks stand: each stack, each leg of the arch, each boulder (x, z, radius, height)
export const FEET = [];
for (const I of L.islets) {
  if (I.kind === 'arch') { FEET.push({ x: I.x - I.span, z: I.z, R: I.R, H: I.H * 0.8, big: 1 }, { x: I.x + I.span, z: I.z, R: I.R, H: I.H * 0.8, big: 1 }, { x: I.x, z: I.z, R: I.R * 0.9, H: I.H, big: 0, air: 1 }); }
  else FEET.push({ x: I.x, z: I.z, R: I.R, H: I.H, big: I.kind === 'stack' ? 1 : 0 });
}
// the caves' hulls stand in the water like low stacks along their spines
for (const C of L.caves || []) for (const [x, z, w, h] of C.nodes) FEET.push({ x, z, R: w + (C.thick || 2.6), H: h + (C.thick || 2.6), big: 0, cave: 1 });

function barHeight(x, z) { // the far sand bar: > 0 above the water
  const B = L.bar, c = Math.cos(B.turn), s = Math.sin(B.turn), lx = (x - B.x) * c + (z - B.z) * s, lz = -(x - B.x) * s + (z - B.z) * c;
  const bend = lz - 0.0045 * lx * lx + 6; // a crescent, horns toward the viewer
  const a = Math.atan2(bend / B.rz, lx / B.rx), wob = 1 + 0.06 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 5 + 2.2);
  const r = Math.hypot(lx / B.rx, bend / B.rz) / wob;
  return r < 1 ? B.top * Math.pow(Math.cos((r * Math.PI) / 2), 1.5) + 0.02 : -(0.03 + 6.5 * Math.pow(r - 1, 1.25));
}

export function seaDepth(x, z) {
  // the shelf: an egg-shaped shallow whose edge wanders
  const S = L.shelf, dx = (x - S.x) / S.rx, dz = (z - S.z) / S.rz, ang = Math.atan2(dz, dx);
  const e = Math.hypot(dx, dz) / (1 + 0.10 * Math.sin(ang * 2 + 0.6) + 0.07 * Math.sin(ang * 3 - 1.3) + 0.04 * Math.sin(ang * 5 + 2.1));
  const out = Math.max(e - 1, 0) * 0.5 * (S.rx + S.rz);
  let d = 1.75 + 27 * (1 - Math.exp(-out / 150));
  // sand waves: long, low, never in rows
  const sb = builtDistance(x, z), k = sstep(0, 26, sb);
  d += k * (0.42 * Math.sin(x * 0.043 + 0.7) * Math.cos(z * 0.036 - 1.1) + 0.26 * Math.sin(x * 0.097 - z * 0.071 + 2.0) + 0.12 * Math.sin(x * 0.21 + 1.3) * Math.sin(z * 0.17 - 0.4));
  d += 0.9 * sstep(0.45, 1.0, e) * (0.5 + 0.5 * Math.sin(x * 0.021 - z * 0.017 + 0.4));
  // the curved bank in front, right: a pale ribbon just under the surface
  let spit = 0;
  { const K = L.bank, r = Math.hypot(x - K.x, z - K.z), a = Math.atan2(z - K.z, x - K.x);
    const along = sstep(K.a0, K.a0 + 0.35, a) * (1 - sstep(K.a1 - 0.35, K.a1, a)), w = K.w * (0.75 + 0.5 * along);
    // toward the right the bank comes out of the water as a sand spit, dipping under here and there
    spit = along * sstep(K.e0, K.e1, a) * (0.72 + 0.28 * Math.sin(a * 11 + 1));
    d -= (K.rise + K.emerge * spit) * along * Math.exp(-Math.pow((r - K.r - 2.5 * Math.sin(a * 5)) / w, 2)); }
  d = Math.max(d, 0.38 - 0.75 * spit);
  // level pads under what is built
  d += (L.pad - d) * (1 - sstep(0, 11, sb));
  // shallows round every rock: the sand climbs to it
  for (const f of FEET) { if (f.air) continue; const q = Math.hypot(x - f.x, z - f.z); if (q > f.R + 22) continue;
    const k = 1 - sstep(f.R + 1, f.R + (f.big ? 20 : 7), q), want = f.big ? 0.65 + 0.2 * Math.sin(x * 0.4 + z * 0.3) : Math.min(d, 0.9);
    if (want < d) d += (want - d) * k * k; }
  // the far bar
  const bh = barHeight(x, z); if (bh > -9) { const bd = -bh, h = Math.min(1, Math.max(0, 0.5 + (0.5 * (d - bd)) / 2.0)); d = d + (bd - d) * h - 2.0 * h * (1 - h); }
  return d;
}

// depth (r) and "keep this sand bare" (g: 1 near the buildings, the bank and the bar) as a half-float picture
export function makeDepthMap() {
  const M = L.map, n = M.n, data = new Uint16Array(n * n * 2), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = M.x + ((i + 0.5) / n - 0.5) * M.size, z = M.z + ((j + 0.5) / n - 0.5) * M.size, d = seaDepth(x, z), o = (j * n + i) * 2;
    data[o] = half(d);
    let bare = Math.max(1 - sstep(4, 20, builtDistance(x, z)), 1 - sstep(0.7, 1.5, d));
    for (const f of FEET) if (!f.air) bare = Math.max(bare, 1 - sstep(f.R + 1, f.R + 7, Math.hypot(x - f.x, z - f.z)));
    data[o + 1] = half(bare);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return { tex: t, box: new THREE.Vector4(M.x - M.size / 2, M.z - M.size / 2, 1 / M.size, 1 / M.size) };
}

// the sand that stands above the water (and a lip just under it), cut from the same function: the far bar and the spit
function drySand(x0, x1, z0, z1, step) {
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step), pos = [], idx = [], id = new Int32Array((nx + 1) * (nz + 1)).fill(-1), hgt = new Float32Array((nx + 1) * (nz + 1));
  const at = (i, j) => [x0 + (i / nx) * (x1 - x0), z0 + (j / nz) * (z1 - z0)];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const [x, z] = at(i, j); hgt[j * (nx + 1) + i] = -seaDepth(x, z); }
  const use = (i, j) => { const k = j * (nx + 1) + i; if (id[k] < 0) { const [x, z] = at(i, j); id[k] = pos.length / 3; pos.push(x, hgt[k], z); } return id[k]; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const h = Math.max(hgt[j * (nx + 1) + i], hgt[j * (nx + 1) + i + 1], hgt[(j + 1) * (nx + 1) + i], hgt[(j + 1) * (nx + 1) + i + 1]);
    if (h < -0.45) continue;
    const a = use(i, j), b = use(i + 1, j), c = use(i, j + 1), d = use(i + 1, j + 1); idx.push(a, c, b, b, c, d);
  }
  return { pos, idx };
}
export function makeBarGeometry() {
  const B = L.bar, R = Math.max(B.rx, B.rz) * 1.35, K = L.bank;
  const parts = [drySand(B.x - R, B.x + R, B.z - R, B.z + R, (2 * R) / 150), drySand(K.x - K.r - 12, K.x + K.r + 12, K.z - K.r - 12, K.z + 4, 0.8)];
  const pos = [], idx = [];
  for (const p of parts) { const o = pos.length / 3; for (const v of p.pos) pos.push(v); for (const i of p.idx) idx.push(i + o); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
