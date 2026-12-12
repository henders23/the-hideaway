import * as THREE from 'three';

export const HOST_SPOT = Object.freeze({ x: 3.2, z: 38.6 });
const UP = new THREE.Vector3(0, 1, 0);
const TAU = 2 * Math.PI;

// Original procedural illustration; no photo, texture or model download.
export function makeLandingHost({ groundY, spawn, pavilion, reducedMotion }) {
  const root = new THREE.Group(); root.name = 'Paul · Landing host';
  root.position.set(HOST_SPOT.x, groundY, HOST_SPOT.z);
  const body = new THREE.Group(); root.add(body);
  body.rotation.y = Math.atan2(spawn.x - HOST_SPOT.x, spawn.z - HOST_SPOT.z);
  const aim = new THREE.Vector3(pavilion.x - HOST_SPOT.x, 0, pavilion.z - HOST_SPOT.z)
    .normalize().applyAxisAngle(UP, -body.rotation.y);

  const paint = (color, glow = .13) => new THREE.MeshStandardMaterial({ color, roughness: .88, emissive: color, emissiveIntensity: glow });
  const skin = paint(0xe5ad84), cheek = paint(0xb67562), hair = paint(0x503422);
  const shirt = paint(0x151a20, .31), denim = paint(0x325879), seam = paint(0x55779a);
  const shoe = paint(0x242b30), rubber = paint(0xb5b5a7), metal = paint(0x323337, .3);
  const eyes = paint(0x372a25, .35), mouth = paint(0x733c38), teeth = paint(0xf5e6d3);
  const sphere = new THREE.SphereGeometry(1, 12, 8);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const marker = new THREE.Vector3(), unit = new THREE.Vector3();
  function form(parent, geometry, material, x, y, z, sx, sy, sz) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); parent.add(mesh);
    return mesh;
  }
  const oval = (parent, mat, ...a) => form(parent, sphere, mat, ...a);
  const bar = (parent, mat, ...a) => form(parent, box, mat, ...a);
  const limb = (parent, mat) => form(parent, cylinder, mat, 0, 0, 0, 1, 1, 1);
  function bone(mesh, from, to, radius) {
    marker.subVectors(to, from);
    mesh.position.copy(from).addScaledVector(marker, .5);
    mesh.scale.set(radius, marker.length(), radius);
    mesh.quaternion.setFromUnitVectors(UP, unit.copy(marker).normalize());
  }
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const paintCurve = (parent, mat, points, thickness) => {
    const obj = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 9, thickness, 5, false), mat);
    parent.add(obj); return obj;
  };

  // Contact shadow is intentionally local and does not affect island collision.
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.33, 16), new THREE.MeshBasicMaterial({
    color: 0x283637, transparent: true, opacity: .18, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .013; shadow.scale.set(1, .61, 1); root.add(shadow);

  oval(body, denim, 0, .855, -.006, .163, .109, .108);
  for (const side of [-1, 1]) {
    const x = side * .088;
    const hip = v(x, .865, -.004), knee = v(x * 1.18, .504, .019), ankle = v(x * 1.43, .121, -.008);
    bone(limb(body, denim), hip, knee, .066);
    oval(body, denim, knee.x, knee.y, knee.z, .064, .072, .062);
    bone(limb(body, denim), knee, ankle, .056);
    bar(body, seam, x * 1.44, .138, .035, .085, .023, .035);
    const foot = oval(body, shoe, x * 1.45, .069, .044, .081, .059, .144);
    foot.rotation.y = side * .13;
    const sole = oval(body, rubber, x * 1.45, .035, .049, .084, .021, .144);
    sole.rotation.y = side * .13;
  }
  const tee = new THREE.CylinderGeometry(.204, .153, .451, 10, 1);
  form(body, tee, shirt, 0, 1.101, 0, 1, 1, .56);
  oval(body, shirt, 0, 1.316, .004, .199, .05, .111);
  oval(body, skin, 0, 1.362, .011, .057, .087, .062);

  const head = new THREE.Group(); head.name = 'oval face'; body.add(head); head.position.set(0, 1.543, .018);
  oval(head, skin, 0, .008, 0, .119, .153, .104);
  oval(head, skin, 0, -.066, .019, .101, .08, .088);
  for (const side of [-1, 1]) {
    oval(head, skin, side * .119, -.012, .007, .022, .041, .027);
    oval(head, cheek, side * .127, -.012, .025, .009, .022, .007);
    oval(head, eyes, side * .052, .021, .101, .009, .012, .005);
    oval(head, teeth, side * .052 - .002, .025, .105, .003, .003, .003);
    const brow = bar(head, hair, side * .049, .047, .102, .042, .005, .007); brow.rotation.z = side * -.105;
    const cx = .052 * side;
    for (const y of [.043, -.004]) bar(head, metal, cx, y, .111, .083, .0045, .006);
    for (const x of [cx - .0415, cx + .0415]) bar(head, metal, x, .0195, .111, .0045, .05, .006);
    const sidepiece = bar(head, metal, side * .097, .030, .059, .004, .005, .104);
    sidepiece.rotation.y = side * -.19;
  }
  bar(head, metal, 0, .026, .114, .027, .004, .007);
  oval(head, skin, 0, -.010, .104, .025, .037, .029);
  oval(head, skin, 0, -.036, .113, .028, .015, .022);
  paintCurve(head, mouth, [v(-.043,-.052,.092),v(-.022,-.068,.101),v(0,-.074,.104),v(.024,-.068,.101),v(.043,-.052,.092)], .0048);
  paintCurve(head, teeth, [v(-.024,-.059,.101),v(0,-.066,.108),v(.025,-.059,.101)], .0024);

  // Angled scalp rings: short hair, visible forehead and receding temples.
  const capVerts = [], capIndices = [], n = 16, rings = 6;
  for (let a = 0; a <= rings; a++) for (let i = 0; i <= n; i++) {
    const theta = i * TAU / n;
    const facing = Math.cos(theta);
    const temple = Math.pow(Math.abs(Math.sin(theta)), 2) * Math.max(0, facing);
    const bottom = 1.70 - .66 * Math.max(0, facing) - .55 * temple;
    const polar = a / rings * bottom;
    capVerts.push(.122 * Math.sin(polar) * Math.sin(theta), .012 + .157 * Math.cos(polar), .106 * Math.sin(polar) * Math.cos(theta));
  }
  for (let a = 0; a < rings; a++) for (let i = 0; i < n; i++) {
    const j = a*(n+1)+i, next = j+n+1;
    capIndices.push(j,next,j+1,j+1,next,next+1);
  }
  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(capVerts, 3));
  cap.setIndex(capIndices); cap.computeVertexNormals();
  head.add(new THREE.Mesh(cap, hair));

  function arm(side) {
    const shoulder = v(side*.19, 1.302, .004);
    const sleevecap = oval(body, shirt, ...shoulder.toArray(), .061, .06, .06);
    const sleeve = limb(body, shirt), upper = limb(body, skin), fore = limb(body, skin);
    const elbow = oval(body, skin, 0,0,0,.035,.035,.035);
    const hand = oval(body, skin, 0,0,0,.032,.053,.027);
    const finger = limb(body, skin); finger.visible = false;
    const fingerTip = oval(body, skin, 0,0,0,.013,.012,.013); fingerTip.visible = false;
    return { shoulder, sleevecap, sleeve, upper, fore, elbow, hand, finger, fingerTip, joint:v(0,0,0), wrist:v(0,0,0), tmp:v(0,0,0), axis:v(0,0,0) };
  }
  const left = arm(-1), right = arm(1);
  right.hand.name = 'waving hand'; left.finger.name = 'pointing index';
  function pose(a, elbow, wrist, pointing = false) {
    a.tmp.copy(a.shoulder).lerp(elbow, .38);
    bone(a.sleeve, a.shoulder, a.tmp, .055);
    bone(a.upper, a.tmp, elbow, .033);
    bone(a.fore, elbow, wrist, .027);
    a.elbow.position.copy(elbow);
    a.axis.subVectors(wrist, elbow).normalize();
    a.hand.position.copy(wrist).addScaledVector(a.axis, .02);
    a.hand.quaternion.setFromUnitVectors(UP, a.axis);
    a.finger.visible = a.fingerTip.visible = pointing;
    if (pointing) {
      a.tmp.copy(wrist).addScaledVector(aim, .042); a.tmp.y += .021;
      a.fingerTip.position.copy(a.tmp).addScaledVector(aim, .066);
      bone(a.finger, a.tmp, a.fingerTip.position, .012);
    }
  }
  const at = (t, min, max) => THREE.MathUtils.smoothstep(t, min, max);
  let began = null;
  function update(time) {
    const t = began === null ? 0 : Math.max(0, time - began);
    const wave = reducedMotion ? 0 : (at(t, .18, .95) * (1 - at(t, 2.7, 3.5)));
    const flutter = Math.sin(t * 12) * .049 * wave;
    right.joint.set(.257 + .079 * wave, 1.077 + .205 * wave, .031 + .035 * wave);
    right.wrist.set(.290 + .094 * wave + flutter, .872 + .625 * wave, .067 + .053 * wave);
    pose(right, right.joint, right.wrist);
    const point = reducedMotion ? 1 : at(t, 3.0, 4.05);
    left.joint.set(-.249 - .11 * point, 1.075 + .156 * point, .022 + .096 * point);
    left.wrist.set(-.279, .877, .056).lerp(
      left.axis.copy(left.joint).addScaledVector(aim, .232), point
    );
    pose(left, left.joint, left.wrist, point > .94);
    head.rotation.z = reducedMotion ? 0 : -.13 * wave;
    head.rotation.y = -.14 * point;
  }
  update(0);
  return { root, start(time) { began = time; update(time); }, update };
}
