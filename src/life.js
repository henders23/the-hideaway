// What moves: two sailboats, the fountain's water, the palms on the far sand bar, a few gulls.
import * as THREE from 'three';
import { LAYOUT as L, seaDepth } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- sailboats: the models come from Blender with their colours; the page lights them ----------
function makeBoats(scene, world, waves) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
  // cloth lets the sun through: a sail seen from its shaded side still glows
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n{ float cloth = step(1.05, vBoatY); totalEmissiveRadiance += diffuseColor.rgb * cloth * 0.55; }')
      .replace('#include <common>', '#include <common>\nvarying float vBoatY;');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBoatY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoatY = position.y;');
  };
  // each sails a slow oval: [template, centre x, z, radius x, z, turn of the oval, speed m/s, direction, start]
  const routes = [
    { name: /saffron/, cx: 47, cz: 5, rx: 12, rz: 9, turn: -0.10, speed: 1.1, dir: 1, at: 2.75, size: 1.5 },
    { name: /coral/, cx: 50, cz: -52, rx: 15, rz: 10, turn: 0.10, speed: 1.25, dir: -1, at: 4.4, size: 1.7 },
  ];
  const boats = [], w = { h: 0, sx: 0, sz: 0 };
  for (const r of routes) {
    const src = world.boats.find((b) => r.name.test(b.name)); if (!src) continue;
    const mesh = new THREE.Mesh(src.geometry, mat); mesh.layers.enable(1); mesh.frustumCulled = false;
    const g = new THREE.Group(); g.add(mesh); g.scale.setScalar(r.size); scene.add(g);
    // length of the oval, to turn metres into its angle
    let len = 0; { let px = r.rx, pz = 0; for (let i = 1; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, x = r.rx * Math.cos(a), z = r.rz * Math.sin(a); len += Math.hypot(x - px, z - pz); px = x; pz = z; } }
    boats.push({ r, g, a: r.at, len, yaw: 0, roll: 0 });
  }
  const c = Math.cos, s = Math.sin;
  function at(r, a, out) { const x = r.rx * c(a), z = r.rz * s(a); out.set(r.cx + x * c(r.turn) - z * s(r.turn), 0, r.cz + x * s(r.turn) + z * c(r.turn)); return out; }
  const p = V(0, 0, 0), q = V(0, 0, 0);
  function update(t, dt, first) {
    for (const b of boats) {
      const r = b.r, da = 0.01;
      at(r, b.a, p); at(r, b.a + da * r.dir, q);
      const step = q.distanceTo(p) / da;                       // metres per radian here: slower round the ends
      b.a += (r.dir * r.speed * dt) / Math.max(step, 1e-3) * (0.55 + 0.45 * Math.min(1, step / (b.len / 6.283)));
      at(r, b.a, p); at(r, b.a + da * r.dir, q);
      const yaw = Math.atan2(-(q.z - p.z), q.x - p.x);         // the bow is the model's +x
      let turn = yaw - b.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); b.yaw = first ? yaw : b.yaw + turn * Math.min(1, dt * 2.5);
      waves.sample(p.x, p.z, t, w);
      const heel = 0.07 + 0.02 * Math.sin(t * 0.7 + r.cx) + (first ? 0 : THREE.MathUtils.clamp(turn * 0.6, -0.08, 0.08));
      b.g.position.set(p.x, w.h * 0.8 + 0.015 * Math.sin(t * 1.3 + r.cz), p.z);
      b.g.rotation.set(0, 0, 0); b.g.rotateY(b.yaw); b.g.rotateX(heel + 0.5 * (w.sz * c(b.yaw) + w.sx * s(b.yaw))); b.g.rotateZ(0.6 * (w.sx * c(b.yaw) - w.sz * s(b.yaw)) + 0.012 * Math.sin(t * 0.9));
    }
  }
  return { boats, update, routes };
}

