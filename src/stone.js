// What is built: the pavilions, bridges and tower (made and lit in Blender, art/build.py), and the trees.
//  - stone: colour per face from the model, light from a map baked in Cycles (sun, sky and the bounce off the lagoon).
//    Below the waterline it is seen through water: each point is drawn where the bent line of sight shows it (the same
//    Snell bend the sand gets in sea.js), tinted by depth, with the net of sunlight on what the sun reaches.
//  - trees: colour x light baked into each corner; they only sway.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SKY_GLSL } from './sky.js';
import { RIPPLE_GLSL } from './sea.js';
import { TILE } from './waves.js';
import { makeCausewayGeometry } from './causeways.js';
import L from './layout.json';

const BEND = /* glsl */ `
  // where a point under the water appears: same spot on the map, raised to the depth the bent sight line gives it
  vec3 seenThroughWater(vec3 p, vec3 cam) {
    if (p.y >= 0.0) return p;
    float h = max(cam.y, 0.05), d = -p.y, Lh = max(length(p.xz - cam.xz), 1e-3), lo = 0.0, hi = Lh;
    for (int i = 0; i < 12; i++) { float a = 0.5 * (lo + hi), b = Lh - a; if (a / sqrt(a * a + h * h) - 1.333 * b / sqrt(b * b + d * d) > 0.0) hi = a; else lo = a; }
    float a = 0.5 * (lo + hi);
    return vec3(p.x, -h * (Lh - a) / max(a, 1e-4), p.z);
  }`;

