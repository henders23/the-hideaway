// The opening screen: a bar while the island loads, then a way in, with sound or without (the click unlocks audio).
const el = () => document.getElementById('ld');
export const loader = {
  progress(p) { const e = el(); if (!e) return; e.style.setProperty('--p', Math.max(0, Math.min(1, p)).toFixed(3)); },
  message(text) { const m = document.getElementById('ldMsg'); if (m) m.textContent = text; },
  done() { const e = el(); if (!e) return; e.classList.add('gone'); setTimeout(() => e.remove(), 900); },
  ready(onEnter) {
    const e = el(); if (!e) { onEnter(false); return; }
    const go = (withSound) => { removeEventListener('keydown', key); try { onEnter(withSound); } finally { loader.done(); } };
    const key = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go(true); } };
    if (/[?&]skip\b/.test(location.search)) { go(false); return; }
    e.classList.add('ready');
    e.querySelector('#goSound').addEventListener('click', () => go(true), { once: true });
    e.querySelector('#goQuiet').addEventListener('click', () => go(false), { once: true });
    addEventListener('keydown', key); e.querySelector('#goSound').focus({ preventScroll: true });
  },
};
