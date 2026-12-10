// 9up Lab — a small hands-on simulator. One three.js renderer, seven benches:
//
//   build  put a drone together on the factory bench
//   fly    fly it through three rings and land it
//   arm    sort blocks into bins with a robot arm
//   dog    program a robot dog across a floor of cones
//   print  fill an order on a 3D printer
//   badge  put a name badge together and switch it on
//   chip   power an ESP32, wire one LED and load a first program
//
// Each bench is a function that builds its scene and side panel the first time
// it is opened and returns { scene, cam, panel, tick, ... }. The machines come
// from models.js; three.js from vendor/three (see the import map in lab.html).

import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { palette, buildDrone, buildArm, buildDog, buildPrinter, buildBadge, buildChip, CHIP_PINS, makePrint, SHAPES, rbox, cyl, ball, torus, grp, rod, smooth } from './models.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const isLight = () => root.getAttribute('data-theme') === 'light';
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

/** Element builder: h('button', { class: 'btn', onclick }, 'Go'). */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((k) => k != null));
  return el;
}

/* ----------------------------------------------------------------- colour */

/** A theme colour of the page (teal, violet, amber, sky, red) as a three.js colour. */
function accent(name) {
  const [r, g, b] = getComputedStyle(root).getPropertyValue(`--${name}c`).trim().split(/\s+/).map(Number);
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}
const cssOf = (name) => `rgb(var(--${name}c))`;
/** What a theme colour is called on screen: the Christmas special (xmas.css) repaints the four slots. */
const XMAS_NAMES = { dark: { teal: 'gold', violet: 'red', amber: 'green', sky: 'frost' }, light: { teal: 'green', violet: 'red', amber: 'gold', sky: 'blue' } };
const nameOf = (name) => (root.getAttribute('data-festive') === 'on' ? XMAS_NAMES[isLight() ? 'light' : 'dark'][name] : name);
const relabels = []; // run when the theme changes, to rewrite colour names already on screen
const pals = [], tints = [];
function pal(name) {
  const P = palette(accent(name), isLight());
  pals.push([P, name]);
  return P;
}
/** A plain material in a theme colour that follows the light/dark switch. */
function tint(name, glow = 0) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05, emissiveIntensity: glow });
  m.userData.name = name;
  tints.push(m);
  return paint(m);
}
function paint(m) {
  m.color.copy(accent(m.userData.name));
  if (m.emissiveIntensity) m.emissive.copy(m.color);
  return m;
}

/* ------------------------------------------------------------------ stage */

const stageEl = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', '3D view of the bench');
stageEl.prepend(canvas);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.enablePan = false;
controls.minDistance = 2.5;
controls.maxDistance = 16;
controls.maxPolarAngle = Math.PI * 0.48;

const scenes = [];
/** A scene with the shared floor, grid and lights. */
function makeScene(shadowHalf = 7) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0, 24, 70);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6a90, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-6, 14, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -shadowHalf, right: shadowHalf, top: shadowHalf, bottom: -shadowHalf, near: 1, far: 50 });
  scene.add(sun, sun.target);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  let grid;
  scene.userData = {
    sun,
    theme(light) {
      // the Christmas special (xmas.css) swaps the navy bench for a pine one
      const xmas = root.getAttribute('data-festive') === 'on';
      const bg = xmas ? (light ? 0xe6efe9 : 0x06120f) : (light ? 0xe6edf5 : 0x080d1a);
      scene.background.set(bg);
      scene.fog.color.set(bg);
      floor.material.color.set(xmas ? (light ? 0xf2f6f3 : 0x0f241d) : (light ? 0xf1f5f9 : 0x101a36));
      if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
      grid = new THREE.GridHelper(120, 120, xmas ? (light ? 0xb9cfc2 : 0x3a6b55) : (light ? 0xb9c5d6 : 0x3a4d80), xmas ? (light ? 0xd5e2da : 0x1f3d31) : (light ? 0xd5dde8 : 0x222f58));
      grid.position.y = 0.003;
      scene.add(grid);
    },
  };
  scene.userData.theme(isLight());
  scenes.push(scene);
  return scene;
}

/* ----------------------------------------------------------- shared parts */

const toastEl = $('toast');
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2600);
}
function sayer(first) {
  const el = h('div', { class: 'say' }, first);
  return { el, set(msg, kind = '') { el.textContent = msg; el.className = 'say ' + kind; } };
}
function intro(n, title, text) {
  return [h('span', { class: 'eyebrow' }, `Bench ${n} of ${BENCHES.length}`), h('h1', null, title), h('p', null, text)];
}

const keys = new Set();
/** A button that counts as a held key for as long as it is pressed: the touch version of the keyboard. */
function hold(label, code, title) {
  const b = h('button', { class: 'btn', type: 'button', title: title || '' }, label);
  const down = (e) => { e.preventDefault(); keys.add(code); b.classList.add('on'); };
  const up = () => { keys.delete(code); b.classList.remove('on'); };
  b.addEventListener('pointerdown', down);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(ev, up);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  return b;
}
const held = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);

let done = new Set();
try { done = new Set(JSON.parse(localStorage.getItem('9up-lab') || '[]')); } catch (e) {}
function complete(id, msg) {
  if (!done.has(id)) {
    done.add(id);
    try { localStorage.setItem('9up-lab', JSON.stringify([...done])); } catch (e) {}
    paintTabs();
  }
  toast(msg || 'Bench complete ✓');
}

/* ============================================================ 1 · factory */

/**
 * The factory bench, shared by the drone and the badge: parts wait on a tray and
 * fly to the jig when chosen, as long as what they mount to is already there.
 * PARTS: { key, name, what, needs, scale, mid, why? }; `model.parts[key]` is the
 * group of each. `on.reset()` and `on.done()` are the bench's own hooks.
 */
