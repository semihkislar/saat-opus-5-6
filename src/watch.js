// AETERNA Calibre A·01 — tamamı kodla modellenmiş iskelet saat.
// Birim: milimetre. +Z kadran yönü, +Y saat 12 yönü.
import * as THREE from 'three';
import { toCreasedNormals, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smoother = (x) => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };

/* ───────────── Geometri yardımcıları ───────────── */

// Pahlı ekstrüzyon; z = 0 düzlemine ortalanır.
function ex(shape, depth, bevel = 0.06, { seg = 28, crease = true, steps = 2 } = {}) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(depth - 2 * bevel, 0.001), bevelEnabled: bevel > 0, bevelThickness: bevel,
    bevelSize: bevel, bevelOffset: -bevel, bevelSegments: steps, curveSegments: seg,
  });
  g.translate(0, 0, bevel - depth / 2);
  return crease ? toCreasedNormals(g, 0.55) : g;
}

// Profil (r, z) saat yönünün tersine verilir.
function lathe(profile, seg = 144, crease = 0.5) {
  const g = new THREE.LatheGeometry(profile.map(([r, z]) => V2(r, z)), seg);
  g.rotateX(Math.PI / 2);
  return toCreasedNormals(g, crease);
}
const ring = (r0, r1, z0, z1, b = 0.05, seg = 96) => lathe([
  [r0, z0 + b], [r0 + b, z0], [r1 - b, z0], [r1, z0 + b], [r1, z1 - b], [r1 - b, z1], [r0 + b, z1], [r0, z1 - b], [r0, z0 + b],
], seg);

function cyl(r, h, seg = 28, rTop = r) {
  const g = new THREE.CylinderGeometry(rTop, r, h, seg);
  g.rotateX(Math.PI / 2);
  return g;
}

function uvDisk(g, R) {
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * R) + 0.5, p.getY(i) / (2 * R) + 0.5);
  return g;
}

const disc = (r) => new THREE.Shape().absarc(0, 0, r, 0, TAU, false);
const hole = (x, y, r) => new THREE.Path().absarc(x, y, r, 0, TAU, true);

// Kollu tekerlek boşlukları
function spokeHoles(rIn, rOut, count, width) {
  const holes = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU, b = ((i + 1) / count) * TAU;
    const o = Math.asin(width / 2 / rOut), n = Math.asin(Math.min(0.95, width / 2 / rIn));
    const p = new THREE.Path();
    p.absarc(0, 0, rOut, a + o, b - o, false);
    p.absarc(0, 0, rIn, b - n, a + n, true);
    p.closePath();
    holes.push(p);
  }
  return holes;
}

// Sikloid benzeri dişli profili; 0 numaralı dişin merkezi +X yönündedir.
function gearShape(Z, m) {
  const r = (Z * m) / 2, pitch = TAU / Z, pts = [];
  const prof = [[-0.31, -1.15], [-0.245, 0], [-0.185, 0.55], [-0.07, 0.95], [0.07, 0.95], [0.185, 0.55], [0.245, 0], [0.31, -1.15]];
  for (let i = 0; i < Z; i++) {
    for (const [f, h] of prof) {
      const a = (i + f) * pitch, q = r + h * m;
      pts.push(V2(Math.cos(a) * q, Math.sin(a) * q));
    }
  }
  return new THREE.Shape(pts);
}

function gearGeo(Z, m, thick, { spokes = 0, rIn = 0.9, rim = 0.75, sw = 0.5, bore = 0 } = {}) {
  const s = gearShape(Z, m), r = (Z * m) / 2;
  if (spokes) s.holes.push(...spokeHoles(rIn, r - m * 1.15 - rim, spokes, sw));
  if (bore) s.holes.push(hole(0, 0, bore));
  return uvDisk(ex(s, thick, Math.min(0.035, m * 0.2), { crease: false, steps: 1, seg: 20 }), r + m);
}

function roundedPoly(pts, rad) {
  const s = new THREE.Shape(), n = pts.length;
  const P = pts.map(([x, y]) => V2(x, y));
  for (let i = 0; i < n; i++) {
    const p = P[i], a = P[(i + n - 1) % n], b = P[(i + 1) % n];
    const da = p.distanceTo(a), db = p.distanceTo(b), r = Math.min(rad, da * 0.45, db * 0.45);
    const s0 = p.clone().lerp(a, r / da), s1 = p.clone().lerp(b, r / db);
    if (i === 0) s.moveTo(s0.x, s0.y); else s.lineTo(s0.x, s0.y);
    s.quadraticCurveTo(p.x, p.y, s1.x, s1.y);
  }
  s.closePath();
  return s;
}

function taperCapsule(x1, y1, r1, x2, y2, r2) {
  const d = Math.hypot(x2 - x1, y2 - y1), base = Math.atan2(y2 - y1, x2 - x1), b = Math.acos((r1 - r2) / d);
  const s = new THREE.Shape();
  s.absarc(x1, y1, r1, base + b, base - b + TAU, false);
  s.absarc(x2, y2, r2, base - b, base + b, false);
  s.closePath();
  return s;
}

// Yarıklı ve gerçek diş profilli vida. z = 0 başın oturma yüzeyidir.
function screwGeo(R, H, sr, sl) {
  const w = R * 0.26, a0 = Math.asin(w / 2 / R), parts = [];
  const base = cyl(R, H * 0.5, 36).toNonIndexed();
  base.translate(0, 0, H * 0.25);
  parts.push(base);
  for (const rot of [0, Math.PI]) {
    const s = new THREE.Shape();
    s.absarc(0, 0, R, a0, Math.PI - a0, false);
    s.closePath();
    const g = ex(s, H * 0.5, Math.min(0.06, H * 0.12), { seg: 20 });
    g.translate(0, 0, H * 0.75);
    g.rotateZ(rot);
    parts.push(g);
  }
  const prof = [[0, -sl], [sr * 0.7, -sl]], pitch = Math.max(0.28, sl / 14);
  for (let z = -sl + 0.05; z < -pitch * 0.6; z += pitch) prof.push([sr * 0.78, z], [sr, z + pitch * 0.5]);
  prof.push([sr * 0.78, 0]);
  parts.push(lathe(prof, 20, 0.35));
  return mergeGeometries(parts.map((g) => { g.clearGroups(); return g; }), false);
}

