import * as THREE from 'three';
import { loader } from './ta-loader.js';
import { makeSound } from './sound.js';
import { makeWaves } from './waves.js';
import { makeSky, makeClouds, makeEnvironment } from './sky.js';
import { makeSea } from './sea.js';
import { LAYOUT, FEET, makeDepthMap, makeBarGeometry, seaDepth } from './world.js';
import { loadWorld } from './stone.js';
import { makeLife } from './life.js';
import { makePost } from './post.js';

const Q = new URLSearchParams(location.search);
const num = (k, d) => (Q.has(k) && Q.get(k) !== '' && !Number.isNaN(Number(Q.get(k))) ? Number(Q.get(k)) : d);
const DEG = Math.PI / 180;

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x0a3fb0, 1);

const sunDir = new THREE.Vector3(...LAYOUT.sun).normalize();
const sunColor = new THREE.Color(1.0, 0.965, 0.9);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 30000);

async function start() {
  loader.progress(0.06);
  const waves = makeWaves(renderer, sunDir);
  const sky = makeSky(sunDir); sky.dome.scale.setScalar(9000); scene.add(sky.dome);
  const cloudRing = await makeClouds(renderer, sunDir, (f) => loader.progress(0.08 + 0.42 * f)), clouds = cloudRing.group; scene.add(clouds);
  scene.environment = makeEnvironment(renderer, sunDir, clouds); scene.environmentIntensity = num('env', 0.6);
  const sun = new THREE.DirectionalLight(sunColor, num('sun', 5.6)); sun.position.copy(sunDir).multiplyScalar(40); scene.add(sun, sun.target); // for what moves (boats, palms); the stone carries baked light

  const depthMap = makeDepthMap();
  const sea = makeSea(renderer, { sunDir, sunColor, waves, depthMap });
  sea.shared.uPano.value = cloudRing.state.pano; sea.shared.uDebug.value = num('debug', 0); if (Q.has('nosurf')) sea.surface.visible = false;
  scene.add(sea.floor, sea.surface);
  const barSand = new THREE.Mesh(makeBarGeometry(), sea.sandMat); barSand.frustumCulled = false; barSand.renderOrder = -1; scene.add(barSand);
  loader.progress(0.55);

  const world = await loadWorld({ scene, sea, renderer, sunDir, sunColor, onProgress: (f) => loader.progress(0.55 + 0.35 * f), skip: Q.has('nomodels') });
  const life = makeLife({ scene, sea, waves, world, sunDir });
  loader.progress(0.92);
  const sound = makeSound({ camera, layout: LAYOUT, fallFoot: life.fall.foot || null, fallHeight: ((LAYOUT.islets || []).find((q) => q.fall) || {}).H || 0 });
  await new Promise((r) => setTimeout(r, 30)); sound.prepare();        // (the pause lets the bar paint first)
  const snd = document.getElementById('snd');
  const showSound = () => { snd.setAttribute('aria-pressed', String(!sound.muted)); snd.title = sound.muted ? 'Sound is off' : 'Sound is on'; };
  snd.addEventListener('click', () => { sound.setMuted(!sound.muted); showSound(); });
  loader.progress(0.97);

  const post = makePost(renderer), grade = post.grade;
  grade.uniforms.uExposure.value = num('exp', 1.0); grade.uniforms.uSat.value = num('sat', 1.08); grade.uniforms.uBloom.value = num('bloom', 0.42);
  if (Q.has('nobloom')) post.bloom = false; if (Q.has('noaa')) grade.uniforms.uAA.value = 0; if (Q.has('nofloor')) sea.floor.visible = false;

  // ---- view: a held arc in front of the pavilions; the point looked at slides with the distance ----
  const HOME = { az: -18, el: 8.5, dist: 74 };
  const view = { az: num('az', HOME.az) * DEG, el: num('el', HOME.el) * DEG, dist: num('dist', HOME.dist), vaz: 0, vel: 0, target: new THREE.Vector3(), fit: 1, tall: 0, pivot: null };
  const LIM = { az: [-78 * DEG, 96 * DEG], el: [1.2 * DEG, 52 * DEG], dist: [24, 150] };
  const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
  let pr = 1; const quality = { cap: num('cap', 3.0e6), slow: 0, n: 0, last: 0 };
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    pr = num('px', Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(quality.cap / (w * h))));
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    const dw = renderer.domElement.width, dh = renderer.domElement.height;
    post.setSize(dw, dh); sea.setSize(dw * 0.8, dh * 0.8);
    const aspect = w / h; camera.aspect = aspect;
    // a wide window sees the whole chain of pavilions; a narrow one widens the lens and steps back a little
    const hfov = 64 * DEG, v = Math.min(62, Math.max(30, (2 * Math.atan(Math.tan(hfov / 2) / aspect)) / DEG));
    view.tall = Math.min(1, Math.max(0, (1.25 - aspect) / 0.65));   // an upright phone cannot hold the whole chain: it opens closer, on the main pavilion
    view.fit = Math.min(1.3, Math.max(1, Math.tan(hfov / 2) / (aspect * Math.tan((v * DEG) / 2)))) * (1 - 0.42 * view.tall);
    camera.fov = num('fov', v); camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas); resize();

  const sway = { on: !Q.has('still') };
  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), eyeT = new THREE.Vector3(), aimT = new THREE.Vector3();
  // looking around: an arc about a point. At first the point slides with the distance (close in: the main pavilion;
  // further out: the whole chain); after the tour is stopped it is whatever the camera was looking at
  function orbitPose(t, pos, look) {
    const az = view.az + (sway.on ? 1.1 * DEG * Math.sin(t * 0.11) : 0), el = view.el + (sway.on ? 0.25 * DEG * Math.sin(t * 0.083 + 1) : 0);
    let d = view.dist;
    if (view.pivot) look.copy(view.pivot);
    else { d *= view.fit; const k = Math.min(1, Math.max(0, (view.dist - LIM.dist[0]) / (HOME.dist - LIM.dist[0]))) * (1 - 0.9 * view.tall);
      look.set(num('tx', 4 + 18 * k - 4.5 * view.tall), num('ty', 4.2 - 1.2 * k), num('tz', -1 - 6 * k)); }
    pos.set(look.x + d * Math.sin(az) * Math.cos(el), Math.max(0.6, look.y + d * Math.sin(el)), look.z + d * Math.cos(az) * Math.cos(el));
    for (const f of FEET) { const dx = pos.x - f.x, dz = pos.z - f.z, q = Math.hypot(dx, dz), keep = f.R * 1.35 + 2.5; // never inside a rock
      if (q < keep && pos.y < f.H + 6 && !f.air) { pos.x = f.x + (dx / (q || 1)) * keep; pos.z = f.z + (dz / (q || 1)) * keep; } }
  }

  // ---- the tour: one slow loop through the lagoon. [where the camera is], [what it looks at] ----
  const HP = new THREE.Vector3(), HL = new THREE.Vector3(); { const sw = sway.on; sway.on = false; orbitPose(0, HP, HL); sway.on = sw; }
  const STOPS = [
    [[HP.x, HP.y, HP.z], [HL.x, HL.y, HL.z]],            // the opening view
    [[7, 6.5, 44], [6, 4, 0]],                           // down toward the steps
    [[20, 3.4, 27], [2, 5, -2]],                         // low past the mosaic
    [[30, 4.2, 8], [38, 4, -18]],                        // along the first bridge
    [[27, 7.5, -30], [30, 13, -85]],                     // over it, the tall rock ahead
    [[2, 9, -52], [30, 14, -85]],                        // the waterfall
    [[-8, 13, -92], [32, 12, -86]],                      // round behind the rock
    [[30, 12, -122], [70, 7, -82]],
    [[68, 6.5, -100], [74, 5, -60]],                     // lining up on the arch
    [[75.5, 5, -76], [70, 7, -30]],                      // through it: the tower framed in rock
    [[76, 6.5, -52], [62, 9, -24]],
    [[73, 9.5, -19], [30, 3, 5]],                        // over the far bridge, back into the lagoon
    [[68, 9, 2], [20, 4, 4]],
    [[56, 4.5, 20], [10, 5, 8]],                         // low along the sand spit
    [[38, 3.0, 34], [4, 5, 4]],
    [[29, 3.0, 54], [5, 3.5, 4]],                        // the boulders and the coral
    [[6, 8, 60], [16, 4, -4]],
  ];
  const tourPos = new THREE.CatmullRomCurve3(STOPS.map((q) => new THREE.Vector3(...q[0])), true, 'centripetal');
  const tourAim = new THREE.CatmullRomCurve3(STOPS.map((q) => new THREE.Vector3(...q[1])), true, 'centripetal');
  const NT = 900, tourLen = new Float32Array(NT + 1); { const a = new THREE.Vector3(), b = new THREE.Vector3(); tourPos.getPoint(0, a); for (let i = 1; i <= NT; i++) { tourPos.getPoint(i / NT, b); tourLen[i] = tourLen[i - 1] + a.distanceTo(b); a.copy(b); } }
  const tour = { on: !Q.has('still') && !Q.has('notour') || Q.has('tour'), s: num('tour', 0) * tourLen[NT], v: 0, speed: num('speed', 5.0), length: tourLen[NT] };
  function tourPose(s, pos, look) {
    s = ((s % tour.length) + tour.length) % tour.length;
    let lo = 0, hi = NT; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tourLen[m] > s) hi = m; else lo = m; }
    const u = (lo + (s - tourLen[lo]) / Math.max(tourLen[hi] - tourLen[lo], 1e-6)) / NT;
    tourPos.getPoint(u, pos); tourAim.getPoint(u, look); pos.y = Math.max(pos.y, 1.6);
  }
  // any change of mode is eased: from wherever the camera is to wherever it should now be
  const ease = { k: 0, dur: 1, pos: new THREE.Vector3(), look: new THREE.Vector3() };
  function easeFrom(dur) { ease.pos.copy(eye); ease.look.copy(aim); ease.k = 1; ease.dur = dur; }
  function setTour(on, quiet) {
    if (on === tour.on) return;
    tour.on = on; easeFrom(on ? 2.6 : 0.5);
    if (on) { // join the loop at its nearest point ahead
      let best = 0, bd = Infinity; for (let i = 0; i < NT; i += 6) { tourPos.getPoint(i / NT, eyeT); const d = eyeT.distanceTo(eye); if (d < bd) { bd = d; best = i; } }
      tour.s = tourLen[best]; tour.v = 0;
    } else { // keep looking at what the tour was looking at
      const dx = eye.x - aim.x, dy = eye.y - aim.y, dz = eye.z - aim.z, d = Math.hypot(dx, dy, dz);
      view.pivot = aim.clone(); view.pivot.y = Math.max(view.pivot.y, 1.5);
      view.dist = clamp(d, FREE.dist); view.az = Math.atan2(dx, dz); view.el = clamp(Math.asin(Math.max(-1, Math.min(1, dy / d))), FREE.el); view.vaz = view.vel = 0;
    }
    if (!quiet) syncUI();
  }
  function placeCamera(t, dt) {
    orbitPose(t, eye, aim);
    if (tour.on) { tour.v += (tour.speed - tour.v) * Math.min(1, dt * 0.6); tour.s += tour.v * dt; tourPose(tour.s, eye, aim); }
    if (ease.k > 0) { ease.k = Math.max(0, ease.k - dt / ease.dur); const m = ease.k * ease.k * (3 - 2 * ease.k); eye.lerp(ease.pos, m); aim.lerp(ease.look, m); }
    camera.position.copy(eye); camera.lookAt(aim); camera.updateMatrixWorld();
  }
  const FREE = { dist: [9, 170], el: [-4 * DEG, 62 * DEG] };
  const lim = () => (view.pivot ? { az: [-1e9, 1e9], el: FREE.el, dist: FREE.dist } : LIM);
  const tourBtn = document.getElementById('tour');
  function syncUI() {
    tourBtn.setAttribute('aria-pressed', String(tour.on)); tourBtn.lastElementChild.textContent = tour.on ? 'Stop tour' : 'Tour';
    const coarse = matchMedia('(pointer: coarse)').matches;
    hint.textContent = tour.on ? 'Drag to stop and look around' : `Drag to look around · ${coarse ? 'pinch' : 'scroll'} to move in`;
  }
  tourBtn.addEventListener('click', () => { setTour(!tour.on); hintOff(); });

  // drag / pinch / wheel
  const ptrs = new Map(); let pinch = 0;
  const hint = document.getElementById('hint'); let hintTimer = 0;
  function hintOff() { hint.classList.remove('on'); clearTimeout(hintTimer); }
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY, 0]); canvas.classList.add('drag'); hintOff(); });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; p[2] += Math.abs(dx) + Math.abs(dy);
    if (tour.on) { if (p[2] < 6 && ptrs.size === 1) return; setTour(false); }   // a real drag (not a tap) takes the camera over
    if (ptrs.size === 1) { const k = 0.2 * DEG * (900 / Math.max(500, canvas.clientHeight)); view.vaz = -dx * k; view.vel = dy * k * 0.7; view.az = clamp(view.az + view.vaz, lim().az); view.el = clamp(view.el + view.vel, lim().el); }
    else if (ptrs.size === 2) { const [p1, p2] = [...ptrs.values()], d = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]); if (pinch) view.dist = clamp(view.dist * (pinch / d), lim().dist); pinch = d; }
  });
  const up = (e) => { if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId); pinch = 0; if (!ptrs.size) canvas.classList.remove('drag'); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (tour.on) setTour(false); view.dist = clamp(view.dist * Math.exp(e.deltaY * 0.0012), lim().dist); hintOff(); }, { passive: false });
  addEventListener('blur', () => { ptrs.clear(); pinch = 0; canvas.classList.remove('drag'); });
  addEventListener('keydown', (e) => { const s = e.shiftKey ? 3 : 1, LIM = lim();
    if (e.key === 't' || e.key === 'T') { setTour(!tour.on); hintOff(); return; }
    if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey) { sound.setMuted(!sound.muted); showSound(); return; }
    if (/^Arrow|^[-+=]$/.test(e.key) && tour.on) setTour(false);
    if (e.key === 'ArrowLeft') view.az = clamp(view.az - 3 * DEG * s, LIM.az); else if (e.key === 'ArrowRight') view.az = clamp(view.az + 3 * DEG * s, LIM.az);
    else if (e.key === 'ArrowUp') view.el = clamp(view.el + 2 * DEG * s, LIM.el); else if (e.key === 'ArrowDown') view.el = clamp(view.el - 2 * DEG * s, LIM.el);
    else if (e.key === '+' || e.key === '=') view.dist = clamp(view.dist * 0.92, LIM.dist); else if (e.key === '-') view.dist = clamp(view.dist / 0.92, LIM.dist); else return; hintOff(); });

  // ---- loop ----
  const timer = new THREE.Timer(); timer.connect(document);
  const fixedT = Q.has('t') ? num('t', 0) : null;
  const hide = [sea.floor, sea.surface, sky.dome, clouds, barSand, ...world.hideInMirror];
  let frames = 0, tPrev = 0, entered = false, waitN = 0;
  const api = { view, sea, waves, world, life, grade, post, quality, renderer, scene, camera, time: 0, frames: 0, stepTo: null, seaDepth, LIM, tour, setTour, sound };
  window.__world = api;

  function frame(ts) {
    if (ts - quality.last < 13.5 && fixedT == null && api.stepTo == null) return; // a 120 Hz screen still gets 60 pictures a second
    const gap = ts - quality.last; quality.last = ts;
    if (gap < 200 && frames > 60 && !Q.has('px')) { // slow machine: after 1.5 s of frames under about 45 a second, draw fewer pixels (never fewer than 1.1 M)
      quality.n++; if (gap > 22) quality.slow++;
      if (quality.n >= 90) { if (quality.slow > 60 && quality.cap > 1.1e6) { quality.cap = Math.max(1.1e6, quality.cap * 0.72); resize(); } quality.n = quality.slow = 0; }
    }
    timer.update(ts);
    let t = fixedT ?? timer.getElapsed(); if (api.stepTo != null) t = api.stepTo;
    const dt = Math.min(Math.max(t - tPrev, 0), 0.05); tPrev = t; api.time = t;
    if (!canvas.clientWidth || document.hidden) return;
    if (!entered && frames > 4 && (waitN++ % 15)) return; // behind the loader the scene only ticks over

    if (!ptrs.size) { view.az = clamp(view.az + view.vaz, lim().az); view.el = clamp(view.el + view.vel, lim().el); view.vaz *= 0.9; view.vel *= 0.9; }
    placeCamera(t, entered ? dt : 0);
    if (entered) sound.update(t);
    waves.update(t);
    life.update(t, dt, camera);
    world.update(t, camera);
    clouds.userData.update(t); sea.shared.uPanoRot.value = cloudRing.state.drift;
    { let on = 0; for (const q of sea.shared.uRip.value) if (q.w > 0 && t - q.z < 6.5 && t >= q.z) on = 1; sea.shared.uRipOn.value = on; }
    sea.update(scene, camera, t, hide);
    post.render(scene, camera);
    frames++; api.frames = frames;
    if (frames === 3) loader.ready((withSound) => { sound.setMuted(!withSound); showSound(); entered = true; syncUI(); tourBtn.classList.add('ready'); snd.classList.add('on'); hintTimer = setTimeout(() => hint.classList.add('on'), 1600); setTimeout(hintOff, 9000); });
  }
  renderer.setAnimationLoop(frame);

  if (Q.has('nomirror')) sea.update.skip = true;
  api.bench = (n = 120) => {
    const gl = renderer.getContext(), px = new Uint8Array(4);
    const run = () => { for (let i = 0; i < n; i++) { const t = 100 + i / 60; placeCamera(t, 0); waves.update(t); life.update(t, 1 / 60, camera); world.update(t, camera); sea.update(scene, camera, t, hide); post.render(scene, camera); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    run(); const t0 = performance.now(); run(); const ms = (performance.now() - t0) / n;
    return { ms: +ms.toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, px: [renderer.domElement.width, renderer.domElement.height] };
  };
}

start().catch((e) => { console.error(e); loader.message('This page could not start on this browser.'); });