function assembly(scene, P, model, home, PARTS, first, on) {
  scene.add(cyl(0.6, 0.7, 0.12, P.dark, 0, 0.06, 0, 40), cyl(0.07, 0.07, 0.5, P.dark, 0, 0.37, 0), rbox(0.7, 0.05, 0.6, 0.02, P.shell, 0, 0.645, 0));
  scene.add(rbox(4.9, 0.1, 3.1, 0.04, P.dark, 0, 0.05, 2.9));
  const slotAt = (i) => new THREE.Vector3(((i % 3) - 1) * 1.55, 0.6, 2.2 + Math.floor(i / 3) * 1.4);
  const byKey = Object.fromEntries(PARTS.map((p) => [p.key, p]));
  const placed = new Set();
  const A = { built: false, time: 0, say: sayer(first), list: h('ol', { class: 'steps' }), reset, click(ray) { const k = keyOf(ray); if (k) choose(k); }, hover: (ray) => !A.built && !!keyOf(ray), tick };
  PARTS.forEach((p, i) => {
    p.g = model.parts[p.key];
    p.g.userData.key = p.key;
    p.slot = slotAt(i).sub(new THREE.Vector3(...p.mid).multiplyScalar(p.scale));
    scene.add(rbox(1.3, 0.02, 1.2, 0.008, P.shell, slotAt(i).x, 0.105, slotAt(i).z));
    p.li = h('li', null, h('button', { type: 'button', onclick: () => choose(p.key) }, p.mark = h('i', null, '+'), h('div', null, h('b', null, p.name), h('span', null, p.what))));
    A.list.append(p.li);
  });

  function reset() {
    placed.clear();
    A.built = false;
    scene.remove(model.root);
    for (const p of PARTS) {
      scene.add(p.g);
      p.g.position.copy(p.slot);
      p.g.rotation.set(0, 0, 0);
      p.g.scale.setScalar(p.scale);
      p.anim = p.shake = null;
      p.li.className = '';
      p.mark.textContent = '+';
    }
    A.say.set(first);
    on.reset();
  }
  function choose(key) {
    const p = byKey[key];
    if (placed.has(key) || p.anim || A.built) return;
    const missing = p.needs.filter((k) => !placed.has(k) && !byKey[k].anim);
    if (missing.length) {
      p.shake = 0;
      A.say.set(`${p.why || `The ${p.name.toLowerCase()} mount on the ${byKey[missing[0]].name.toLowerCase()}.`} Fit the ${byKey[missing[0]].name.toLowerCase()} first.`, 'bad');
      return;
    }
    p.anim = { t: 0, from: p.g.position.clone() };
    A.say.set(`${p.name}: ${p.what.toLowerCase()}.`);
  }
  function finish() {
    A.built = true;
    scene.add(model.root);
    model.root.position.copy(home);
    model.root.rotation.set(0, 0, 0);
    model.root.scale.setScalar(1);
    for (const p of PARTS) { model.root.add(p.g); p.g.position.set(0, 0, 0); }
    on.done();
  }
  const keyOf = (ray) => {
    let o = ray.intersectObjects(PARTS.filter((p) => !placed.has(p.key) && !p.anim).map((p) => p.g), true)[0]?.object;
    while (o && !o.userData.key) o = o.parent;
    return o?.userData.key;
  };
  function tick(dt) {
    A.time += dt;
    PARTS.forEach((p, i) => {
      if (p.anim) {
        p.anim.t += dt / 0.9;
        const k = smooth(Math.min(1, p.anim.t));
        p.g.position.lerpVectors(p.anim.from, home, k);
        p.g.position.y += Math.sin(k * Math.PI) * 0.9;
        p.g.scale.setScalar(lerp(p.scale, 1, k));
        if (p.anim.t >= 1) {
          p.anim = null;
          placed.add(p.key);
          p.li.className = 'done';
          p.mark.textContent = '✓';
          if (placed.size === PARTS.length) finish();
        }
      } else if (!placed.has(p.key)) {
        p.g.position.copy(p.slot);
        p.g.position.y += Math.sin(A.time * 1.5 + i) * 0.04;
        if (p.shake != null) {
          p.shake += dt / 0.45;
          p.g.position.x += Math.sin(p.shake * 28) * 0.06 * (1 - p.shake);
          if (p.shake >= 1) p.shake = null;
        }
      }
    });
  }
  reset();
  return A;
}

function buildBench() {
  const scene = makeScene();
  const P = pal('teal');
  const drone = buildDrone(P);
  const home = new THREE.Vector3(0, 1.0, 0);
  let lift = 0;
  const after = h('div', { class: 'row', hidden: true },
    h('button', { class: 'btn primary', type: 'button', onclick: () => go('fly') }, 'Take it flying →'),
    h('button', { class: 'btn', type: 'button', onclick: () => A.reset() }, 'Take it apart'));
  const A = assembly(scene, P, drone, home, [
    { key: 'frame', name: 'Frame', what: 'The body and landing skids', needs: [], scale: 0.85, mid: [0, -0.06, 0] },
    { key: 'arms', name: 'Arms', what: 'Four booms, bolted to the frame', needs: ['frame'], scale: 0.7, mid: [0, 0, 0] },
    { key: 'motors', name: 'Motors', what: 'One on the end of each arm', needs: ['arms'], scale: 0.7, mid: [0, 0.08, 0] },
    { key: 'props', name: 'Propellers', what: 'Pressed onto the motor shafts', needs: ['motors'], scale: 0.7, mid: [0, 0.18, 0] },
    { key: 'battery', name: 'Battery', what: 'Slung under the frame', needs: ['frame'], scale: 1.3, mid: [0, -0.13, 0] },
    { key: 'camera', name: 'Camera', what: 'Gimbal on the nose of the frame', needs: ['frame'], scale: 1.5, mid: [0.44, -0.07, 0] },
  ], 'Start with the part everything else bolts to.', {
    reset() { lift = 0; drone.spin(0, 0); after.hidden = true; },
    done() {
      after.hidden = false;
      A.say.set('Six parts, one drone. Props are spinning — it flies.', 'ok');
      complete('build', 'Drone assembled ✓');
    },
  });

  return {
    scene, cam: [[0, 5.4, 8.8], [0, 0.5, 1.7]],
    hint: 'Click a part on the tray to fit it · drag to look around',
    panel: [...intro(1, 'Assemble a drone', 'Six parts sit on the tray. Fit them onto the jig in an order that works — a part can only go on once the thing it mounts to is there.'),
      h('div', { class: 'box' }, h('h2', null, 'Parts'), A.list), A.say.el, h('div', { style: 'margin-top:14px' }, after)],
    click: A.click, hover: A.hover,
    tick(dt) {
      A.tick(dt);
      if (!A.built) return;
      const time = A.time;
      lift = Math.min(1, lift + dt / 1.6);
      drone.spin(dt, lift);
      drone.root.position.y = home.y + smooth(lift) * 0.8 + Math.sin(time * 1.6) * 0.06 * lift;
      drone.root.rotation.set(Math.sin(time * 0.9) * 0.05 * lift, time * 0.25 * lift, Math.cos(time * 1.3) * 0.05 * lift);
    },
  };
}

/* ================================================================ 2 · fly */

