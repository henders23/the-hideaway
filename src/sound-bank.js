// Every sound of the lagoon, made here in code from how the thing itself sounds. No recordings.
// Water is built from bubbles: wherever water folds air into itself, each bubble rings near 3.26 / r Hz (r in metres)
// and dies away faster the smaller it is. A lap on stone is a soft wash and a handful of bubbles; a fountain is a
// steady rain of small ones; a waterfall is thousands of them over a low roar and the hiss of spray.
// Loops are cut to wrap without a seam. Pure functions of a seed, so the page and an offline check build the same bank.

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function buildBank(sr = 44100, seed = 11) {
  const R = rng(seed), TAU = Math.PI * 2;
  const buf = (sec) => new Float32Array(Math.ceil(sec * sr));
  const u = (lo, hi) => lo + (hi - lo) * R();
  const logu = (lo, hi) => lo * Math.pow(hi / lo, R());

  // one bubble: a decaying sine whose pitch creeps up
  function bubble(out, t0, f0, amp, rise = 0.12, att = 0.0006) {
    const d = 0.043 * f0 + 0.0014 * Math.pow(f0, 1.5), i0 = Math.floor(t0 * sr), n = Math.min(out.length - i0, Math.ceil(sr * Math.min(0.45, 6.5 / d)));
    let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; ph += (TAU * f0 * (1 + rise * d * t)) / sr; out[i0 + i] += amp * Math.sin(ph) * Math.exp(-d * t) * Math.min(1, t / att); }
  }
  // noise through a two-pole filter (RBJ); f1 may be a number to slide to or a function of 0..1; env is a function of time
  function noise(out, t0, dur, { type = 'bp', f = 800, f1 = null, q = 0.8 }, env, amp) {
    const i0 = Math.floor(t0 * sr), n = Math.min(out.length - i0, Math.ceil(dur * sr)); let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if (i % 32 === 0) { const fc = f1 == null ? f : (typeof f1 === 'function' ? f1(t / dur) : f + (f1 - f) * (t / dur));
        const w0 = (TAU * Math.min(fc, sr * 0.45)) / sr, cs = Math.cos(w0), al = Math.sin(w0) / (2 * q), a0 = 1 + al;
        if (type === 'lp') { b0 = (1 - cs) / 2 / a0; b1 = (1 - cs) / a0; b2 = b0; } else if (type === 'hp') { b0 = (1 + cs) / 2 / a0; b1 = -(1 + cs) / a0; b2 = b0; } else { b0 = al / a0; b1 = 0; b2 = -al / a0; }
        a1 = (-2 * cs) / a0; a2 = (1 - al) / a0; }
      const x = R() * 2 - 1, y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; out[i0 + i] += amp * y * env(t);
    }
  }
  const lowpass = (a, fc) => { const k = 1 - Math.exp((-TAU * fc) / sr); let y = 0, z = 0; for (let i = 0; i < a.length; i++) { y += k * (a[i] - y); z += k * (y - z); a[i] = z; } return a; };
  const rms = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length); };
  const toRms = (a, target) => { const g = target / (rms(a) || 1); for (let i = 0; i < a.length; i++) a[i] *= g; return a; };
  const level = (a, peak) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i])); const g = m > 0 ? peak / m : 0; for (let i = 0; i < a.length; i++) a[i] *= g; const f = Math.min(a.length, Math.floor(sr * 0.012)); for (let i = 0; i < f; i++) a[a.length - 1 - i] *= i / f; return a; };
  // a slow, never-repeating-looking drift between lo and hi that still comes back to where it began after P seconds
  const drift = (P, lo, hi, n = 3) => { const k = Array.from({ length: n }, (_, j) => [Math.round(u(1, 2.6) * (j + 1)), u(0, TAU), 1 / (j + 1)]), tot = k.reduce((s, q) => s + q[2], 0); return (t) => { let v = 0; for (const [m, ph, a] of k) v += a * Math.sin((TAU * m * t) / P + ph); return lo + (hi - lo) * (0.5 + 0.5 * v / tot); }; };
  // make `make(len)` P + X seconds long, then fold the tail into the head (equal power), so the P seconds wrap without a seam
  function loop(P, X, make) {
    const o = make(P + X), out = buf(P), nx = Math.floor(X * sr);
    for (let i = 0; i < out.length; i++) out[i] = o[i];
    for (let i = 0; i < nx; i++) { const k = i / nx; out[i] = o[i] * Math.sin((k * Math.PI) / 2) + o[out.length + i] * Math.cos((k * Math.PI) / 2); }
    return out;
  }

  // The lagoon up close. No steady hiss: that reads as noise, not water. What is left is what calm water does: now and
  // then a small wave folds over (a soft low push with no top to it), and as it drains a few bubbles ring, each a
  // clear little note. Between laps it is quiet, with a single drip here and there.
  function seaBed(P) {
    return loop(P, 1.5, (len) => {
      const o = buf(len);
      for (let t = u(0.3, 2.5); t < len - 2.2; t += u(2.6, 5.2)) {
        const w = u(0.38, 0.62), c = w * 1.7, a = u(0.45, 1.0);
        noise(o, t, c + w * 2.6, { type: 'lp', f: u(240, 330), f1: (k) => 280 + 260 * Math.sin(Math.PI * Math.min(1, k * 1.2)), q: 0.6 }, (x) => Math.exp(-Math.pow((x - c) / w, 2)), 0.55 * a);
        const n = 5 + Math.floor(R() * 8); for (let k = 0; k < n; k++) bubble(o, t + c + u(-0.05, 0.9), logu(420, 1900), a * u(0.04, 0.13), u(0.1, 0.22), 0.004);
      }
      const drips = Math.round(len / 3.5); for (let k = 0; k < drips; k++) bubble(o, u(0, len - 0.5), logu(700, 2300), u(0.03, 0.08), u(0.12, 0.24), 0.004);
      return lowpass(o, 3200);
    });
  }
  // the waterfall: the low roar of the mass, the body of the water, the hiss of spray, and the crackle of it landing
  function fall(P) {
    return loop(P, 1.0, (len) => {
      const o = buf(len), fl = drift(P, 0.86, 1.0, 4), fh = drift(P, 0.75, 1.0, 4);
      noise(o, 0, len, { type: 'lp', f: 170, q: 0.6 }, (t) => 2.6 * fl(t), 1);
      noise(o, 0, len, { type: 'bp', f: 520, q: 0.45 }, (t) => 1.2 * fl(t + 2), 1);
      noise(o, 0, len, { type: 'bp', f: 1500, q: 0.45 }, (t) => 0.55 * fh(t), 1);
      noise(o, 0, len, { type: 'bp', f: 3600, q: 0.4 }, (t) => 0.30 * fh(t + 1), 1);
      noise(o, 0, len, { type: 'hp', f: 6500, q: 0.5 }, (t) => 0.07 * fh(t + 4), 1);
      const n = Math.round(len * 150); for (let k = 0; k < n; k++) { const f = logu(260, 3400); bubble(o, u(0, len - 0.4), f, 0.2 * Math.pow(500 / f, 0.7) * u(0.3, 1.3), u(0.08, 0.25)); }
      return o;
    });
  }
  // the fountain: thin streams falling into a basin, a steady rain of small bubbles
  function fountain(P) {
    return loop(P, 0.6, (len) => {
      const o = buf(len), n = Math.round(len * 210);
      for (let k = 0; k < n; k++) { const f = logu(1200, 6500); bubble(o, u(0, len - 0.12), f, 0.2 * Math.pow(1500 / f, 0.3) * u(0.3, 1.2), u(0.1, 0.25)); }
      noise(o, 0, len, { type: 'bp', f: 4200, q: 0.5 }, () => 0.035, 1);
      return lowpass(o, 7500);
    });
  }
  // palm fronds in the breeze: dry, papery, coming and going
  function rustle(P) {
    return loop(P, 1.2, (len) => { const o = buf(len), a = drift(P, 0.15, 1.0, 4), fl = drift(P, 0.5, 1.0, 5), g = drift(P, 3000, 5200);
      noise(o, 0, len, { type: 'bp', f: 4000, f1: (k) => g(k * len), q: 0.7 }, (t) => a(t) * a(t) * (0.6 + 0.4 * Math.sin(TAU * 9 * t * fl(t))), 1);
      return lowpass(o, 7000); });
  }
  // a single lap against the stone, to place wherever the camera is near a wall or a rock
  function lap() {
    const o = buf(1.1), c = u(0.28, 0.4), w = u(0.2, 0.3);
    noise(o, 0, 1.0, { type: 'bp', f: u(320, 480), q: 0.9 }, (t) => Math.exp(-Math.pow((t - c) / w, 2)), 0.4);
    const n = 4 + Math.floor(R() * 7); for (let k = 0; k < n; k++) bubble(o, u(c - 0.12, c + 0.3), logu(600, 2500), u(0.1, 0.34), u(0.1, 0.2), 0.002);
    return level(lowpass(o, 3200), u(0.13, 0.2));
  }
  // a gull: three or four short cries, each sliding up and sagging, harsh with overtones
  function gull() {
    const o = buf(1.9), notes = 3 + Math.floor(R() * 2); let t0 = 0.02;
    for (let k = 0; k < notes; k++) {
      const dur = u(0.2, 0.28) * (k ? 1 : 1.5), f0 = u(860, 990) * (1 - 0.04 * k), i0 = Math.floor(t0 * sr), n = Math.min(o.length - i0, Math.ceil(dur * sr)), a = 1 - 0.13 * k; let ph = 0;
      for (let i = 0; i < n; i++) { const x = i / n, f = f0 * (0.72 + 0.36 * Math.sin(Math.PI * Math.pow(x, 0.6))); ph += (TAU * f) / sr;
        o[i0 + i] += a * Math.pow(Math.sin(Math.PI * Math.pow(x, 0.7)), 1.3) * (1 + 0.25 * Math.sin((TAU * 70 * i) / sr)) * (0.5 * Math.sin(ph) + Math.sin(2 * ph) + 0.7 * Math.sin(3 * ph) + 0.35 * Math.sin(4 * ph) + 0.15 * Math.sin(5 * ph)); }
      t0 += dur + u(0.05, 0.09);
    }
    return level(lowpass(o, 5200), 0.2);
  }
  // a wind chime under a pavilion's eaves: one to three slender tubes touched by the breeze. A struck tube rings at
  // f, 2.76 f and 5.4 f; the upper tones die first. Tuned to five notes that sit well together in any order.
  function chime() {
    const o = buf(4.6), scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5], notes = 1 + Math.floor(R() * 3); let t0 = 0.01;
    for (let k = 0; k < notes; k++) {
      const f = scale[Math.floor(R() * scale.length)] * (R() < 0.3 ? 2 : 1) * u(0.997, 1.003), a = u(0.5, 1) * (k ? 0.75 : 1), i0 = Math.floor(t0 * sr);
      for (const [m, d, g] of [[1, 1.1, 1], [2.76, 2.6, 0.32], [5.4, 6.5, 0.12]]) { const w = (TAU * f * m) / sr, ph = u(0, TAU); for (let i = 0; i0 + i < o.length; i++) o[i0 + i] += a * g * Math.sin(w * i + ph) * Math.exp((-d * i) / sr) * Math.min(1, i / (sr * 0.004)); }
      t0 += u(0.18, 0.75);
    }
    return level(lowpass(o, 6000), 0.16);
  }
  // a small bird in the trees: a few quick, clear whistles, each one bending
  function bird() {
    const o = buf(1.5), n = 2 + Math.floor(R() * 4), base = u(2300, 3600), up = R() < 0.5; let t0 = 0.02;
    for (let k = 0; k < n; k++) {
      const dur = u(0.07, 0.16), f0 = base * u(0.9, 1.12), bend = (up ? 1 : -1) * u(0.12, 0.3), i0 = Math.floor(t0 * sr), len = Math.ceil(dur * sr); let ph = 0;
      for (let i = 0; i < len && i0 + i < o.length; i++) { const x = i / len, f = f0 * (1 + bend * (x - 0.5) + 0.03 * Math.sin(TAU * 28 * x * dur)); ph += (TAU * f) / sr; o[i0 + i] += Math.pow(Math.sin(Math.PI * x), 1.5) * (Math.sin(ph) + 0.12 * Math.sin(2 * ph)); }
      t0 += dur + u(0.04, 0.14);
    }
    return level(lowpass(o, 7000), 0.1);
  }
  // the quiet bed must never tick: round off whatever stands far above it, and let each side carry some of the other
  // so that nothing lands in one ear alone
  const calm = (a, top) => { for (let i = 0; i < a.length; i++) a[i] = top * Math.tanh(a[i] / top); return a; };
  const blend = (A, B, k) => { const Lc = new Float32Array(A.length), Rc = new Float32Array(A.length); for (let i = 0; i < A.length; i++) { Lc[i] = A[i] + k * B[i]; Rc[i] = B[i] + k * A[i]; } return [Lc, Rc]; };
  const many = (n, fn) => Array.from({ length: n }, fn);
  return {
    sr,
    // loops: [left, right] where the two sides are different takes of the same thing (wide), or one channel
    loops: {
      sea: blend(seaBed(26), seaBed(26), 0.45).map((c) => calm(toRms(c, 0.026), 0.13)),
      fall: [toRms(fall(7), 0.17)], fall2: [toRms(fall(7), 0.17)],
      fountain: [toRms(fountain(5), 0.06)],
      rustle: [toRms(rustle(9), 0.04)],
    },
    sounds: { lap: many(6, lap), gull: many(3, gull), chime: many(7, chime), bird: many(6, bird) },
  };
}
