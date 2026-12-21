// Sinema zinciri: MSAA HDR render → temas gölgesi (AO) → bokeh → bloom → renk/film
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;

const common = /* glsl */`
varying vec2 vUv;
uniform sampler2D tColor, tDepth;
uniform vec2 uRes, uClip;
float lin(vec2 uv) {
  float d = texture2D(tDepth, uv).r;
  return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x));
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const aoShader = common + /* glsl */`
uniform float uProj, uLevel;
void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  float z = lin(vUv), c = 1.0 / z, ao = 1.0;
  if (z < 420.0) {
    // Karşılıklı örnek çiftleri: düz yüzeyler birbirini götürür, yalnızca girintiler kararır.
    float rad = clamp(1.9 * uProj / z, 2.0, 70.0), occ = 0.0, n = ign(gl_FragCoord.xy) * 3.14159;
    for (int i = 0; i < 8; i++) {
      float a = n + float(i) * 2.39996, r = rad * (float(i) + 0.6) / 8.0;
      vec2 o = vec2(cos(a), sin(a)) * r / uRes;
      float dz = ((1.0 / lin(vUv + o) + 1.0 / lin(vUv - o)) * 0.5 - c) * z * z;
      occ += smoothstep(0.03, 0.55, dz) * (1.0 - smoothstep(2.0, 5.0, dz));
    }
    ao = 1.0 - 0.72 * occ / 8.0;
  }
  col *= ao;
  // Stüdyo fonunda sıcak, yumuşak bir ışık halesi
  vec2 q = (vUv - vec2(0.5, 0.54)) * vec2(1.25, 1.5);
  float halo = exp(-dot(q, q) * 5.5);
  col += vec3(0.026, 0.0205, 0.0155) * halo * uLevel * smoothstep(230.0, 560.0, z);
  gl_FragColor = vec4(col, 1.0);
}`;

const dofShader = common + /* glsl */`
uniform float uFocus, uAperture, uMax;
float coc(float z) { return min(uAperture * abs(z - uFocus) / z, uMax) * uRes.y; }
void main() {
  vec3 col = min(textureLod(tColor, vUv, 0.0).rgb, 24.0);
  float z0 = lin(vUv), c0 = coc(z0), R = c0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854 + 0.3, f = (i % 2 == 0) ? 0.45 : 0.9;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * f * uMax * uRes.y / uRes;
    float z = lin(uv), c = coc(z);
    if (z > z0) c = min(c, c0 * 2.0);
    R = max(R, c);
  }
  if (R > 0.6) {
    float tot = 1.0, lod = clamp(log2(R * 0.23), 0.0, 2.2), n = ign(gl_FragCoord.xy) * 0.9;
    for (int i = 1; i <= 60; i++) {
      float r = sqrt(float(i) / 60.0) * R, a = float(i) * 2.39996 + n;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r / uRes;
      vec3 s = min(textureLod(tColor, uv, lod).rgb, 24.0);
      float z = lin(uv), c = coc(z);
      if (z > z0) c = min(c, c0 * 2.0);
      float m = smoothstep(r - 1.0, r + 1.0, c);
      col += mix(col / tot, s, m);
      tot += 1.0;
    }
    col /= tot;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const gradeShader = common + /* glsl */`
uniform float uTime, uExposure;
vec3 aces(vec3 v) {
  const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  v = A * v;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(B * v, 0.0, 1.0);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 d = vUv - 0.5;
  float r2 = dot(d, d);
  vec2 ca = d * r2 * 0.0045; // çok hafif lens renk sapması
  vec3 c = vec3(texture2D(tColor, vUv + ca).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv - ca).b);
  c *= 1.0 - smoothstep(0.12, 0.62, r2) * 0.62;
  c = aces(c * uExposure / 0.6);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c * vec3(0.985, 0.995, 1.02), c * vec3(1.025, 1.0, 0.965), smoothstep(0.05, 0.6, l));
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (hash(gl_FragCoord.xy + floor(uTime * 24.0) * 17.31) - 0.5) * 0.016;
  gl_FragColor = vec4(c, 1.0);
}`;

export function createPost(renderer) {
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const opts = { type: THREE.HalfFloatType, depthBuffer: false };
  const rtScene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
  const rtAO = new THREE.WebGLRenderTarget(1, 1, { ...opts, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const rtDof = new THREE.WebGLRenderTarget(1, 1, opts);
  const uRes = { value: new THREE.Vector2() }, uClip = { value: new THREE.Vector2() }, tDepth = { value: depth };

  const make = (fragmentShader, tex, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tColor: { value: tex }, tDepth, uRes, uClip, ...uniforms },
  }));
  const ao = make(aoShader, rtScene.texture, { uProj: { value: 1 }, uLevel: { value: 1 } });
  const dof = make(dofShader, rtAO.texture, { uFocus: { value: 100 }, uAperture: { value: 0.01 }, uMax: { value: 0.0165 } });
  const grade = make(gradeShader, rtDof.texture, { uTime: { value: 0 }, uExposure: { value: 0.92 } });
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.26, 0.62, 1.15);

  return {
    setSize(w, h) {
      rtScene.setSize(w, h);
      rtAO.setSize(w, h);
      rtDof.setSize(w, h);
      bloom.setSize(w, h);
      uRes.value.set(w, h);
    },
    render(scene, camera, { focus, aperture, level, time }) {
      uClip.value.set(camera.near, camera.far);
      ao.material.uniforms.uProj.value = uRes.value.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
      ao.material.uniforms.uLevel.value = level;
      dof.material.uniforms.uFocus.value = focus;
      dof.material.uniforms.uAperture.value = aperture;
      grade.material.uniforms.uTime.value = time;

      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);
      renderer.setRenderTarget(rtAO);
      ao.render(renderer);
      renderer.setRenderTarget(rtDof);
      dof.render(renderer);
      bloom.render(renderer, null, rtDof, 0, false);
      renderer.setRenderTarget(null);
      grade.render(renderer);
    },
  };
}
