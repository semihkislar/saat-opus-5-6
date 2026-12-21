// Karanlık ürün stüdyosu: softbox'lardan oluşan HDR çevre, hareketli ışık şeritleri, gölge ışığı.
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { rng } from './materials.js';

const TAU = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;

function buildEnvironment(renderer) {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0b0a0a, side: THREE.BackSide }));
  s.add(room);
  const panel = (x, y, z, w, h, r, g, b) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color.setRGB(r, g, b);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(0, 18, 4, 20, 9, 7, 6.7, 6.2);          // tepe softbox
  panel(-17, 3, 7, 3.4, 22, 9, 8.8, 8.6);       // sol uzun şerit
  panel(17, 4, 5, 2.6, 22, 7.5, 6.6, 5.3);      // sağ sıcak şerit
  panel(-7, 9, 17, 8, 5, 3.6, 3.5, 3.4);        // ön üst dolgu
  panel(9, -5, 17, 9, 3, 1.3, 1.1, 0.85);       // ön alt dolgu
  panel(5, 5, 19, 1.0, 13, 5, 4.8, 4.5);        // ön ince çizgi
  panel(-12, 4, -15, 3, 17, 7, 5.2, 3.2);       // arka altın kontur
  panel(13, 2, -14, 4, 15, 5, 5, 5.3);          // arka soğuk kontur
  panel(0, -18, 2, 15, 5, 0.8, 0.62, 0.42);     // yerden yansıma
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.012, 0.1, 100).texture;
  pm.dispose();
  s.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return tex;
}

export function createStudio(renderer, scene, materials, M) {
  RectAreaLightUniformsLib.init();
  const env = buildEnvironment(renderer);
  const envRotation = new THREE.Euler();
  for (const m of materials) {
    m.envMap = env;
    m.envMapRotation = envRotation; // ortak nesne: bütün yansımalar birlikte döner
  }

  scene.fog = new THREE.Fog(0x000000, 230, 560);

  const key = new THREE.DirectionalLight(0xfff1dd, 1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 4.5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.05;
  key.shadow.camera.near = 20;
  key.shadow.camera.far = 420;
  scene.add(key, key.target);

  const rim = new THREE.DirectionalLight(0xffc585, 1);
  rim.position.set(60, 25, -70);
  scene.add(rim);

  // Metal üzerinde gezen fiziksel ışık şeritleri
  const stripA = new THREE.RectAreaLight(0xfff6ea, 0, 5, 130);
  const stripB = new THREE.RectAreaLight(0xffb868, 0, 4, 90);
  scene.add(stripA, stripB);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(700, 64), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -60;
  floor.receiveShadow = true;
  scene.add(floor);

  // Havada asılı ince altın tozu
  const N = 170, r = rng(91), seeds = [], pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    seeds.push([(r() - 0.5) * 190, (r() - 0.5) * 100, (r() - 0.35) * 150, r() * TAU, 1 + Math.floor(r() * 2), 1.5 + r() * 4]);
  }
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: new THREE.CanvasTexture(c), color: 0xffcf92, size: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  function update(t, f) {
    const L = f.level, w = (TAU * t) / 20;
    // 20 saniyede tam kapanan yansıma salınımı
    envRotation.set(0.12 * Math.sin(w), 0.62 * Math.sin(w * 2) + f.sweepEnv, 0);
    for (const m of materials) m.envMapIntensity = m.userData.env * lerp(0.012, 1.0, L);

    const cz = lerp(4, 30, f.explodeView);
    key.position.set(-55, 105, cz + 95);
    key.target.position.set(0, 0, cz);
    key.intensity = 2.3 * L;
    const ext = lerp(46, 92, f.explodeView), cam = key.shadow.camera;
    if (Math.abs(cam.right - ext) > 0.01) {
      cam.left = cam.bottom = -ext;
      cam.right = cam.top = ext;
      cam.updateProjectionMatrix();
    }
    rim.intensity = 1.6 * L + 0.08;

    stripA.position.set(lerp(-95, 95, f.sweep), 14, 68);
    stripA.lookAt(0, 0, 4);
    stripA.intensity = 34 * Math.sin(Math.PI * f.sweep) ** 1.4;

    const o = (t - 9) / 5;
    stripB.position.set(lerp(-40, 62, o), 34, cz + 34);
    stripB.lookAt(0, 0, cz - 8);
    stripB.intensity = 13 * f.macro;

    for (let i = 0; i < N; i++) {
      const [x, y, z, ph, k, a] = seeds[i];
      pos[i * 3] = x + Math.sin(w * k + ph) * a;
      pos[i * 3 + 1] = y + Math.cos(w * k + ph * 1.7) * a;
      pos[i * 3 + 2] = z + Math.sin(w + ph * 2.3) * a;
    }
    dustGeo.attributes.position.needsUpdate = true;
    dustMat.opacity = 0.3 * L;
  }

  return { update };
}