function flyBench() {
  const scene = makeScene(16);
  const P = pal('teal');
  const drone = buildDrone(P);
  const rig = grp(0, 0, 0, drone.root);
  scene.add(rig);

  const mNext = tint('amber', 0.8), mDone = tint('teal', 0.5), mPad = tint('amber', 0.3);
  const LAND = new THREE.Vector3(10, 0, 0);
  const flatRing = (R, mat, x, z) => { const t = torus(R, 0.05, mat, x, 0.06, z); t.rotation.x = Math.PI / 2; return t; };
  scene.add(cyl(1.2, 1.2, 0.04, P.dark, 0, 0.02, 0, 40), flatRing(1.0, P.accent, 0, 0));
  scene.add(cyl(1.3, 1.3, 0.04, P.dark, LAND.x, 0.02, LAND.z, 40), flatRing(1.1, mPad, LAND.x, LAND.z));
  const RINGS = [[0, 2.0, -7, 0], [5, 3.0, -12, Math.PI / 2], [10, 2.0, -7, 0]].map(([x, y, z, ry]) => {
    const ring = torus(1.15, 0.08, P.dark, x, y, z);
    ring.rotation.y = ry;
    scene.add(ring, rod([x, 0, z], [x, y - 1.15, z], 0.05, P.dark));
    return { ring, c: new THREE.Vector3(x, y, z) };
  });
  scene.userData.sun.position.set(-1, 14, 2);
  scene.userData.sun.target.position.set(5, 0, -6);

  const s = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, power: 0, next: 0, time: 0, battery: 100, air: false, over: null };
  let best = 0;
  try { best = +localStorage.getItem('9up-lab-fly') || 0; } catch (e) {}
  const say = sayer('');
  const stat = (label) => { const b = h('b', null, '–'); return { b, el: h('div', null, b, h('span', null, label)) }; };
  const st = { rings: stat('Rings'), alt: stat('Height'), time: stat('Time'), best: stat('Best') };
  const bar = h('div');
  const again = h('button', { class: 'btn', type: 'button', onclick: reset }, 'Start over');

  function reset() {
    s.pos.set(0, drone.ground + 0.04, 0);
    s.vel.set(0, 0, 0);
    Object.assign(s, { yaw: 0, power: 0, next: 0, time: 0, battery: 100, air: false, over: null });
    RINGS.forEach((r, i) => { r.ring.material = i ? P.dark : mNext; });
    say.set('Take off, then fly through the amber ring.');
    camera.position.set(0, 2.6, 5.5);
  }
  reset();

  const fwd = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3();
  let hud = 0;
  return {
    scene, state: s, cam: [[0, 2.6, 5.5], [0, 1, 0]], orbit: false, keys: true,
    hint: 'W S forward/back · A D turn · Space up · Shift down',
    panel: [...intro(2, 'Fly the drone', 'Fly through the three rings in order, then set it down on the amber pad before the battery runs out.'),
      h('div', { class: 'box' }, h('h2', null, 'Flight'), h('div', { class: 'stats' }, st.rings.el, st.alt.el, st.time.el, st.best.el), h('div', { class: 'meter', title: 'Battery' }, bar)),
      say.el,
      h('div', { class: 'box' }, h('h2', null, 'Controls'), h('div', { class: 'keys' },
        hold('⟲ Turn', 'KeyA'), hold('▲ Forward', 'KeyW'), hold('Turn ⟳', 'KeyD'),
        hold('⬆ Up', 'Space'), hold('▼ Back', 'KeyS'), hold('⬇ Down', 'ShiftLeft')),
      h('p', { class: 'note' }, 'Keyboard: ', h('kbd', null, 'W'), ' ', h('kbd', null, 'A'), ' ', h('kbd', null, 'S'), ' ', h('kbd', null, 'D'), ' or arrows, ', h('kbd', null, 'Space'), ' up, ', h('kbd', null, 'Shift'), ' down. Let go and it hovers.')),
      h('div', { class: 'row', style: 'margin-top:14px' }, again)],
    enter() { camera.position.set(s.pos.x + Math.sin(s.yaw) * 5.5, s.pos.y + 2.3, s.pos.z + Math.cos(s.yaw) * 5.5); },
    tick(dt) {
      const live = !s.over;
      const f = live ? held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') : 0;
      const turn = live ? held('KeyA', 'ArrowLeft') - held('KeyD', 'ArrowRight') : 0;
      const up = live ? held('Space', 'KeyE') - held('ShiftLeft', 'ShiftRight', 'KeyQ') : -0.6;
      const floorY = drone.ground + 0.04 + (Math.hypot(s.pos.x - LAND.x, s.pos.z - LAND.z) < 1.3 || Math.hypot(s.pos.x, s.pos.z) < 1.2 ? 0 : -0.04);
      const grounded = s.pos.y <= floorY + 0.001;

      s.yaw += turn * 1.9 * dt;
      fwd.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
      if (!grounded) s.vel.addScaledVector(fwd, f * 9 * dt);
      const drag = Math.exp(-(grounded ? 8 : 1.5) * dt);
      s.vel.x *= drag;
      s.vel.z *= drag;
      s.vel.y += (up * 2.6 - s.vel.y) * Math.min(1, 5 * dt);
      s.pos.addScaledVector(s.vel, dt);
      s.pos.y = clamp(s.pos.y, floorY, 6.5);
      if (s.pos.y === floorY && s.vel.y < 0) s.vel.y = 0;
      s.pos.x = clamp(s.pos.x, -30, 40);
      s.pos.z = clamp(s.pos.z, -42, 30);
      const flyingNow = s.pos.y > floorY + 0.02;
      if (flyingNow) s.air = true;
      s.power = lerp(s.power, flyingNow || up > 0 ? 1 : live && s.air ? 0.25 : 0, Math.min(1, dt * 4));

      rig.position.copy(s.pos);
      rig.rotation.y = s.yaw + Math.PI / 2;
      const k = Math.min(1, dt * 6);
      drone.root.rotation.z = lerp(drone.root.rotation.z, flyingNow ? -f * 0.3 : 0, k);
      drone.root.rotation.x = lerp(drone.root.rotation.x, flyingNow ? -turn * 0.28 : 0, k);
      drone.spin(dt, s.power);

      if (live && s.air) {
        s.time += dt;
        if (flyingNow) s.battery = Math.max(0, s.battery - dt * (100 / 75));
        const r = RINGS[s.next];
        if (r && s.pos.distanceTo(r.c) < 0.95) {
          r.ring.material = mDone;
          s.next++;
          if (RINGS[s.next]) RINGS[s.next].ring.material = mNext;
          say.set(s.next < RINGS.length ? `Ring ${s.next} of ${RINGS.length}. On to the next one.` : 'All three. Now land on the amber pad.', 'ok');
        }
        if (s.next === RINGS.length && grounded && Math.hypot(s.pos.x - LAND.x, s.pos.z - LAND.z) < 1.1) {
          s.over = 'won';
          if (!best || s.time < best) { best = s.time; try { localStorage.setItem('9up-lab-fly', String(best)); } catch (e) {} }
          say.set(`Landed in ${s.time.toFixed(1)} s. Nicely flown.`, 'ok');
          complete('fly', 'Course flown ✓');
        } else if (s.battery <= 0) {
          s.over = 'lost';
          say.set('Battery flat — it is coming down on its own. Start over and take a tighter line.', 'bad');
        }
      }

      want.copy(s.pos).addScaledVector(fwd, -5.5);
      want.y = s.pos.y + 2.3;
      camera.position.lerp(want, 1 - Math.exp(-3.2 * dt));
      camera.lookAt(look.copy(s.pos).addScaledVector(fwd, 1.5));

      if ((hud += dt) > 0.1) {
        hud = 0;
        st.rings.b.textContent = `${s.next}/${RINGS.length}`;
        st.alt.b.textContent = Math.max(0, s.pos.y - floorY).toFixed(1) + ' m';
        st.time.b.textContent = s.time.toFixed(1);
        st.best.b.textContent = best ? best.toFixed(1) : '–';
        bar.style.transform = `scaleX(${s.battery / 100})`;
        bar.style.background = s.battery < 25 ? cssOf('red') : '';
      }
    },
  };
}

/* ================================================================ 3 · arm */

