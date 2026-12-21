import * as THREE from 'three';
import { createMaterials } from './materials.js';
import { createWatch } from './watch.js';
import { createStudio } from './studio.js';
import { createPost } from './post.js';
import { film, CHAPTERS, DURATION, WIND_TEETH } from './film.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), canvas = $('view'), ui = $('ui'), seek = $('seek');

function fail(message) {
  $('loader').classList.add('error');
  $('loaderText').textContent = message;
}

async function start() {
  // Kadran yazıları tuvale çizildiği için yazı tipi önce hazır olmalı
  await Promise.all([document.fonts.load('40px Cinzel', 'AETERNA'), document.fonts.load('italic 40px "Cormorant Garamond"', 'Zamanın Ötesinde.')]).catch(() => {});
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch {
    fail('Bu film WebGL 2 gerektiriyor. Lütfen tarayıcınızda donanım hızlandırmayı açın.');
    return;
  }
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 16 / 9, 2, 900);
  const { M, all } = createMaterials();
  const watch = createWatch(M);
  scene.add(watch.root);
  const studio = createStudio(renderer, scene, all, M);
  const post = createPost(renderer);

  /* — Boyut ve uyarlanabilir çözünürlük — */
  const MAX_PIXELS = 2.4e6;
  let quality = 1, W = 0, H = 0;
  function resize() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const k = dpr * Math.min(1, Math.sqrt(MAX_PIXELS / (r.width * r.height * dpr * dpr))) * quality;
    const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setSize(w, h, false);
    post.setSize(w, h);
    dirty = true;
  }

  /* — Oynatma durumu — */
  let t = 0, loop = 0, playing = true, slow = false, dirty = true, scrubbing = false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { playing = false; t = 2.9; }

  const target = new THREE.Vector3();
  const title = $('title'), slogan = $('slogan'), brand = $('brand'), rule = $('rule');
  let chapter = -1;

  function drawFrame() {
    const f = film(t), c = f.cam;
    // Mekanizma zamanı döngüler arasında kesintisiz akar: 20 → 0 geçişinde ibre sıçramaz.
    watch.update(loop * DURATION + t, loop * WIND_TEETH + f.wind, f.explode);
    studio.update(t, f);

    target.set(c.x, c.y, c.z);
    camera.position.set(
      c.x + c.d * Math.sin(c.az) * Math.cos(c.el),
      c.y + c.d * Math.sin(c.el),
      c.z + c.d * Math.cos(c.az) * Math.cos(c.el),
    );
    camera.lookAt(target);
    camera.setViewOffset(W, H, -c.sx * W, 0, W, H);
    post.render(scene, camera, { focus: c.d + c.fo, aperture: c.ap, level: f.level, time: t });

    title.style.opacity = f.title;
    title.style.letterSpacing = `${0.2 + 0.09 * f.titleSpread}em`;
    rule.style.transform = `scaleX(${f.slogan})`;
    slogan.style.opacity = f.slogan;
    slogan.style.transform = `translateY(${(1 - f.slogan) * 0.45}em)`;
    brand.style.visibility = f.title > 0.001 ? 'visible' : 'hidden';

    if (!scrubbing) seek.value = t;
    seek.style.setProperty('--fill', `${(t / DURATION) * 100}%`);
    $('time').textContent = `${String(Math.floor(t)).padStart(2, '0')}.${Math.floor((t % 1) * 10)}`;
    let i = CHAPTERS.length - 1;
    while (i && t < CHAPTERS[i].t) i--;
    if (i !== chapter) {
      chapter = i;
      $('chapter').textContent = CHAPTERS[i].name;
      seek.setAttribute('aria-valuetext', CHAPTERS[i].name);
      document.querySelectorAll('#marks button').forEach((b, j) => b.classList.toggle('on', j === i));
    }
  }

  /* — Kontroller — */
  const setPlaying = (v) => {
    playing = v;
    $('play').classList.toggle('playing', v);
    $('play').setAttribute('aria-label', v ? 'Duraklat' : 'Oynat');
    $('play').title = v ? 'Duraklat (Boşluk)' : 'Oynat (Boşluk)';
    wake();
  };
  const setSlow = (v) => {
    slow = v;
    $('slow').classList.toggle('on', v);
    $('slow').setAttribute('aria-pressed', v);
  };
  const jump = (v) => { t = Math.min(DURATION - 0.001, Math.max(0, v)); dirty = true; };
  const restart = () => { loop = 0; jump(0); setPlaying(true); };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  let hintTimer = 0, idleTimer = 0;
  const hidden = () => document.body.classList.contains('clean');
  const setHidden = (v) => {
    document.body.classList.toggle('clean', v);
    ui.inert = v;
    clearTimeout(hintTimer);
    $('hint').classList.toggle('show', v);
    if (v) { document.activeElement?.blur(); hintTimer = setTimeout(() => $('hint').classList.remove('show'), 2200); }
    else wake();
  };
  // Oynatma sırasında hareketsiz kalınca arayüz kendiliğinden soluklaşır
  function wake() {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    if (playing) idleTimer = setTimeout(() => { if (playing && !scrubbing && !ui.contains(document.activeElement)) document.body.classList.add('idle'); }, 2600);
  }

  $('play').onclick = () => setPlaying(!playing);
  $('restart').onclick = restart;
  $('slow').onclick = () => setSlow(!slow);
  $('full').onclick = fullscreen;
  $('hide').onclick = () => setHidden(true);
  canvas.onclick = () => (hidden() ? setHidden(false) : setPlaying(!playing));
  seek.max = DURATION;
  seek.oninput = () => jump(parseFloat(seek.value));
  seek.onpointerdown = () => { scrubbing = true; wake(); };
  const release = () => { if (scrubbing) { scrubbing = false; seek.blur(); wake(); } };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  addEventListener('pointermove', wake);
  ui.addEventListener('focusin', wake);
  ui.addEventListener('click', (e) => { if (e.detail > 0) e.target.closest('button')?.blur(); });

  CHAPTERS.forEach((c) => {
    const b = document.createElement('button');
    b.textContent = c.name;
    b.style.left = `${(c.t / DURATION) * 100}%`;
    b.onclick = () => jump(c.t);
    $('marks').append(b);
  });

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target.tagName === 'BUTTON';
    const k = e.key.toLowerCase();
    if (k === ' ') { if (onButton) return; setPlaying(!playing); }
    else if (k === 'arrowright') jump(t + (e.shiftKey ? 1 : 0.1));
    else if (k === 'arrowleft') jump(t - (e.shiftKey ? 1 : 0.1));
    else if (k === 'home') jump(0);
    else if (k === 'r') restart();
    else if (k === 's') setSlow(!slow);
    else if (k === 'f') fullscreen();
    else if (k === 'h') setHidden(!hidden());
    else return;
    e.preventDefault();
    wake();
  });

  new ResizeObserver(resize).observe(stage);
  document.addEventListener('fullscreenchange', () => $('full').classList.toggle('on', !!document.fullscreenElement));
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); document.body.classList.remove('ready'); fail('Grafik bağlamı kayboldu. Lütfen sayfayı yenileyin.'); });

  /* — İlk hazırlık: gölgelendiriciler film başlamadan derlenir — */
  resize();
  const keep = t;
  for (const s of [10, 3, keep]) { t = s; drawFrame(); }
  t = keep;
  setPlaying(playing);
  await new Promise((r) => setTimeout(r, 350));
  document.body.classList.add('ready');

  let last = performance.now(), slowFrames = 0, warm = 0;
  renderer.setAnimationLoop((now) => {
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(Math.max(raw, 0), 0.1);
    if (playing && !scrubbing) {
      t += dt * (slow ? 0.25 : 1);
      while (t >= DURATION) { t -= DURATION; loop++; }
      dirty = true;
      // 60 FPS'nin altında kalınırsa çözünürlük kademeli azaltılır
      if (++warm > 60 && raw < 0.2) {
        slowFrames = raw > 0.0205 ? slowFrames + 1 : Math.max(0, slowFrames - 1.5);
        if (slowFrames > 36 && quality > 0.5) { quality = Math.max(0.5, quality * 0.86); slowFrames = 0; warm = 20; resize(); }
      }
    }
    if (dirty) { dirty = false; drawFrame(); }
  });
}

start().catch((e) => { console.error(e); fail('Film yüklenemedi. Ayrıntılar tarayıcı konsolunda.'); });