// falling water for the fountain: threads of white running along v, round u
function waterSheet(sea, { stretch, speed, lo, hi }) {
  return new THREE.ShaderMaterial({
    uniforms: { uNoise: sea.shared.uNoise, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uK: { value: new THREE.Vector4(stretch, speed, lo, hi) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; varying vec3 vW; uniform sampler2D uNoise; uniform float uTime, uMirror; uniform vec4 uK;
      void main(){
        if (uMirror > 0.5 && vW.y < 0.03) discard;
        float fl = vUv.y * uK.x - uTime * uK.y;
        float a = texture2D(uNoise, vec2(vUv.x * 7.0, fl * 0.5)).r * 0.6 + texture2D(uNoise, vec2(vUv.x * 19.0 + 0.37, fl)).g * 0.5;   // long threads of water
        float k = smoothstep(0.32, 0.78, a);
        float alpha = mix(uK.z, uK.w, k * k) * smoothstep(0.0, 0.05, vUv.y);
        vec3 col = mix(vec3(0.55, 0.88, 0.94), vec3(1.0), k) * 1.35;
        gl_FragColor = vec4(col * alpha, alpha);
      }`,
  });
}

// ---------- the waterfall off the tall stack ----------
// Not one sheet: water comes over the lip whole and clear, then tears into ropes with rock showing between them,
// the ropes into threads, the threads into drops. Everything falls at the pace gravity gives it (the top is slow,
// the foot is fast), which is most of what makes it read as water and not as a moving picture.
function fallMaterial(sea, { seed = 0, thin = 0, rate, face, sunSide }) {
  return new THREE.ShaderMaterial({
    uniforms: { uNoise: sea.shared.uNoise, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uK: { value: new THREE.Vector4(seed, thin, rate, face) }, uSunSide: { value: sunSide } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    vertexShader: /* glsl */ `attribute float aDown; varying vec2 vUv; varying vec3 vW; varying float vDown;
      void main(){ vUv = uv; vDown = aDown; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; varying vec3 vW; varying float vDown; uniform sampler2D uNoise; uniform float uTime, uMirror, uSunSide; uniform vec4 uK;
      float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return texture2D(uNoise, (i + 0.5 + f) / 256.0).r; }
      float lN(vec2 p) { return texture2D(uNoise, p / 256.0).g; }
      // how much water hangs at this spot: ropes that stay where the lip puts them, surges coming down them, fine threads
      float field(float u, float fl, float down) {
        float ropes = sN(vec2(u * 7.0 + uK.x * 37.0, down * 1.6 + 3.0)) * 0.65 + sN(vec2(u * 17.0 + 9.0 + uK.x * 11.0, down * 3.0 + fl * 0.02)) * 0.35;
        float surge = sN(vec2(u * 3.0 + 11.0 + uK.x * 5.0, fl * 0.45));
        float threads = lN(vec2(u * 46.0, fl * 1.3)) * 0.6 + lN(vec2(u * 110.0 + 5.0, fl * 3.1)) * 0.4;
        return ropes * 0.60 + surge * 0.40 + (threads - 0.5) * 0.34 * mix(0.45, 1.0, down);
      }
      void main(){
        if (uMirror > 0.5 && vW.y < 0.03) discard;
        float u = vUv.x, down = clamp(vDown, 0.0, 1.0), fl = vUv.y - uTime * uK.z, e = 0.014;
        float h = field(u, fl, down), slope = field(u + e, fl, down) - field(u - e, fl, down);
        float thr = mix(0.32, 0.55, smoothstep(0.02, 0.9, down)) + uK.y;
        float body = smoothstep(thr - 0.09, thr + 0.09, h);
        float glass = (1.0 - smoothstep(0.0, 0.11, down)) * step(uK.y, 0.01);          // over the lip it is still one clear piece
        float ragged = sN(vec2(fl * 0.6, 5.0 + uK.x * 9.0));
        float edge = smoothstep(0.0, 0.05 + 0.24 * ragged * (1.0 - glass), u) * smoothstep(1.0, 0.95 - 0.24 * (1.0 - ragged) * (1.0 - glass), u);
        float alpha = mix(body * (0.70 + 0.30 * smoothstep(thr, thr + 0.25, h)), 0.50 + 0.40 * body, glass) * edge * smoothstep(0.0, 0.05, vUv.y);
        // lit like something round: the side of each rope toward the sun is white, the far side holds the sky's blue
        float light = clamp(0.50 + (u - 0.5) * 0.5 * uSunSide - slope * 3.5 * uSunSide + (h - thr) * 0.9, 0.0, 1.0);
        vec3 col = mix(vec3(0.27, 0.52, 0.77), vec3(1.0), light);
        col = mix(col, mix(vec3(0.14, 0.56, 0.60), vec3(0.96), body * 0.75), glass * 0.85) * uK.w * 1.12;
        gl_FragColor = vec4(col * alpha, alpha);
      }`,
  });
}

function makeFall(scene, sea) {
  const I = L.islets.find((q) => q.fall); if (!I) return { update() {} };
  const d = new THREE.Vector2(I.fall[0], I.fall[1]).normalize(), side = new THREE.Vector2(-d.y, d.x), H = I.H, R = I.R;
  const sun = sea.shared.uSunDir.value, sh = Math.hypot(sun.x, sun.z) || 1, sunSide = (sun.x * side.x + sun.z * side.y) / sh, face = 0.80 + 0.32 * Math.max(0, (sun.x * d.x + sun.z * d.y) / sh);
  const spine = [[0.38 * R, H + 0.36], [0.70 * R, H + 0.30], [0.98 * R, H + 0.16], [1.07 * R, H - 0.10]];      // [out from the middle, height]
  const N = 30, y0 = H - 0.10, THROW = 2.7, T = 2.5; for (let i = 1; i <= N; i++) { const k = i / N; spine.push([1.07 * R + 0.45 + THROW * k, y0 * (1 - k * k)]); }   // k is time: thrown out steadily, dropping as its square
  let runLip = 0, runEnd = 0;
  // one curtain of it: out = how far in front of the rock face it hangs, scale = how wide
  const curtain = (out, scale, W) => {
    const pos = [], uv = [], down = [], idx = []; let run = 0;
    spine.forEach(([o, y], i) => {
      if (i) run += Math.hypot(o - spine[i - 1][0], y - spine[i - 1][1]) / Math.max(1, Math.sqrt(Math.max(H - y, 0.6)) * 0.9); // v counts time, so everything stretches as it falls
      if (i === 3) runLip = run; runEnd = run;
      const wide = (1.5 + 0.75 * Math.min(1, i / 6) + 1.35 * (i / (spine.length - 1))) * scale, push = out * Math.min(1, Math.max(0, (i - 2) / 4));
      for (let j = 0; j < W; j++) { const u = j / (W - 1), q = (u - 0.5) * 2 * wide, bow = 0.34 * (1 - (2 * u - 1) ** 2);
        pos.push(I.x + d.x * (o + bow + push) + side.x * q, y, I.z + d.y * (o + bow + push) + side.y * q); uv.push(u, run); down.push(i < 4 ? 0 : 1 - y / y0); }
      if (i) for (let j = 0; j < W - 1; j++) { const a = (i - 1) * W + j, b = a + W; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aDown', new THREE.Float32BufferAttribute(down, 1)); g.setIndex(idx); return g;
  };
  const gBack = curtain(0, 1, 11), gVeil = curtain(0.55, 0.80, 9), rate = (runEnd - runLip) / T;
  const back = new THREE.Mesh(gBack, fallMaterial(sea, { rate, face, sunSide })); back.renderOrder = 6; back.frustumCulled = false; scene.add(back);
  const veil = new THREE.Mesh(gVeil, fallMaterial(sea, { seed: 0.43, thin: 0.10, rate: rate * 1.12, face, sunSide })); veil.renderOrder = 7; veil.frustumCulled = false; scene.add(veil);

  // the drops: each one leaves the lip, is thrown clear and falls on its own, drawn as a short streak along its path
  const DROPS = 1500, quad = new THREE.PlaneGeometry(1, 1), rnd = (() => { let h = 7; return () => ((h = (h * 16807) % 2147483647) - 1) / 2147483646; })();
  const inst = (n) => { const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    const sd = new Float32Array(n * 4); for (let i = 0; i < sd.length; i++) sd[i] = rnd(); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 4)); g.instanceCount = n; return g; };
  const lip = new THREE.Vector3(I.x + d.x * (1.07 * R + 0.45), y0, I.z + d.y * (1.07 * R + 0.45));
  const drops = new THREE.Mesh(inst(DROPS), new THREE.ShaderMaterial({
    uniforms: { uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uLip: { value: lip }, uDir: { value: d }, uP: { value: new THREE.Vector4(T, THROW / T, (2 * y0) / (T * T), face) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime; uniform vec3 uLip; uniform vec2 uDir; uniform vec4 uP; varying vec2 vQ; varying float vA;
      void main(){
        float T = uP.x * 1.12, tt = fract(aSeed.x + uTime / T) * T;
        float lat = (aSeed.y * 2.0 - 1.0); lat = sign(lat) * pow(abs(lat), 0.7);              // more of them toward the ragged edges
        vec2 sideV = vec2(-uDir.y, uDir.x);
        float vOut = uP.y * (0.55 + 1.1 * aSeed.z), vLat = lat * 0.62, vy0 = aSeed.w * 1.6;
        vec3 vel = vec3(uDir.x * vOut + sideV.x * vLat, -(vy0 + uP.z * tt), uDir.y * vOut + sideV.y * vLat);
        vec3 c = uLip + vec3(sideV.x * lat * 2.3, 0.0, sideV.y * lat * 2.3) + vec3(vel.x, 0.0, vel.z) * tt + vec3(0.0, -(vy0 * tt + 0.5 * uP.z * tt * tt), 0.0);
        float sp = length(vel), dist = length(cameraPosition - c);
        vec3 axis = vel / sp, right = normalize(cross(axis, cameraPosition - c));
        float len = 0.30 + sp * 0.050, wid = max(0.07 + 0.10 * aSeed.w, dist * 0.0011);
        vec3 w = c + axis * position.y * len + right * position.x * wid;
        vA = smoothstep(0.05, 0.35, tt) * step(0.0, c.y) * (0.40 + 0.5 * aSeed.z) * uP.w * min(1.0, (0.07 + 0.10 * aSeed.w) / wid * 1.6);
        vQ = position.xy * 2.0; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vQ; varying float vA;
      void main(){ float al = exp(-vQ.x * vQ.x * 3.0) * (1.0 - vQ.y * vQ.y) * vA; gl_FragColor = vec4(vec3(1.12) * al, al); }`,
  }));
  drops.renderOrder = 7; drops.frustumCulled = false; scene.add(drops);

  // the boil: white water spreading where the fall lands
  const FR = 8.5, foot = new THREE.Vector3(I.x + d.x * (1.07 * R + 0.45 + THROW), 0.05, I.z + d.y * (1.07 * R + 0.45 + THROW));
  const foam = new THREE.Mesh(new THREE.CircleGeometry(FR, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uNoise: sea.shared.uNoise, uTime: sea.shared.uTime }, transparent: true, depthWrite: false, premultipliedAlpha: true,
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vP; uniform sampler2D uNoise; uniform float uTime;
      void main(){ float r = length(vP) / ${FR.toFixed(1)}, a = atan(vP.y, vP.x) / 6.2832;
        float n = texture2D(uNoise, vec2(a * 4.0, r * 0.9 - uTime * 0.16)).r * 0.6 + texture2D(uNoise, vP * 0.09 + uTime * 0.02).g * 0.5;
        float al = smoothstep(0.30 + 0.55 * r, 0.62 + 0.45 * r, n + 0.80 * (1.0 - r) * (1.0 - r)) * (1.0 - smoothstep(0.72, 1.0, r));
        gl_FragColor = vec4(vec3(1.25) * al, al); }`,
  }));
  foam.position.copy(foot); foam.position.x -= d.x * 1.0; foam.position.z -= d.y * 1.0; foam.renderOrder = 6; foam.frustumCulled = false; scene.add(foam);

  // spray: short white bursts where the water lands, and a little mist climbing and drifting off the rock
  const mist = new THREE.Mesh(inst(90), new THREE.ShaderMaterial({
    uniforms: { uNoise: sea.shared.uNoise, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uFoot: { value: foot }, uDir: { value: d } }, transparent: true, depthWrite: false, premultipliedAlpha: true,
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime; uniform vec3 uFoot; uniform vec2 uDir; varying vec2 vQ; varying vec3 vK;
      void main(){
        float kind = step(0.62, aSeed.w);                                     // 0: a burst at the foot, 1: mist
        float life = fract(aSeed.x + uTime * mix(0.36, 0.10, kind) * (0.7 + 0.6 * aSeed.y));
        float ang = aSeed.z * 6.2832, rad = mix(0.4 + 2.8 * life, 0.8 + 3.2 * life, kind) * (0.5 + aSeed.y);
        vec3 c = uFoot + vec3(cos(ang) * rad, 0.0, sin(ang) * rad);
        c.y = mix(0.25 + 6.5 * life * (1.0 - life) * (0.4 + aSeed.y), 0.8 + life * (2.5 + 5.0 * aSeed.y), kind);
        c.xz += uDir * life * mix(0.6, 3.0, kind);
        float size = mix(1.2 + 2.2 * life, 2.2 + 4.0 * life, kind);
        vK = vec3(smoothstep(0.0, 0.12, life) * pow(1.0 - life, 1.4) * mix(0.50, 0.11, kind), c.y + position.y * size, aSeed.z * 7.0);
        vQ = position.xy * 2.0;
        vec4 mv = viewMatrix * vec4(c, 1.0); mv.xy += position.xy * size; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vQ; varying vec3 vK; uniform sampler2D uNoise; uniform float uMirror;
      void main(){ if (uMirror > 0.5 && vK.y < 0.03) discard;
        float al = exp(-dot(vQ, vQ) * 3.4) * vK.x * (0.55 + 0.9 * texture2D(uNoise, vQ * 0.11 + vK.z).r) * smoothstep(-0.3, 0.5, vK.y);
        gl_FragColor = vec4(vec3(1.10, 1.14, 1.18) * al, al); }`,
  }));
  mist.renderOrder = 8; mist.frustumCulled = false; scene.add(mist);

  // and rings running out from it across the lagoon
  let last = -10, slot = 0;
  return { foot, update(t) { if (Math.abs(t - last) > 1.25) { last = t; sea.shared.uRip.value[slot].set(foot.x + Math.sin(t * 3.1) * 1.6, foot.z + Math.cos(t * 2.3) * 1.6, t, 0.85); slot = (slot + 1) % 4; } } };
}

