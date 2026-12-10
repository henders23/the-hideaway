// The picture's last steps, kept cheap: the scene is drawn once into a half-float sheet; the brightest whites are
// blurred at a quarter of the size for a soft glow; one final pass smooths edges, adds the glow, applies the tone
// curve (Khronos PBR Neutral, which keeps saturated colour) and writes sRGB.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function makePost(renderer) {
  const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const sceneRT = new THREE.WebGLRenderTarget(4, 4, { ...opts, depthBuffer: true });
  const b1 = new THREE.WebGLRenderTarget(4, 4, opts), b2 = new THREE.WebGLRenderTarget(4, 4, opts);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad);
  const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });

  const bright = mat(`precision highp float; uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.0, -1.0)).rgb
             + texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.0, 1.0)).rgb;
      c = min(c * 0.25, vec3(6.0));
      float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.5, l), 1.0);
    }`, { tDiffuse: { value: sceneRT.texture }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.95 } });

  const blur = mat(`precision highp float; uniform sampler2D tDiffuse; uniform vec2 uStep; varying vec2 vUv;
    void main(){ // 13-texel gaussian in 7 fetches (pairs taken between texels)
      vec3 c = texture2D(tDiffuse, vUv).rgb * 0.1964825501511404;
      c += (texture2D(tDiffuse, vUv + uStep * 1.411764705882353).rgb + texture2D(tDiffuse, vUv - uStep * 1.411764705882353).rgb) * 0.2969069646728344;
      c += (texture2D(tDiffuse, vUv + uStep * 3.2941176470588234).rgb + texture2D(tDiffuse, vUv - uStep * 3.2941176470588234).rgb) * 0.09447039785044732;
      c += (texture2D(tDiffuse, vUv + uStep * 5.176470588235294).rgb + texture2D(tDiffuse, vUv - uStep * 5.176470588235294).rgb) * 0.010381362401148057;
      gl_FragColor = vec4(c, 1.0);
    }`, { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2() } });

  const grade = mat(`precision highp float;
    uniform sampler2D tDiffuse, tBloom; uniform float uExposure, uSat, uAA, uBloom; uniform vec2 uTexel; varying vec2 vUv;
    vec3 neutral(vec3 c) {
      float x = min(c.r, min(c.g, c.b));
      float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
      c -= offset;
      float peak = max(c.r, max(c.g, c.b));
      if (peak < 0.76) return c;
      float d = 0.24, newPeak = 1.0 - d * d / (peak + d - 0.76);
      c *= newPeak / peak;
      float g = 1.0 - 1.0 / (0.15 * (peak - newPeak) + 1.0);
      return mix(c, vec3(newPeak), g);
    }
    float L(vec3 c) { float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); } // cheap, bounded brightness for finding edges
    void main(){
      vec3 m = texture2D(tDiffuse, vUv).rgb;
      if (uAA > 0.5) {
        vec3 nw = texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, 1.0)).rgb, ne = texture2D(tDiffuse, vUv + uTexel * vec2(1.0, 1.0)).rgb;
        vec3 sw = texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, -1.0)).rgb, se = texture2D(tDiffuse, vUv + uTexel * vec2(1.0, -1.0)).rgb;
        float lm = L(m), lnw = L(nw), lne = L(ne), lsw = L(sw), lse = L(se);
        float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
        if (lmax - lmin > max(0.02, lmax * 0.09)) {
          vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
          float red = max((lnw + lne + lsw + lse) * 0.03, 1.0 / 128.0);
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -6.0, 6.0) * uTexel;
          vec3 a = 0.5 * (texture2D(tDiffuse, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(tDiffuse, vUv - dir * 0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);
          float lb = L(b);
          m = (lb < lmin || lb > lmax) ? a : b;
        }
      }
      m += texture2D(tBloom, vUv).rgb * uBloom;
      vec3 c = neutral(max(m, 0.0) * uExposure);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = clamp(mix(vec3(l), c, uSat), 0.0, 1.0);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); // a hair of noise so the sky's ramp never bands
      gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
    }`, { tDiffuse: { value: sceneRT.texture }, tBloom: { value: b1.texture }, uExposure: { value: 1 }, uSat: { value: 1 }, uAA: { value: 1 }, uBloom: { value: 0.5 }, uTexel: { value: new THREE.Vector2() } });

  let bw = 1, bh = 1, bloomOn = true;
  function setSize(w, h) { // device pixels
    sceneRT.setSize(w, h); bw = Math.max(2, Math.round(w / 4)); bh = Math.max(2, Math.round(h / 4)); b1.setSize(bw, bh); b2.setSize(bw, bh);
    bright.uniforms.uTexel.value.set(1 / w, 1 / h); grade.uniforms.uTexel.value.set(1 / w, 1 / h);
  }
  const pass = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(qs, cam); };
  function render(scene, camera) {
    renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
    if (bloomOn) {
      pass(bright, b1);
      blur.uniforms.tDiffuse.value = b1.texture; blur.uniforms.uStep.value.set(1 / bw, 0); pass(blur, b2);
      blur.uniforms.tDiffuse.value = b2.texture; blur.uniforms.uStep.value.set(0, 1 / bh); pass(blur, b1);
    }
    pass(grade, null);
  }
  return { setSize, render, grade, bright, set bloom(v) { bloomOn = v; if (!v) grade.uniforms.uBloom.value = 0; } };
}
