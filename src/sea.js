// The lagoon (the swim raft's water): a sand floor seen through clear water, and the water's surface over it.
// Here the sand's depth comes from a picture (world.js) so the floor can be shaped, and the floor carries a mosaic
// and meadows of sea grass.
//  - the floor does its own light: sun through the water (absorbed by depth, red first), the shadow of whatever
//    floats above (drawn from the sun's side into a small sheet), the moving net of focused sunlight, sand ripples,
//    then the water between the floor and the eye
//  - the surface adds what the water mirrors: the sky by its own colour function, clouds and objects from a
//    mirrored camera, and the sun's glitter
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { TILE } from './waves.js';
import { LAYOUT as LY, FEET } from './world.js';

// a disc of rings that get wider with distance: fine near the raft, reaching the horizon
function ringGeometry(rMax, rings, spokes, r0 = 0.5, heightFn = null) {
  const pos = [], idx = [];
  pos.push(0, heightFn ? heightFn(0, 0) : 0, 0);
  const k = Math.pow(rMax / r0, 1 / (rings - 1));
  for (let i = 0; i < rings; i++) {
    const r = r0 * Math.pow(k, i);
    for (let j = 0; j < spokes; j++) { const a = (j / spokes) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, heightFn ? heightFn(x, z) : 0, z); }
  }
  for (let j = 0; j < spokes; j++) idx.push(0, 1 + ((j + 1) % spokes), 1 + j);
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < spokes; j++) {
    const a = 1 + i * spokes + j, b = 1 + i * spokes + ((j + 1) % spokes), c = a + spokes, d = b + spokes;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

function noiseTexture(size = 256) {
  let s = 12345; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
  const d = new Uint8Array(size * size * 4); for (let i = 0; i < d.length; i++) d[i] = Math.floor(r() * 256);
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export const WATER = { // per metre, linear rgb: clear tropical water, pushed a little toward the concept's cyan
  absorb: new THREE.Vector3(0.52, 0.07, 0.028),
  scatter: new THREE.Vector3(0.002, 0.13, 0.50), // colour of deep water lit by the sun
  haze: 0.085, // how fast the deep colour builds up along a path (per m)
};

const COMMON = /* glsl */ `
  uniform vec3 uCam; uniform float uTime;
  uniform sampler2D uWaves;
  vec4 waveAt(vec2 p) { return texture2D(uWaves, p / ${TILE.toFixed(1)}); }
  uniform sampler2D uDepth; uniform vec4 uDepthBox;
  vec2 floorAt(vec2 p) { return texture2D(uDepth, (p - uDepthBox.xy) * uDepthBox.zw).rg; } // depth (m), bare-sand mask
  // rings spreading from where something hit the water (x, z, time it happened, strength), at about 1 m/s
  uniform vec4 uRip[4];
  uniform float uRipOn;
  vec2 ringSlope(vec2 p) {
    vec2 s = vec2(0.0);
    if (uRipOn < 0.5) return s;
    for (int i = 0; i < 4; i++) {
      float age = uTime - uRip[i].z;
      if (age < 0.0 || age > 6.0 || uRip[i].w <= 0.0) continue;
      vec2 d = p - uRip[i].xy; float r = length(d) + 1e-4, front = 1.05 * age + 0.2;
      float env = exp(-pow((r - front) / (0.3 + 0.22 * age), 2.0)) * exp(-age * 0.75) * uRip[i].w;
      s += (d / r) * cos((r - front) * 9.0) * env * 0.6;
    }
    return s;
  }
  // white water where it landed: a patch in the middle and a ring just behind the first wave. Foam is bubbles in
  // clumps: full cover while it is thick, then gaps open and it breaks into islands that shrink away.
  float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float ringFoam(vec2 p) {
    float f = 0.0;
    if (uRipOn < 0.5) return f;
    for (int i = 0; i < 4; i++) {
      float age = uTime - uRip[i].z;
      if (age < 0.0 || age > 5.0 || uRip[i].w <= 0.0) continue;
      float r = length(p - uRip[i].xy), w = uRip[i].w;
      f += w * (exp(-pow(r / (0.42 + 0.25 * age), 2.0)) * exp(-age * 0.8) * 1.15 + exp(-pow((r - (0.2 + 0.62 * age)) / (0.1 + 0.07 * age), 2.0)) * exp(-age * 1.5) * 0.9);
    }
    if (f < 0.02) return 0.0;
    vec2 q = p + 0.1 * vec2(fNoise(p * 2.7 + 7.3), fNoise(p * 2.7 + 21.1));
    float n = 0.5 * fNoise(q * 6.0) + 0.3 * fNoise(q * 14.0 + 3.7) + 0.2 * fNoise(q * 33.0 + 9.1);
    float th = 1.0 - 1.25 * f;
    return smoothstep(th, th + 0.2, n) * min(1.0, f * 4.0) * 0.94;
  }
`;
export const RIPPLE_GLSL = COMMON;

export function makeSea(renderer, { sunDir, sunColor, waves, depthMap }) {
  const noise = noiseTexture();

  // sun's-side silhouette of everything floating: the shadow sheet for the sand
  const SH = 2048, shadowRT = new THREE.WebGLRenderTarget(SH, SH, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true });
  const shadowCam = new THREE.OrthographicCamera(-50, 50, 64, -64, 1, 500);
  const shadowTarget = new THREE.Vector3(41, 0, -6);
  shadowCam.position.copy(shadowTarget).addScaledVector(sunDir, 220); shadowCam.lookAt(shadowTarget); shadowCam.updateMatrixWorld(); shadowCam.updateProjectionMatrix();
  shadowCam.layers.set(1);
  const shadowMat = new THREE.Matrix4().multiplyMatrices(shadowCam.projectionMatrix, shadowCam.matrixWorldInverse);
  // whatever is under the water is moved up to where its sunbeam left the surface, so its shadow falls where the bent beam does
  const silhouette = new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: sunDir }, uDepth: { value: depthMap.tex }, uDepthBox: { value: depthMap.box } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `uniform vec3 uSunDir; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      if (w.y < 0.0) { vec3 Lw = normalize(-refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.75)); w.xz += Lw.xz / Lw.y * (-w.y); w.y = 0.0; }
      gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform sampler2D uDepth; uniform vec4 uDepthBox; varying vec3 vW;
      void main(){ if (-vW.y > texture2D(uDepth, (vW.xz - uDepthBox.xy) * uDepthBox.zw).r - 0.02) discard;   // buried in the sand: casts nothing
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }`,
  });

  // mirrored camera for what the water reflects
  const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  const reflCam = new THREE.PerspectiveCamera();
  const reflMat = new THREE.Matrix4();
  const clipPlane = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.03)];

  const shared = {
    uFallA: { value: (() => { const I = (LY.islets || []).find((q) => q.fall); if (!I) return new THREE.Vector4(0, 0, 1, 0); const n = Math.hypot(I.fall[0], I.fall[1]); return new THREE.Vector4(I.x, I.z, I.fall[0] / n, I.fall[1] / n); })() },
    uFallB: { value: (() => { const I = (LY.islets || []).find((q) => q.fall); return I ? new THREE.Vector2(I.R, I.H) : new THREE.Vector2(0, 0); })() },
    uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uWaves: { value: waves.tex }, uCaust: { value: waves.caust },
    uSunDir: { value: sunDir }, uSunCol: { value: sunColor }, uShadow: { value: shadowRT.texture }, uShadowMat: { value: shadowMat },
    uNoise: { value: noise }, uAbsorb: { value: WATER.absorb }, uScatter: { value: WATER.scatter }, uHaze: { value: WATER.haze },
    uRefl: { value: reflRT.texture }, uReflMat: { value: reflMat }, uCaustGain: { value: 1.25 }, uDebug: { value: 0 },
    uPano: { value: null }, uPanoRot: { value: 0 }, uDepth: { value: depthMap.tex }, uDepthBox: { value: depthMap.box }, uMosaic: { value: new THREE.Vector3(LY.mosaic.x, LY.mosaic.z, LY.mosaic.r) }, uCoral: { value: Array.from({ length: 12 }, (_, i) => new THREE.Vector3(...(LY.coral[i] || [0, 0, 0]))) }, uIslet: { value: Array.from({ length: 8 }, (_, i) => { const f = FEET.filter((q) => q.big)[i]; return f ? new THREE.Vector4(f.x, f.z, f.R, f.H) : new THREE.Vector4(0, 0, 0, 0); }) }, uMirror: { value: 0 }, uEdge: { value: null }, uEdgeBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uRip: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -100, 0)) }, uRipOn: { value: 0 },
  };

  // ---------- the sand ----------
  const floorSpec = {
    uniforms: shared,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      ${COMMON}
      uniform vec3 uSunDir, uSunCol, uAbsorb, uScatter; uniform float uHaze, uCaustGain, uDebug;
      uniform sampler2D uCaust, uShadow, uNoise; uniform mat4 uShadowMat;
      float n1(vec2 p) { return texture2D(uNoise, p).r; }
      float nS(vec2 p) { vec2 x = p * 256.0 - 0.5, i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return textureLod(uNoise, (i + 0.5 + f) / 256.0, 0.0).r; } // smooth, for big soft shapes
      float seaDepthAt(vec2 p) { return max(floorAt(p).r, 0.02); }
      uniform vec3 uMosaic; uniform vec3 uCoral[12]; uniform vec4 uIslet[8];
      // gardens of coral: ragged patches of round heads, each its own colour
      vec4 coralAt(vec2 q) {
        float m = -1.0; for (int i = 0; i < 12; i++) { vec3 c = uCoral[i]; if (c.z > 0.0) m = max(m, 1.0 - length(q - c.xy) / c.z); }
        if (m < -0.3) return vec4(0.0);
        float bed = smoothstep(0.0, 0.16, m + (nS(q * 0.0021 + 0.4) - 0.5) * 0.55 + (n1(q * 0.011) - 0.5) * 0.2);
        if (bed <= 0.0) return vec4(0.0);
        vec2 g = q * 1.25, id = floor(g), f = fract(g), bid = id; float best = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), h = vec2(fHash(id + o + 7.1), fHash(id + o + 19.7)); float d = length(o + 0.15 + 0.7 * h - f); if (d < best) { best = d; bid = id + o; } }
        float h = fHash(bid + 3.3), size = 0.30 + 0.32 * fHash(bid * 1.3 + 8.1), head = smoothstep(size, size * 0.6, best);
        vec3 col = h < 0.26 ? vec3(0.42, 0.16, 0.60) : h < 0.46 ? vec3(0.90, 0.26, 0.50) : h < 0.68 ? vec3(0.10, 0.46, 0.30) : h < 0.84 ? vec3(0.92, 0.56, 0.14) : vec3(0.16, 0.58, 0.60);
        col *= 0.62 + 0.62 * (1.0 - best / size);
        return vec4(mix(vec3(0.09, 0.15, 0.13), col, head), bed * mix(0.78, 1.0, head));
      }
      // the rocks stand outside the shadow sheet: each throws a simple long shadow of its own
      float isletLight(vec2 s) {
        float lit = 1.0; vec2 sd = uSunDir.xz / uSunDir.y;
        for (int i = 0; i < 8; i++) { vec4 I = uIslet[i]; if (I.z <= 0.0) continue;
          vec2 pa = s - I.xy, ba = -sd * I.w; float d = length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
          lit = min(lit, smoothstep(I.z * 0.80, I.z * 1.0 + 0.8, d)); }
        return lit;
      }
      // the mosaic on the sand: rings and a twelve-point flower in small tiles
      vec4 mosaicAt(vec2 q) {
        vec2 d = q - uMosaic.xy; float r = length(d) / uMosaic.z; if (r > 1.04) return vec4(0.0);
        float a = atan(d.y, d.x), tr = r * 15.0, ring = floor(tr), nt = max(6.0, floor(ring * 6.2832 + 3.0)), ta = (a / 6.2832 + 0.5) * nt + mod(ring, 2.0) * 0.5;
        vec2 cell = vec2(ring, floor(ta)), f = vec2(fract(tr), fract(ta));
        float h = fHash(cell + 3.1), h2 = fHash(cell * 1.7 + 11.3);
        float grout = smoothstep(0.0, 0.07, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.05, min(f.y, 1.0 - f.y));
        vec3 cream = vec3(1.0, 0.93, 0.76), teal = vec3(0.02, 0.30, 0.36), aqua = vec3(0.10, 0.56, 0.62), deep = vec3(0.015, 0.11, 0.30), gold = vec3(0.98, 0.58, 0.10);
        float rc = (ring + 0.5) / 15.0, petal = cos(a * 6.0) * 0.5 + 0.5, petal2 = cos(a * 6.0 + 3.14159) * 0.5 + 0.5;
        vec3 c = cream;
        float flower = step(rc, 0.22 + 0.42 * pow(petal, 1.1)), inner = step(rc, 0.14 + 0.24 * pow(petal2, 1.4));
        c = mix(c, mix(teal, aqua, h), flower);
        c = mix(c, mix(aqua, cream, 0.35 + 0.3 * h), inner);
        c = mix(c, gold, step(rc, 0.075));
        c = mix(c, deep, step(abs(rc - 0.70), 0.034));
        c = mix(c, gold, step(abs(rc - 0.775), 0.034));
        c = mix(c, mix(aqua, cream, step(0.5, fract(ta * 0.5))), step(abs(rc - 0.875), 0.067));
        c = mix(c, deep, step(abs(rc - 0.966), 0.034));
        c *= 0.86 + 0.24 * h2;
        return vec4(mix(vec3(0.50, 0.50, 0.46), c, grout), smoothstep(1.04, 1.0, r));
      }
      void main(){
        float bare = 1.0;
        #ifdef ANALYTIC
        // This pixel is a spot E on the water's surface. The line of sight bends down into the water there (Snell,
        // through the ripples at that spot) and meets the sand almost underneath. That bending is why far shallows
        // look like flat patches of colour on the sea, never like shapes standing in it.
        vec3 E = vW, toCam = uCam - E; float dist = length(toCam); vec3 V = toCam / dist;
        vec4 wv = waveAt(E.xz);
        vec2 slope = (wv.xy + wv.zw * 0.6) * (1.0 - smoothstep(60.0, 220.0, dist)) + ringSlope(E.xz);
        vec3 Tw = refract(-V, normalize(vec3(-slope.x, 1.0, -slope.y)), 0.75);
        Tw.y = min(Tw.y, -0.3);
        vec2 run = Tw.xz / -Tw.y;
        float depth = seaDepthAt(E.xz); depth = seaDepthAt(E.xz + run * depth);
        vec2 q = E.xz + run * depth;
        vec2 fl = floorAt(q); depth = max(fl.r, 0.02); bare = fl.g;
        vec3 P = vec3(q.x, -depth, q.y);
        float wet = 1.0, pathView = depth * length(Tw) / -Tw.y;
        #else
        vec3 P = vW;
        float depth = max(-P.y, 0.0);
        vec3 toCam = uCam - P; float dist = length(toCam); vec3 V = toCam / dist;
        vec3 E = P + V * (depth / max(V.y, 0.03));
        vec4 wv = waveAt(E.xz);
        vec2 slope = wv.xy + wv.zw * 0.6;
        float wet = smoothstep(0.0, 0.08, depth);
        vec2 q = P.xz - slope * depth * 0.30 * wet;
        float sinV = length(V.xz) / 1.333, pathView = depth / sqrt(1.0 - sinV * sinV);
        #endif

        // in-water directions (Snell, n = 1.33)
        vec3 Lw = normalize(-refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.75));
        float pathSun = depth / Lw.y;

        // shadow of the floating things: back up the sun's ray to the surface, then look in the sheet
        vec3 S = vec3(q.x, P.y, q.y) + Lw * (depth / Lw.y);
        if (P.y > 0.0) S = P;
        vec4 sc = uShadowMat * vec4(S, 1.0); vec2 suv = sc.xy * 0.5 + 0.5;
        float inS = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
        float lit = mix(1.0, texture2D(uShadow, suv, 0.6 + depth * 0.5).r, inS);
        lit = smoothstep(0.08, 0.92, lit) * isletLight(S.xz);

        // the net of focused sunlight
        vec2 cuv = (q + Lw.xz / Lw.y * depth) / ${TILE.toFixed(1)};
        float focus = abs(log2(max(depth, 0.05) / 2.2));
        float c1 = 1.0, caust = 1.0;
        vec3 sand = vec3(0.86, 0.80, 0.66) * 0.97;
        if (dist < 110.0 && depth < 14.0) { // the fine things are only worked out where they can be seen
          c1 = texture2D(uCaust, cuv, focus * 0.35).r;
          vec2 cuv2 = mat2(0.80, -0.60, 0.60, 0.80) * cuv * 0.43 + 0.31;
          float c2 = texture2D(uCaust, cuv2, 1.8 + focus * 0.5).r;
          caust = c1 * mix(1.0, c2, 0.4);
          caust = mix(1.0, caust, uCaustGain * wet * mix(0.55, 1.0, smoothstep(0.15, 1.0, depth)));
          caust = mix(caust, 1.0, smoothstep(40.0, 110.0, dist));
          // sand: pale, with wind-drawn ripples and a soft mottle
          float mott = n1(q * 0.011) * 0.6 + n1(q * 0.045) * 0.4;
          sand = vec3(0.86, 0.80, 0.66) * (0.90 + 0.14 * mott);
          if (dist < 40.0) {
            float warp = n1(q * 0.021) * 6.0 + n1(q * 0.07) * 1.6;
            float rip = sin(dot(q, vec2(0.55, 0.83)) * 14.0 + warp * 3.0) * 0.5 + sin(dot(q, vec2(0.62, 0.78)) * 23.0 + warp * 4.0) * 0.25;
            sand *= 1.0 + 0.055 * rip * (1.0 - smoothstep(14.0, 40.0, dist));
            sand *= 0.97 + 0.06 * textureLod(uNoise, q * 0.9, 0.0).g * (1.0 - smoothstep(6.0, 18.0, dist));
          }
        }
        #ifdef ANALYTIC
        { // meadows of sea grass: dark, soft-edged drifts out on the shelf, well clear of what is built
          float m = nS(q * 0.00011 + 0.31) * 0.55 + nS(q * 0.00037 + 0.70) * 0.30 + nS(q * 0.0012 + 0.2) * 0.15;
          float edge = (nS(q * 0.0041) - 0.5) * 0.05 + (n1(q * 0.021) - 0.5) * 0.02;
          float grass = smoothstep(0.575, 0.60, m + edge) * smoothstep(1.5, 2.3, depth) * (1.0 - smoothstep(9.0, 16.0, depth)) * (1.0 - bare);
          vec3 gcol = mix(vec3(0.060, 0.175, 0.120), vec3(0.120, 0.250, 0.135), nS(q * 0.0031 + 0.6)) * (0.88 + 0.24 * n1(q * 0.3));
          sand = mix(sand, gcol, grass * 0.82);
          vec4 co = coralAt(q); sand = mix(sand, co.rgb, co.a * (1.0 - bare) * smoothstep(0.7, 1.2, depth));
          vec4 mo = mosaicAt(q); sand = mix(sand, mo.rgb * (0.95 + 0.1 * n1(q * 0.7)), mo.a);
        }
        #endif

        vec3 Tsun = exp(-uAbsorb * pathSun), Tview = exp(-uAbsorb * pathView);
        vec3 sunL = uSunCol * 0.86 * max(Lw.y, 0.0) * lit * caust * Tsun;
        vec3 skyL = vec3(0.16, 0.24, 0.36) * exp(-uAbsorb * depth) * mix(0.45, 1.0, lit);
        if (P.y > 0.0) { sunL = uSunCol * mix(max(uSunDir.y, 0.0), 1.0, 0.42) * lit; skyL = vec3(0.20, 0.27, 0.36); sand *= vec3(1.07, 1.0, 0.89) * mix(0.80, 1.0, smoothstep(0.0, 0.10, P.y)); }  // dry sand: warm and bright, a dark wet line at the water
        vec3 col = sand * (sunL + skyL) * Tview;

        // the water between the sand and the eye
        float column = pathView + pathSun * 0.5;
        vec3 inS2 = uScatter * (1.0 - exp(-uHaze * column * vec3(0.7, 1.0, 1.25))) * mix(0.42, 1.0, lit);
        col += inS2 * wet;

        if (uDebug > 0.5 && uDebug < 1.5) col = vec3(c1 * 0.25);
        if (uDebug > 1.5 && uDebug < 2.5) col = vec3(lit);
        if (uDebug > 2.5 && uDebug < 3.5) col = vec3(fract(depth), depth / 6.0, inS);
        if (uDebug > 3.5) col = sand * (sunL + skyL);
        gl_FragColor = vec4(col, 1.0);
      }`,
  };
    const floorMat = new THREE.ShaderMaterial({ ...floorSpec, defines: { ANALYTIC: 1 }, depthWrite: false }); // the lagoon's sand, seen through the surface
  const sandMat = new THREE.ShaderMaterial(floorSpec);                                             // the island's own sand, above and just under the water
  const floorGeo = ringGeometry(9000, 120, 144, 0.6, null);
  const floor = new THREE.Mesh(floorGeo, floorMat); floor.frustumCulled = false; floor.renderOrder = -2;

  // ---------- the surface ----------
  const surfMat = new THREE.ShaderMaterial({
    uniforms: shared, transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      ${COMMON}
      ${SKY_GLSL}
      uniform vec3 uSunCol; uniform sampler2D uRefl, uPano; uniform mat4 uReflMat; uniform float uPanoRot;
      void main(){
        vec3 P = vW; vec3 toCam = uCam - P; float dist = length(toCam); vec3 V = toCam / dist;
        vec4 w1 = waveAt(P.xz);
        vec4 w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * P.xz * 0.29 + 3.7);
        vec2 slope = w1.xy + w1.zw + w2.xy * 0.7 + ringSlope(P.xz);
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

        // ripples too small to see far away still roughen the mirror: grazing rays meet tilted facets
        float lost = smoothstep(18.0, 160.0, dist);
        float cosV = max(dot(N, V), 0.0);
        cosV = sqrt(cosV * cosV + 0.012 * lost + 0.0009);
        float F = 0.02 + 0.98 * pow(1.0 - min(cosV, 1.0), 5.0);

        vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.04 + 0.05 * lost; R = normalize(R);
        vec3 sky = skyColor(R);
        // clouds seen in the ripples: each facet mirrors its own bit of sky, so cloud tops flash white on the mid-water
        // Only the steep little faces flash a crisp piece of cloud; the rest of the water shows a faint, blurred
        // brightening under each cloud. Far away the ripples are too small to see and the sea goes back to one blue.
        float el = degrees(asin(clamp(R.y, 0.0, 1.0)));
        vec2 puv = vec2((degrees(atan(R.x, -R.z)) - uPanoRot) / 360.0 + 0.5, el / 28.0);
        float steep = smoothstep(0.075, 0.2, length(w1.zw + w1.xy * 0.5));
        vec4 cl = textureLod(uPano, puv, 0.5 + lost * 3.0) * step(el, 27.9) * steep * (0.85 - 0.85 * smoothstep(0.0, 0.75, lost));
        vec3 R0 = normalize(vec3(-V.x, abs(V.y) + 0.10, -V.z));
        vec2 puv0 = vec2((degrees(atan(R0.x, -R0.z)) - uPanoRot) / 360.0 + 0.5, degrees(asin(R0.y)) / 28.0);
        cl += textureLod(uPano, puv0, 5.5) * (0.13 - 0.09 * lost);
        sky = sky * (1.0 - min(cl.a, 1.0)) + cl.rgb;

        vec4 rc = uReflMat * vec4(P, 1.0);
        vec2 ruv = rc.xy / rc.w;
        float near = 1.0 / (1.0 + dist * 0.035);
        ruv += vec2(slope.x * 0.022, slope.y * 0.075) * (0.2 + 0.8 * near);
        vec4 rt = texture2D(uRefl, clamp(ruv, 0.001, 0.999));
        vec3 refl = sky * (1.0 - rt.a * 0.55) + rt.rgb * 0.55;

        float spec = pow(max(dot(reflect(-V, N), uSunDir), 0.0), 700.0);
        vec3 glint = uSunCol * spec * 26.0;

        float foam = ringFoam(P.xz);
        gl_FragColor = vec4(mix(refl * F + glint, vec3(1.32, 1.4, 1.44), foam), mix(F, 1.0, foam));   // foam in full sun is as bright as the raft's white
      }`,
  });
  const surface = new THREE.Mesh(ringGeometry(9000, 70, 96, 0.8, null), surfMat);
  surface.frustumCulled = false; surface.renderOrder = 5;

  const v3a = new THREE.Vector3(), v3b = new THREE.Vector3(), v3c = new THREE.Vector3(), rot = new THREE.Matrix4();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const clear = new THREE.Color(); let sheetAge = 0;

  function setSize(w, h) { reflRT.setSize(Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2))); }

  // one frame's off-screen work. `scene` holds everything; `hide` are the things the mirror and the sheet must not draw
  function update(scene, camera, t, hide, hooks = {}) {
    shared.uTime.value = t; shared.uCam.value.copy(camera.position);
    if (update.skip) return;
    const prev = renderer.getRenderTarget(), prevA = renderer.getClearAlpha(); renderer.getClearColor(clear);
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const bg = scene.background; scene.background = null;

    // 1. shadow sheet (layer 1 = whatever stands in or floats on the water). Only the boats move, and slowly, so
    //    the sheet is drawn again every sixth frame
    const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    if (sheetAge++ % (update.sheetEvery || 6) === 0) {
      scene.overrideMaterial = silhouette;
      renderer.setClearColor(0xffffff, 1); renderer.setRenderTarget(shadowRT); renderer.clear(); renderer.render(scene, shadowCam);
      scene.overrideMaterial = null;
    }

    // 2. mirror image about the water plane (left out on the light setting: the water then mirrors only the sky)
    if (update.noMirror) {
      if (!update.cleared) { renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(reflRT); renderer.clear(); update.cleared = true; }
      renderer.shadowMap.autoUpdate = sm; scene.background = bg; hide.forEach((o, i) => { o.visible = vis[i]; });
      renderer.setRenderTarget(prev); renderer.setClearColor(clear, prevA); return;
    }
    update.cleared = false;
    v3a.copy(camera.position); v3a.y = -v3a.y;
    rot.extractRotation(camera.matrixWorld);
    v3b.set(0, 0, -1).applyMatrix4(rot).add(camera.position); v3b.y = -v3b.y; // mirrored look-at point
    v3c.set(0, 1, 0).applyMatrix4(rot); v3c.y = -v3c.y;                          // mirrored up
    reflCam.position.copy(v3a); reflCam.up.copy(v3c); reflCam.lookAt(v3b);
    reflCam.fov = camera.fov; reflCam.aspect = camera.aspect; reflCam.near = camera.near; reflCam.far = camera.far;
    reflCam.updateProjectionMatrix(); reflCam.updateMatrixWorld(); reflCam.matrixWorldInverse.copy(reflCam.matrixWorld).invert();
    reflMat.copy(bias).multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
    renderer.clippingPlanes = clipPlane; shared.uMirror.value = 1; if (hooks.beforeMirror) hooks.beforeMirror();
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(scene, reflCam);
    renderer.clippingPlanes = []; shared.uMirror.value = 0; if (hooks.afterMirror) hooks.afterMirror();

    renderer.shadowMap.autoUpdate = sm;
    scene.background = bg; hide.forEach((o, i) => { o.visible = vis[i]; });
    renderer.setRenderTarget(prev); renderer.setClearColor(clear, prevA);
  }

  return { floor, surface, floorMat, sandMat, surfMat, shared, update, setSize, shadowCam, shadowRT, reflRT };
}