// ---------- the fountain: water sheeting off the bowl, and the jet above it ----------
function makeFountain(scene, sea) {
  const deck = L.main.deck;
  const sheet = (profile) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 56);
  // the jet: a thin plume up out of the spout that opens and falls back into the bowl
  const jet = []; for (let i = 0; i <= 16; i++) { const k = i / 16; jet.push([0.025 + 0.50 * k * k, deck + 1.98 + 1.9 * k - 2.35 * k * k]); }
  // the fall: over the bowl's lip, down into the pool
  const fall = []; for (let i = 0; i <= 12; i++) { const k = i / 12; fall.push([1.24 + 0.34 * k, deck + 1.52 - 1.20 * k * k]); }
  const mat = waterSheet(sea, { stretch: 0.30, speed: 0.5, lo: 0.05, hi: 0.62 });
  const g = new THREE.Group(); g.position.set(L.main.x, 0, L.main.z);
  for (const prof of [jet, fall]) { const m = new THREE.Mesh(sheet(prof), mat); m.renderOrder = 6; m.frustumCulled = false; g.add(m); }
  scene.add(g);
  return g;
}

// ---------- palms and scrub on the far sand bar ----------
function frond(len, width, droop, rnd) { // a blade with sawtooth edges, bending down along its length
  const n = 14, pos = [], idx = [], nor = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = len * t * (1 - 0.12 * droop * t), y = len * (0.30 * t - droop * 0.62 * t * t);
    const w = width * Math.sin(Math.PI * Math.pow(t, 0.75)) * (i % 2 ? 1 : 0.5) * (0.85 + 0.3 * rnd()), sag = 0.22 * w;
    pos.push(x, y, 0, x - (0.1 * len) / n, y - sag, w, x - (0.1 * len) / n, y - sag, -w); nor.push(0, 1, 0, 0, 0.9, 0.4, 0, 0.9, -0.4);
    if (i < n) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a, a + 2, a + 3, a + 2, a + 5, a + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g.toNonIndexed();
}
function trunk(pts, r0, r1) {
  const curve = new THREE.CatmullRomCurve3(pts).getSpacedPoints(12), pos = [], idx = [], n = 7;
  curve.forEach((p, i) => { const r = r0 + (r1 - r0) * (i / 12) + (i % 2 ? 0.012 : 0); for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2; pos.push(p.x + r * Math.cos(a), p.y, p.z + r * Math.sin(a)); } });
  for (let i = 0; i < 12; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
function cat(list) {
  const n = list.reduce((s, g) => s + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
  for (const g of list) { if (!g.attributes.normal) g.computeVertexNormals(); P.set(g.attributes.position.array, o); N.set(g.attributes.normal.array, o); o += g.attributes.position.count * 3; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return out;
}
function makeBar(scene) {
  const B = L.bar, rnd = rng(11), trunks = [], leaves = [], bushes = [], cs = Math.cos(B.turn), sn = Math.sin(B.turn);
  function palm(x, y, z, h, lean, k, turn = 0) {
    const lx = Math.cos(turn) * lean, lz = Math.sin(turn) * lean, top = V(lx * h * 0.35, h, lz * h * 0.35), fat = Math.min(1, h / 12);
    const tg = trunk([V(0, -0.6, 0), V(lx * h * 0.02, h * 0.3, lz * h * 0.02), V(lx * h * 0.14, h * 0.68, lz * h * 0.14), top], 0.36 * fat, 0.19 * fat); tg.translate(x, y, z); trunks.push(tg);
    const nut = new THREE.IcosahedronGeometry(0.5 * fat, 1); nut.deleteAttribute('uv'); nut.translate(x + top.x, y + top.y - 0.1, z + top.z); trunks.push(nut);
    for (let i = 0; i < 12; i++) {
      const g = frond((4.4 + 1.6 * rnd()) * (0.45 + 0.55 * fat), (0.8 + 0.25 * rnd()) * (0.5 + 0.5 * fat), 0.75 + 0.35 * (i % 3) + 0.3 * rnd(), rnd);
      g.applyMatrix4(new THREE.Matrix4().makeRotationY((i / 12) * Math.PI * 2 + rnd() * 0.5 + k).multiply(new THREE.Matrix4().makeRotationZ(0.55 - 0.25 * (i % 3) + 0.2 * rnd())));
      // how far each point of the frond swings: nothing at the crown, most at the tip
      const P = g.attributes.position, sw = new Float32Array(P.count); for (let q = 0; q < P.count; q++) sw[q] = Math.min(1.2, Math.hypot(P.getX(q), P.getZ(q)) / 4.5);
      g.setAttribute('sway', new THREE.BufferAttribute(sw, 1));
      g.translate(x + top.x, y + top.y, z + top.z); leaves.push(g);
    }
  }
  const spots = [[-17, 1.5, 12.5, -0.5], [-10, -0.5, 15, 0.25], [-3, 1, 11.5, -0.25], [5, -0.5, 14, 0.4], [11, 1.2, 12, 0.7], [18, 0, 10, 0.2], [-24, 0.5, 9, -0.8]];
  spots.forEach(([lx, lz, h, lean], k) => {
    const bz = lz + 0.0045 * lx * lx - 6, x = B.x + lx * cs - bz * sn, z = B.z + lx * sn + bz * cs; // (the bar is a crescent: see world.js)
    palm(x, Math.max(-seaDepth(x, z), 0.2) - 0.3, z, h, lean, k);
  });
  // palms on the rocks, leaning out over the edge
  for (const I of L.islets) {
    const n = I.palms || 0, r2 = rng(I.seed * 7 + 1);
    for (let k = 0; k < n; k++) {
      const a = r2() * 6.283 + k * 2.4, h = 5.2 + I.R * 0.28 + 2.2 * r2();
      if (I.kind === 'arch') { const sx = (k % 2 ? 1 : -1) * I.span * (0.42 + 0.2 * r2()); palm(I.x + sx, I.H - 3.1 - 2.6 * Math.abs(sx / I.span) ** 2, I.z + (r2() - 0.5) * 2, h * 0.9, 0.22 + 0.2 * r2(), k + I.seed, sx > 0 ? 0 : Math.PI); }
      else if (!(I.fall && Math.cos(a) * I.fall[0] + Math.sin(a) * I.fall[1] > 0.6)) palm(I.x + Math.cos(a) * I.R * 0.55, I.H - 0.2, I.z + Math.sin(a) * I.R * 0.55, h, 0.25 + 0.3 * r2(), k + I.seed, a);
    }
  }
  for (let i = 0; i < 22; i++) {
    const lx = (rnd() - 0.5) * 52, lz = (rnd() - 0.5) * 5, bz = lz + 0.0045 * lx * lx - 6, x = B.x + lx * cs - bz * sn, z = B.z + lx * sn + bz * cs, y = -seaDepth(x, z);
    if (y < 0.35) continue;
    const s = new THREE.IcosahedronGeometry(1.3 + rnd() * 1.6, 1); s.deleteAttribute('uv'); s.scale(1.4, 0.6 + 0.25 * rnd(), 1.2); s.translate(x, y + 0.5, z); bushes.push(s);
  }
  const sway = { value: 0 };
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2b9a35, roughness: 0.7, side: THREE.DoubleSide });
  leafMat.onBeforeCompile = (sh) => { sh.uniforms.uSway = sway;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSway; attribute float sway;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float w = sin(uSway + transformed.x * 0.35) + 0.4 * sin(uSway * 2.3 + transformed.z * 0.6); transformed.x += w * sway * 0.3; transformed.y += 0.1 * w * sway * sin(transformed.x * 0.9); }'); };
  const g = new THREE.Group(), leafGeo = cat(leaves);
  { const n = leafGeo.attributes.position.count, S = new Float32Array(n); let o = 0; for (const q of leaves) { S.set(q.attributes.sway.array, o); o += q.attributes.sway.count; } leafGeo.setAttribute('sway', new THREE.BufferAttribute(S, 1)); }
  g.add(new THREE.Mesh(cat(trunks), new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.95 })), new THREE.Mesh(leafGeo, leafMat));
  if (bushes.length) g.add(new THREE.Mesh(cat(bushes), new THREE.MeshStandardMaterial({ color: 0x1f7a2c, roughness: 0.9 })));
  g.traverse((o) => { o.frustumCulled = false; });
  scene.add(g);
  return { group: g, sway };
}

