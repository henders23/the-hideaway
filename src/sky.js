// Sky: one colour function shared by the dome, the sea's reflection and the light on the models.
// Values are linear and were read off the approved concept frame (zenith #011b98, 9 deg up #0045b7, horizon #0586d9).
import * as THREE from 'three';
import { makeCloudBaker } from './clouds3d.js';

export const SKY_GLSL = /* glsl */ `
  uniform vec3 uSunDir;
  vec3 skyColor(vec3 d) {
    float e = degrees(asin(clamp(d.y, 0.0, 1.0)));
    vec3 c = vec3(0.0016 * exp(-e / 5.0), 0.004 + 0.234 * exp(-pow(e / 6.0, 1.5)), 0.20 + 0.494 * exp(-pow(e / 11.0, 1.2)));
    float mu = max(dot(normalize(d), uSunDir), 0.0);
    float az = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz)), 0.0);
    c += vec3(0.055, 0.105, 0.035) * exp(-e / 7.0) * az * az;              // paler horizon under the sun
    c += vec3(0.85, 0.90, 1.0) * (0.10 * pow(mu, 6.0) + 0.55 * pow(mu, 48.0)); // wide glare round the sun
    return c;
  }
`;

export function makeSky(sunDir) {
  const uniforms = { uSunDir: { value: sunDir }, uLift: { value: new THREE.Vector3(0, 0, 0) } };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = viewMatrix * vec4(mat3(modelMatrix) * position + cameraPosition, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: `precision highp float; varying vec3 vDir; uniform vec3 uLift; ${SKY_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        float mu = max(dot(d, uSunDir), 0.0);
        c += vec3(1.0, 0.97, 0.9) * (smoothstep(0.99955, 0.99985, mu) * 40.0 + pow(mu, 900.0) * 6.0);
        c = mix(vec3(0.002, 0.13, 0.50), c, smoothstep(-0.002, 0.0, d.y)); // below the horizon: deep water, so the sea has no far edge
        gl_FragColor = vec4(c + uLift, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  dome.frustumCulled = false; dome.renderOrder = -10;
  return { dome, mat };
}

// The clouds stand on the horizon all the way round. Each is a flat card that faces the middle of the lagoon,
// carrying the picture of a real cloud volume made in clouds3d.js and lit from where the sun is for that card.
const RING = [ // kind, seed, azimuth (deg from -z, + toward +x), width (m), base lift (m), picture width (px)
  [0, 11, -8, 2150, 20, 1024], [1, 23, 20, 1900, 20, 1024], [2, 37, 43, 2500, 20, 1024],
  [3, 41, 72, 1900, 30, 768], [0, 53, 99, 2100, 20, 512], [1, 67, 128, 1700, 30, 320], [2, 71, 160, 2300, 20, 320],
  [3, 83, -37, 1800, 30, 896], [1, 97, -63, 1700, 20, 768], [2, 101, -96, 2300, 30, 320], [0, 113, -131, 2100, 20, 320], [3, 127, -165, 1900, 30, 320],
];
const DIST = 5200;

function cloudMaterial(t, fade) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uMap: { value: t }, uOpacity: { value: 1 }, uFade: { value: fade } },
    vertexShader: 'varying vec2 vUv; varying float vY; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp float; uniform sampler2D uMap; uniform float uOpacity, uFade; varying vec2 vUv; varying float vY;
      void main(){ vec4 t = texture2D(uMap, vUv) * smoothstep(0.0, uFade, vY) * uOpacity; gl_FragColor = t; }`, // the picture is already colour x coverage
  });
}

export async function makeClouds(renderer, sunDir, onProgress = () => {}) {
  const group = new THREE.Group(), baker = makeCloudBaker(renderer), cards = [], deg = THREE.MathUtils.radToDeg;
  for (let i = 0; i < RING.length; i++) {
    const [kind, seed, azDeg, width, lift, px] = RING[i], az = THREE.MathUtils.degToRad(azDeg);
    // the sun in this card's own frame: x to the card's right, z back toward the lagoon
    const sunLocal = new THREE.Vector3(sunDir.x * Math.cos(az) + sunDir.z * Math.sin(az), sunDir.y, -sunDir.x * Math.sin(az) + sunDir.z * Math.cos(az));
    const { texture, aspect } = baker.bake(kind, seed, sunLocal, px), h = width * aspect;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, h), cloudMaterial(texture, 26));
    m.position.set(Math.sin(az) * DIST, h / 2 + lift, -Math.cos(az) * DIST); m.lookAt(0, m.position.y, 0);
    m.renderOrder = -5; group.add(m);
    cards.push({ texture, azDeg, width, lift, h });
    onProgress((i + 1) / RING.length);
    await new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = res; c.port2.postMessage(0); }); // let the page breathe between clouds
  }
  baker.dispose();

  // the same ring unrolled into a strip (azimuth -180..180 across, 0..28 degrees up): what rippled water mirrors
  const PW = 4096, PH = 256, pano = new THREE.WebGLRenderTarget(PW, PH, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  { const ps = new THREE.Scene(), pc = new THREE.OrthographicCamera(-180, 180, 28, 0, -1, 1);
    for (const c of cards) {
      const daz = 2 * deg(Math.atan(c.width / 2 / DIST)), e0 = deg(Math.atan(c.lift / DIST)), e1 = deg(Math.atan((c.lift + c.h) / DIST)), pm = cloudMaterial(c.texture, deg(26 / DIST));
      for (const wrap of [-360, 0, 360]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(daz, e1 - e0), pm); m.position.set(c.azDeg + wrap, (e0 + e1) / 2, 0); ps.add(m); }
    }
    const prev = renderer.getRenderTarget(), ca = renderer.getClearAlpha(), cc = renderer.getClearColor(new THREE.Color());
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(pano); renderer.clear(); renderer.render(ps, pc);
    renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca); }
  const state = { pano: pano.texture, drift: 0 };
  // a very slow drift along the horizon: the whole ring turns about one degree a minute
  group.userData.update = (t) => { group.rotation.y = -t * 0.00028; state.drift = THREE.MathUtils.radToDeg(t * 0.00028); };
  return { group, state };
}

// Light for the models: the sky above, bright water and sand below, a soft white lift for the bounce off clouds and sea.
export function makeEnvironment(renderer, sunDir, clouds) {
  const scene = new THREE.Scene();
  const { dome, mat } = makeSky(sunDir);
  mat.uniforms.uLift.value.set(0.27, 0.30, 0.29);
  dome.scale.setScalar(9000); scene.add(dome);
  const below = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.30, 0.46, 0.46), side: THREE.BackSide }));
  scene.add(below);
  const home = clouds ? clouds.parent : null; if (clouds) scene.add(clouds); // borrow the real ring for this one picture
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.01, 1, 20000);
  pmrem.dispose();
  if (clouds) { if (home) home.add(clouds); else scene.remove(clouds); }
  return rt.texture;
}