function armBench() {
  const scene = makeScene();
  const P = pal('violet');
  const arm = buildArm(P);
  scene.add(arm.root);
  const REST = 0.1, DEG = Math.PI / 180;
  const polar = (deg, r, y) => new THREE.Vector3(Math.cos(deg * DEG) * r, y, -Math.sin(deg * DEG) * r);
  const ITEMS = [['teal', 35, 1.25, 115, 1.3], ['amber', -5, 1.55, 150, 1.25], ['sky', -45, 1.1, -120, 1.3]].map(([name, a, r, binA, binR]) => {
    const m = tint(name);
    const bin = polar(binA, binR, 0);
    const tray = cyl(0.3, 0.3, 0.03, P.dark, bin.x, 0.015, bin.z, 32);
    const rim = torus(0.3, 0.025, m, bin.x, 0.035, bin.z);
    rim.rotation.x = Math.PI / 2;
    const block = rbox(0.2, 0.2, 0.2, 0.03, m);
    scene.add(tray, rim, block);
    return { name, block, bin, start: polar(a, r, REST), fall: 0, home: false };
  });

  const goal = { yaw: 0, reach: 1.2, height: 0.8 }, cur = { ...goal, grip: 0 };
  let closed = false, heldItem = null;
  const say = sayer('');
  const tip = new THREE.Vector3();
  const slide = (label, key, min, max, step, show) => {
    const out = h('output', null, '');
    const input = h('input', { type: 'range', min, max, step, value: goal[key], oninput: () => { goal[key] = +input.value; out.textContent = show(goal[key]); } });
    out.textContent = show(goal[key]);
    return { input, out, key, el: h('label', { class: 'slide' }, label, input, out), sync() { input.value = goal[key]; out.textContent = show(goal[key]); } };
  };
  const sliders = [
    slide('Turn', 'yaw', -2.7, 2.7, 0.01, (v) => Math.round(v / DEG) + '°'),
    slide('Reach', 'reach', 0.6, 1.75, 0.01, (v) => Math.round(v * 30) + ' cm'),
    slide('Height', 'height', REST, 1.5, 0.01, (v) => Math.round((v - REST) * 30) + ' cm'),
  ];
  const grabBtn = h('button', { class: 'btn primary', type: 'button', onclick: grab }, 'Close gripper');

  function reset() {
    for (const it of ITEMS) {
      scene.add(it.block);
      it.block.position.copy(it.start);
      it.block.rotation.set(0, 0, 0);
      it.fall = 0;
      it.home = false;
    }
    Object.assign(goal, { yaw: 0, reach: 1.2, height: 0.8 });
    closed = false;
    heldItem = null;
    grabBtn.textContent = 'Close gripper';
    sliders.forEach((sl) => sl.sync());
    say.set('Lower the open gripper over a block, close it, and carry the block to the tray of the same colour.');
  }
  function grab() {
    closed = !closed;
    grabBtn.textContent = closed ? 'Open gripper' : 'Close gripper';
    arm.tip.getWorldPosition(tip);
    if (closed) {
      heldItem = ITEMS.find((it) => Math.hypot(it.block.position.x - tip.x, it.block.position.z - tip.z) < 0.15 && Math.abs(it.block.position.y - tip.y) < 0.14) || null;
      if (heldItem) {
        arm.tip.attach(heldItem.block);
        heldItem.home = false;
        say.set(`Got the ${heldItem.name} block. Lift it and turn to the ${heldItem.name} tray.`);
      } else say.set('Closed on thin air. Open up, and bring the fingers down around a block.', 'bad');
    } else if (heldItem) {
      const it = heldItem;
      heldItem = null;
      scene.attach(it.block);
      it.fall = 0.001;
    }
  }
  function landed(it) {
    const p = it.block.position;
    const own = Math.hypot(p.x - it.bin.x, p.z - it.bin.z) < 0.24;
    it.home = own;
    const n = ITEMS.filter((i) => i.home).length;
    if (n === ITEMS.length) {
      say.set('All three sorted. That is a pick-and-place cell.', 'ok');
      complete('arm', 'Blocks sorted ✓');
    } else if (own) say.set(`${it.name[0].toUpperCase() + it.name.slice(1)} block is home. ${n} of ${ITEMS.length} sorted.`, 'ok');
    else if (ITEMS.some((o) => Math.hypot(p.x - o.bin.x, p.z - o.bin.z) < 0.3)) say.set(`That tray is not ${it.name}. Pick it up again.`, 'bad');
    else say.set('Set down. Pick it up again when you are ready.');
  }
  reset();

  return {
    scene, cam: [[0.4, 3.6, 4.6], [0, 0.5, 0]], keys: true,
    hint: 'A D turn · W S reach · Q E height · Space gripper · drag to look around',
    panel: [...intro(3, 'Sort with a robot arm', 'Three blocks, three trays. Steer the arm with the sliders or the keyboard and put every block on the tray of its own colour.'),
      h('div', { class: 'box' }, h('h2', null, 'Arm'), sliders.map((sl) => sl.el), h('div', { class: 'row', style: 'margin-top:14px' }, grabBtn, h('button', { class: 'btn', type: 'button', onclick: reset }, 'Reset'))),
      say.el,
      h('p', { class: 'note' }, h('kbd', null, 'A'), ' ', h('kbd', null, 'D'), ' turn · ', h('kbd', null, 'W'), ' ', h('kbd', null, 'S'), ' reach · ', h('kbd', null, 'Q'), ' ', h('kbd', null, 'E'), ' height · ', h('kbd', null, 'Space'), ' gripper')],
    key(code) { if (code === 'Space') grab(); },
    tick(dt) {
      const dy = held('KeyA') - held('KeyD'), dr = held('KeyW') - held('KeyS'), dh = held('KeyE') - held('KeyQ');
      if (dy || dr || dh) {
        goal.yaw = clamp(goal.yaw + dy * dt * 1.2, -2.7, 2.7);
        goal.reach = clamp(goal.reach + dr * dt * 0.6, 0.6, 1.75);
        goal.height = clamp(goal.height + dh * dt * 0.6, REST, 1.5);
        sliders.forEach((sl) => sl.sync());
      }
      const k = 1 - Math.exp(-7 * dt);
      cur.yaw = lerp(cur.yaw, goal.yaw, k);
      cur.reach = lerp(cur.reach, goal.reach, k);
      cur.height = lerp(cur.height, goal.height, k);
      cur.grip = lerp(cur.grip, closed ? 1 : 0, Math.min(1, dt * 12));
      arm.pose(cur.yaw, cur.reach, cur.height, cur.grip);
      for (const it of ITEMS) {
        if (!it.fall) continue;
        it.fall += dt * 6;
        const onTray = ITEMS.some((o) => Math.hypot(it.block.position.x - o.bin.x, it.block.position.z - o.bin.z) < 0.3);
        const rest = REST + (onTray ? 0.03 : 0);
        it.block.position.y -= it.fall * dt;
        it.block.rotation.set(0, it.block.rotation.y, 0);
        if (it.block.position.y <= rest) {
          it.block.position.y = rest;
          it.fall = 0;
          landed(it);
        }
      }
    },
  };
}

/* ================================================================ 4 · dog */

