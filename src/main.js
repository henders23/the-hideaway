import * as THREE from 'three';
import { loader } from './loader.js';
import { makeCueIndex, pickGuideCue, mountIslandGuide } from './context-guide.js';
import './context-guide.css';
import { makeSound } from './sound.js';
import { makeWaves } from './waves.js';
import { makeSky, makeClouds, makeEnvironment } from './sky.js';
import { makeSea } from './sea.js';
import { LAYOUT as L, makeDepthMap, makeBarGeometry } from './world.js';
import { loadWorld } from './stone.js';
import { makeLife } from './life.js';
import { makePost } from './post.js';
import { makeWalk } from './island.js';
import { makeExhibits } from './exhibits.js';
import { ITEMS } from './items.js';
import { AREAS, ORDER, POSTS } from './guides.js';

const Q = new URLSearchParams(location.search);
const num = (k, d) => (Q.has(k) && Q.get(k) !== '' && !Number.isNaN(Number(Q.get(k))) ? Number(Q.get(k)) : d);
const $ = (s) => document.querySelector(s);
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EYE = 1.62;

const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0x0a3fb0, 1);
const sunDir = new THREE.Vector3(...L.sun).normalize(), sunColor = new THREE.Color(1.0, 0.965, 0.9);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.12, 30000); camera.rotation.order = 'YXZ';

// ---- what has been found (kept in this browser only) ----
const KEY = 'hideaway.v1';
const state = (() => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return { found: new Set(s.found || []), seen: new Set(s.seen || []), revealed: !!s.revealed }; } catch { return { found: new Set(), seen: new Set(), revealed: false }; } })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ found: [...state.found], seen: [...state.seen], revealed: state.revealed })); } catch { /* storage may be off */ } };

