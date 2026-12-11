// The lagoon's sound. Nothing here is a fixed track: every layer follows the camera. The waterfall grows from a far
// murmur to a roar and loses its top with distance; the fountain is only there near the main pavilion; laps come from
// the nearest wall or rock, chimes from the nearest pavilion, birds from the nearest trees. There is no steady bed of
// water noise: away from the waterfall the lagoon is quiet between its sounds.
// Each source sits left or right by where it is from the camera.
import * as THREE from 'three';
import { buildBank } from './sound-bank.js';

const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export function makeSound({ camera, layout, fallFoot, fallHeight }) {
  let ctx = null, master = null, muted = true, L = null, bank = null, seed = 41, nextLap = 0, nextGull = 6, nextChime = 3, nextBird = 5, started = -1;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  const v = new THREE.Vector3(), p = new THREE.Vector3(), log = [];
  const LEVEL = 0.9;
  // where laps can come from: the rims of what stands in the water
  const rims = [['main', 12.5], ['p1', 6.2], ['tower', 5.4], ['p2', 6.2]].map(([k, r]) => ({ x: layout[k].x, z: layout[k].z, r }))
    .concat((layout.islets || []).map((I) => ({ x: I.x, z: I.z, r: (I.kind === 'arch' ? I.span / 2 + I.R : I.R) + 0.5 })));
  const palms = (layout.islets || []).filter((I) => I.palms).map((I) => new THREE.Vector3(I.x, I.H + 3, I.z)).concat([new THREE.Vector3(layout.bar.x, 5, layout.bar.z)]);
  const eaves = ['main', 'p1', 'tower', 'p2'].map((k) => new THREE.Vector3(layout[k].x, layout[k].deck + (k === 'main' ? 6 : k === 'tower' ? 12 : 4), layout[k].z));
  const trees = (layout.islets || []).filter((I) => I.palms || I.pink).map((I) => new THREE.Vector3(I.x, I.H + 2, I.z)).concat([new THREE.Vector3(layout.main.x - 9, 4, layout.main.z + 5)]);
  const fountainAt = new THREE.Vector3(layout.main.x, layout.main.deck + 1.4, layout.main.z);

  function ensure() { // made inside a click, so the browser lets it play
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC({ latencyHint: 'playback' }); if (!bank) bank = buildBank(44100);
    master = ctx.createGain(); master.gain.value = muted ? 0 : LEVEL;
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 1.6; curve[i] = (Math.tanh(x) / Math.tanh(1.6)) * 0.97; } // rounds off any peak that would clip
    shaper.curve = curve; master.connect(shaper); shaper.connect(ctx.destination);
    const toBuffer = (chs) => { const b = ctx.createBuffer(chs.length, chs[0].length, bank.sr); chs.forEach((c, i) => b.getChannelData(i).set(c)); return b; };
    const layer = (name, { filter = false, pan = false } = {}) => {
      const src = ctx.createBufferSource(); src.buffer = toBuffer(bank.loops[name]); src.loop = true;
      const gain = ctx.createGain(); gain.gain.value = 0; let node = src, lp = null, pn = null;
      if (filter) { lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8000; lp.Q.value = 0.5; node.connect(lp); node = lp; }
      node.connect(gain); node = gain;
      if (pan && ctx.createStereoPanner) { pn = ctx.createStereoPanner(); node.connect(pn); node = pn; }
      node.connect(master); src.start(0, rnd() * src.buffer.duration * 0.5);
      return { gain, lp, pn };
    };
    L = { sea: layer('sea'), fall: layer('fall', { filter: true, pan: true }), fall2: layer('fall2', { filter: true, pan: true }),
      fountain: layer('fountain', { pan: true }), rustle: layer('rustle', { pan: true }) };
    L.shots = {}; for (const [name, list] of Object.entries(bank.sounds)) L.shots[name] = list.map((x) => toBuffer([x]));
    return true;
  }
  // a point in the world -> how far it is and which side it is on (works behind the camera too)
  function hear(pos) { v.copy(pos).applyMatrix4(camera.matrixWorldInverse); const d = v.length() || 1; return { d, pan: Math.max(-0.9, Math.min(0.9, (v.x / d) * 0.95)), front: -v.z / d }; }
  const to = (param, value, tc = 0.12) => param.setTargetAtTime(value, ctx.currentTime, tc);

  function shot(name, pos, gain, rate = 1) {
    const list = L.shots[name], i = Math.floor(rnd() * list.length), h = hear(pos);
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = list[i]; src.playbackRate.value = rate * (0.94 + 0.12 * rnd()); g.gain.value = gain; src.connect(g);
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = h.pan; g.connect(pn); pn.connect(master); } else g.connect(master);
    src.start(ctx.currentTime + 0.02); log.push({ name, i, gain: +gain.toFixed(3), pan: +h.pan.toFixed(2) }); if (log.length > 400) log.splice(0, 100);
  }

  // once a frame: t is the scene's time
  function update(t) {
    if (!ctx || !L) return;
    if (started < 0) { started = t; nextLap = t + 0.6; nextGull = t + 9 + 8 * rnd(); nextChime = t + 2 + 3 * rnd(); nextBird = t + 4 + 4 * rnd(); }
    const cam = camera.position, h = cam.y, low = 1 - sstep(4, 45, h);
    to(L.sea.gain.gain, 0.35 + 0.65 * low, 0.3);
    // the waterfall: the nearest point of the falling water to the camera
    if (fallFoot) {
      const f = hear(p.set(fallFoot.x, Math.min(Math.max(h, 0), fallHeight), fallFoot.z)), k = Math.min(1, 26 / f.d), g = Math.pow(k, 1.4), behind = 0.75 + 0.25 * sstep(-0.6, 0.3, f.front);
      const wide = sstep(75, 24, f.d);                 // close to it the sound opens out across both sides
      to(L.fall.gain.gain, g * behind); to(L.fall.pn.pan, f.pan * (1 - 0.55 * wide) - 0.35 * wide); to(L.fall.lp.frequency, (900 + 9500 * Math.pow(k, 1.3)) * behind);
      to(L.fall2.gain.gain, g * behind * wide * 0.85); to(L.fall2.pn.pan, f.pan * (1 - 0.55 * wide) + 0.35 * wide); to(L.fall2.lp.frequency, (900 + 9500 * Math.pow(k, 1.3)) * behind);
    }
    { const f = hear(fountainAt); to(L.fountain.gain.gain, 0.255 * Math.pow(Math.min(1, 10 / f.d), 1.3)); if (L.fountain.pn) to(L.fountain.pn.pan, f.pan); }
    { let best = null; for (const q of palms) { const f = hear(q); if (!best || f.d < best.d) best = f; } to(L.rustle.gain.gain, 0.3 * Math.pow(Math.min(1, 13 / best.d), 1.3), 0.4); if (L.rustle.pn) to(L.rustle.pn.pan, best.pan, 0.4); }
    // laps on the nearest stone
    if (t >= nextLap) {
      let best = null, bd = 1e9; for (const q of rims) { const d = Math.hypot(cam.x - q.x, cam.z - q.z) - q.r; if (d < bd) { bd = d; best = q; } }
      if (best && bd < 60) { const a = Math.atan2(cam.z - best.z, cam.x - best.x) + (rnd() - 0.5) * 1.6; p.set(best.x + Math.cos(a) * best.r, 0.1, best.z + Math.sin(a) * best.r);
        const f = hear(p); shot('lap', p, Math.min(1.1, 10 / (f.d + 4)) * (0.6 + 0.6 * rnd()) * (0.5 + 0.5 * low)); }
      nextLap = t + 0.9 + 2.4 * rnd();
    }
    // a chime under the nearest pavilion's eaves when the breeze finds it; a small bird in the nearest trees
    const nearest = (list) => { let best = null, bh = null; for (const q of list) { const f = hear(q); if (!bh || f.d < bh.d) { bh = { ...f }; best = q; } } return [best, bh]; };
    if (t >= nextChime) { const [q, f] = nearest(eaves); if (f.d < 110) shot('chime', q, 0.9 * Math.pow(Math.min(1, 22 / f.d), 0.9) * (0.6 + 0.4 * rnd())); nextChime = t + 5 + 9 * rnd(); }
    if (t >= nextBird) { const [q, f] = nearest(trees); if (f.d < 120) shot('bird', q, 0.9 * Math.pow(Math.min(1, 20 / f.d), 0.9) * (0.5 + 0.5 * rnd())); nextBird = t + 4 + 9 * rnd(); }
    // a gull somewhere overhead, now and then
    if (t >= nextGull) { p.set(cam.x + (rnd() - 0.5) * 110, cam.y + 14 + 22 * rnd(), cam.z + (rnd() - 0.5) * 110); const f = hear(p); shot('gull', p, 0.5 / (1 + f.d / 45)); nextGull = t + 16 + 20 * rnd(); }
  }

  // the bank takes most of a second to make: do it while the page is still loading, not inside the Enter click
  function prepare() { if (!bank) bank = buildBank(44100); }
  function setMuted(m) { muted = m; if (!m) { if (!ensure()) return; if (ctx.state === 'suspended' && ctx.resume) Promise.resolve(ctx.resume()).catch(() => {}); } if (master) master.gain.setTargetAtTime(m ? 0 : LEVEL, ctx.currentTime, 0.05); }
  // phones and tabs put the sound to sleep when the page is hidden; wake it when it comes back
  document.addEventListener('visibilitychange', () => { if (!ctx || !ctx.suspend) return; if (document.hidden) ctx.suspend(); else if (!muted) ctx.resume(); });
  return { update, prepare, setMuted, get muted() { return muted; }, get started() { return !!ctx; }, log, get levels() { return L ? Object.fromEntries(['sea', 'fall', 'fall2', 'fountain', 'rustle'].map((k) => [k, +L[k].gain.gain.value.toFixed(3)])) : null; } };
}