// ---------- gulls: a few white birds wheeling over the tower ----------
function makeGulls(scene) {
  const N = 11, rnd = rng(3), birds = [];
  const pos = new Float32Array(N * 18 * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.15, 1.12), side: THREE.DoubleSide })); mesh.frustumCulled = false; scene.add(mesh);
  for (let i = 0; i < N; i++) birds.push({ cx: i < 6 ? 30 + rnd() * 50 : 20 + rnd() * 60, cz: i < 6 ? -30 + rnd() * 28 : -95 + rnd() * 30, r: 10 + rnd() * 22, y: (i < 6 ? 16 : 24) + rnd() * 13, w: (0.10 + rnd() * 0.07) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * 6.28, flap: 3.2 + rnd() * 1.2 });
  const tri = (o, a, b, c) => { pos.set([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], o); };
  const P = V(0, 0, 0), F = V(0, 0, 0), R = V(0, 0, 0), U = V(0, 1, 0), pt = (f, r, u) => P.clone().addScaledVector(F, f).addScaledVector(R, r).addScaledVector(U, u);
  function update(t) {
    birds.forEach((b, i) => {
      const a = b.ph + t * b.w, dir = Math.sign(b.w);
      P.set(b.cx + b.r * Math.cos(a), b.y + 1.5 * Math.sin(t * 0.21 + b.ph), b.cz + b.r * Math.sin(a));
      F.set(-Math.sin(a) * dir, 0, Math.cos(a) * dir); R.set(F.z, 0, -F.x);
      const glide = Math.sin(t * 0.35 + b.ph * 3) > 0.25, beat = glide ? 0.12 : Math.sin(t * b.flap * 2 + b.ph), up = 0.55 * beat, o = i * 54;
      const body0 = pt(0.42, 0, 0), body1 = pt(-0.48, 0, 0.02);
      for (const sd of [-1, 1]) {
        const elbow = pt(0.10, sd * 0.62, 0.10 + up * 0.45), tip = pt(-0.16, sd * 1.35, 0.02 + up), oo = o + (sd < 0 ? 0 : 18);
        tri(oo, body0, elbow, pt(-0.20, 0, 0)); tri(oo + 9, elbow, tip, pt(-0.20, sd * 0.30, 0.04 + up * 0.2));
      }
      tri(o + 36, body0, pt(-0.12, 0.10, -0.02), body1); tri(o + 45, body0, body1, pt(-0.12, -0.10, -0.02));
    });
    g.attributes.position.needsUpdate = true;
  }
  return { mesh, update };
}

export function makeLife({ scene, sea, waves, world }) {
  const boats = world.boats.length ? makeBoats(scene, world, waves) : { boats: [], update() {} };
  const fountain = world.boats.length ? makeFountain(scene, sea) : null;
  const bar = makeBar(scene), gulls = makeGulls(scene), fall = world.boats.length ? makeFall(scene, sea) : { update() {} };
  let first = true;
  return {
    boats, fountain, bar, gulls, fall,
    update(t, dt) { boats.update(t, first ? 0 : dt, first); first = false; bar.sway.value = t * 0.9; gulls.update(t); fall.update(t); },
  };
}