async function start() {
  loader.progress(0.06);
  const waves = makeWaves(renderer, sunDir);
  const sky = makeSky(sunDir); sky.dome.scale.setScalar(9000); scene.add(sky.dome);
  const cloudRing = await makeClouds(renderer, sunDir, (f) => loader.progress(0.08 + 0.4 * f)), clouds = cloudRing.group; scene.add(clouds);
  scene.environment = makeEnvironment(renderer, sunDir, clouds); scene.environmentIntensity = 0.6;
  const sun = new THREE.DirectionalLight(sunColor, 5.0); sun.position.copy(sunDir).multiplyScalar(40); scene.add(sun, sun.target);
  const depthMap = makeDepthMap();
  const sea = makeSea(renderer, { sunDir, sunColor, waves, depthMap });
  sea.shared.uPano.value = cloudRing.state.pano; scene.add(sea.floor, sea.surface);
  const barSand = new THREE.Mesh(makeBarGeometry(), sea.sandMat); barSand.frustumCulled = false; barSand.renderOrder = -1; scene.add(barSand);
  loader.progress(0.52); loader.message('Setting the stone…');
  const world = await loadWorld({ scene, sea, renderer, sunDir, sunColor, onProgress: (f) => loader.progress(0.52 + 0.32 * f) });
  const life = makeLife({ scene, sea, waves, world, sunDir });
  loader.message('Hanging the pictures…');
  await document.fonts.load('40px Marcellus').catch(() => {}); await document.fonts.load('700 20px Manrope').catch(() => {});
  const ex = makeExhibits({ scene, L, ITEMS, AREAS, POSTS, waves });
  const walk = makeWalk(L);
  loader.progress(0.92);
  const sound = makeSound({ camera, layout: L, fallFoot: life.fall.foot || null, fallHeight: ((L.islets || []).find((q) => q.fall) || {}).H || 0 });
  await new Promise((r) => setTimeout(r, 30)); sound.prepare();
  const snd = $('#snd'), showSound = () => { snd.setAttribute('aria-pressed', String(!sound.muted)); snd.textContent = sound.muted ? 'Sound off' : 'Sound on'; };
  const soundKey = 'hideaway.sound';
  let soundOn = true;
  try { soundOn = localStorage.getItem(soundKey) !== 'off'; } catch { /* storage is optional */ }
  snd.addEventListener('click', () => {
    soundOn = !soundOn;
    try { localStorage.setItem(soundKey, soundOn ? 'on' : 'off'); } catch { /* storage is optional */ }
    sound.setMuted(!soundOn); showSound();
  });
  // Background music: "Discovery in the Deep", quiet, looping, remembered on/off.
  const music = new Audio('music/discovery-in-the-deep.mp3'); music.loop = true; music.preload = 'none'; music.volume = 0;
  const MUSIC_VOL = 0.22; let musicOn = true, fadeT = 0;
  try { musicOn = localStorage.getItem('hideaway.music') !== 'off'; } catch (e) {}
  const mus = $('#mus'), showMusic = () => { mus.setAttribute('aria-pressed', String(musicOn)); mus.textContent = musicOn ? 'Music on' : 'Music off'; };
  const fadeMusic = (to) => { clearInterval(fadeT); fadeT = setInterval(() => { const v = music.volume + Math.sign(to - music.volume) * 0.01; if (Math.abs(to - music.volume) <= 0.011) { music.volume = to; clearInterval(fadeT); if (!to) music.pause(); } else music.volume = Math.max(0, Math.min(1, v)); }, 60); };
  const playMusic = () => { if (!musicOn) return; music.play().then(() => { if (musicOn) fadeMusic(MUSIC_VOL); else music.pause(); }).catch(() => {}); };
  // If a long scene load outlasted the browser's entry gesture, retry from the
  // first real movement interaction without overriding either saved mute choice.
  function unlockEntryAudio(event) {
    if (!event.isTrusted || !entered || event.target?.closest?.('button, a, input, select, textarea')) return;
    window.removeEventListener('pointerdown', unlockEntryAudio, true);
    window.removeEventListener('keydown', unlockEntryAudio, true);
    if (soundOn) { sound.setMuted(false); showSound(); }
    if (musicOn && music.paused) playMusic();
  }
  mus.addEventListener('click', () => { musicOn = !musicOn; try { localStorage.setItem('hideaway.music', musicOn ? 'on' : 'off'); } catch (e) {} showMusic(); if (musicOn) playMusic(); else fadeMusic(0); });
  showMusic();
  const post = makePost(renderer), grade = post.grade; grade.uniforms.uSat.value = 1.08; grade.uniforms.uBloom.value = 0.36;
  loader.progress(0.97);

  // ---- quality: no reflections and a pixel budget to start with; up if the machine is quick, down if it struggles ----
  const quality = { cap: num('cap', 2.2e6), mirror: Q.has('mirror'), bloom: !Q.has('nobloom'), gaps: [], tuned: Q.has('cap') || Q.has('mirror') };
  sea.update.noMirror = !quality.mirror; sea.update.sheetEvery = 24; post.bloom = quality.bloom;
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), pr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(quality.cap / (w * h)));
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    const dw = renderer.domElement.width, dh = renderer.domElement.height; post.setSize(dw, dh); sea.setSize(dw * 0.8, dh * 0.8);
    camera.aspect = w / h; camera.fov = w / h < 1 ? 72 : 62; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas); resize();
  function tune(gap) {
    if (quality.tuned) return; quality.gaps.push(gap); if (quality.gaps.length < 150) return;
    const g = quality.gaps.sort((a, b) => a - b)[Math.floor(quality.gaps.length / 2)]; quality.gaps = [];
    if (g > 24 && quality.cap > 0.9e6) { quality.cap = Math.max(0.9e6, quality.cap * 0.75); resize(); if (quality.cap <= 1.2e6 && quality.bloom) { quality.bloom = false; post.bloom = false; } }
    else if (g < 11 && !quality.mirror) { quality.mirror = true; sea.update.noMirror = false; quality.tuned = true; }
    else if (g <= 24) quality.tuned = true;
  }

  // ---- the walker ----
  const P = { x: L.start.x, z: L.start.z, y: walk.heightAt(L.start.x, L.start.z), yaw: L.start.yaw, pitch: -0.04, mode: 'walk', route: null, fly: null, tower: 0 };
  const keys = new Set();
  function step(dx, dz) {
    const ok = (x, z) => walk.ok(x, z) && Math.abs(walk.heightAt(x, z) - P.y) < 0.75;
    if (ok(P.x + dx, P.z + dz)) { P.x += dx; P.z += dz; return true; }
    let m = false; if (ok(P.x + dx, P.z)) { P.x += dx; m = true; } if (ok(P.x, P.z + dz)) { P.z += dz; m = true; } return m;
  }
  const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  function flyTo(x, z, yaw, then) {
    if (!walk.ok(x, z)) { let bd = Infinity, bn = null; for (const n of walk.nodes) { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; bn = n; } } if (bn) { x = bn.x; z = bn.z; } }
    const y = walk.heightAt(x, z);
    if (RM) { Object.assign(P, { x, z, y, yaw, pitch: -0.04, route: null }); then && then(); return; }
    P.fly = { sx: P.x, sz: P.z, sy: P.y, syaw: P.yaw, spitch: P.pitch, x, z, y, yaw: P.yaw + angTo(P.yaw, yaw), t: 0, dur: Math.min(2.4, 0.9 + Math.hypot(x - P.x, z - P.z) / 60), then };
    P.route = null; marker.visible = false;
  }
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 28), new THREE.MeshBasicMaterial({ color: '#ffe39c', toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2; marker.visible = false; scene.add(marker);

  // ---- the lighthouse ----
  const T = L.tower, topY = T.deck + 11.0, ringR = 2.08, climbRange = 4.4;
  const climbUp = $('#climbUp'), climbBack = $('#climbDown');
  const approaches = [[T.x - 2.2, T.z + .6], [T.x + 2, T.z + 1.03]];
  const onTowerDeck = () => Math.hypot(P.x - T.x, P.z - T.z) <= climbRange &&
    Math.abs(P.y - T.deck) <= .45 && walk.ok(P.x, P.z);
  let towerFoot = approaches[0];
  function updateTowerControls() {
    climbUp.hidden = !entered || !!overlay || !!P.fly || P.mode !== 'walk' || !onTowerDeck();
    climbBack.hidden = !entered || !!overlay || !!P.fly || P.mode !== 'top';
  }
  function climb() {
    if (!entered || overlay || P.fly || P.mode !== 'walk' || !onTowerDeck()) return false;
    towerFoot = [P.x, P.z];
    const a0 = Math.atan2(P.z - T.z, P.x - T.x);
    P.mode = 'climb'; P.route = P.then = null; keys.clear(); marker.visible = false;
    P.climb = { t: 0, a0, a1: a0 + Math.PI * 2.4, r0: Math.hypot(P.x - T.x, P.z - T.z), r1: ringR, y0: P.y, y1: topY, up: true };
    updateTowerControls(); canvas.focus(); return true;
  }
  function requestTowerClimb() {
    if (!entered || overlay || P.fly || P.mode !== 'walk' || climb()) return;
    const distance = ([x, z]) => Math.hypot(P.x - x, P.z - z);
    for (const [x, z] of [...approaches].sort((a, b) => distance(a) - distance(b))) {
      if (goRoute(x, z, climb)) break;
    }
  }
  function climbDown() {
    if (!entered || overlay || P.fly || P.mode !== 'top') return;
    const [x, z] = walk.ok(...towerFoot) ? towerFoot : approaches.find(([x, z]) => walk.ok(x, z)) || approaches[0];
    const a = Math.atan2(z - T.z, x - T.x);
    P.mode = 'climb'; keys.clear();
    P.climb = { t: 0, a0: P.tower, a1: P.tower + angTo(P.tower, a) - Math.PI * 2,
      r0: ringR, r1: Math.hypot(x - T.x, z - T.z), y0: topY, y1: walk.heightAt(x, z), up: false };
    updateTowerControls(); canvas.focus();
  }
  climbUp.addEventListener('click', requestTowerClimb);
  climbBack.addEventListener('click', climbDown);
  // ---- picking ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const areaAt = (x, z) => { let best = null, bd = Infinity; for (const a of L.areas) { const d = Math.hypot(x - a.x, z - a.z); if (d < a.r && d / a.r < bd) { bd = d / a.r; best = a.id; } } return best; };
  function pick(cx, cy) {
    const r = canvas.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const here = areaAt(P.x, P.z);
    for (const h of ray.intersectObjects(ex.clickables, true)) {
      let o = h.object; while (o && !o.userData.hit) o = o.parent; if (!o) continue;
      const d = o.userData.hit;
      if (h.distance > 60) break;
      if (h.distance > 30 && d.type !== 'tower') continue;
      if (d.type === 'exhibit' && (d.item.area === 'grotto' || d.item.area === 'workshop') && here !== d.item.area) break;   // no clicking through rock
      return { hit: d, floor: null };
    }
    if (P.mode !== 'walk') return { hit: null, floor: null };
    return { hit: null, floor: walk.pick(ray.ray.origin, ray.ray.direction) };
  }
  function act(hit) {
    if (hit.type === 'exhibit') openCard(hit);
    else if (hit.type === 'tower') requestTowerClimb();
    else if (hit.type === 'guide' || hit.type === 'post') openBook();
  }
  function goRoute(x, z, then) {
    const r = walk.route(P.x, P.z, x, z); if (!r) return false;
    P.route = r; P.then = then || null; marker.position.set(x, walk.heightAt(x, z) + 0.04, z); marker.visible = true; hintOff(); return true;
  }

  // ---- input ----
  const ptrs = new Map(); let down = null;
  canvas.addEventListener('pointerdown', (e) => { if (!entered) return; canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, 1); down = { x: e.clientX, y: e.clientY, drag: 0 }; });
  canvas.addEventListener('pointermove', (e) => {
    if (down && ptrs.has(e.pointerId)) {
      const dx = e.movementX, dy = e.movementY; down.drag += Math.abs(dx) + Math.abs(dy);
      if (down.drag > 5) {
        canvas.classList.add('drag');
        const k = e.pointerType === 'touch' ? 0.006 : 0.0042;
        const vertical = e.pointerType === 'mouse' ? dy : -dy;
        P.yaw -= dx * k;
        P.pitch = Math.max(-1.2, Math.min(1.1, P.pitch + vertical * k * 0.85));
        if (P.fly) P.fly = null;
        hintOff();
      }
      return;
    }
    if (!entered || overlay || e.pointerType !== 'mouse') return;
    const { hit } = pick(e.clientX, e.clientY), tip = $('#tip');
    canvas.classList.toggle('point', !!hit);
    if (hit) {
      tip.hidden = false; tip.textContent = hit.type === 'exhibit' ? hit.item.title : hit.type === 'tower' ? 'The Lighthouse' : hit.type === 'post' ? 'Fingerpost' : AREAS[hit.id] ? AREAS[hit.id].name : 'Welcome board';
      const i = document.createElement('i'); i.textContent = hit.type === 'exhibit' ? 'click to look' : hit.type === 'tower' ? 'click to climb' : 'click for the guidebook'; tip.append(i);
      tip.style.left = e.clientX + 16 + 'px'; tip.style.top = e.clientY + 14 + 'px';
    } else tip.hidden = true;
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId); canvas.classList.remove('drag');
    if (down && down.drag <= 5 && e.type === 'pointerup') { const { hit, floor } = pick(e.clientX, e.clientY); if (hit) act(hit); else if (floor) goRoute(floor.x, floor.z); }
    down = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  addEventListener('blur', () => { keys.clear(); ptrs.clear(); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (overlay) closeOverlay(); else guide.collapse(true); return; }
    if (overlay || !entered || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('#islandGuide')) return;
    const k = e.key.toLowerCase();
    if (k === 'm') { openMap(); return; } if (k === 'g') { openBook(); return; }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.add(k); P.route = null; P.fly = null; marker.visible = false; hintOff(); if (k.startsWith('arrow')) e.preventDefault(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  // ---- overlays ----
  let overlay = null;
  function show(id) { overlay = id; guide.setModal(true); $('#' + id).hidden = false; keys.clear(); $('#tip').hidden = true; $('#' + id + ' .x').focus(); }
  function closeOverlay() { if (!overlay) return; $('#' + overlay).hidden = true; overlay = null; guide.setModal(false); canvas.focus(); }
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeOverlay));
  document.querySelectorAll('.ov').forEach((o) => o.addEventListener('click', (e) => { if (e.target === o) closeOverlay(); }));
  function openCard(h) {
    const it = h.item; $('#cardImg').src = it.img; $('#cardImg').alt = 'Screenshot of ' + it.title;
    $('#cardTag').textContent = it.tag; $('#cardTitle').textContent = it.title; $('#cardDesc').textContent = it.desc;
    const go = $('#cardGo');
    if (it.url) { go.hidden = false; $('#cardOut').hidden = true; go.href = it.url; go.textContent = (it.kind === 'game' ? 'Play the game' : 'Open the app') + ' ↗'; $('#cardHost').textContent = it.url.replace('https://', '') + (it.url.includes('onrender') ? ' · may take a minute to wake up' : ''); }
    else { go.hidden = true; $('#cardOut').hidden = false; $('#cardHost').textContent = 'Still being made, so there is no version to open yet.'; }
    if (!state.seen.has(h.slot)) { state.seen.add(h.slot); save(); tally(); }
    show('card');
  }
  const exAt = (slot) => L.exhibits.find((e) => e.slot === slot);
  function visit(slot) {
    const E = exAt(slot); if (!E) return;
    const x = E.x + Math.sin(E.yaw) * E.view, z = E.z + Math.cos(E.yaw) * E.view;
    flyTo(x, z, E.yaw, () => openCard({ item: ITEMS[slot], slot }));
  }
  const SPOT = { landing: [5, 38.5, 0, 0], cove: [1.4, 7.6], lighthouse: [56.4, -22.2], causeway: [82.2, -17.6, 79, -40], falls: [22, -62.4, 30, -80], grotto: [43.4, -78.4, 49.5, -87], lagoon: [77.4, -104.6, 78, -112], multiplayer: [96.55, 21.2, 99.3, 24], tunnel: [-29.8, -22.8, -32, -36], workshop: [-28.6, -52.2, -25.6, -56.5] };
  function goArea(id) {
    const s = SPOT[id], a = L.areas.find((q) => q.id === id), tx = s[2] ?? a.x, tz = s[3] ?? a.z;
    flyTo(s[0], s[1], Math.atan2(-(tx - s[0]), -(tz - s[1])));
  }

  // the guidebook: every area, with what kind of thing is there; unfound places give a clue
  function openBook() {
    const list = $('#bookList'); list.innerHTML = '';
    for (const id of ORDER) {
      const A = AREAS[id], found = state.found.has(id) || state.revealed, sec = document.createElement('section'); if (!found) sec.className = 'unfound';
      const h = document.createElement('h3'); h.textContent = found ? A.name : 'Not found yet'; sec.append(h);
      const k = document.createElement('p'); k.className = 'kind'; k.textContent = A.kind + (A.count ? ' · ' + A.count : ''); sec.append(k);
      const p = document.createElement('p'); p.textContent = found ? A.blurb : 'Clue: ' + A.clue; sec.append(p);
      if (found) {
        const items = Object.entries(ITEMS).filter(([, it]) => it.area === id);
        if (items.length) { const ul = document.createElement('ul'); for (const [slot, it] of items) { const li = document.createElement('li'), b = document.createElement('button'); if (state.seen.has(slot)) { const s = document.createElement('span'); s.className = 'seen'; s.textContent = '✓'; b.append(s); } b.append(it.title); b.addEventListener('click', () => { closeOverlay(); visit(slot); }); li.append(b); ul.append(li); } sec.append(ul); }
        const g = document.createElement('button'); g.className = 'go2'; g.textContent = 'Go there'; g.addEventListener('click', () => { closeOverlay(); goArea(id); }); sec.append(g);
      }
      list.append(sec);
    }
    $('#bookCount').textContent = tallyText(); $('#reveal').hidden = state.revealed;
    show('book');
  }
  $('#reveal').addEventListener('click', () => { state.revealed = true; save(); openBook(); });
  $('#bookBtn').addEventListener('click', () => entered && openBook());

  // the map: drawn from the layout; only what has been found (or seen from the lighthouse) is named
  const MX = (x) => (x + 62) * 4.2, MZ = (z) => (z + 152) * 4.2, VW = (130 + 62) * 4.2, VH = (52 + 152) * 4.2;
  function openMap() {
    const all = state.revealed, f = (id) => state.found.has(id) || all;
    let s = `<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Map of the island"><rect width="${VW}" height="${VH}" fill="#7fd2d9"/>`;
    for (const I of L.islets) if (I.kind !== 'boulder') s += I.kind === 'arch' ? `<rect x="${MX(I.x - I.span - I.R)}" y="${MZ(I.z - I.R)}" width="${(2 * I.span + 2 * I.R) * 4.2}" height="${2 * I.R * 4.2}" rx="${I.R * 4.2}" fill="#d9c7a2" stroke="#9b8558"/>` : `<circle cx="${MX(I.x)}" cy="${MZ(I.z)}" r="${I.R * 4.2}" fill="#d9c7a2" stroke="#9b8558"/><circle cx="${MX(I.x)}" cy="${MZ(I.z)}" r="${I.R * 2.8}" fill="#7fa65a" opacity=".7"/>`;
    for (const C of L.caves) s += `<polyline points="${C.nodes.map((n) => MX(n[0]) + ',' + MZ(n[1])).join(' ')}" fill="none" stroke="#b39a6c" stroke-width="${(C.thick + 2) * 4.2}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${C.nodes.map((n) => MX(n[0]) + ',' + MZ(n[1])).join(' ')}" fill="none" stroke="#4a3a28" stroke-width="5" stroke-dasharray="2 7" stroke-linecap="round"/>`;
    for (const pts of Object.values(L.stones)) s += `<polyline points="${pts.map((p) => MX(p[0]) + ',' + MZ(p[1])).join(' ')}" fill="none" stroke="#f2dcae" stroke-width="4" stroke-linecap="round" stroke-linecap="round"/>`;
    const deck = (x, z, r) => `<circle cx="${MX(x)}" cy="${MZ(z)}" r="${r * 4.2}" fill="#fff8e8" stroke="#d8a640" stroke-width="3"/>`;
    for (const [a, b] of [['main', 'p1'], ['p1', 'tower'], ['tower', 'p2']]) s += `<line x1="${MX(L[a].x)}" y1="${MZ(L[a].z)}" x2="${MX(L[b].x)}" y2="${MZ(L[b].z)}" stroke="#fff8e8" stroke-width="10"/>`;
    for (const n of ['main', 'p1', 'tower', 'p2', 'p3']) s += deck(L[n].x, L[n].z, L[n].rTop);
    for (const p of L.platforms) s += deck(p.x, p.z, p.R);
    if (L.multiplayer) s += deck(L.multiplayer.x, L.multiplayer.z, L.multiplayer.r);
    // fog over the places not found
    for (const a of L.areas) if (!f(a.id)) s += `<circle cx="${MX(a.x)}" cy="${MZ(a.z)}" r="${a.r * 4.2 * 1.05}" fill="#eef6f7" opacity=".93"/><text x="${MX(a.x)}" y="${MZ(a.z) + 12}" text-anchor="middle" font-family="Marcellus, Georgia, serif" font-size="40" fill="#7a8a99">?</text>`;
    for (const a of L.areas) if (f(a.id)) { const A = AREAS[a.id]; s += `<g class="area" data-id="${a.id}" tabindex="0" role="button" aria-label="Go to ${A.name.replace(/"/g, '')}"><circle class="zone" cx="${MX(a.x)}" cy="${MZ(a.z)}" r="${Math.min(a.r, 14) * 4.2}" fill="none" stroke="#168c8f" stroke-width="2" stroke-dasharray="6 5"/><text x="${MX(a.x)}" y="${MZ(a.z) - Math.min(a.r, 14) * 4.2 - 10}" text-anchor="middle" font-family="Marcellus, Georgia, serif" font-size="24" fill="#11284a" stroke="#fbf6ea" stroke-width="5" paint-order="stroke">${A.name.replace(/</g, '')}</text><text x="${MX(a.x)}" y="${MZ(a.z) - Math.min(a.r, 14) * 4.2 + 12}" text-anchor="middle" font-family="Manrope, sans-serif" font-weight="700" font-size="15" fill="#168c8f" stroke="#fbf6ea" stroke-width="4" paint-order="stroke">${A.kind.replace(/</g, '')}</text></g>`; }
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    s += `<g transform="translate(${MX(P.x)} ${MZ(P.z)}) rotate(${(Math.atan2(fz, fx) * 180) / Math.PI})"><circle r="11" fill="#e5484d" stroke="#fff" stroke-width="3"/><path d="M6 -6 L20 0 L6 6 Z" fill="#fff"/></g></svg>`;
    $('#mapSvg').innerHTML = s;
    $('#mapSvg').querySelectorAll('.area').forEach((g) => { const go = () => { closeOverlay(); goArea(g.dataset.id); }; g.addEventListener('click', go); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); });
    $('#mapSub').textContent = all ? 'From the lighthouse you can see the whole island. Click a place to go there.' : 'Places appear as you find them. Click a place you have found to go back to it. Climb the lighthouse to see everything.';
    show('map');
  }
  $('#mapBtn').addEventListener('click', () => entered && openMap());

  // ---- finding places ----
  const tallyText = () => `${state.found.size} of ${ORDER.length} places found · ${state.seen.size} of ${Object.keys(ITEMS).length} exhibits seen`;
  function tally() { $('#tally').textContent = tallyText(); }
  let toastTimer = 0;
  function toast(kicker, title, sub) { $('#toastK').textContent = kicker; $('#toastT').textContent = title; $('#toastS').textContent = sub; $('#toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('on'), 4200); }
  const guide = mountIslandGuide({
    get: id => document.getElementById(id), focusCanvas: () => canvas.focus(),
    visitCove: () => goArea('cove'), openExhibit: openCard, reducedMotion: RM,
  });
  const cueIndex = makeCueIndex(L, ITEMS, AREAS, POSTS, areaAt);
  const guideForward = new THREE.Vector3(), guideDirection = new THREE.Vector3(), guideRay = new THREE.Raycaster();
  // Raycast only baked opaque rock and building surfaces, not transparent glass, water or foliage.
  const guideBlockers = Object.entries(world.parts)
    .filter(([name, mesh]) => /^rock/i.test(name) || mesh.material === world.stone)
    .map(([, mesh]) => mesh);
  const guideHits = [];
  function guideSees(at) {
    guideDirection.set(at.x, at.y, at.z).sub(camera.position);
    const distance = guideDirection.length();
    if (distance <= .51 || !guideBlockers.length) return true;
    guideRay.set(camera.position, guideDirection.multiplyScalar(1 / distance));
    guideRay.near = .12; guideRay.far = distance - .27;
    guideHits.length = 0;
    return guideRay.intersectObjects(guideBlockers, false, guideHits).length === 0;
  }
  let here = null;
  function checkArea() {
    const id = P.mode === 'top' ? 'lighthouse' : areaAt(P.x, P.z);
    if (id && id !== here) {
      here = id; $('#here').textContent = AREAS[id].name;
      if (!state.found.has(id)) { state.found.add(id); save(); tally(); ex.setFound(state.found); toast('YOU FOUND', AREAS[id].name, AREAS[id].kind + (AREAS[id].count ? ' · ' + AREAS[id].count + ' to see' : '')); }
    }
  }
  ex.setFound(state.found); tally();

  // ---- the loop ----
  const timer = new THREE.Timer(); timer.connect(document);
  const hide = [sea.floor, sea.surface, sky.dome, clouds, barSand, ...world.hideInMirror];
  let frames = 0, tPrev = 0, entered = false, last = 0, areaClock = 0, guideClock = 0;
  const hint = $('#hint'); let hintShown = false;
  function hintOff() { hint.style.opacity = 0; }
  function frame(ts) {
    const gap = ts - last; last = ts; if (entered && gap < 200) tune(gap);
    timer.update(ts); const t = timer.getElapsed(), dt = Math.min(Math.max(t - tPrev, 0), 0.05); tPrev = t;
    if (!canvas.clientWidth || document.hidden) return;
    if (entered && !overlay) move(dt, t);
    if (entered) updateTowerControls();
    const bob = !RM && P.mode === 'walk' && (keys.size || P.route) ? Math.sin(t * 8.5) * 0.025 : 0;
    camera.position.set(P.x, P.y + EYE + bob, P.z); camera.rotation.set(-P.pitch, P.yaw, 0); camera.updateMatrixWorld();
    if (entered) {
      sound.update(t);
      if ((areaClock += dt) > .25) { areaClock = 0; checkArea(); }
      if ((guideClock += dt) > .17) {
        guideClock = 0;
        const area = areaAt(P.x, P.z);
        let cue = null;
        if (guide.active && !P.fly && P.mode === 'walk') {
          camera.getWorldDirection(guideForward);
          cue = pickGuideCue(cueIndex, { area, eye: camera.position, forward: guideForward, visible: guideSees, holding: guide.holding });
        }
        guide.update(t, area, cue);
      }
    }
    waves.update(t); life.update(t, dt, camera); world.update(t, camera); ex.update(t);
    clouds.userData.update(t); sea.shared.uPanoRot.value = cloudRing.state.drift;
    { let on = 0; for (const q of sea.shared.uRip.value) if (q.w > 0 && t - q.z < 6.5 && t >= q.z) on = 1; sea.shared.uRipOn.value = on; }
    sea.update(scene, camera, t, hide);
    post.render(scene, camera);
    frames++;
    if (marker.visible) marker.rotation.z += dt * 1.5;
    if (frames === 3) loader.ready((withSound) => {
      soundOn = withSound && soundOn; musicOn = withSound && musicOn;
      entered = true; sound.setMuted(!soundOn); showSound(); showMusic(); playMusic();
      window.addEventListener('pointerdown', unlockEntryAudio, true);
      window.addEventListener('keydown', unlockEntryAudio, true);
      $('#hud').hidden = false; hint.hidden = false; setTimeout(hintOff, 12000);
      guide.begin(timer.getElapsed());
      canvas.focus(); checkArea();
    });
  }
  function move(dt, t) {
    if (P.fly) {
      const f = P.fly; f.t = Math.min(1, f.t + dt / f.dur); const k = f.t < 0.5 ? 2 * f.t * f.t : 1 - (-2 * f.t + 2) ** 2 / 2;
      P.x = f.sx + (f.x - f.sx) * k; P.z = f.sz + (f.z - f.sz) * k; P.y = f.sy + (f.y - f.sy) * k + Math.sin(Math.PI * k) * Math.min(14, Math.hypot(f.x - f.sx, f.z - f.sz) * 0.18);
      P.yaw = f.syaw + (f.yaw - f.syaw) * k; P.pitch = f.spitch * (1 - k) - 0.04 * k;
      if (f.t >= 1) { P.fly = null; f.then && f.then(); }
      return;
    }
    if (P.mode === 'climb') {
      const c = P.climb; c.t = Math.min(1, c.t + dt / (RM ? 0.05 : 3.2)); const k = c.t * c.t * (3 - 2 * c.t);
      const a = c.a0 + (c.a1 - c.a0) * k, r = c.r0 + (c.r1 - c.r0) * k + 1.8 * Math.sin(Math.PI * k);
      P.x = T.x + Math.cos(a) * r; P.z = T.z + Math.sin(a) * r; P.y = c.y0 + (c.y1 - c.y0) * k;
      P.yaw = Math.atan2(-(T.x - P.x), -(T.z - P.z)) + Math.PI * 0.5 * (c.up ? 1 : -1) * 0.4; P.pitch = 0.05;
      if (c.t >= 1) {
        if (c.up) { P.mode = 'top'; P.tower = a;
          const first = !state.revealed; state.revealed = true; state.found.add('lighthouse'); save(); tally(); ex.setFound(state.found);
          toast(first ? 'THE WHOLE ISLAND' : 'THE LANTERN GALLERY', 'From up here you can see everything', 'The map has filled in. Press M to look at it.'); }
        else { P.mode = 'walk'; P.pitch = -0.04; }
        updateTowerControls();
      }
      return;
    }
    let f = 0, s = 0, turn = 0;
    if (keys.has('w') || keys.has('arrowup')) f++; if (keys.has('s') || keys.has('arrowdown')) f--; if (keys.has('a')) s--; if (keys.has('d')) s++;
    if (keys.has('arrowleft')) turn++; if (keys.has('arrowright')) turn--;
    P.yaw += turn * 1.8 * dt;
    if (P.mode === 'top') {   // walking round the lantern gallery
      if (f || s) { P.tower += (s - f * 0.3) * dt * 0.7; P.x = T.x + Math.cos(P.tower) * ringR; P.z = T.z + Math.sin(P.tower) * ringR; }
      return;
    }
    const sp = (keys.has('shift') ? 7.5 : 3.6) * dt;
    if (f || s) {
      const l = Math.hypot(f, s); step(((-Math.sin(P.yaw) * f + Math.cos(P.yaw) * s) / l) * sp, ((-Math.cos(P.yaw) * f - Math.sin(P.yaw) * s) / l) * sp);
    } else if (P.route) {
      const [tx, tz] = P.route[0], dx = tx - P.x, dz = tz - P.z, d = Math.hypot(dx, dz);
      if (P.route.length > 1 && walk.clear(P.x, P.z, P.route[1][0], P.route[1][1])) P.route.shift();
      if (d < 0.3) { P.route.shift(); if (!P.route.length) { P.route = null; marker.visible = false; if (P.then) { const th = P.then; P.then = null; th(); } } }
      else {
        const k = Math.min(sp, d); if (!step((dx / d) * k, (dz / d) * k)) { P.route = null; marker.visible = false; }
        const want = Math.atan2(-dx, -dz); P.yaw += angTo(P.yaw, want) * Math.min(1, dt * 2.6);
      }
    }
    const h = walk.heightAt(P.x, P.z); if (h > -1e9) P.y += (h - P.y) * Math.min(1, dt * 10);
  }
  renderer.setAnimationLoop(frame);
  window.__island = { P, walk, quality, renderer, scene, camera, state, goArea, visit, openMap, openBook, climb, post, sea, frames: () => frames,
    bench: (n = 60) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { sea.update(scene, camera, 100 + i / 60, hide); post.render(scene, camera); } const gl = renderer.getContext(), px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return +((performance.now() - t0) / n).toFixed(2); } };
}

start().catch((e) => { console.error(e); loader.fail(); });
