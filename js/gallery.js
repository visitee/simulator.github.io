// 9up — the hardware gallery on the home page. Six small three.js scenes,
// one per card. A single WebGL renderer draws them in turn and each picture is
// copied onto that card's own 2D canvas, so the page holds one GL context, not
// six. Loaded by index.html the first time the gallery comes near the
// screen; if it cannot start, the drawn SVGs stay where they are.

import * as THREE from 'three';
import { palette, GALLERY } from './models.js';

export function startGallery(list) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(1);
  const camera = new THREE.PerspectiveCamera(28, 160 / 110, 0.1, 40);
  camera.position.set(0, 1.45, 4.5);
  camera.lookAt(0, 0.82, 0);

  const root = document.documentElement;
  const isLight = () => root.getAttribute('data-theme') === 'light';
  const accentOf = (el) => {
    const [r, g, b] = getComputedStyle(el).getPropertyValue('--cc').trim().split(/\s+/).map(Number);
    return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const cards = [...list.querySelectorAll('.bot')].slice(0, GALLERY.length).map((el, i) => {
    const def = GALLERY[i];
    const P = palette(accentOf(el), isLight());
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6a90, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2.3);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    const model = def.build(P);
    const turn = new THREE.Group();
    turn.add(model.root);
    turn.scale.setScalar(def.scale || 1);
    scene.add(turn);

    const canvas = document.createElement('canvas');
    canvas.className = 'bot-gl';
    canvas.setAttribute('aria-hidden', 'true');
    el.insertBefore(canvas, el.firstChild);
    const card = { el, def, P, scene, model, turn, canvas, ctx: canvas.getContext('2d'), yaw: 0, drag: null, seen: true, t: i * 1.7 };

    canvas.addEventListener('pointerdown', (e) => {
      card.drag = { x: e.clientX, yaw: card.yaw };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!card.drag) return;
      card.yaw = card.drag.yaw + (e.clientX - card.drag.x) * 0.012;
      if (!running) draw(0);
    });
    const drop = () => { card.drag = null; };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    return card;
  });
  list.classList.add('gl');

  let w = 0, h = 0;
  function resize() {
    const box = cards[0].canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nw = Math.max(1, Math.round(box.width * dpr)), nh = Math.max(1, Math.round(box.height * dpr));
    if (nw === w && nh === h) return;
    w = nw;
    h = nh;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (const c of cards) { c.canvas.width = w; c.canvas.height = h; }
  }

  function draw(dt) {
    resize();
    for (const c of cards) {
      if (!c.seen) continue;
      c.t += dt;
      if (!c.drag) c.yaw *= Math.exp(-dt * 0.8);
      c.model.tick(c.t, dt);
      c.turn.rotation.y = c.def.yaw + Math.sin(c.t * 0.45) * 0.14 + c.yaw;
      renderer.render(c.scene, camera);
      c.ctx.clearRect(0, 0, w, h);
      c.ctx.drawImage(renderer.domElement, 0, 0);
    }
  }

  let running = false, visible = false, last = 0;
  function frame(now) {
    if (!running) return;
    draw(Math.min((now - last) / 1000, 0.05));
    last = now;
    requestAnimationFrame(frame);
  }
  function update() {
    const want = visible && !still.matches && !document.hidden;
    if (want && !running) {
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    } else if (!want) {
      running = false;
      if (visible) draw(0);
    }
  }

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) cards.find((c) => c.el === en.target).seen = en.isIntersecting;
    visible = cards.some((c) => c.seen);
    update();
  }, { rootMargin: '80px' });
  for (const c of cards) io.observe(c.el);

  new MutationObserver(() => {
    for (const c of cards) c.P.set(accentOf(c.el), isLight());
    if (!running) draw(0);
  }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-festive'] });
  new ResizeObserver(() => { if (!running) draw(0); }).observe(list);
  still.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);

  // one settled frame for every card, whether or not motion is allowed
  for (const c of cards) c.model.tick(c.t, 0.016);
  draw(0);
  visible = true;
  update();
}
