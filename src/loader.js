// Arrival is always usable without WebGL. Only mount the 3D island after the visitor asks for it.
const el = () => document.getElementById('ld');
export const loader = {
  progress(p) {
    const root = el();
    if (root) root.style.setProperty('--p', Math.max(0, Math.min(1, p)).toFixed(3));
  },
  message(text) {
    const message = document.getElementById('ldMsg');
    if (message) message.textContent = text;
  },
  fail() { window.dispatchEvent(new Event('hideaway:unavailable')); },
  ready(onEnter) {
    try {
      onEnter(true); // Entry defaults to audio on; the island respects saved mute choices.
      window.dispatchEvent(new Event('hideaway:entered'));
      const root = el();
      if (root) {
        root.inert = true;
        root.classList.add('gone');
        setTimeout(() => root.remove(), 500);
      }
    } catch (error) {
      console.error(error);
      loader.fail();
    }
  },
};
