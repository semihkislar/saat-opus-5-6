// Prosedürel PBR malzeme kütüphanesi. Bütün yüzey dokuları kodla hesaplanır.
import * as THREE from 'three';

const TAU = Math.PI * 2;

// Tekrarlanabilir rastgelelik: her açılışta aynı saat üretilir.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// fn(x, y) -> [nx, ny] eğimi; sonuç teğet uzayı normal haritasıdır.
function normalTexture(size, fn) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [nx, ny] = fn(x, y);
      const k = 1 / Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * k * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * k * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((k * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function withRepeat(tex, rx, ry, rotation = 0) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.rotation = rotation;
  t.needsUpdate = true;
  return t;
}

// U yönünde uzanan ince fırça izleri
function brushedTexture() {
  const N = 512, r = rng(11), h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const base = r() - 0.5;
    for (let x = 0; x < N; x++) h[y * N + x] = base * 0.7;
    for (let k = 0; k < 7; k++) {
      const start = Math.floor(r() * N), len = 40 + Math.floor(r() * 300), amp = (r() - 0.5) * 0.9;
      for (let j = 0; j < len; j++) h[y * N + ((start + j) % N)] += amp * Math.sin((Math.PI * j) / len);
    }
  }
  return normalTexture(N, (x, y) => [0, h[y * N + x] * 0.17]);
}

// Merkezden halkalanan torna izi (dişliler, kadran)
function concentricTexture() {
  const N = 1024, r = rng(23), rings = new Float32Array(N);
  for (let i = 0; i < N; i++) rings[i] = r() - 0.5;
  return normalTexture(N, (x, y) => {
    const dx = x - N / 2 + 0.5, dy = y - N / 2 + 0.5, d = Math.hypot(dx, dy);
    const i = Math.min(N - 2, Math.floor(d)), f = d - i;
    const v = (rings[i] * (1 - f) + rings[i + 1] * f) * 0.2;
    return [(dx / d) * v, (dy / d) * v];
  });
}

// Côtes de Genève
function genevaTexture() {
  const N = 512, stripes = 4, r = rng(37), lines = new Float32Array(N);
  for (let i = 0; i < N; i++) lines[i] = r() - 0.5;
  return normalTexture(N, (x, y) => {
    const u = ((x / N) * stripes) % 1;
    const arc = Math.floor(y + Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2)) * 26) % N;
    return [(u - 0.5) * 0.42, lines[arc] * 0.12];
  });
}

// Perlage: üst üste binen dairesel taşlama noktaları
function perlageTexture() {
  const N = 512, cells = 6, step = N / cells, R = step * 0.78;
  return normalTexture(N, (x, y) => {
    let nx = 0, ny = 0;
    const cx = Math.floor(x / step), cy = Math.floor(y / step);
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const dx = x - (i + 0.5) * step, dy = y - (j + 0.5) * step, d = Math.hypot(dx, dy);
        if (d < R && d > 0.01) {
          const v = Math.sin(d * 1.25) * 0.13 + (d / R) * 0.16;
          nx = (dx / d) * v;
          ny = (dy / d) * v;
        }
      }
    }
    return [nx, ny];
  });
}