function dogBench() {
  const scene = makeScene();
  const P = pal('amber');
  const N = 5, C = 1.2, wx = (c) => (c - 2) * C, DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const LEVELS = [
    { start: [2, 4, 0], goal: [2, 1], cones: [] },
    { start: [0, 4, 0], goal: [4, 0], cones: [[0, 2], [1, 2], [2, 2], [3, 0]] },
    { start: [4, 4, 3], goal: [0, 0], cones: [[2, 4], [2, 3], [3, 1], [0, 2], [1, 0]] },
  ];
  const MAX = 16, NAMES = { F: '↑ Forward', L: '↶ Left', R: '↷ Right' };
  for (let c = 0; c < N; c++) for (let r = 0; r < N; r++) scene.add(rbox(C - 0.08, 0.05, C - 0.08, 0.02, (c + r) % 2 ? P.dark : P.shell, wx(c), 0.025, wx(r)));
  const TOP = 0.05;
  const dog = buildDog(P);
  const mover = grp(0, TOP, 0, dog.root);
  dog.root.scale.setScalar(0.8);
  const mDock = tint('teal', 0.7), mCone = tint('red');
  const dock = grp(0, TOP, 0, cyl(0.42, 0.42, 0.03, mDock, 0, 0.015, 0, 32), rod([-0.4, 0, -0.4], [-0.4, 0.7, -0.4], 0.03, P.dark), ball(0.07, mDock, -0.4, 0.74, -0.4));
  const cones = grp(0, TOP, 0);
  scene.add(mover, dock, cones);

  let level = 0, prog = [], run = null, phase = 0, amount = 0;
  const solved = new Set();
  const pose = { c: 0, r: 0, dir: 0, x: 0, z: 0, rot: 0 };
  const say = sayer('');
  const progEl = h('div', { class: 'prog' });
  const count = h('span', { class: 'note', style: 'margin:0' });
  const levelBtns = LEVELS.map((_, i) => h('button', { class: 'btn', type: 'button', onclick: () => load(i) }, `Level ${i + 1}`));
  const runBtn = h('button', { class: 'btn primary', type: 'button', onclick: start }, 'Run ▶');

  function place() {
    const [c, r, dir] = LEVELS[level].start;
    Object.assign(pose, { c, r, dir, x: wx(c), z: wx(r), rot: (1 - dir) * Math.PI / 2 });
    mover.position.set(pose.x, TOP, pose.z);
    mover.rotation.y = pose.rot;
  }
  function load(i) {
    level = i;
    run = null;
    prog = [];
    const L = LEVELS[i];
    dock.position.set(wx(L.goal[0]), TOP, wx(L.goal[1]));
    cones.clear();
    for (const [c, r] of L.cones) cones.add(grp(wx(c), 0, wx(r), cyl(0.04, 0.2, 0.5, mCone, 0, 0.25, 0, 20), rbox(0.5, 0.04, 0.5, 0.015, mCone, 0, 0.02, 0)));
    levelBtns.forEach((b, k) => { b.classList.toggle('on', k === i); b.textContent = `Level ${k + 1}${solved.has(k) ? ' ✓' : ''}`; });
    place();
    drawProg();
    say.set(i ? 'Cones block the straight line. Plan a route around them to the glowing dock.' : 'Send the dog to the glowing dock. Add steps, then press Run.');
  }
  function drawProg() {
    progEl.replaceChildren(...(prog.length ? prog.map((cmd, i) => h('button', { type: 'button', title: 'Remove this step', class: run && run.i === i ? 'now' : '', onclick: () => { if (!run) { prog.splice(i, 1); drawProg(); } } }, NAMES[cmd]))
      : [h('em', null, 'No steps yet. Use the buttons below.')]));
    count.textContent = `${prog.length} of ${MAX} steps`;
    runBtn.disabled = !prog.length || !!run;
  }
  function add(cmd) {
    if (run) return;
    if (prog.length >= MAX) return say.set(`The dog remembers ${MAX} steps at most. Remove one first.`, 'bad');
    prog.push(cmd);
    drawProg();
  }
  function begin(i) {
    const cmd = prog[i], from = { x: pose.x, z: pose.z, rot: pose.rot }, to = { ...from };
    let bump = false;
    if (cmd === 'F') {
      const [dx, dz] = DIRS[pose.dir], c = pose.c + dx, r = pose.r + dz;
      bump = c < 0 || r < 0 || c >= N || r >= N || LEVELS[level].cones.some(([a, b]) => a === c && b === r);
      to.x = wx(c);
      to.z = wx(r);
      if (!bump) { pose.c = c; pose.r = r; }
    } else {
      pose.dir = (pose.dir + (cmd === 'R' ? 1 : 3)) % 4;
      to.rot += cmd === 'R' ? -Math.PI / 2 : Math.PI / 2;
    }
    run = { i, t: 0, from, to, bump };
    drawProg();
  }
  function start() {
    if (run || !prog.length) return;
    place();
    say.set('Running…');
    begin(0);
  }
  function stop(msg, kind) {
    run = null;
    drawProg();
    say.set(msg, kind);
  }
  load(0);

  return {
    scene, cam: [[0, 7.2, 6.4], [0, 0, 0.3]],
    hint: 'Build a program in the panel, then Run · drag to look around',
    panel: [...intro(4, 'Program a robot dog', 'The dog does exactly what it is told, one step at a time. Write the steps that walk it to the charging dock without hitting a cone or the edge.'),
      h('div', { class: 'box' }, h('h2', null, 'Program'), h('div', { class: 'row' }, levelBtns), progEl,
        h('div', { class: 'row' }, ['F', 'L', 'R'].map((c) => h('button', { class: 'btn', type: 'button', onclick: () => add(c) }, NAMES[c]))),
        h('div', { class: 'row', style: 'align-items:center' }, runBtn, h('button', { class: 'btn', type: 'button', onclick: () => { if (!run) { prog = []; place(); drawProg(); } } }, 'Clear'), count)),
      say.el],
    tick(dt) {
      const moving = run && prog[run.i] === 'F';
      amount = lerp(amount, run ? (moving ? 1 : 0.5) : 0, Math.min(1, dt * 8));
      phase += dt * (run ? 13 : 3);
      dog.gait(phase, amount);
      if (!run) return;
      run.t += dt / 0.5;
      const u = Math.min(1, run.t), e = smooth(run.bump ? Math.sin(u * Math.PI) * 0.32 : u);
      pose.x = lerp(run.from.x, run.to.x, e);
      pose.z = lerp(run.from.z, run.to.z, e);
      pose.rot = lerp(run.from.rot, run.to.rot, e);
      mover.position.set(pose.x, TOP, pose.z);
      mover.rotation.y = pose.rot;
      if (u < 1) return;
      const L = LEVELS[level], i = run.i;
      if (run.bump) return stop(`Bump at step ${i + 1}: something is in the way. Change the program and run it again.`, 'bad');
      if (pose.c === L.goal[0] && pose.r === L.goal[1]) {
        solved.add(level);
        levelBtns[level].textContent = `Level ${level + 1} ✓`;
        if (solved.size === LEVELS.length) complete('dog', 'All three levels ✓');
        else toast(`Level ${level + 1} solved ✓`);
        return stop(`Docked in ${i + 1} steps.` + (solved.size === LEVELS.length ? ' Every level done.' : ' Try the next level.'), 'ok');
      }
      if (i + 1 < prog.length) begin(i + 1);
      else stop('Out of steps and not at the dock yet. Add what is missing and run it again.', 'bad');
    },
  };
}

