// Kurgu: filmin her karesi yalnızca t'nin (0…20 sn) fonksiyonudur.
// Bu sayede ileri/geri sarma ve ağır çekim birebir aynı kareleri verir.
export const DURATION = 20;

export const CHAPTERS = [
  { t: 0, name: 'Tanıtım' },
  { t: 4, name: 'Ayrılma' },
  { t: 9, name: 'Mekanizma' },
  { t: 13, name: 'Birleşme' },
  { t: 17, name: 'Final' },
];

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, t) => { const x = clamp01((t - a) / (b - a)); return x * x * x * (x * (x * 6 - 15) + 10); };

/* Kamera anahtarları
   x,y,z: bakış noktası | az,el: yörünge açıları | d: uzaklık
   sx: kadrajın yatay kaydırılması | ap: diyafram (alan derinliği) | fo: netlik kaydırma */
const KEYS = [
  { t: 0,    x: 0,    y: 0,    z: 6,    az: -0.15, el: 0.05,  d: 106, sx: 0.2,  ap: 0.016, fo: -4 },
  { t: 1.5,  x: 0,    y: 0.5,  z: 6,    az: -0.72, el: 0.13,  d: 92,  sx: 0.06, ap: 0.026, fo: -8 },
  { t: 3.0,  x: 0,    y: 0,    z: 5,    az: -0.3,  el: 0.2,   d: 116, sx: 0,    ap: 0.016, fo: -6 },
  { t: 4.4,  x: 0,    y: 0,    z: 8,    az: 0.45,  el: 0.2,   d: 148, sx: 0,    ap: 0.01,  fo: -4 },
  { t: 6.4,  x: 1,    y: 1,    z: 24,   az: 0.98,  el: 0.22,  d: 205, sx: 0,    ap: 0.007, fo: 0 },
  { t: 8.4,  x: 1,    y: 1,    z: 31,   az: 1.12,  el: 0.19,  d: 208, sx: 0,    ap: 0.008, fo: 0 },
  { t: 10.0, x: 1.2,  y: 4.2,  z: 42.5, az: 0.86,  el: 0.17,  d: 35,  sx: 0,    ap: 0.05,  fo: 0 },
  { t: 11.5, x: 1.8,  y: -5.6, z: 13.5, az: 1.08,  el: -0.09, d: 31,  sx: 0,    ap: 0.05,  fo: 0 },
  { t: 12.8, x: -2.6, y: -7.6, z: 27.5, az: 0.7,   el: -0.11, d: 32,  sx: 0,    ap: 0.05,  fo: 0 },
  { t: 14.0, x: 0,    y: -1,   z: 28,   az: 0.76,  el: 0.02,  d: 122, sx: 0,    ap: 0.016, fo: 0 },
  { t: 15.3, x: 0,    y: 0,    z: 20,   az: 0.62,  el: 0.15,  d: 176, sx: 0,    ap: 0.008, fo: 0 },
  { t: 17.0, x: 0,    y: 0,    z: 6,    az: 0.26,  el: 0.1,   d: 134, sx: 0.1,  ap: 0.01,  fo: -4 },
  { t: 18.6, x: 0,    y: 0,    z: 6,    az: 0.05,  el: 0.05,  d: 111, sx: 0.2,  ap: 0.012, fo: -4 },
  { t: 20,   x: 0,    y: 0,    z: 6,    az: -0.15, el: 0.05,  d: 106, sx: 0.2,  ap: 0.016, fo: -4 },
];
const CHANNELS = ['x', 'y', 'z', 'az', 'el', 'd', 'sx', 'ap', 'fo'];

// Periyodik, monoton kübik enterpolasyon: aşım ve sıçrama yok, döngü noktasında hız sürekli.
const curves = Object.fromEntries(CHANNELS.map((c) => {
  const n = KEYS.length - 1;
  const v = KEYS.map((k) => (c === 'd' ? Math.log(k.d) : k[c]));
  const h = [], s = [], m = [];
  for (let i = 0; i < n; i++) { h[i] = KEYS[i + 1].t - KEYS[i].t; s[i] = (v[i + 1] - v[i]) / h[i]; }
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, w1 = 2 * h[i] + h[p], w2 = h[i] + 2 * h[p];
    m[i] = s[p] * s[i] <= 0 ? 0 : (w1 + w2) / (w1 / s[p] + w2 / s[i]);
  }
  m[n] = m[0];
  return [c, { v, h, m }];
}));

function sample(c, i, u) {
  const { v, h, m } = curves[c], u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * h[i] * m[i + 1];
}

export const WIND_TEETH = 46; // bir filmde ratchet çarkı tam bir tur kurulur

export function film(t) {
  let i = 0;
  while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
  const u = (t - KEYS[i].t) / (KEYS[i + 1].t - KEYS[i].t);
  const cam = {};
  for (const c of CHANNELS) cam[c] = sample(c, i, u);
  cam.d = Math.exp(cam.d);

  const explode = t < 13 ? clamp01((t - 4) / 4.8) : 1 - clamp01((t - 13) / 3.9);
  return {
    cam,
    explode,
    explodeView: ss(3.6, 7.4, t) * (1 - ss(14, 17, t)),
    level: ss(0.1, 2.9, t) * (1 - ss(18.9, 20, t)),
    sweep: t < 10 ? clamp01((t - 0.25) / 3.6) : clamp01((t - 16.7) / 2.7),
    sweepEnv: 0.5 * (ss(0, 3.4, t) - ss(3.4, 7.5, t)),
    macro: ss(8.2, 10, t) * (1 - ss(12.8, 14.6, t)),
    wind: WIND_TEETH * ss(7.2, 15, t),
    title: ss(17.35, 18.3, t) * (1 - ss(19.2, 19.85, t)),
    slogan: ss(17.95, 18.8, t) * (1 - ss(19.15, 19.8, t)),
    titleSpread: ss(17.2, 19.9, t),
  };
}