function dialTexture() {
  const S = 2048, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), mm = S / 34; // kadran yarıçapı 17 mm
  g.fillStyle = '#17171a';
  g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  g.strokeStyle = '#c99a55';
  g.lineWidth = 0.05 * mm;
  for (const r of [12.55, 15.95]) {
    g.beginPath(); g.arc(0, 0, r * mm, 0, TAU); g.stroke();
  }
  for (let i = 0; i < 300; i++) {
    const a = (i / 300) * TAU, minute = i % 5 === 0, five = i % 25 === 0;
    g.save();
    g.rotate(a);
    g.fillStyle = five ? '#f0c987' : minute ? '#d8d2c6' : '#77726a';
    const w = (five ? 0.2 : minute ? 0.1 : 0.045) * mm, len = (five ? 0.75 : minute ? 0.6 : 0.36) * mm;
    g.fillRect(-w / 2, -16.75 * mm, w, len);
    g.restore();
  }
  g.fillStyle = '#d9b071';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${0.62 * mm}px Cinzel, serif`;
  const text = 'CALIBRE  A·01';
  [...text].forEach((ch, i) => {
    g.save();
    g.rotate(-(i - (text.length - 1) / 2) * 0.05 + 0.262);
    g.fillText(ch, 0, 14.35 * mm);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function plateTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 232;
  const g = c.getContext('2d');
  g.fillStyle = '#0d0d0f';
  g.fillRect(0, 0, 1024, 232);
  g.strokeStyle = '#b98a49';
  g.lineWidth = 5;
  g.strokeRect(18, 18, 988, 196);
  g.fillStyle = '#f3cd8d';
  g.font = '122px Cinzel, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const word = 'AETERNA', gap = 24;
  const widths = [...word].map((ch) => g.measureText(ch).width);
  let x = 512 - (widths.reduce((a, b) => a + b, 0) + gap * (word.length - 1)) / 2;
  [...word].forEach((ch, i) => {
    g.fillText(ch, x + widths[i] / 2, 122);
    x += widths[i] + gap;
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createMaterials() {
  const brushed = brushedTexture();
  const rings = concentricTexture();
  const geneva = genevaTexture();
  const perlage = perlageTexture();
  const all = [];

  // env: malzemenin stüdyo yansımalarından aldığı pay
  const std = (o, env = 1) => { const m = new THREE.MeshStandardMaterial({ metalness: 1, ...o }); m.userData.env = env; all.push(m); return m; };
  const phy = (o, env = 1) => { const m = new THREE.MeshPhysicalMaterial(o); m.userData.env = env; all.push(m); return m; };
  const n = (v) => new THREE.Vector2(v, v);

  const M = {
    // Kasa: torna UV'si (u çevre boyunca)
    caseTi: phy({ color: 0x9a9691, metalness: 1, roughness: 0.36, normalMap: withRepeat(brushed, 5, 1.5), normalScale: n(1), anisotropy: 0.55 }, 1),
    // Düz parçalar: UV milimetre cinsinden
    flatTi: phy({ color: 0x9a9691, metalness: 1, roughness: 0.36, normalMap: withRepeat(brushed, 1 / 16, 1 / 9), normalScale: n(1), anisotropy: 0.5 }, 1),
    polishedTi: std({ color: 0xb9b5af, roughness: 0.13 }, 1),
    darkTi: std({ color: 0x2b2a2c, roughness: 0.34 }, 0.9),
    steel: std({ color: 0xcfd0d2, roughness: 0.15 }, 0.95),
    steelRing: std({ color: 0xb8b7b6, roughness: 0.27, normalMap: rings, normalScale: n(1) }, 0.95),
    gold: std({ color: 0xf0b566, roughness: 0.14 }, 1),
    goldSatin: std({ color: 0xe6aa5e, roughness: 0.3, normalMap: withRepeat(brushed, 1 / 8, 1 / 5) }, 1),
    brass: std({ color: 0xdfa950, roughness: 0.27, normalMap: rings, normalScale: n(1.1) }, 0.9),
    brassPlain: std({ color: 0xd9a24c, roughness: 0.24 }, 0.85),
    plate: std({ color: 0x55524f, roughness: 0.3, normalMap: withRepeat(perlage, 1 / 11, 1 / 11) }, 0.7),
    bridge: std({ color: 0x77736f, roughness: 0.28, normalMap: withRepeat(geneva, 1 / 11, 1 / 11, 0.62) }, 0.85),
    bridgeDark: std({ color: 0x3b393a, roughness: 0.27, normalMap: withRepeat(geneva, 1 / 11, 1 / 11, 0.62) }, 0.95),
    blued: std({ color: 0x2a4a9e, roughness: 0.2, emissive: 0x03060f }, 1.3),
    spring: std({ color: 0xa9aaae, roughness: 0.2 }, 0.9),
    ruby: phy({ color: 0xb0082c, metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0x3a0008, ior: 1.77 }, 1.1),
    rubber: std({ color: 0x0b0b0c, metalness: 0, roughness: 0.7 }, 0.4),
    black: std({ color: 0x030303, metalness: 0, roughness: 0.85 }, 0.2),
    dial: std({ color: 0xffffff, map: dialTexture(), metalness: 0.45, roughness: 0.42, normalMap: rings, normalScale: n(0.7) }, 0.9),
    logo: std({ color: 0xffffff, map: plateTexture(), metalness: 0.5, roughness: 0.36, emissive: 0x2a2118 }, 0.8),
    // Safir cam: ekran uzayında gerçek zamanlı kırılma
    sapphire: phy({
      color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, thickness: 1.7, ior: 1.77, dispersion: 0.35,
      specularIntensity: 0.55, attenuationColor: new THREE.Color(0xeef4ff), attenuationDistance: 60, depthWrite: false,
    }, 0.42),
    glassThin: phy({ color: 0xdfe8f2, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.055, depthWrite: false }, 0.5),
    floor: std({ color: 0x141312, metalness: 0.2, roughness: 0.62 }, 0.12),
  };
  return { M, all };
}