/* ============================================================== 5 · print */

function printBench() {
  const scene = makeScene();
  const P = pal('sky');
  const printer = buildPrinter(P);
  scene.add(printer.root);
  const QUAL = [{ name: 'Fine', mm: 0.1, layer: 0.025, secs: 9 }, { name: 'Standard', mm: 0.2, layer: 0.05, secs: 6 }, { name: 'Draft', mm: 0.3, layer: 0.1, secs: 3.5 }];
  const COLOURS = ['teal', 'violet', 'amber', 'sky'];
  const pick = { shape: 'vase', q: 1, colour: 'teal' };
  let ticket, job = null, n = 0, printing = false, angle = 0, filled = 0;
  const mat = tint('teal');
  const say = sayer('');
  const ticketEl = h('p', { class: 'ticket' });
  const est = h('p', { class: 'note' });
  const bar = h('div', { style: 'transform:scaleX(0)' });
  const printBtn = h('button', { class: 'btn primary', type: 'button', onclick: start }, 'Print ▶');
  const group = (items, on) => items.map(([label, value]) => {
    const b = h('button', { class: 'btn', type: 'button', onclick: () => { if (!printing) { on(value); sync(); } } }, label);
    b.value = value;
    return b;
  });
  const shapeBtns = group(Object.entries(SHAPES).map(([k, v]) => [v.name, k]), (v) => { pick.shape = v; });
  const qualBtns = group(QUAL.map((q, i) => [`${q.name} ${q.mm} mm`, i]), (v) => { pick.q = +v; });
  const swatches = COLOURS.map((c) => h('button', { class: 'sw', type: 'button', title: nameOf(c), 'aria-label': nameOf(c), style: `background:${cssOf(c)}`, onclick: () => { if (!printing) { pick.colour = c; sync(); } } }));

  function sync() {
    shapeBtns.forEach((b) => b.classList.toggle('on', b.value === pick.shape));
    qualBtns.forEach((b) => b.classList.toggle('on', +b.value === pick.q));
    swatches.forEach((b, i) => b.classList.toggle('on', COLOURS[i] === pick.colour));
    const sh = SHAPES[pick.shape], q = QUAL[pick.q];
    const mins = Math.round((sh.height * 100 / q.mm) * 0.38);
    let vol = 0;
    for (let i = 0; i < 20; i++) vol += sh.r((i + 0.5) / 20) ** 2;
    est.textContent = `Estimate: ${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min · ${Math.round(vol * sh.height * 28)} g of filament · ${Math.round(sh.height * 100 / q.mm)} layers`;
  }
  function order() {
    const shapes = Object.keys(SHAPES);
    do {
      ticket = { shape: shapes[Math.floor(Math.random() * shapes.length)], q: Math.floor(Math.random() * QUAL.length), colour: COLOURS[Math.floor(Math.random() * COLOURS.length)] };
    } while (ticket.shape === pick.shape && ticket.q === pick.q && ticket.colour === pick.colour);
    label();
  }
  function label() {
    const q = QUAL[ticket.q];
    ticketEl.replaceChildren('A ', h('b', null, `${nameOf(ticket.colour)} ${SHAPES[ticket.shape].name.toLowerCase()}`), ', ', h('b', null, `${q.name.toLowerCase()} finish`), ` (${q.mm} mm layers).`);
    swatches.forEach((b, i) => { b.title = nameOf(COLOURS[i]); b.setAttribute('aria-label', b.title); });
  }
  relabels.push(label);
  function start() {
    if (printing) return;
    if (job) { printer.plate.remove(job.mesh); job.mesh.geometry.dispose(); job.mesh.dispose(); }
    mat.userData.name = pick.colour;
    paint(mat);
    job = makePrint(pick.shape, QUAL[pick.q].layer, mat);
    job.made = { ...pick };
    printer.plate.add(job.mesh);
    n = 0;
    printing = true;
    printBtn.disabled = true;
    say.set('Printing, one layer at a time…');
  }
  function finish() {
    printing = false;
    printBtn.disabled = false;
    const m = job.made, wrong = [];
    if (m.shape !== ticket.shape) wrong.push(`a ${SHAPES[ticket.shape].name.toLowerCase()}`);
    if (m.colour !== ticket.colour) wrong.push(`in ${nameOf(ticket.colour)}`);
    if (m.q !== ticket.q) wrong.push(`at ${QUAL[ticket.q].name.toLowerCase()} quality`);
    if (wrong.length) return say.set(`Printed fine, but the order asked for it ${wrong.join(', ')}. Change the settings and print again.`.replace('for it a ', 'for a '), 'bad');
    filled++;
    say.set(`Order filled — ${filled} so far. A new one just came in.`, 'ok');
    complete('print', 'Order filled ✓');
    order();
  }
  order();
  sync();
  say.set('Match the three settings to the order, then press Print.');
  printer.nozzle(0.5, 0, 0);

  return {
    scene, cam: [[2.9, 2.5, 4.4], [0, 1.0, 0]],
    hint: 'Set shape, quality and colour in the panel · drag to look around',
    panel: [...intro(5, 'Run a 3D printer', 'An order is waiting. Set the printer up to match it — shape, layer height and filament colour — and print the part.'),
      h('div', { class: 'box' }, h('h2', null, 'Order'), ticketEl),
      h('div', { class: 'box' }, h('h2', null, 'Printer'), h('div', { class: 'row' }, shapeBtns), h('div', { class: 'row' }, qualBtns), h('div', { class: 'row' }, swatches), est,
        h('div', { class: 'meter' }, bar), h('div', { class: 'row', style: 'margin-top:14px' }, printBtn)),
      say.el],
    tick(dt) {
      if (!printing) return;
      const q = QUAL[job.made.q];
      n += dt * (job.layers / q.secs);
      angle += dt * 11;
      printer.spool.rotation.z -= dt * 1.4;
      const i = Math.min(job.layers - 1, Math.floor(n));
      job.show(i + 1);
      bar.style.transform = `scaleX(${Math.min(1, n / job.layers)})`;
      if (n >= job.layers) {
        printer.nozzle(job.layers * job.layer + 0.3, 0, 0);
        finish();
      } else printer.nozzle((i + 1) * job.layer, job.radius(i), angle);
    },
  };
}

/* ============================================================== 6 · badge */