// Dikdörtgen kesitli spiral yay; update(θ) iç ucu döndürür (nefes alma).
function spiralSpring({ r0, r1, turns, w, h, seg, pow = 1 }) {
  const n = seg + 1, pos = new Float32Array(n * 24), nor = new Float32Array(n * 24), idx = [];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  for (let i = 0; i < seg; i++) {
    for (let f = 0; f < 4; f++) {
      const a = i * 8 + f * 2, b = a + 1, c = a + 8, d = b + 8;
      idx.push(a, b, c, b, d, c);
    }
  }
  geo.setIndex(idx);
  const update = (theta) => {
    for (let i = 0; i < n; i++) {
      const s = i / seg, phi = s * TAU * turns + theta * (1 - s), r = r0 + (r1 - r0) * Math.pow(s, pow);
      const c = Math.cos(phi), q = Math.sin(phi), ri = r - w / 2, ro = r + w / 2, z = h / 2;
      const o = i * 24;
      const put = (k, rad, zz, nx, ny, nz) => {
        const j = o + k * 3;
        pos[j] = c * rad; pos[j + 1] = q * rad; pos[j + 2] = zz;
        nor[j] = nx; nor[j + 1] = ny; nor[j + 2] = nz;
      };
      put(0, ri, z, 0, 0, 1); put(1, ro, z, 0, 0, 1);
      put(2, ro, z, c, q, 0); put(3, ro, -z, c, q, 0);
      put(4, ro, -z, 0, 0, -1); put(5, ri, -z, 0, 0, -1);
      put(6, ri, -z, -c, -q, 0); put(7, ri, z, -c, -q, 0);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  };
  update(0);
  geo.computeBoundingSphere();
  geo.boundingSphere.radius *= 1.3;
  return { geo, update };
}

/* ───────────── Kavrama kinematiği ─────────────
   φ yönünde komşu iki dişlide, A'nın dişi B'nin boşluğuna denk gelir. */
const mesh = (thA, zA, zB, phi) => phi + Math.PI - Math.PI / zB + (zA / zB) * (phi - thA);

/* ───────────── Saatin kurulumu ───────────── */

export function createWatch(M) {
  const root = new THREE.Group();
  const parts = [];
  const D_MAX = 90, D_MIN = -40;

  // Bir geometri + malzemeden çocuk mesh
  const put = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Bağımsız parça kaydı. D: eksen boyunca açılma mesafesi.
  // Dıştaki katman daima önce hareket eder; böylece açılma sırası hiçbir an bozulmaz
  // ve katmanlar birbirinin içinden geçmez. Birleşme aynı fonksiyonun tersidir.
  const add = (D, x = 0, y = 0, z = 0, { moves = [], turns = 0 } = {}) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    root.add(g);
    const s = D >= 0 ? (1 - D / D_MAX) * 0.45 : (1 - D / D_MIN) * 0.45;
    const list = D ? [{ v: V3(0, 0, D), s, e: s + 0.5 }, ...moves] : moves;
    parts.push({ obj: g, rest: g.position.clone(), moves: list, turns, spin: g.rotation.z });
    return g;
  };

  /* — Hareket planı (yerleşim) — */
  const BAR = V2(-4.49, 6.41);                                   // zemberek tamburu
  const thB = Math.atan2(BAR.y, BAR.x);
  const phi3 = -3 * Math.PI / 180, T3 = V2(Math.cos(phi3) * 6, Math.sin(phi3) * 6);
  const phiE = -58 * Math.PI / 180, ESC = V2(Math.cos(phiE) * 7.04, Math.sin(phiE) * 7.04);
  const phiF = 195 * Math.PI / 180, fd = V2(Math.cos(phiF), Math.sin(phiF));
  const FORK = ESC.clone().addScaledVector(fd, 3.46);
  const BAL = ESC.clone().addScaledVector(fd, 7.6);
  const CW = V2(8.2, 0);                                         // kurma çarkı
  const IDL = (() => {                                           // ara çark: iki çemberin kesişimi
    const u = BAR.clone().sub(CW), D = u.length();
    u.divideScalar(D);
    const a = (6.6 * 6.6 - 8.6 * 8.6 + D * D) / (2 * D), h = Math.sqrt(6.6 * 6.6 - a * a);
    return V2(CW.x + u.x * a + u.y * h, CW.y + u.y * a - u.x * h);
  })();
  const phiRI = Math.atan2(IDL.y - BAR.y, IDL.x - BAR.x), phiIC = Math.atan2(CW.y - IDL.y, CW.x - IDL.x);
  const phiM = 175 * Math.PI / 180, MIN = V2(Math.cos(phiM) * 3, Math.sin(phiM) * 3);

  /* ═════ KASA ═════ */
  const caseMid = add(-16);
  put(caseMid, lathe([[17.2, -0.5], [20.5, -0.5], [21.3, 0.5], [21.5, 1.6], [21.5, 7], [21.1, 8.5], [17.2, 8.5], [17.2, -0.5]], 192, 0.4), M.caseTi);
  put(caseMid, ring(21.2, 21.72, 7.05, 7.45, 0.08, 192), M.gold); // ince altın kuşak
  const yz = new THREE.Matrix4().makeBasis(V3(0, 1, 0), V3(0, 0, 1), V3(1, 0, 0));
  const lugGeo = ex(roundedPoly([[17.6, -0.4], [24.6, -0.6], [26.4, 0.2], [26.4, 2.9], [21.8, 7.7], [17.6, 7.7]], 0.7), 23.4, 0.45, { seg: 10, steps: 3 });
  lugGeo.applyMatrix4(yz);
  for (const r of [0, Math.PI]) put(caseMid, lugGeo, [M.polishedTi, M.flatTi]).rotation.z = r;
  const guard = [[20.3, 3.9], [24, 3.9], [23.6, 5.5], [20.2, 9.6], [18.9, 9]];
  const guardGeo = ex(roundedPoly(guard, 0.6), 6, 0.4, { steps: 3 });
  const guardGeo2 = ex(roundedPoly(guard.map(([x, y]) => [x, -y]).reverse(), 0.6), 6, 0.4, { steps: 3 });
  put(caseMid, guardGeo, [M.flatTi, M.polishedTi], 0, 0, 4.6);
  put(caseMid, guardGeo2, [M.flatTi, M.polishedTi], 0, 0, 4.6);
  const tube = put(caseMid, ring(0.62, 1.55, 0, 1.6, 0.1, 40), M.polishedTi, 21, 0, 5);
  tube.rotation.y = Math.PI / 2;
  const bore = put(caseMid, cyl(1.2, 0.05), M.black, 21.55, 0, 5);
  bore.rotation.y = Math.PI / 2;

  const holder = add(-8);
  put(holder, ring(15.62, 17.1, 0, 8.5, 0.2, 160), M.darkTi);
  put(holder, ring(15.62, 16.1, 8.5, 8.62, 0.04, 160), M.gold);

  // Arka kapak
  const backGasket = add(-23);
  put(backGasket, ring(17.6, 18.2, -0.55, -0.4, 0.04), M.rubber);
  const back = add(-30);
  put(back, lathe([[13.2, -1.85], [13.6, -2.1], [19.2, -2.1], [20.2, -1.3], [20.2, -0.58], [13.2, -0.58], [13.2, -1.85]], 160, 0.4), M.caseTi);
  put(back, ring(12.9, 13.3, -1.9, -1.1, 0.08, 120), M.gold);
  const backGlass = put(back, cyl(13.1, 0.8, 96), M.glassThin, 0, 0, -1.4);
  backGlass.castShadow = false;
  const backScrew = screwGeo(0.8, 0.35, 0.4, 2.2);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    const s = add(-38 - (i % 2) * 2, Math.cos(a) * 16.6, Math.sin(a) * 16.6, -2.1, { turns: 5 });
    put(s, backScrew, M.steel);
    s.rotation.set(Math.PI, 0, a);
    parts.at(-1).spin = a;
  }

  // Bezel, cam ve altın halka
  const bezel = add(74);
  put(bezel, lathe([[17.3, 8.56], [21.45, 8.56], [21.6, 8.75], [21.6, 9.4], [20.7, 11.1], [20.5, 11.2], [18.22, 11.2], [18.22, 10.9], [17.3, 10.9], [17.3, 8.56]], 192, 0.35), M.caseTi);
  const goldRing = add(78);
  put(goldRing, ring(17.62, 18.18, 10.95, 11.75, 0.16, 160), M.gold);
  const bezScrew = screwGeo(0.72, 0.3, 0.38, 2.9);
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * TAU, x = Math.cos(a) * 19.4, y = Math.sin(a) * 19.4;
    put(bezel, ring(0.76, 0.98, 11.17, 11.26, 0.03, 32), M.gold, x, y);
    const s = add(80 + (i % 3) * 1.4, x, y, 11.2, { turns: 6 });
    put(s, bezScrew, M.steel);
    s.rotation.z = a + 0.4;
    parts.at(-1).spin = a + 0.4;
  }
  const gasket = add(84.5);
  put(gasket, ring(16.98, 17.5, 11.03, 11.17, 0.04), M.rubber);
  const crystal = add(90);
  const cg = put(crystal, lathe([[0, 11.2], [16.9, 11.2], [17.45, 11.4], [17.45, 11.9], [17.1, 12.25], [14, 12.6], [10, 12.85], [5, 12.97], [0, 13]], 160, 0.35), M.sapphire);
  cg.castShadow = cg.receiveShadow = false;

  const rehaut = add(69);
  put(rehaut, lathe([[16.3, 9.24], [17.15, 9.24], [17.15, 11], [16.98, 11], [16.3, 9.7], [16.3, 9.24]], 160, 0.4), M.darkTi);

  // Kurma kolu ve mili: önce kendi ekseninde dışarı çekilir, sonra kurma katmanıyla hizalı yükselir
  const crownHolder = add(36, 22.8, 0, 5, { moves: [{ v: V3(30, 0, 0), s: 0, e: 0.28 }] });
  const crown = new THREE.Group();
  crownHolder.add(crown);
  crownHolder.rotation.y = Math.PI / 2;
  {
    const pts = [];
    for (let i = 0; i < 432; i++) {
      const a = (i / 432) * TAU, r = 3.05 + 0.17 * Math.pow(Math.abs(Math.cos(a * 18)), 0.7);
      pts.push(V2(Math.cos(a) * r, Math.sin(a) * r));
    }
    put(crown, ex(new THREE.Shape(pts), 2.7, 0.3, { steps: 3 }), [M.flatTi, M.polishedTi], 0, 0, 1.55);
    put(crown, ring(2.1, 2.55, 2.85, 3.08, 0.08, 72), M.gold);
    put(crown, cyl(2.1, 0.2, 60), M.darkTi, 0, 0, 2.9);
    // A amblemi
    const A = new THREE.Shape([[-1.15, -1], [-0.8, -1], [-0.45, -0.25], [0.45, -0.25], [0.8, -1], [1.15, -1], [0.18, 1.2], [-0.18, 1.2]].map(([x, y]) => V2(x, y)));
    A.holes.push(new THREE.Path([V2(-0.31, 0.05), V2(0, 0.8), V2(0.31, 0.05)]));
    put(crown, ex(A, 0.16, 0.04), M.gold, 0, 0, 3.05);
    put(crown, cyl(0.52, 13.4, 24), M.steel, 0, 0, -6.6);
    for (const z of [-12.4, -10, -5]) put(crown, cyl(0.6, 0.35, 24), M.steel, 0, 0, z);
  }

  /* ═════ BİLEZİK ═════ */
  const PITCH = 6.1, N = 11;
  const rows = [];
  let by = 26.7, bz = 1.1;
  for (let i = 0; i < N; i++) {
    const th = -THREE.MathUtils.lerp(25, 178, i / (N - 1)) * Math.PI / 180;
    rows.push({ y: by + Math.cos(th) * PITCH / 2, z: bz + Math.sin(th) * PITCH / 2, th, k: 1 - 0.24 * (i / (N - 1)) });
    by += Math.cos(th) * PITCH;
    bz += Math.sin(th) * PITCH;
  }
  const link = (w, len, t, b) => ex(roundedPoly([[-w / 2, -len / 2], [w / 2, -len / 2], [w / 2, len / 2], [-w / 2, len / 2]], 0.55), t, b, { seg: 6, steps: 3 });
  const linkDefs = [
    { g: link(6.5, 5.75, 2.7, 0.32), m: [M.flatTi, M.polishedTi], x: 8.0 },
    { g: link(6.5, 5.75, 2.7, 0.32), m: [M.flatTi, M.polishedTi], x: -8.0 },
    { g: link(0.95, 5.5, 2.95, 0.25), m: [M.gold, M.gold], x: 4.15 },
    { g: link(0.95, 5.5, 2.95, 0.25), m: [M.gold, M.gold], x: -4.15 },
    { g: link(7.0, 5.75, 3.1, 0.5), m: [M.polishedTi, M.polishedTi], x: 0 },
  ];
  for (const side of [1, -1]) {
    const half = add(-16, 0, 0, 0, { moves: [{ v: V3(0, side * 17, 0), s: 0.2, e: 0.75 }] });
    if (side < 0) half.rotation.z = parts.at(-1).spin = Math.PI;
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), ax = V3(1, 0, 0);
    for (const d of linkDefs) {
      const im = new THREE.InstancedMesh(d.g, d.m, N);
      rows.forEach((r, i) => im.setMatrixAt(i, mtx.compose(V3(d.x * r.k, r.y, r.z), q.setFromAxisAngle(ax, r.th), V3(r.k, 1, 1))));
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      half.add(im);
    }
  }
  const clasp = add(-34, 0, 0, bz);
  put(clasp, link(17.6, by * 2 - 0.5, 2.4, 0.5), [M.flatTi, M.polishedTi]);
  put(clasp, link(5, 5, 0.4, 0.1), M.gold, 0, 0, -1.35);

  /* ═════ KADRAN, İNDEKSLER, İBRELER ═════ */
  const dial = add(50);
  const dialShape = disc(17);
  dialShape.holes.push(hole(0, 0, 12.2));
  put(dial, uvDisk(ex(dialShape, 0.3, 0.05, { seg: 128 }), 17), [M.dial, M.gold], 0, 0, 9.05);
  const inner = put(dial, ring(12.0, 12.32, 9.1, 9.36, 0.07, 160), M.gold);
  inner.castShadow = true;

  const dialGlass = add(48);
  const dg = put(dialGlass, new THREE.RingGeometry(1.25, 12.15, 96, 1), M.glassThin, 0, 0, 8.92);
  dg.castShadow = dg.receiveShadow = false;
  put(dialGlass, ring(1.15, 1.35, 8.82, 9.02, 0.04, 48), M.gold);

  const plate = add(53);
  put(plate, ex(roundedPoly([[-4.4, 10.2], [4.4, 10.2], [4.4, 12.25], [-4.4, 12.25]], 0.25), 0.3, 0.06), [M.darkTi, M.gold], 0, 0, 9.36);
  const word = put(plate, new THREE.PlaneGeometry(8.4, 1.9), M.logo, 0, 11.225, 9.52);
  word.castShadow = false;

  const idxGeo = (w) => {
    const g = ex(roundedPoly([[-w / 2, -1.3], [w / 2, -1.3], [w * 0.38, 1.3], [-w * 0.38, 1.3]], 0.08), 0.52, 0.16, { seg: 4, steps: 1 });
    return g;
  };
  const idx1 = idxGeo(0.85), idx2 = idxGeo(0.72);
  for (let i = 0; i < 12; i++) {
    const a = -(i / 12) * TAU;
    const g = add(53 + (i % 4) * 0.6, -Math.sin(a) * 14.35, Math.cos(a) * 14.35, 9.45);
    g.rotation.z = parts.at(-1).spin = a + Math.PI;
    if (i === 0) { put(g, idx2, [M.goldSatin, M.gold], 0.55); put(g, idx2, [M.goldSatin, M.gold], -0.55); }
    else put(g, idx1, [M.goldSatin, M.gold]);
  }

  const handShape = (L, w, tail) => {
    const s = new THREE.Shape([V2(-w * 0.3, -tail), V2(w * 0.3, -tail), V2(w * 0.5, L * 0.62), V2(0.06, L), V2(-0.06, L), V2(-w * 0.5, L * 0.62)]);
    s.holes.push(new THREE.Path([V2(-w * 0.2, L * 0.24), V2(-w * 0.29, L * 0.6), V2(0, L * 0.83), V2(w * 0.29, L * 0.6), V2(w * 0.2, L * 0.24)]));
    return s;
  };
  const hourHand = add(57, 0, 0, 9.8);
  put(hourHand, ex(handShape(8.7, 1.75, 1.2), 0.22, 0.08), [M.goldSatin, M.gold]);
  put(hourHand, ring(0.6, 1.25, -0.14, 0.16, 0.05, 48), M.gold);
  const minuteHand = add(61, 0, 0, 10.24);
  put(minuteHand, ex(handShape(13.7, 1.35, 1.2), 0.2, 0.07), [M.goldSatin, M.gold]);
  put(minuteHand, ring(0.3, 1.05, -0.13, 0.15, 0.05, 48), M.gold);
  const secondHand = add(65, 0, 0, 10.66);
  put(secondHand, ex(new THREE.Shape([V2(-0.17, -4.2), V2(0.17, -4.2), V2(0.045, 15.4), V2(-0.045, 15.4)]), 0.12, 0.02, { steps: 1 }), M.polishedTi);
  put(secondHand, ring(0.32, 0.72, -0.09, 0.09, 0.04, 40), M.gold, 0, -4.4, 0);
  put(secondHand, cyl(0.62, 0.3, 40, 0.5), M.gold, 0, 0, 0.04);

  /* ═════ İBRE DİŞLİLERİ ═════ */
  const cannon = add(41, 0, 0, 7.5);
  put(cannon, gearGeo(12, 0.125, 0.6), M.steel);
  put(cannon, ring(0.24, 0.56, 0.3, 2.65, 0.04, 32), M.steel);
  const minuteWheel = add(43, MIN.x, MIN.y, 7.5);
  put(minuteWheel, gearGeo(36, 0.125, 0.24, { spokes: 4, rIn: 0.75, rim: 0.35, sw: 0.35 }), M.brass);
  put(minuteWheel, gearGeo(10, 0.12, 0.75), M.steel, 0, 0, 0.5);
  put(minuteWheel, cyl(0.2, 2.3), M.steel, 0, 0, 0);
  const hourWheel = add(45, 0, 0, 8.12);
  put(hourWheel, gearGeo(40, 0.12, 0.24, { spokes: 5, rIn: 1.15, rim: 0.35, sw: 0.32, bore: 0.62 }), M.brass);
  put(hourWheel, ring(0.62, 0.92, 0, 1.72, 0.04, 40), M.brassPlain);

  /* ═════ KURMA GRUBU ═════ */
  const Dw = 36;
  const ratchet = add(Dw, BAR.x, BAR.y, 6.7);
  put(ratchet, gearGeo(46, 0.2, 0.42, { spokes: 6, rIn: 1.6, rim: 1.0, sw: 0.75 }), M.steelRing);
  put(ratchet, ring(1.25, 1.55, 0.2, 0.32, 0.04, 48), M.gold);
  const idler = add(Dw, IDL.x, IDL.y, 6.7);
  put(idler, gearGeo(40, 0.2, 0.42, { spokes: 5, rIn: 1.35, rim: 0.85, sw: 0.6 }), M.brass);
  const crownWheel = add(Dw, CW.x, CW.y, 6.7);
  put(crownWheel, gearGeo(26, 0.2, 0.42, { spokes: 4, rIn: 1.05, rim: 0.55, sw: 0.5 }), M.steelRing);
  const windPinion = add(Dw, 10.8, 0, 5);
  windPinion.rotation.y = Math.PI / 2;
  const windSpin = new THREE.Group();
  windPinion.add(windSpin);
  put(windSpin, gearGeo(15, 0.2, 1.2, { bore: 0.62 }), M.steel);

  const wsG = screwGeo(1.0, 0.36, 0.45, 2.2);
  const ratchetScrew = add(39.5, BAR.x, BAR.y, 6.93, { turns: 4 });
  put(ratchetScrew, wsG, M.steel);
  for (const p of [IDL, CW]) {
    const s = add(39.5, p.x, p.y, 6.93, { turns: 4 });
    put(s, screwGeo(0.82, 0.34, 0.4, 1.7), M.steel);
    s.rotation.z = parts.at(-1).spin = 0.7 + p.x;
  }

  // Tırnak ve tırnak yayı
  const clickA = 200 * Math.PI / 180, clickP = V2(BAR.x + Math.cos(clickA) * 6.3, BAR.y + Math.sin(clickA) * 6.3);
  const clickT = V2(BAR.x + Math.cos(177 * Math.PI / 180) * 4.78, BAR.y + Math.sin(177 * Math.PI / 180) * 4.78);
  const click = add(Dw, clickP.x, clickP.y, 6.62);
  put(click, ex(taperCapsule(0, 0, 0.7, clickT.x - clickP.x, clickT.y - clickP.y, 0.13), 0.34, 0.06), M.polishedTi);
  put(click, screwGeo(0.48, 0.24, 0.25, 0.9), M.steel, 0, 0, 0.17);
  const clickSpring = add(Dw, 0, 0, 6.55);
  put(clickSpring, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    V3(-12.9, 4.3, 0), V3(-13.1, 5.2, 0), V3(-12.2, 6.3, 0), V3(-11, 6.1, 0), V3(-10.45, 5.35, 0),
  ]), 40, 0.09, 8), M.gold);
  put(clickSpring, cyl(0.32, 0.4), M.steel, -12.9, 4.3, 0);

  /* ═════ KÖPRÜLER ═════ */
  const pillar = (g, x, y, z0, z1, r = 0.9) => put(g, cyl(r, z1 - z0, 32), M.brassPlain, x, y, (z0 + z1) / 2);
  const bScrewG = screwGeo(0.75, 0.34, 0.38, 3.2);

  const trainBridge = add(26);
  const tbShape = roundedPoly([[-2, 0.6], [-1, 2.1], [4.5, 1.5], [8.4, 2.3], [11.2, 6.5], [13.4, 5.1], [9.7, 1.9], [9.7, -1.9], [13.3, -6.5], [11.5, -9.2], [5, -7.6], [3, -7.4], [2.4, -5.6], [4.6, -2.6], [0.8, -2], [-1.5, -1.5]].reverse(), 1);
  tbShape.holes.push(hole(0, 0, 0.85), hole(T3.x, T3.y, 0.72), hole(ESC.x, ESC.y, 0.72), hole(7.5, -4.5, 1.35), hole(9.7, -6.4, 0.95), hole(12.2, 5.5, 0.42), hole(11.8, -7.6, 0.42));
  put(trainBridge, ex(tbShape, 0.8, 0.16, { steps: 3 }), [M.bridge, M.gold], 0, 0, 5.9);
  pillar(trainBridge, 12.2, 5.5, 1.2, 5.5);
  pillar(trainBridge, 11.8, -7.6, 1.2, 5.5);

  const barrelBridge = add(26);
  const bbShape = roundedPoly([[-14, 3.4], [-12.4, 0.9], [-7.5, 2.2], [-3.5, 2.9], [0.2, 3.4], [4.2, 2.9], [6.3, 4.2], [10.3, 9.2], [8.9, 11], [4, 8.2], [1.6, 9.5], [1.6, 14.4], [-1, 14.4], [-4.6, 11.2], [-9.8, 8.6]], 0.9);
  bbShape.holes.push(hole(BAR.x, BAR.y, 0.95), hole(IDL.x, IDL.y, 0.42), hole(-12.6, 2.4, 0.42), hole(0.3, 13.4, 0.42), hole(9.1, 9.8, 0.42));
  put(barrelBridge, ex(bbShape, 0.8, 0.16, { steps: 3 }), [M.bridgeDark, M.gold], 0, 0, 5.9);
  put(barrelBridge, cyl(0.3, 0.25), M.steel, CW.x, CW.y, 5.6).visible = false;
  for (const [x, y] of [[-12.6, 2.4], [0.3, 13.4], [9.1, 9.8]]) pillar(barrelBridge, x, y, 1.2, 5.5);

  [[12.2, 5.5], [11.8, -7.6], [-12.6, 2.4], [0.3, 13.4], [9.1, 9.8]].forEach(([x, y], i) => {
    const s = add(30.5, x, y, 6.3, { turns: 6 });
    put(s, bScrewG, M.steel);
    s.rotation.z = parts.at(-1).spin = i * 1.13;
  });

  // Yakut taşlar ve altın şatonlar
  const chatonG = ring(0.46, 0.7, -0.34, 0.12, 0.05, 40);
  const rubyG = lathe([[0.13, -0.28], [0.47, -0.28], [0.47, 0.05], [0.38, 0.1], [0.2, 0.02], [0.13, -0.05], [0.13, -0.28]], 40, 0.4);
  const jewel = (g, x, y, z) => { put(g, chatonG, M.gold, x, y, z); put(g, rubyG, M.ruby, x, y, z); };
  for (const p of [T3, ESC]) jewel(add(28.3, p.x, p.y, 6.3), 0, 0, 0);

  /* ═════ BALANS GRUBU ═════ */
  const cock = add(33);
  const footD = V2(-10, -8.6);
  const cockShape = taperCapsule(footD.x, footD.y, 1.95, BAL.x, BAL.y, 1.35);
  cockShape.holes.push(hole(BAL.x, BAL.y, 0.75), hole(-10.35, -7.75, 0.4), hole(-9.95, -9.5, 0.4));
  put(cock, ex(cockShape, 0.8, 0.18, { seg: 40, steps: 3 }), [M.bridge, M.gold], 0, 0, 8);
  pillar(cock, footD.x, footD.y, 1.2, 7.6, 0.95);
  for (const [x, y, r] of [[-10.35, -7.75, 0.3], [-9.95, -9.5, 1.9]]) {
    const s = add(37, x, y, 8.4, { turns: 6 });
    put(s, screwGeo(0.66, 0.32, 0.34, 3), M.steel);
    s.rotation.z = parts.at(-1).spin = r;
  }
  const shock = add(35.5, BAL.x, BAL.y, 8.35);
  put(shock, ring(0.5, 0.73, -0.4, 0.14, 0.05, 40), M.gold);
  put(shock, cyl(0.5, 0.25, 40), M.ruby, 0, 0, -0.12);
  for (let i = 0; i < 3; i++) {
    const lyre = put(shock, ex(taperCapsule(0.1, 0, 0.07, 0.55, 0, 0.1), 0.06, 0.015, { seg: 8 }), M.gold, 0, 0, 0.06);
    lyre.rotation.z = (i / 3) * TAU;
  }

  const hairD = add(25, BAL.x, BAL.y, 6.95);
  const hair = spiralSpring({ r0: 0.55, r1: 2.75, turns: 9, w: 0.055, h: 0.3, seg: 640 });
  put(hairD, hair.geo, M.blued);
  put(hairD, cyl(0.16, 0.7), M.gold, 2.75, 0, 0.15);
  const collet = new THREE.Group();
  hairD.add(collet);
  put(collet, ring(0.26, 0.52, -0.2, 0.2, 0.04, 32), M.gold);

  const balance = add(19, BAL.x, BAL.y, 5.9);
  {
    const s = disc(4.85);
    s.holes.push(...spokeHoles(0.85, 4.15, 3, 0.62));
    put(balance, uvDisk(ex(s, 0.72, 0.09, { seg: 64 }), 4.85), [M.brass, M.gold]);
    const sg = cyl(0.2, 0.5, 16);
    sg.rotateY(Math.PI / 2); // eksen +X (radyal)
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * TAU, m = put(balance, sg, M.steel, Math.cos(a) * 4.95, Math.sin(a) * 4.95, 0);
      m.rotation.z = a;
    }
    put(balance, cyl(0.24, 5.9, 24), M.steel, 0, 0, -1.55);
    put(balance, cyl(0.75, 0.3, 32, 0.6), M.steel, 0, 0, 0.45);
    put(balance, cyl(0.95, 0.22, 36), M.steel, 0, 0, -1.4);        // plato
    // Plato parmağı: θ=0 iken çatala bakar
    const a = phiF + Math.PI;
    put(balance, cyl(0.13, 0.85, 16), M.ruby, Math.cos(a) * 0.74, Math.sin(a) * 0.74, -1.85);
  }

  /* ═════ DİŞLİ TRENİ — tek katman hâlinde kavramada kalır ═════ */
  const Dt = 9;
  const arbor = (g, z0, z1, r = 0.22) => {
    put(g, cyl(r, z1 - z0, 20), M.steel, 0, 0, (z0 + z1) / 2);
    put(g, cyl(r * 0.45, z1 - z0 + 0.7, 12), M.steel, 0, 0, (z0 + z1) / 2);
  };
  const centre = add(Dt);
  put(centre, gearGeo(80, 0.13333, 0.34, { spokes: 5, rIn: 1.2, rim: 0.65, sw: 0.55 }), M.brass, 0, 0, 1.75);
  put(centre, gearGeo(12, 0.145, 0.72), M.steel, 0, 0, 2.46);
  arbor(centre, 1.25, 2.8, 0.4);

  const third = add(Dt, T3.x, T3.y, 0);
  put(third, gearGeo(75, 0.14118, 0.3, { spokes: 5, rIn: 1.0, rim: 0.6, sw: 0.5 }), M.brass, 0, 0, 3.3);
  put(third, gearGeo(10, 0.13333, 0.66), M.steel, 0, 0, 1.76);
  arbor(third, 1.4, 5.7);

  const fourth = add(Dt);
  put(fourth, gearGeo(80, 0.16, 0.3, { spokes: 6, rIn: 1.2, rim: 0.7, sw: 0.5 }), M.brass, 0, 0, 4.9);
  put(fourth, gearGeo(10, 0.14118, 0.8), M.steel, 0, 0, 3.32);
  arbor(fourth, 2.95, 10.2, 0.2);

  const escape = add(Dt, ESC.x, ESC.y, 0);
  {
    const pts = [], prof = [[-10, 2.25], [-4.5, 2.6], [-2, 3], [0.6, 3.05], [1.6, 2.9], [-1.2, 2.55], [1, 2.25], [7, 2.25]];
    for (let i = 0; i < 15; i++) for (const [d, r] of prof) {
      const a = (i * 24 + d) * Math.PI / 180;
      pts.push(V2(Math.cos(a) * r, Math.sin(a) * r));
    }
    const s = new THREE.Shape(pts);
    s.holes.push(...spokeHoles(0.72, 1.9, 4, 0.36));
    const wheel = put(escape, uvDisk(ex(s, 0.28, 0.03, { crease: false, steps: 1 }), 3.05), M.steelRing, 0, 0, 3.9);
    // Kaçış dişi, kilit anında giriş paletine (φF + 30°) denk gelir
    const th0 = mesh(mesh(mesh(0, 80, 10, phi3), 75, 10, phi3 + Math.PI), 80, 8, phiE);
    wheel.rotation.z = phiF + Math.PI / 6 - th0;
    put(escape, gearGeo(8, 0.16, 0.8), M.steel, 0, 0, 4.9);
    arbor(escape, 1.4, 5.7, 0.2);
  }

  const fork = add(Dt, FORK.x, FORK.y, 3.9);
  {
    const up = [[3.25, -0.42], [3.7, -0.5], [3.7, -0.24], [3.36, -0.2], [3.36, 0.2], [3.7, 0.24], [3.7, 0.5], [3.25, 0.42], [2.9, 0.17], [0.55, 0.3], [0.2, 0.9], [-0.1, 1.95], [-0.6, 1.95], [-0.55, 1], [-0.52, 0]];
    const low = [[-0.55, -1], [-0.6, -1.95], [-0.1, -1.95], [0.2, -0.9], [0.55, -0.3], [2.9, -0.17]];
    put(fork, ex(new THREE.Shape([...up, ...low].map(([x, y]) => V2(x, y))), 0.34, 0.05), [M.steelRing, M.polishedTi]);
    for (const s of [1, -1]) put(fork, new THREE.BoxGeometry(0.95, 0.34, 0.46), M.ruby, -0.5, s * 1.52, 0);
    put(fork, cyl(0.16, 2.9, 20), M.steel, 0, 0, -0.95);
    put(fork, cyl(0.36, 0.42, 24), M.gold, 0, 0, 0);
  }
  const palletBridge = add(13);
  {
    const s = taperCapsule(1.6, -11.2, 0.95, FORK.x, FORK.y, 0.42);
    s.holes.push(hole(1.6, -11.2, 0.35));
    put(palletBridge, ex(s, 0.34, 0.09, { steps: 2 }), [M.bridge, M.gold], 0, 0, 4.44);
    pillar(palletBridge, 1.6, -11.2, 1.2, 4.27, 0.6);
    put(palletBridge, cyl(0.22, 0.12, 24), M.ruby, FORK.x, FORK.y, 4.62);
    const sc = add(16, 1.6, -11.2, 4.61, { turns: 5 });
    put(sc, screwGeo(0.6, 0.28, 0.3, 2.4), M.steel);
  }

  // Zemberek: önce trenle yükselir, sonra radyal ayrılır ve kendi ekseninde açılır
  const out = V3(Math.cos(thB) * 15, Math.sin(thB) * 15, 0);
  const barrelMoves = (dz) => [{ v: out, s: 0.72, e: 0.93 }, ...(dz ? [{ v: V3(0, 0, dz), s: 0.86, e: 1 }] : [])];
  const drum = add(Dt, BAR.x, BAR.y, 0, { moves: barrelMoves(0) });
  put(drum, lathe([[0.7, 2.36], [6.45, 2.36], [6.45, 4.3], [6.1, 4.3], [6.1, 2.6], [0.7, 2.6], [0.7, 2.36]], 128, 0.4), M.brassPlain);
  put(drum, gearGeo(96, 0.145, 0.3, { bore: 6.2 }), M.brass, 0, 0, 2.52);
  const msGrp = add(Dt, BAR.x, BAR.y, 3.45, { moves: barrelMoves(6) });
  const main = spiralSpring({ r0: 0.95, r1: 5.95, turns: 11, w: 0.13, h: 1.35, seg: 900, pow: 0.62 });
  put(msGrp, main.geo, M.spring);
  const cover = add(Dt, BAR.x, BAR.y, 0, { moves: barrelMoves(12) });
  {
    const s = disc(6.42);
    s.holes.push(...spokeHoles(1.5, 5.7, 5, 0.8), hole(0, 0, 0.72));
    put(cover, uvDisk(ex(s, 0.16, 0.04, { seg: 48 }), 6.42), M.brass, 0, 0, 4.39);
  }
  const barArbor = add(Dt, BAR.x, BAR.y, 0, { moves: barrelMoves(18) });
  put(barArbor, cyl(0.68, 4.2, 32), M.steel, 0, 0, 3.6);
  put(barArbor, cyl(0.42, 5.2, 24), M.steel, 0, 0, 3.85);
  put(barArbor, new THREE.BoxGeometry(0.95, 0.95, 0.75), M.steel, 0, 0, 6.05);

  /* ═════ ANA PLATİN ═════ */
  const mainplate = add(0);
  {
    const s = disc(15.5);
    const H = [[7.6, 5.4, 2.4], [3, 11, 1.95], [-10, -1, 3], [8.4, -5.4, 2.2], [7, -11, 1.65], [-2.2, 0.2, 1.1], [-6.6, -12.3, 1]];
    for (const [x, y, r] of H) s.holes.push(hole(x, y, r));
    for (let i = 0; i < 6; i++) {
      const a = thB + (i / 6) * TAU;
      s.holes.push(hole(BAR.x + Math.cos(a) * 3.7, BAR.y + Math.sin(a) * 3.7, 1.25));
    }
    put(mainplate, ex(s, 1.2, 0.14, { seg: 72, steps: 3 }), [M.plate, M.gold], 0, 0, 0.6);
    for (const p of [T3, ESC, FORK, BAL, V2(0, 0)]) jewel(mainplate, p.x, p.y, 1.16);
    put(mainplate, ring(0.75, 1.2, 1.1, 1.3, 0.05, 40), M.gold, BAR.x, BAR.y);
  }

  /* ═════ ZAMANIN FONKSİYONU ═════
     mech : kesintisiz mekanizma zamanı (sn)
     wind : ratchet çarkının ilerlediği toplam diş sayısı
     p    : açılma oranı 0…1 */
  const BASE = 10 * 3600 + 8 * 60 + 34;
  const tmp = V3(0, 0, 0);

  function update(mech, wind, p) {
    for (const q of parts) {
      tmp.copy(q.rest);
      let first = 0;
      for (let i = 0; i < q.moves.length; i++) {
        const m = q.moves[i], e = smoother((p - m.s) / (m.e - m.s));
        if (i === 0) first = e;
        tmp.addScaledVector(m.v, e);
      }
      q.obj.position.copy(tmp);
      if (q.turns) q.obj.rotation.z = q.spin + first * q.turns * TAU;
    }

    // Eşapman: 18.000 A/h — saniyede 5 vuruş, her vuruşta yarım diş (12°)
    const b = mech * 5, n = Math.floor(b), k = smooth((b - n) / 0.24), adv = n + k;
    const S = (i) => (((i % 2) + 2) % 2 === 0 ? 1 : -1);
    const th4 = -(adv * 1.2 * Math.PI) / 180;             // dördüncü çark: 1 dev/dk
    const thC = th4 / 60;                                  // merkez çarkı: 1 dev/sa
    const th3 = mesh(thC, 80, 10, phi3);
    const th4m = mesh(th3, 75, 10, phi3 + Math.PI);
    centre.rotation.z = thC;
    third.rotation.z = th3;
    fourth.rotation.z = th4m;
    escape.rotation.z = mesh(th4m, 80, 8, phiE);
    fork.rotation.z = phiF + 0.085 * THREE.MathUtils.lerp(S(n), S(n + 1), k);
    const thBal = 2.25 * Math.sin(Math.PI * (b - 0.12));
    balance.rotation.z = thBal;
    collet.rotation.z = thBal;
    hair.update(thBal);
    const drumTh = mesh(thC, 12, 96, thB);
    drum.rotation.z = cover.rotation.z = drumTh;

    // İbreler
    const secs = BASE + adv / 5;
    secondHand.rotation.z = -((secs % 60) / 60) * TAU;
    const mTh = -((secs % 3600) / 3600) * TAU;
    minuteHand.rotation.z = mTh;
    hourHand.rotation.z = -((secs % 43200) / 43200) * TAU;
    const cTh = -(secs / 3600) * TAU;
    cannon.rotation.z = cTh;
    const mwTh = mesh(cTh, 12, 36, phiM);
    minuteWheel.rotation.z = mwTh;
    hourWheel.rotation.z = mesh(mwTh, 10, 40, phiM + Math.PI);

    // Kurma zinciri: kol → kurma pinyonu → kurma çarkı → ara çark → ratchet
    const thR = -(wind * TAU) / 46;
    const thI = mesh(thR, 46, 40, phiRI), thW = mesh(thI, 40, 26, phiIC);
    ratchet.rotation.z = thR;
    ratchetScrew.rotation.z += thR;
    barArbor.rotation.z = msGrp.rotation.z = thR;
    idler.rotation.z = thI;
    crownWheel.rotation.z = thW;
    const stem = Math.PI - Math.PI / 15 - (26 / 15) * thW;
    windSpin.rotation.z = stem;
    crown.rotation.z = stem;
    const tooth = wind - Math.floor(wind);
    click.rotation.z = 0.07 * tooth * (1 - smooth((tooth - 0.85) / 0.15));
  }

  return { root, update, partCount: parts.length };
}
