// The exhibits and the guides, built in the page (the screenshots change; the stone round them is plain enough to make
// here): framed panels in the Cove, stone tablets along the Causeway, arcade cabinets in the caves, floating lanterns in
// the Hidden Lagoon; area boards, fingerposts and the welcome board. Each clickable thing carries userData.hit.
import * as THREE from 'three';

const SERIF = '"Marcellus", Georgia, serif', SANS = '"Manrope", system-ui, sans-serif';
const C = { stone: '#ece3d2', stoneD: '#d6c8ae', gold: '#d8a640', teal: '#168c8f', tealL: '#5fc8c2', navy: '#11284a', ink: '#1d2433', cream: '#fbf6ea' };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.canvas = c; t.userData.draw = draw; return t;
}
function wrap(x, text, maxW) {
  const words = text.split(' '), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
function fit(x, text, maxW, size, font) { let s = size; do { x.font = font.replace('$', s); s -= 2; } while (x.measureText(text).width > maxW && s > 10); }

export function makeExhibits({ scene, L, ITEMS, AREAS, POSTS, waves }) {
  const group = new THREE.Group(); scene.add(group);
  const clickables = [], anim = [], lights = [];
  const loader = new THREE.TextureLoader();
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78, metalness: 0, ...o });
  const M = { stone: std(C.stone), stoneD: std(C.stoneD), gold: std(C.gold, { roughness: 0.32, metalness: 0.65 }), teal: std(C.teal, { roughness: 0.35 }), navy: std(C.navy, { roughness: 0.5 }) };
  const G = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 28), plane: new THREE.PlaneGeometry(1, 1), sph: new THREE.SphereGeometry(0.5, 20, 14) };
  const mesh = (geo, mat, p, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); p.add(m); return m; };
  const box = (p, w, h, d, x, y, z, m) => mesh(G.box, m, p, x, y, z, w, h, d);
  const cyl = (p, r, h, x, y, z, m) => mesh(G.cyl, m, p, x, y, z, r * 2, h, r * 2);
  const shotMat = (item) => { const t = loader.load(item.img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshBasicMaterial({ map: t, toneMapped: false }); };
  const screen = (p, item, w, x, y, z) => { const s = new THREE.Mesh(G.plane, shotMat(item)); s.scale.set(w, w * 0.625, 1); s.position.set(x, y, z); p.add(s); return s; };
  const place = (x, y, z, yaw) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; group.add(g); return g; };
  const plaque = (item, w = 512, h = 112, bg = C.navy, fg = C.cream, accent = C.gold) => canvasTex(w, h, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = accent; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fg; fit(x, item.title, w * 0.88, 46, '$px ' + SERIF); x.fillText(item.title, w / 2, h * 0.4);
    x.fillStyle = accent; fit(x, item.tag, w * 0.88, 22, '700 $px ' + SANS); x.fillText(item.tag, w / 2, h * 0.76);
  });
  const hit = (g, data) => { g.userData.hit = data; clickables.push(g); };

  for (const E of L.exhibits) {
    const item = ITEMS[E.slot]; if (!item) continue;
    const data = { type: 'exhibit', slot: E.slot, item, x: E.x, z: E.z, yaw: E.yaw, view: E.view, y: E.y };
    if (E.kind === 'frame') {
      const g = place(E.x, E.y, E.z, E.yaw);
      box(g, 1.95, 0.55, 0.5, 0, 0.275, 0, M.stone); box(g, 2.05, 0.08, 0.6, 0, 0.58, 0, M.stoneD);
      box(g, 0.09, 1.7, 0.09, -0.86, 1.25, -0.08, M.gold); box(g, 0.09, 1.7, 0.09, 0.86, 1.25, -0.08, M.gold);
      box(g, 1.92, 1.24, 0.08, 0, 1.62, 0, M.gold); screen(g, item, 1.76, 0, 1.62, 0.045);
      const pl = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: plaque(item), toneMapped: false })); pl.scale.set(1.7, 0.37, 1); pl.position.set(0, 0.3, 0.256); g.add(pl);
      hit(g, data);
    } else if (E.kind === 'tablet') {
      const g = place(E.x, 0, E.z, E.yaw);
      cyl(g, 1.15, 1.8, 0, -0.45, 0, M.stone); cyl(g, 1.2, 0.1, 0, 0.42, 0, M.teal); cyl(g, 1.08, 0.08, 0, 0.5, 0, M.stoneD);
      box(g, 2.25, 2.05, 0.3, 0, 1.55, 0, M.stone);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.34, 28, 1, false, 0, Math.PI), M.teal); cap.rotation.set(Math.PI / 2, Math.PI / 2, 0); cap.position.set(0, 2.57, 0); g.add(cap);
      const fin = mesh(G.sph, M.gold, g, 0, 3.72, 0, 0.26, 0.26, 0.26);
      screen(g, item, 1.92, 0, 1.86, 0.155);
      const pl = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: plaque(item), toneMapped: false })); pl.scale.set(1.92, 0.42, 1); pl.position.set(0, 0.86, 0.155); g.add(pl);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.55, 40), new THREE.MeshBasicMaterial({ color: '#fff4cc', transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring); anim.push((t) => { ring.material.opacity = 0.22 + 0.16 * Math.sin(t * 1.6 + E.x); fin.position.y = 3.72 + 0.05 * Math.sin(t * 1.2 + E.z); });
      hit(g, data);
    } else if (E.kind === 'cabinet') {
      const out = !item.url, k = Number(E.slot.replace(/\D/g, '')), hues = ['#c0392b', '#1f6fb2', '#5b3fb0', '#1d8a6a', '#a8326e', '#c27712', '#147f86', '#b02a55', '#3c4fa8', '#7a3fa0'];
      const hue = out ? '#5b5246' : hues[k % hues.length];
      const g = place(E.x, E.y, E.z, E.yaw);
      const body = new THREE.MeshBasicMaterial({ color: new THREE.Color(hue).multiplyScalar(0.55) }), dark = new THREE.MeshBasicMaterial({ color: '#0c0c14' });
      box(g, 1.25, 2.1, 0.95, 0, 1.05, 0, body); box(g, 1.3, 0.1, 1.0, 0, 2.15, 0, dark);
      const panel = box(g, 1.25, 0.12, 0.5, 0, 0.98, 0.62, dark); panel.rotation.x = 0.22;
      for (const [c, bx] of [['#ffd24d', 0.08], ['#3fd0ff', 0.26], ['#7cff9a', 0.44]]) { const b = cyl(g, 0.045, 0.05, bx, 1.07, 0.66, new THREE.MeshBasicMaterial({ color: out ? '#555' : c })); }
      cyl(g, 0.02, 0.18, -0.3, 1.12, 0.66, dark); mesh(G.sph, new THREE.MeshBasicMaterial({ color: out ? '#777' : '#ff4040' }), g, -0.3, 1.22, 0.66, 0.12, 0.12, 0.12);
      const s = screen(g, item, 1.04, 0, 1.55, 0.49); s.rotation.x = -0.12;
      if (out) s.material = new THREE.MeshBasicMaterial({ map: canvasTex(512, 320, (x, w, h) => {
        x.fillStyle = '#16141a'; x.fillRect(0, 0, w, h);
        for (let i = 0; i < 5; i++) { x.fillStyle = i % 2 ? '#8a6a44' : '#9c7b52'; x.fillRect(0, i * 64, w, 60); }
        x.save(); x.translate(w / 2, h / 2); x.rotate(-0.2); x.fillStyle = '#ffd84d'; x.fillRect(-w, -40, w * 2, 80);
        x.fillStyle = '#1a1a1a'; x.font = '44px ' + SERIF; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('NOT FINISHED', 0, 3); x.restore();
      }), toneMapped: false });
      const mq = canvasTex(512, 128, (x, w, h) => { x.fillStyle = '#07070d'; x.fillRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = hue; x.shadowBlur = 18; x.fillStyle = '#fff4dc'; fit(x, item.title.toUpperCase(), w * 0.9, 50, '$px ' + SERIF); x.fillText(item.title.toUpperCase(), w / 2, h / 2 + 2); });
      const m = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: mq, toneMapped: false })); m.scale.set(1.25, 0.32, 1); m.position.set(0, 1.95, 0.481); g.add(m);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshBasicMaterial({ map: glowTex, color: out ? '#c9a46a' : hue, transparent: true, opacity: out ? 0.25 : 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.03, 0.75); g.add(pool);
      if (!out) anim.push((t) => { pool.material.opacity = 0.45 + 0.12 * Math.sin(t * 3.1 + k * 1.7); });
      hit(g, data);
    } else if (E.kind === 'lantern') {
      const g = place(E.x, 0, E.z, E.yaw);
      cyl(g, 1.55, 0.5, 0, 0.05, 0, M.stone); cyl(g, 1.6, 0.1, 0, 0.33, 0, M.teal);
      for (const [px, pz] of [[-1.05, -1.05], [1.05, -1.05], [-1.05, 1.05], [1.05, 1.05]]) cyl(g, 0.07, 2.9, px, 1.8, pz, M.gold);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.2, 4), M.teal); roof.rotation.y = Math.PI / 4; roof.position.y = 3.85; g.add(roof);
      mesh(G.sph, M.gold, g, 0, 4.55, 0, 0.3, 0.3, 0.3);
      const glass = new THREE.Mesh(G.box, new THREE.MeshStandardMaterial({ color: '#cfefff', transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false })); glass.scale.set(2.1, 2.9, 2.1); glass.position.y = 1.8; g.add(glass);
      screen(g, item, 1.75, 0, 1.75, 0.72);
      const lamp = mesh(G.sph, new THREE.MeshBasicMaterial({ color: '#ffd890', toneMapped: false }), g, 0, 3.0, 0, 0.32, 0.32, 0.32);
      const pl = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: plaque(item), toneMapped: false })); pl.scale.set(1.9, 0.42, 1); pl.position.set(0, 0.62, 0.9); g.add(pl);
      const w = { h: 0, sx: 0, sz: 0 };
      anim.push((t) => { waves.sample(E.x, E.z, t, w); g.position.y = w.h * 0.7; g.rotation.x = w.sz * 0.25; g.rotation.z = -w.sx * 0.25; lamp.scale.setScalar(0.3 + 0.03 * Math.sin(t * 2.3 + E.x)); });
      hit(g, data);
    }
  }

  // ---- guides ----
  const boards = {};
  function boardTex(id, found) {
    const A = AREAS[id];
    return canvasTex(640, 860, (x, w, h) => {
      x.fillStyle = C.cream; x.fillRect(0, 0, w, h); x.strokeStyle = C.gold; x.lineWidth = 10; x.strokeRect(14, 14, w - 28, h - 28);
      x.strokeStyle = C.teal; x.lineWidth = 3; x.strokeRect(30, 30, w - 60, h - 60);
      x.textAlign = 'center'; x.fillStyle = C.teal; x.font = '700 26px ' + SANS; x.fillText(id === 'welcome' ? 'WELCOME TO' : 'YOU HAVE REACHED', w / 2, 92);
      x.fillStyle = C.ink; fit(x, A.name, w * 0.82, 64, '$px ' + SERIF); x.fillText(A.name, w / 2, 168);
      x.fillStyle = C.gold; x.fillRect(w / 2 - 70, 196, 140, 4);
      x.fillStyle = C.teal; fit(x, A.kind, w * 0.84, 34, '700 $px ' + SANS); x.fillText(A.kind, w / 2, 254);
      x.fillStyle = C.ink; x.font = '28px ' + SANS; x.textAlign = 'left';
      wrap(x, A.blurb, w * 0.78).forEach((l, i) => x.fillText(l, w * 0.11, 330 + i * 42));
      if (A.count) { x.textAlign = 'center'; x.fillStyle = C.navy; x.beginPath(); x.arc(w / 2, h - 150, 62, 0, 7); x.fill(); x.fillStyle = C.cream; x.font = '56px ' + SERIF; x.fillText(String(A.count), w / 2, h - 132); x.font = '700 22px ' + SANS; x.fillStyle = C.ink; x.fillText(A.count === 1 ? 'exhibit here' : 'exhibits here', w / 2, h - 58); }
    });
  }
  function welcomeTex(found) {
    return canvasTex(900, 1100, (x, w, h) => {
      x.fillStyle = C.cream; x.fillRect(0, 0, w, h); x.strokeStyle = C.gold; x.lineWidth = 12; x.strokeRect(16, 16, w - 32, h - 32); x.strokeStyle = C.teal; x.lineWidth = 3; x.strokeRect(36, 36, w - 72, h - 72);
      x.textAlign = 'center'; x.fillStyle = C.teal; x.font = '700 28px ' + SANS; x.fillText('WELCOME TO', w / 2, 100);
      x.fillStyle = C.ink; x.font = '78px ' + SERIF; x.fillText('The Hideaway', w / 2, 186);
      x.fillStyle = C.ink; x.font = '28px ' + SANS; wrap(x, 'Apps and games for learning, hidden round an island. Explore to find them all. Here is what you might find:', w * 0.8).forEach((l, i) => x.fillText(l, w / 2, 250 + i * 38));
      const rows = ['cove', 'lighthouse', 'causeway', 'falls', 'grotto', 'multiplayer', 'lagoon', 'tunnel', 'workshop'];
      rows.forEach((id, i) => {
        const A = AREAS[id], y = 398 + i * 69, f = found.has(id);
        x.textAlign = 'left'; x.fillStyle = f ? C.teal : C.gold; x.beginPath(); x.arc(110, y - 10, 16, 0, 7); x.fill();
        if (f) { x.strokeStyle = C.cream; x.lineWidth = 5; x.beginPath(); x.moveTo(102, y - 10); x.lineTo(108, y - 3); x.lineTo(119, y - 18); x.stroke(); }
        x.fillStyle = C.ink; x.font = '34px ' + SERIF; x.fillText(f ? A.name : 'Somewhere on the island', 145, y);
        x.fillStyle = '#4b5263'; x.font = '24px ' + SANS; x.fillText(A.kind + (A.count ? ' · ' + A.count : ''), 145, y + 30);
      });
      x.textAlign = 'center'; x.fillStyle = C.teal; x.font = '700 24px ' + SANS; x.fillText('Press G for the guidebook  ·  M for the map', w / 2, h - 70);
    });
  }
  for (const gd of L.guides) {
    if (gd.kind === 'board') {
      const big = gd.id === 'welcome', g = place(gd.x, gd.y, gd.z, gd.yaw), W = big ? 1.55 : 1.35, H = big ? 1.9 : 1.82;
      box(g, W + 0.3, 0.3, 0.5, 0, 0.15, 0, M.stoneD); box(g, W + 0.16, H + 0.2, 0.18, 0, 0.3 + (H + 0.2) / 2 + 0.25, 0, M.stone);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry((W + 0.16) / 2, (W + 0.16) / 2, 0.18, 24, 1, false, 0, Math.PI), M.teal); cap.rotation.set(Math.PI / 2, Math.PI / 2, 0); cap.position.set(0, 0.55 + H + 0.2, 0); g.add(cap);
      const tex = big ? welcomeTex(new Set()) : boardTex(gd.id);
      const face = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); face.scale.set(W, H, 1); face.position.set(0, 0.3 + (H + 0.2) / 2 + 0.25, 0.095); g.add(face);
      boards[gd.id] = { face, tex };
      hit(g, { type: 'guide', id: gd.id });
    } else if (gd.kind === 'post') {
      const g = place(gd.x, gd.y, gd.z, 0);
      cyl(g, 0.07, 3.1, 0, 1.55, 0, M.navy); mesh(G.sph, M.gold, g, 0, 3.2, 0, 0.2, 0.2, 0.2); cyl(g, 0.22, 0.2, 0, 0.1, 0, M.stoneD);
      (POSTS[gd.id] || []).forEach((arm, i) => {
        const tex = canvasTex(640, 150, (x, w, h) => {
          x.fillStyle = C.navy; x.fillRect(0, 0, w, h); x.strokeStyle = C.gold; x.lineWidth = 6; x.strokeRect(5, 5, w - 10, h - 10);
          x.textAlign = 'left'; x.textBaseline = 'middle';
          x.fillStyle = C.cream; fit(x, arm.name, w - 60, 46, '$px ' + SERIF); x.fillText(arm.name, 28, 52);
          x.fillStyle = '#f2cf7a'; fit(x, arm.kind, w - 60, 28, '700 $px ' + SANS); x.fillText(arm.kind, 28, 108);
        });
        const a = Math.atan2(arm.to[0] - gd.x, arm.to[1] - gd.z), arms = new THREE.Group(); arms.rotation.y = a - Math.PI / 2; arms.position.y = 2.75 - i * 0.5; g.add(arms);
        box(arms, 1.72, 0.4, 0.045, 0.98, 0, 0, M.navy);
        const front = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); front.scale.set(1.7, 0.4, 1); front.position.set(0.98, 0, 0.026); arms.add(front);
        const back = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.BackSide })); back.scale.set(-1.7, 0.4, 1); back.position.set(0.98, 0, -0.026); arms.add(back);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.36, 4), M.gold); tip.rotation.set(0, 0, -Math.PI / 2); tip.position.set(2.02, 0, 0); arms.add(tip);
      });
      hit(g, { type: 'post', id: gd.id });
    }
  }
  // the tower can be climbed: an invisible handle round its shaft
  const T = L.tower, tw = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 10.5, 12), new THREE.MeshBasicMaterial({ visible: false }));
  tw.position.set(T.x, T.deck + 5.4, T.z); group.add(tw); hit(tw, { type: 'tower' });
  // lanterns in the caves: the bake already lights the rock round them
  for (const [x, z, y, s] of L.caveLamps || []) {
    const g = place(x, 0, z, 0); cyl(g, 0.012, 1.0, 0, y + 0.7, 0, new THREE.MeshBasicMaterial({ color: '#2a2018' }));
    mesh(G.sph, new THREE.MeshBasicMaterial({ color: '#ffcf86', toneMapped: false }), g, 0, y, 0, 0.26 * (0.8 + s * 0.4), 0.34 * (0.8 + s * 0.4), 0.26 * (0.8 + s * 0.4));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb35a', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    halo.position.set(0, y, 0); halo.scale.setScalar(2.2 + s); g.add(halo);
    anim.push((t) => { halo.material.opacity = 0.48 + 0.08 * Math.sin(t * 7.1 + x) * Math.sin(t * 3.3 + z); });
  }
  function setFound(found) { const b = boards.welcome; if (!b) return; const t = welcomeTex(found); b.face.material.map.dispose(); b.face.material.map = t; b.face.material.needsUpdate = true; }
  return { group, clickables, setFound, update(t) { for (const f of anim) f(t); } };
}

const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