function badgeBench() {
  const scene = makeScene();
  const P = pal('violet');
  const badge = buildBadge(P, tint('amber'));
  const home = new THREE.Vector3(0, 0.8, 0);
  const SCREENS = ['name', 'face', 'logo'];
  let lift = 0, screen = 0;
  const nameIn = h('input', { class: 'field', type: 'text', maxLength: 14, placeholder: 'Type your name', autocomplete: 'off', 'aria-label': 'Name on the badge', oninput: () => { screen = 0; draw(); } });
  const draw = () => badge.show(A.built ? SCREENS[screen] : 'off', nameIn.value);
  const flip = (d) => { screen = (screen + d + SCREENS.length) % SCREENS.length; draw(); };
  const after = h('div', { hidden: true },
    h('div', { class: 'box' }, h('h2', null, 'Your badge'), nameIn,
      h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn', type: 'button', onclick: () => flip(-1) }, '◀ Previous screen'), h('button', { class: 'btn', type: 'button', onclick: () => flip(1) }, 'Next screen ▶'))),
    h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn primary', type: 'button', onclick: () => go('chip') }, 'Meet the chip inside →'), h('button', { class: 'btn', type: 'button', onclick: () => A.reset() }, 'Take it apart')));
  const A = assembly(scene, P, badge, home, [
    { key: 'back', name: 'Rear shell', what: 'The tray everything sits in, with the lanyard loop', needs: [], scale: 0.62, mid: [0, -0.08, -0.18] },
    { key: 'board', name: 'Chip board', what: 'An ESP32, the brain of the badge', needs: ['back'], scale: 1, mid: [0, -0.03, -0.3], why: 'The chip board screws into the rear shell.' },
    { key: 'battery', name: 'Battery', what: 'Rechargeable, tucked in below the board', needs: ['back'], scale: 1, mid: [0, -0.02, 0.36], why: 'The battery sits in the rear shell.' },
    { key: 'screen', name: 'Round screen', what: 'Plugs into the chip board with a ribbon', needs: ['board'], scale: 1.1, mid: [0, 0.05, -0.2], why: 'The screen has nothing to plug into yet.' },
    { key: 'front', name: 'Front shell', what: 'Closes the case around the screen', needs: ['screen', 'battery'], scale: 0.62, mid: [0, 0.03, 0], why: 'The front shell closes the case, so it goes on after what is inside.' },
    { key: 'caps', name: 'Buttons', what: 'Three caps pressed in from the front', needs: ['front'], scale: 1.5, mid: [0, 0.085, 0.43], why: 'The button caps sit in the holes of the front shell.' },
  ], 'Start with the shell everything else sits in.', {
    reset() { lift = 0; screen = 0; after.hidden = true; badge.show('off'); },
    done() {
      after.hidden = false;
      draw();
      A.say.set('Six parts, one badge. The screen is on — put your name on it.', 'ok');
      complete('badge', 'Badge assembled ✓');
    },
  });

  return {
    scene, cam: [[0, 5.4, 8.8], [0, 0.5, 1.7]],
    hint: 'Click a part on the tray to fit it · drag to look around',
    panel: [...intro(6, 'Build a name badge', 'A badge with a screen is a small computer in a case. Six parts sit on the tray — stack them from the back to the front, then switch it on and put your name on it.'),
      h('div', { class: 'box' }, h('h2', null, 'Parts'), A.list), A.say.el, after],
    click: A.click, hover: A.hover,
    tick(dt) {
      A.tick(dt);
      if (!A.built) return;
      lift = Math.min(1, lift + dt / 1.4);
      const k = smooth(lift), t = A.time;
      // off the jig, stood up and held towards the camera so the screen can be read
      badge.root.position.set(0, home.y + k * 1.25 + Math.sin(t * 1.4) * 0.04 * k, k * 2.6);
      badge.root.rotation.set(k * 0.95, 0, Math.sin(t * 0.8) * 0.3 * k);
      badge.root.scale.setScalar(1 + k * 0.7);
    },
  };
}

/* =============================================================== 7 · chip */

function chipBench() {
  const scene = makeScene();
  const P = pal('teal');
  const chip = buildChip(P, tint('red'));
  scene.add(chip.root);
  const GPIO = CHIP_PINS.indexOf('GPIO 2');
  const PROGS = {
    blink: { name: 'Blink', level: (t, ms) => (t % (2 * ms) < ms ? 1 : 0),
      code: (ms) => `void loop() {\n  digitalWrite(2, HIGH);  // LED on\n  delay(${ms});\n  digitalWrite(2, LOW);   // LED off\n  delay(${ms});\n}` },
    pulse: { name: 'Pulse', level: (t, ms) => 0.5 - 0.5 * Math.cos((t / ms) * Math.PI),
      code: (ms) => `void loop() {\n  for (int b = 0; b <= 255; b++) {\n    analogWrite(2, b);    // brighter\n    delay(${Math.max(1, Math.round(ms / 255))});\n  }\n  for (int b = 255; b >= 0; b--) {\n    analogWrite(2, b);    // dimmer\n    delay(${Math.max(1, Math.round(ms / 255))});\n  }\n}` },
    sos: { name: 'SOS',
      level(t, ms) {
        const u = ms / 3;
        let x = (t / u) % 34; // S: 3 dots, O: 3 dashes, S: 3 dots, then a pause
        for (const len of [1, 1, 1, 3, 3, 3, 1, 1, 1]) {
          if (x < len) return 1;
          x -= len + 1;
          if (x < 0) return 0;
        }
        return 0;
      },
      code: (ms) => `void loop() {\n  flash(3, ${Math.round(ms / 3)});   // S  · · ·\n  flash(3, ${ms});   // O  – – –\n  flash(3, ${Math.round(ms / 3)});   // S  · · ·\n  delay(${Math.round(ms / 3) * 7});\n}` },
  };
  const s = { usb: false, plugK: 0, pin: null, prog: 'blink', ms: 500, loaded: null, loading: 0, t: 0 };
  const say = sayer('');
  const usbBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => plugIn(!s.usb) }, 'Plug in USB');
  const pinBtns = CHIP_PINS.map((name, i) => h('button', { class: 'btn', type: 'button', onclick: () => setPin(i) }, name));
  const progBtns = Object.entries(PROGS).map(([k, p]) => { const b = h('button', { class: 'btn', type: 'button', onclick: () => { s.prog = k; sync(); } }, p.name); b.value = k; return b; });
  const speedOut = h('output', null, '');
  const speed = h('input', { type: 'range', min: 100, max: 1000, step: 50, value: s.ms, oninput: () => { s.ms = +speed.value; sync(); } });
  const code = h('pre', { class: 'code' });
  const bar = h('div', { style: 'transform:scaleX(0)' });
  const upBtn = h('button', { class: 'btn primary', type: 'button', onclick: upload }, 'Upload ▶');

  function sync() {
    usbBtn.textContent = s.usb ? 'Unplug USB' : 'Plug in USB';
    usbBtn.classList.toggle('primary', !s.usb);
    pinBtns.forEach((b, i) => b.classList.toggle('on', i === s.pin));
    progBtns.forEach((b) => b.classList.toggle('on', b.value === s.prog));
    speedOut.textContent = s.ms + ' ms';
    code.textContent = PROGS[s.prog].code(s.ms);
    upBtn.disabled = !s.usb || !!s.loading;
    upBtn.classList.toggle('primary', s.usb);
    const edited = s.loaded && (s.loaded.prog !== s.prog || s.loaded.ms !== s.ms);
    if (s.loading) return;
    if (!s.usb) say.set(s.loaded ? 'Unplugged. The program stays in the chip’s memory — plug it back in and it starts again.' : 'The board has no power yet. Plug in the USB cable.');
    else if (s.pin === 0) say.set('3V3 is always on, so the LED is lit all the time and the chip cannot switch it. Try another pin.', 'bad');
    else if (s.pin === 1) say.set('Now both legs are on ground: no current flows and the LED stays dark. Try another pin.', 'bad');
    else if (s.pin == null) say.set(s.loaded ? 'The program is switching GPIO 2, but nothing is wired to it. Run the LED’s long leg there.' : 'The red power light is on. Now run the LED’s long leg to a pin.');
    else if (!s.loaded) say.set('GPIO 2 is a pin a program can switch on and off. Pick a program and press Upload.');
    else if (edited) say.set('The code has changed. Press Upload to send the new version to the chip.');
    else say.set(`“${PROGS[s.loaded.prog].name}” is running on the chip. Change the program or the speed and upload again.`, 'ok');
  }
  function plugIn(on) {
    s.usb = on;
    s.t = 0;
    if (!on) s.loading = 0;
    sync();
  }
  function setPin(i) {
    s.pin = s.pin === i ? null : i;
    chip.wire(s.pin);
    sync();
    if (s.usb && s.loaded && s.pin === GPIO) complete('chip', 'First program running ✓');
  }
  function upload() {
    if (!s.usb || s.loading) return;
    s.loading = 0.001;
    sync();
    say.set('Uploading over USB…');
  }
  sync();

  const hit = (ray) => ray.intersectObjects([...chip.pins, chip.plug], true)[0]?.object.userData;
  return {
    scene, cam: [[0.25, 2.6, 3.1], [0.05, 0.2, 0.25]],
    hint: 'Three steps in the panel · you can also click the cable and the glowing pins',
    panel: [...intro(7, 'Set up a chip', 'This is an ESP32: a whole computer on a board the size of a stick of gum. Give it power, wire one LED to a pin, and load your first program.'),
      say.el,
      h('div', { class: 'box' }, h('h2', null, '1 · Power'), h('div', { class: 'row' }, usbBtn)),
      h('div', { class: 'box' }, h('h2', null, '2 · Wire the LED'), h('p', { class: 'note', style: 'margin:0 0 10px' }, 'The short leg is already on ground. The long leg goes to…'), h('div', { class: 'row' }, pinBtns)),
      h('div', { class: 'box' }, h('h2', null, '3 · Program'), h('div', { class: 'row' }, progBtns), h('label', { class: 'slide', style: 'grid-template-columns:62px 1fr 60px' }, 'Speed', speed, speedOut), code,
        h('div', { class: 'meter' }, bar), h('div', { class: 'row', style: 'margin-top:14px' }, upBtn))],
    click(ray) { const u = hit(ray); if (u?.usb) plugIn(!s.usb); else if (u?.pin != null) setPin(u.pin); },
    hover: (ray) => { const u = hit(ray); return !!u && (u.usb || u.pin != null); },
    tick(dt) {
      s.t += dt;
      s.plugK = clamp(s.plugK + (s.usb ? dt : -dt) / 0.35, 0, 1);
      chip.usb(smooth(s.plugK));
      const powered = s.usb && s.plugK === 1;
      if (s.loading) {
        s.loading = powered ? s.loading + dt / 1.6 : s.loading;
        if (s.loading >= 1) {
          s.loading = 0;
          s.loaded = { prog: s.prog, ms: s.ms };
          s.t = 0;
          sync();
          if (s.pin === GPIO) complete('chip', 'First program running ✓');
          else toast('Program uploaded ✓');
        }
      }
      bar.style.transform = `scaleX(${s.loading})`;
      chip.power(powered);
      chip.busy(powered && !!s.loading && s.t % 0.12 < 0.06);
      const out = powered && s.loaded && !s.loading ? PROGS[s.loaded.prog].level(s.t * 1000, s.loaded.ms) : 0;
      chip.led(!powered ? 0 : s.pin === 0 ? 1 : s.pin === GPIO ? out : 0);
    },
  };
}