function stoneMaterial(sea, lightTex, meta, prelit = false) {
  return new THREE.ShaderMaterial({
    defines: prelit ? { PRELIT: 1 } : {},
    uniforms: { ...sea.shared, uLight: { value: lightTex }, uLightScale: { value: meta.lightScale ?? 1 }, uGain: { value: 1 }, uScale: { value: meta.vegScale ?? 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 color;
      uniform vec3 uCam; uniform float uMirror;
      varying vec3 vW, vN; varying vec2 vUv; varying vec4 vCol;
      ${BEND}
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; vCol = color;
        vec3 p = uMirror > 0.5 ? w.xyz : seenThroughWater(w.xyz, uCam);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW, vN; varying vec2 vUv; varying vec4 vCol;
      ${RIPPLE_GLSL}
      ${SKY_GLSL}
      uniform sampler2D uLight, uCaust, uNoise; uniform float uLightScale, uGain, uScale, uMirror, uHaze, uCaustGain;
      uniform vec3 uSunCol, uAbsorb, uScatter; uniform vec4 uFallA; uniform vec2 uFallB;
      float smoothNoise(vec2 p) { vec2 x = p * 256.0 - 0.5, i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return texture2D(uNoise, (i + 0.5 + f) / 256.0).r; }
      void main(){
        if (uMirror > 0.5 && vW.y < 0.03) discard;
        float depth = max(-vW.y, 0.0);
        if (depth > 0.04 && depth > floorAt(vW.xz).r - 0.015) discard;     // under the sand
        vec3 N = normalize(vN), V = normalize(uCam - vW);
        if (dot(N, V) < 0.0) N = -N;
        vec3 an = abs(N); vec2 guv = an.y > 0.6 ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
        #ifdef PRELIT
        // rock: colour x light comes baked in the corners; the page adds the pitted grain
        vec3 pre = vCol.rgb * uScale * uGain; float lit = smoothstep(0.20, 0.52, dot(pre, vec3(0.3, 0.6, 0.1))), kind = 0.0;
        float grain = smoothNoise(guv * 0.0035) * 0.5 + smoothNoise(guv * 0.013 + 0.3) * 0.32 + texture2D(uNoise, guv * 0.07).b * 0.18;
        pre = mix(pre, vec3(dot(pre, vec3(0.3, 0.6, 0.1))) * vec3(1.10, 0.99, 0.84), 0.42);     // the sky's blue in the shade is held back: the rock stays warm
        vec3 alb = vec3(1.0), light = pre, col = pre * (1.0 + (grain - 0.5) * 0.50);
        { // the chute the waterfall runs down: dark, wet, a little green, so the white water stands off it
          vec2 fp = vW.xz - uFallA.xy; float across = dot(fp, vec2(-uFallA.w, uFallA.z)), along = dot(fp, uFallA.zw);
          float wide = 2.0 + 2.0 * clamp(1.0 - vW.y / max(uFallB.y, 1.0), 0.0, 1.0);
          float wetk = (1.0 - smoothstep(wide * 0.70, wide * 1.40, abs(across) + (grain - 0.5) * 2.2)) * step(uFallB.x * 0.25, along) * step(length(fp), uFallB.x * 1.6) * step(vW.y, uFallB.y + 0.6) * step(0.5, uFallB.x) * step(0.0, vW.y);
          col = mix(col, col * vec3(0.26, 0.34, 0.30) + vec3(0.0, 0.012, 0.008), wetk * 0.88); }
        #else
        vec3 l = texture2D(uLight, vUv).rgb; vec3 light = l * l * uLightScale * uGain;
        float lum = dot(light, vec3(0.3, 0.6, 0.1)), lit = smoothstep(0.30, 0.62, lum);
        // a little grain in the stone, and a faint weathering down the walls
        float grain = texture2D(uNoise, guv * 0.37).r * 0.6 + texture2D(uNoise, guv * 1.9).g * 0.4;
        float kind = vCol.a;
        vec3 alb = vCol.rgb * (1.0 + (grain - 0.5) * mix(0.055, 0.03, step(0.25, kind)));
        vec3 col = alb * light;
        #endif
        // glazed tile and gold give the sky back
        if (kind > 0.25) {
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0), spec = pow(max(dot(reflect(-V, N), uSunDir), 0.0), 140.0) * lit;
          if (kind > 0.75) col = alb * light * 0.55 + alb * (skyColor(R) * 0.55 + vec3(0.80, 0.72, 0.58)) * (0.42 + 0.58 * lit) + alb * uSunCol * spec * 9.0;   // gold: the sky in it is kept warm
          else col += (skyColor(R) + vec3(0.12)) * F * 0.9 * (0.4 + 0.6 * lit) + uSunCol * spec * 2.2;
        }
        if (vW.y > 0.0) col *= mix(0.80, 1.0, smoothstep(0.02, 0.20, vW.y));   // wet just above the waterline
        else {
          vec3 Lw = normalize(-refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.75));
          float sinV = length(V.xz) / 1.333, pathView = depth / sqrt(1.0 - sinV * sinV), pathSun = depth / Lw.y;
          vec2 cuv = (vW.xz + Lw.xz / Lw.y * depth) / ${TILE.toFixed(1)};
          float focus = abs(log2(max(depth, 0.05) / 2.2));
          float c1 = texture2D(uCaust, cuv, focus * 0.35).r, c2 = texture2D(uCaust, mat2(0.80, -0.60, 0.60, 0.80) * cuv * 0.43 + 0.31, 1.8 + focus * 0.5).r;
          float caust = mix(1.0, c1 * mix(1.0, c2, 0.4), uCaustGain * lit * smoothstep(0.0, 0.35, N.y + 0.25) * mix(0.55, 1.0, smoothstep(0.15, 1.0, depth)));
          caust = mix(caust, 1.0, smoothstep(60.0, 150.0, length(uCam - vW)));
          col *= 0.80 * caust * exp(-uAbsorb * (pathView + pathSun * 0.85));
          col += uScatter * (1.0 - exp(-uHaze * (pathView + pathSun * 0.5) * vec3(0.7, 1.0, 1.25))) * mix(0.42, 1.0, lit);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function treeMaterial(sea, meta) {
  return new THREE.ShaderMaterial({
    uniforms: { ...sea.shared, uScale: { value: meta.vegScale ?? 1 }, uGain: { value: 1 }, uSway: { value: 0 } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 color; uniform float uSway;
      varying vec3 vW; varying vec4 vCol;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        float k = color.a; // how loose this bit is: 0 trunk, 1 leaf tips
        w.x += k * 0.05 * sin(uSway * 1.3 + w.z * 1.7 + w.y * 0.9); w.z += k * 0.04 * sin(uSway * 1.1 + w.x * 1.3); w.y += k * 0.02 * sin(uSway * 1.7 + w.x * 2.1 + w.z);
        vW = w.xyz; vCol = color; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vW; varying vec4 vCol; uniform float uScale, uGain, uMirror;
      void main(){ if (uMirror > 0.5 && vW.y < 0.03) discard; gl_FragColor = vec4(vCol.rgb * uScale * uGain, 1.0); }`,
  });
}

export async function loadWorld({ scene, sea, onProgress = () => {}, skip = false }) {
  const out = { group: new THREE.Group(), hideInMirror: [], parts: {}, boats: [], update() {} };
  scene.add(out.group);
  if (skip) return out;
  const base = import.meta.env.BASE_URL + 'models/';
  const meta = await fetch(base + 'world.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!meta) { console.warn('no models/world.json yet: the lagoon is drawn without the pavilions'); return out; }
  onProgress(0.1);
  const lightTex = await new THREE.TextureLoader().loadAsync(base + meta.lightmap);
  lightTex.flipY = false; lightTex.colorSpace = THREE.NoColorSpace; lightTex.generateMipmaps = true; lightTex.minFilter = THREE.LinearMipmapLinearFilter; lightTex.magFilter = THREE.LinearFilter; lightTex.anisotropy = 4; lightTex.needsUpdate = true;
  onProgress(0.5);
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await gl.loadAsync(base + meta.model);
  onProgress(0.9);
  const stone = stoneMaterial(sea, lightTex, meta), rock = stoneMaterial(sea, lightTex, meta, true), tree = treeMaterial(sea, meta);
  const keep = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name || o.parent?.name || '';
    if (o.geometry.attributes.color && o.geometry.attributes.color.itemSize !== 4) console.warn(name, 'colour has no fourth channel');
    if (/^boat/i.test(name)) { out.boats.push(o); return; }
    o.material = /^(veg|det)/i.test(name) ? tree : /^rock/i.test(name) ? rock : stone; o.frustumCulled = false; o.layers.enable(1); keep.push(o);
    out.parts[name] = o;
  });
  for (const o of out.boats) o.removeFromParent();
  out.group.add(gltf.scene);
  // Route stone stays independent of the baked landscape, but shares its
  // wet-line, grain, refraction, and optional mirror pass.
  const pathStone = stoneMaterial(sea, lightTex, { ...meta, vegScale: 1 }, true);
  const paths = new THREE.Mesh(makeCausewayGeometry(L), pathStone);
  paths.name = 'limestone_causeways';
  paths.layers.enable(1);
  out.group.add(paths);
  out.stone = stone; out.tree = tree; out.meta = meta;
  out.update = (t) => { tree.uniforms.uSway.value = t; };
  return out;
}
