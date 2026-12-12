import * as THREE from 'three';

export const HOST_SPOT = Object.freeze({ x: 3.2, z: 38.6 });
const HEIGHT = 1.72, ASPECT = 360 / 583;
const FOOT_X = .42, FOOT_Y = 5 / 583;
const WAVE_UNTIL = 1.45; // one greeting on arrival, not a looping gesture

// A world-anchored illustration, not a 3D model. The host's feet stay planted when
// the camera turns or the paired images are reversed to point toward the Cove.
export function makeLandingHost({ groundY, pavilion, camera, reducedMotion, loader = new THREE.TextureLoader() }) {
  const root = new THREE.Group();
  root.name = 'Paul · Illustrated landing host';
  root.position.set(HOST_SPOT.x, groundY, HOST_SPOT.z);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(.28, 24),
    new THREE.MeshBasicMaterial({ color: 0x263538, transparent: true, opacity: .16, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .016;
  shadow.scale.set(1, .48, 1);
  shadow.visible = false;
  root.add(shadow);

  const material = new THREE.SpriteMaterial({ transparent: true, alphaTest: .065, depthWrite: false, toneMapped: false });
  const illustration = new THREE.Sprite(material);
  illustration.name = 'Two-pose guide illustration';
  illustration.position.y = .006;
  illustration.scale.set(HEIGHT * ASPECT, HEIGHT, 1);
  illustration.center.set(FOOT_X, FOOT_Y);
  illustration.visible = false;
  root.add(illustration);

  const art = { wave: null, point: null };
  const loadArt = (pose) => {
    loader.load(`./guide/guide-${pose}.webp`, texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const reversed = texture.clone();
      reversed.repeat.x = -1; reversed.offset.x = 1;
      reversed.needsUpdate = true;
      art[pose] = { normal: texture, reversed };
    }, undefined, () => { /* the other pose or the text welcome still works */ });
  };
  loadArt('wave'); loadArt('point');

  let began = null, mirror = false;
  function update(time) {
    if (began === null) return; // never show the wave behind the entry panel
    const c = camera.position;
    const hx = HOST_SPOT.x - c.x, hz = HOST_SPOT.z - c.z;
    const dx = pavilion.x - c.x, dz = pavilion.z - c.z;
    const size = Math.hypot(hx, hz) * Math.hypot(dx, dz);
    // XZ signed bearing relative to the host, independent of looking around.
    const side = size > .1 ? (hx * dz - hz * dx) / size : 0;
    if (side > .08) mirror = false;
    else if (side < -.08) mirror = true;

    const pose = reducedMotion || time - began >= WAVE_UNTIL ? 'point' : 'wave';
    const pair = art[pose] || art[pose === 'point' ? 'wave' : 'point'];
    if (!pair) return;
    const map = mirror ? pair.reversed : pair.normal;
    if (!material.map) material.needsUpdate = true;
    material.map = map;
    illustration.center.x = mirror ? 1 - FOOT_X : FOOT_X;
    illustration.visible = shadow.visible = true;
  }

  return { root, start(time) { began = time; update(time); }, update };
}