/* ------------------------------------------------------------------ rooms */

const BENCHES = [
  { id: 'build', name: 'Assemble', make: buildBench },
  { id: 'fly', name: 'Fly', make: flyBench },
  { id: 'arm', name: 'Pick & place', make: armBench },
  { id: 'dog', name: 'Program', make: dogBench },
  { id: 'print', name: 'Print', make: printBench },
  { id: 'badge', name: 'Badge', make: badgeBench },
  { id: 'chip', name: 'Chip', make: chipBench },
];
const tabsEl = $('tabs'), panelEl = $('panel'), hintEl = $('hint');
let active = null;

BENCHES.forEach((b, i) => {
  b.tab = h('button', { class: 'tab', type: 'button', role: 'tab', onclick: () => go(b.id) }, h('i', null, String(i + 1)), b.name);
  tabsEl.append(b.tab);
});
function paintTabs() {
  BENCHES.forEach((b, i) => {
    b.tab.classList.toggle('done', done.has(b.id));
    b.tab.firstChild.textContent = done.has(b.id) ? '✓' : String(i + 1);
    b.tab.setAttribute('aria-selected', b === active);
  });
}
function go(id) {
  const b = BENCHES.find((x) => x.id === id) || BENCHES[0];
  if (b === active) return;
  keys.clear();
  b.live ??= b.make();
  active = b;
  const { cam, orbit = true, panel, hint } = b.live;
  controls.enabled = orbit;
  // a narrow (phone) stage sees less to the sides, so stand further back
  controls.target.set(...cam[1]);
  camera.position.set(...cam[0]).sub(controls.target).multiplyScalar(Math.max(1, 1.2 / camera.aspect)).add(controls.target);
  controls.update();
  b.live.enter?.();
  panelEl.replaceChildren(...panel);
  panelEl.scrollTop = 0;
  hintEl.textContent = hint;
  hintEl.hidden = !hint;
  canvas.style.cursor = '';
  paintTabs();
  if (location.hash.slice(1) !== b.id) history.replaceState(null, '', '#' + b.id);
}

/* ------------------------------------------------------------------ input */

const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range';
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || !active?.live.keys) return;
  const onButton = e.target.tagName === 'BUTTON' || e.target.tagName === 'A';
  if (e.code === 'Space' && onButton) return; // let the focused button do its own thing
  if (/^(Space|Arrow)/.test(e.code) && e.target.type !== 'range') e.preventDefault();
  if (!e.repeat) active.live.key?.(e.code);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function aim(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray;
}
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 6) active?.live.click?.(aim(e));
  downAt = null;
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && active?.live.hover) canvas.style.cursor = active.live.hover(aim(e)) ? 'pointer' : '';
});

/* ------------------------------------------------------------------- loop */

function resize() {
  const w = stageEl.clientWidth || 1, hh = stageEl.clientHeight || 1;
  renderer.setSize(w, hh, false);
  camera.aspect = w / hh;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stageEl);
resize();

new MutationObserver(() => {
  const light = isLight();
  for (const [P, name] of pals) P.set(accent(name), light);
  tints.forEach(paint);
  for (const s of scenes) s.userData.theme(light);
  for (const f of relabels) f();
}).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-festive'] });

window.addEventListener('hashchange', () => go(location.hash.slice(1)));
go(location.hash.slice(1));
$('boot').remove();
window.lab = { go, benches: BENCHES }; // for the console, and for tests

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!active) return;
  if (controls.enabled) controls.update();
  active.live.tick(dt);
  renderer.render(active.live.scene, camera);
});
