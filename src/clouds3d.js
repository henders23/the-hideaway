// Clouds made here, in three.js: each cumulus is a real volume (heaped lumps, carved into cauliflower by cellular
// noise), lit by the scene's own sun with self-shadowing, and ray-marched ONCE into a picture for its card on the
// horizon. They stand 5 km off and the view moves a few metres, so one picture per cloud is exact, and costs
// nothing per frame.
import * as THREE from 'three';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- a repeating block of cellular ("Worley") noise: bright at cell centres, dark along cell walls ----
function worley(N, freq, rnd) {
  const pts = new Float32Array(freq * freq * freq * 3); for (let i = 0; i < pts.length; i++) pts[i] = rnd();
  const out = new Float32Array(N * N * N), s = freq / N;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = (x + 0.5) * s, py = (y + 0.5) * s, pz = (z + 0.5) * s, cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
    let best = 9;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const ax = cx + i, ay = cy + j, az = cz + k;
      const w = ((((az % freq) + freq) % freq) * freq + (((ay % freq) + freq) % freq)) * freq + (((ax % freq) + freq) % freq);
      const dx = ax + pts[w * 3] - px, dy = ay + pts[w * 3 + 1] - py, dz = az + pts[w * 3 + 2] - pz, d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    out[(z * N + y) * N + x] = 1 - Math.min(1, Math.sqrt(best));
  }
  return out;
}
function noiseVolume(N = 64) {
  const rnd = rng(1234), w2 = worley(N, 2, rnd), w4 = worley(N, 4, rnd), w8 = worley(N, 8, rnd), w16 = worley(N, 16, rnd);
  const data = new Uint8Array(N * N * N * 4);
  for (let i = 0; i < N * N * N; i++) {
    data[i * 4] = Math.round(255 * (0.58 * w2[i] + 0.28 * w4[i] + 0.14 * w8[i]));      // big billows
    data[i * 4 + 1] = Math.round(255 * (0.58 * w4[i] + 0.28 * w8[i] + 0.14 * w16[i])); // small billows
    data[i * 4 + 2] = Math.round(255 * w8[i]); data[i * 4 + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// ---- one cumulus as heaped lumps: columns of shrinking balls, tallest at the tower, each with crust puffs ----
function cumulusLumps(seed, o) {
  const r = rng(seed), L = [], n = o.masses;
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n) * 2 - 1 + (r() - 0.5) * 0.14, x = u * o.half;
    const prof = o.low + (1 - o.low) * Math.exp(-Math.pow((u - o.towerAt) / o.towerW, 2));
    const top = o.tall * prof * (0.88 + 0.24 * r());
    let rad = (0.27 + 0.12 * r()) * (0.72 + 0.5 * prof) * o.fat, y = 0.2 + rad * 0.45; const z = (r() - 0.5) * 0.34;
    for (let guard = 0; guard < 8; guard++) {
      const lx = x + (r() - 0.5) * 0.24, lz = z + (r() - 0.5) * 0.2;
      L.push([lx, y, lz, rad]);
      const np = 3 + Math.floor(r() * 3);
      for (let k = 0; k < np; k++) { const a = r() * Math.PI * 2, e = 0.25 + r() * 1.1, pr = rad * (0.36 + 0.2 * r()); L.push([lx + Math.cos(a) * Math.cos(e) * rad * 0.82, y + Math.sin(e) * rad * 0.86, lz + Math.sin(a) * Math.cos(e) * rad * 0.6, pr]); }
      if (y + rad * 0.55 >= top) break;
      y += rad * (0.7 + 0.25 * r()); rad *= 0.8 + 0.14 * r();
    }
  }
  return L;
}
function shapeVolume(lumps, min, size, res) {
  const [nx, ny, nz] = res, data = new Uint8Array(nx * ny * nz);
  for (const [cx, cy, cz, rad] of lumps) {
    const x0 = Math.max(0, Math.floor(((cx - rad - min.x) / size.x) * nx)), x1 = Math.min(nx - 1, Math.ceil(((cx + rad - min.x) / size.x) * nx));
    const y0 = Math.max(0, Math.floor(((cy - rad - min.y) / size.y) * ny)), y1 = Math.min(ny - 1, Math.ceil(((cy + rad - min.y) / size.y) * ny));
    const z0 = Math.max(0, Math.floor(((cz - rad - min.z) / size.z) * nz)), z1 = Math.min(nz - 1, Math.ceil(((cz + rad - min.z) / size.z) * nz));
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = min.x + ((x + 0.5) / nx) * size.x - cx, dy = min.y + ((y + 0.5) / ny) * size.y - cy, dz = min.z + ((z + 0.5) / nz) * size.z - cz;
      const v = 1 - Math.sqrt(dx * dx + dy * dy + dz * dz) / rad;
      if (v > 0) { const i = (z * ny + y) * nx + x, q = Math.round(v * 255); if (q > data[i]) data[i] = q; }
    }
  }
  const t = new THREE.Data3DTexture(data, nx, ny, nz); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.unpackAlignment = 1;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const BAKE_FRAG = /* glsl */ `
  precision highp float; precision highp sampler3D;
  uniform sampler3D uShape, uNoise;
  uniform vec3 uBoxMin, uBoxSize, uSun, uSeed, uSunCol, uSkyCol, uLowCol; uniform float uBase;
  varying vec2 vUv;
  float dens(vec3 p) {
    vec3 q = (p - uBoxMin) / uBoxSize;
    if (q.x < 0.0 || q.y < 0.0 || q.z < 0.0 || q.x > 1.0 || q.y > 1.0 || q.z > 1.0) return 0.0;
    vec4 n1 = textureLod(uNoise, p * 0.9 + uSeed, 0.0);                  // big billows
    float d = textureLod(uShape, q + (n1.rgb - 0.5) * 0.17 / uBoxSize, 0.0).r; // pushed about, so no lump stays a ball
    if (d < 0.004) return 0.0;
    vec4 n2 = textureLod(uNoise, p * 2.3 + uSeed.zxy, 0.0);              // small billows: the cauliflower
    float up = smoothstep(uBase, uBase + 0.5, p.y);
    float e = n1.r * 0.46 + n2.g * 0.42 + textureLod(uNoise, p * 5.1 + uSeed.yzx, 0.0).b * 0.12; // billow centres bulge, the walls between them crease
    float v = (d + (e - 0.56) * 0.58 - 0.10) / mix(0.18, 0.04, up);      // soft and wispy low down, crisp on top
    v *= smoothstep(uBase - 0.03, uBase + 0.07, p.y + (n1.g - 0.5) * 0.16 + (n2.g - 0.5) * 0.06); // a flat base, ragged like a real one
    return clamp(v, 0.0, 1.0);
  }
  void main() {
    const int N = 128;
    float ds = uBoxSize.z / float(N);
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 p = vec3(uBoxMin.x + vUv.x * uBoxSize.x, uBoxMin.y + vUv.y * uBoxSize.y, uBoxMin.z + uBoxSize.z - ds * jit * 0.7);
    vec3 C = vec3(0.0); float A = 0.0;
    for (int i = 0; i < N; i++) {
      float d = dens(p);
      if (d > 0.003) {
        // how much cloud lies between this point and the sun
        float tau = 0.0, dl = 0.03; vec3 lp = p;
        for (int k = 0; k < 7; k++) { lp += uSun * dl; tau += dens(lp) * dl; dl *= 1.5; }
        tau *= 9.0;
        float direct = exp(-tau), bounced = 0.34 * exp(-tau * 0.16);     // light scattered many times keeps the deep parts from going black
        float sky = 1.0 - 0.3 * dens(p + vec3(0.0, 0.10, 0.0)) - 0.3 * dens(p + vec3(0.03, 0.26, 0.0)); // open sky above? lobes shade the ones below
        float under = 1.0 - 0.6 * dens(p - vec3(0.0, 0.14, 0.0));           // light off the sea reaches undersides
        float low = mix(0.74, 1.0, smoothstep(uBase, uBase + 0.55, p.y));     // the heap above keeps some sun off the bottom of the cloud
        vec3 col = uSunCol * (direct + bounced) * low + uSkyCol * (0.25 + 0.75 * sky) + uLowCol * under;
        float a = 1.0 - exp(-d * 42.0 * ds);
        C += (1.0 - A) * a * col; A += (1.0 - A) * a;
        if (A > 0.995) break;
      }
      p.z -= ds;
    }
    gl_FragColor = vec4(C, A);
  }`;

// the cloud families (in cloud units: half-width about 1)
const KINDS = [
  { masses: 7, half: 1.05, tall: 1.25, low: 0.42, towerAt: 0.25, towerW: 0.5, fat: 1.0 },   // broad heap, tower right of middle
  { masses: 5, half: 0.72, tall: 1.75, low: 0.34, towerAt: -0.05, towerW: 0.55, fat: 1.05 }, // tall tower
  { masses: 8, half: 1.2, tall: 1.5, low: 0.36, towerAt: -0.3, towerW: 0.42, fat: 0.98 },    // long, with a tower to the left
  { masses: 6, half: 0.95, tall: 0.95, low: 0.55, towerAt: 0.1, towerW: 0.7, fat: 0.95 },    // low and wide
];

export function makeCloudBaker(renderer) {
  const noise = noiseVolume(64);
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uShape: { value: null }, uNoise: { value: noise }, uBoxMin: { value: new THREE.Vector3() }, uBoxSize: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() },
      uSeed: { value: new THREE.Vector3() }, uBase: { value: 0.2 }, uSunCol: { value: new THREE.Vector3(0.86, 0.83, 0.76) }, uSkyCol: { value: new THREE.Vector3(0.15, 0.31, 0.56) }, uLowCol: { value: new THREE.Vector3(0.05, 0.11, 0.15) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BAKE_FRAG,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad); const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // one cloud: kind, seed, the sun as seen from the cloud's own frame (x right, y up, z toward the lagoon), picture width in pixels
  function bake(kind, seed, sunLocal, px) {
    const o = KINDS[kind % KINDS.length], lumps = cumulusLumps(seed, o);
    let top = 0; for (const l of lumps) top = Math.max(top, l[1] + l[3]);
    const min = new THREE.Vector3(-(o.half + 0.62), 0.08, -0.82), size = new THREE.Vector3(2 * (o.half + 0.62), top + 0.2 - 0.08, 1.64);
    const res = [Math.round(size.x * 40), Math.round(size.y * 40), Math.round(size.z * 40)];
    const shape = shapeVolume(lumps, min, size, res);
    const w = px, h = Math.round((px * size.y) / size.x);
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
    const u = mat.uniforms; u.uShape.value = shape; u.uBoxMin.value.copy(min); u.uBoxSize.value.copy(size); u.uSun.value.copy(sunLocal).normalize();
    const r = rng(seed * 7 + 3); u.uSeed.value.set(r(), r(), r());
    const prev = renderer.getRenderTarget(), ca = renderer.getClearAlpha(), cc = renderer.getClearColor(new THREE.Color());
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca);
    shape.dispose();
    return { texture: rt.texture, aspect: size.y / size.x };
  }
  return { bake, dispose: () => { noise.dispose(); mat.dispose(); } };
}
