// 9up — the hardware, drawn with three.js. Every model is built from boxes,
// cylinders and spheres at load time: there are no model files to download.
// The gallery on the home page (gallery.js) and the hands-on lab (lab.js) both
// build their machines from here. three.js comes from vendor/three (see the
// import map in the page).
//
// Conventions: Y is up, the ground is y = 0, a machine faces +X.

import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/three/RoundedBoxGeometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
export const smooth = (k) => k * k * (3 - 2 * k);

/* ---------------------------------------------------------------- palette */

let blobTex;
function blob() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return (blobTex = new THREE.CanvasTexture(c));
}

/** The handful of materials one machine is made of. `set` recolours them in place. */
export function palette(accent, light) {
  const P = {
    shell: new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05 }),
    dark: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.25 }),
    accent: new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 }),
    glow: new THREE.MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 0.9 }),
    ghost: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }),
    shadow: new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }),
    line: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }),
    set(accent, light) {
      P.shell.color.set(light ? 0xdde4ee : 0xe4eaf4);
      P.dark.color.set(light ? 0x3b4a63 : 0x4a5880);
      for (const m of [P.accent, P.glow, P.ghost]) m.color.set(accent);
      P.glow.emissive.set(accent);
      P.shadow.color.set(light ? 0x0f172a : accent);
      P.shadow.opacity = light ? 0.26 : 0.3;
      P.line.color.set(light ? 0x0f172a : 0xffffff);
      return P;
    },
  };
  return P.set(accent, light);
}

/* ---------------------------------------------------------------- helpers */

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
export const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
export const rbox = (w, h, d, r, mat, x, y, z) => mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z);
export const cyl = (r1, r2, h, mat, x, y, z, seg = 24) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat, x, y, z);
export const ball = (r, mat, x, y, z) => mesh(new THREE.SphereGeometry(r, 24, 16), mat, x, y, z);
export const torus = (R, tube, mat, x, y, z, arc = Math.PI * 2) => mesh(new THREE.TorusGeometry(R, tube, 10, 36, arc), mat, x, y, z);
export function grp(x = 0, y = 0, z = 0, ...kids) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (kids.length) g.add(...kids);
  return g;
}
/**
 * A flat shape pulled out along +Z into a solid. The vendored three.js (r175)
 * returns ExtrudeGeometry without its two end faces, so they are added here.
 */
function solid(shape, depth, seg = 16) {
  const side = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: seg });
  const sn = side.attributes.normal.array;
  for (let i = 2; i < sn.length; i += 3) if (Math.abs(sn[i]) > 0.9) return side; // this build makes them itself
  const top = new THREE.ShapeGeometry(shape, seg).toNonIndexed();
  const flat = top.attributes.position.array, n = flat.length / 3;
  const pos = new Float32Array(sn.length + n * 6), nor = new Float32Array(pos.length);
  pos.set(side.attributes.position.array);
  nor.set(sn);
  for (let v = 0; v < n; v++) {
    const t = sn.length + v * 3, b = sn.length + (n + v - (v % 3) + [0, 2, 1][v % 3]) * 3; // the far face is wound the other way
    pos.set([flat[v * 3], flat[v * 3 + 1], depth], t);
    pos.set([flat[v * 3], flat[v * 3 + 1], 0], b);
    nor[t + 2] = 1;
    nor[b + 2] = -1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}
/** A round bar from a to b. */
export function rod(a, b, r, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const m = cyl(r, r, A.distanceTo(B), mat, 0, 0, 0, 12);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, B.sub(A).normalize());
  return m;
}
function turned(m, rx = 0, ry = 0, rz = 0) {
  m.rotation.set(rx, ry, rz);
  return m;
}
function flat(mat, w, d, y = 0.004) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.rotation.x = -Math.PI / 2;
  m.scale.set(w, d, 1);
  m.position.y = y;
  return m;
}
/** Dashes on the ground that slide backwards: the machine looks like it is moving. */
function dashes(P, speed) {
  const g = grp(), span = 3.6, n = 4;
  const bits = [];
  for (let i = 0; i < n; i++) {
    const d = flat(P.line, 0.42, 0.045);
    d.position.z = 0.55;
    g.add(d);
    bits.push(d);
  }
  let off = 0;
  g.userData.tick = (dt) => {
    off += dt * speed;
    bits.forEach((d, i) => {
      const x = span / 2 - (((i * span) / n + off) % span);
      d.position.x = x;
      d.scale.x = 0.42 * clamp(2.2 - Math.abs(x) * 1.25, 0, 1);
    });
  };
  return g;
}

/* ------------------------------------------------------------------ drone */

/** A quadcopter in six parts, so the factory can put it together. Origin: centre of the body; the skids touch down at -ground. */
export function buildDrone(P) {
  const frame = grp();
  frame.add(rbox(0.78, 0.17, 0.44, 0.08, P.shell), rbox(0.4, 0.08, 0.3, 0.035, P.dark, -0.04, 0.1, 0), ball(0.03, P.glow, -0.39, 0.01, 0));
  for (const s of [-1, 1]) {
    frame.add(
      rod([-0.2, -0.07, s * 0.16], [-0.26, -0.3, s * 0.25], 0.018, P.dark),
      rod([0.2, -0.07, s * 0.16], [0.26, -0.3, s * 0.25], 0.018, P.dark),
      rod([-0.36, -0.3, s * 0.25], [0.36, -0.3, s * 0.25], 0.022, P.dark),
    );
  }
  const arms = grp(), motors = grp(), props = grp();
  const spinners = [], discs = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 0.62, z = sz * 0.62;
    arms.add(rod([sx * 0.3, 0, sz * 0.15], [x, 0.03, z], 0.035, P.dark));
    motors.add(cyl(0.085, 0.085, 0.03, P.accent, x, 0.04, z), cyl(0.065, 0.075, 0.11, P.shell, x, 0.11, z));
    const rotor = grp(x, 0.185, z, box(0.54, 0.012, 0.05, P.accent), cyl(0.025, 0.025, 0.04, P.dark));
    rotor.userData.dir = sx * sz;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.27, 28), P.ghost);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, 0.19, z);
    disc.visible = false;
    props.add(rotor, disc);
    spinners.push(rotor);
    discs.push(disc);
  }
  const battery = grp(0, 0, 0, rbox(0.36, 0.1, 0.2, 0.03, P.accent, 0, -0.13, 0), box(0.06, 0.11, 0.21, P.dark, 0, -0.13, 0));
  const lens = turned(cyl(0.04, 0.04, 0.05, P.glow, 0.49, -0.07, 0, 16), 0, 0, Math.PI / 2);
  const camera = grp(0, 0, 0, ball(0.08, P.dark, 0.42, -0.07, 0), lens);

  const parts = { frame, arms, motors, props, battery, camera };
  const root = grp(0, 0, 0, ...Object.values(parts));
  let angle = 0;
  return {
    root, parts, ground: 0.325,
    /** Turn the propellers; power 0..1. */
    spin(dt, power) {
      angle += dt * (6 + power * 44);
      for (const r of spinners) r.rotation.y = angle * r.userData.dir;
      for (const d of discs) d.visible = power > 0.25;
    },
  };
}

/* -------------------------------------------------------------------- dog */

/** A quadruped. `gait(phase, amount)` poses the legs: amount 0 is standing still, 1 a full trot. */
export function buildDog(P) {
  const root = grp();
  const body = grp(0, 0.7, 0);
  body.add(rbox(1.0, 0.3, 0.42, 0.1, P.shell), rbox(0.26, 0.312, 0.432, 0.06, P.accent, -0.06, 0, 0), rod([0.4, 0.06, 0], [0.6, 0.3, 0], 0.08, P.dark));
  const head = grp(0.7, 0.36, 0);
  head.add(rbox(0.36, 0.26, 0.3, 0.08, P.shell), rbox(0.05, 0.09, 0.24, 0.02, P.glow, 0.165, 0.045, 0), rbox(0.18, 0.11, 0.2, 0.04, P.dark, 0.2, -0.07, 0));
  for (const s of [-1, 1]) head.add(turned(rbox(0.07, 0.16, 0.08, 0.025, P.accent, -0.09, 0.18, s * 0.11), s * 0.25, 0, 0.3));
  const tail = grp(-0.5, 0.1, 0, rod([0, 0, 0], [-0.2, 0.26, 0], 0.03, P.dark), ball(0.05, P.glow, -0.2, 0.26, 0));
  body.add(head, tail);
  const legs = [];
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const knee = grp(0, -0.32, 0, rbox(0.085, 0.36, 0.085, 0.03, P.shell, 0, -0.16, 0), ball(0.065, P.dark, 0, -0.33, 0));
    const hipJ = grp(sx * 0.36, -0.08, sz * 0.2, rbox(0.11, 0.38, 0.11, 0.04, P.dark, 0, -0.15, 0), turned(cyl(0.075, 0.075, 0.13, P.accent, 0, 0, 0, 16), Math.PI / 2), knee);
    hipJ.userData = { knee, off: sx * sz > 0 ? 0 : Math.PI };
    body.add(hipJ);
    legs.push(hipJ);
  }
  root.add(body);
  function gait(phase, amount = 1) {
    for (const l of legs) {
      const p = phase + l.userData.off;
      l.rotation.z = 0.35 + Math.sin(p) * 0.42 * amount;
      l.userData.knee.rotation.z = -0.8 - Math.max(0, Math.cos(p)) * 0.55 * amount;
    }
    body.position.y = 0.7 + Math.abs(Math.sin(phase)) * 0.025 * amount;
    tail.rotation.x = Math.sin(phase * 1.1) * 0.5;
    head.rotation.z = Math.sin(phase) * 0.04 * amount;
  }
  gait(0, 0);
  return { root, gait, head, tail };
}

/* -------------------------------------------------------------------- arm */

/** A desktop arm that always holds its gripper pointing down. `pose(yaw, reach, height, grip)` puts the fingertips at (reach, height). */
export function buildArm(P) {
  const L1 = 0.95, L2 = 0.95, G = 0.34, SH = 0.5;
  const root = grp(0, 0, 0, cyl(0.42, 0.48, 0.14, P.dark, 0, 0.07, 0, 40));
  const turret = grp(0, 0.14, 0, cyl(0.3, 0.34, 0.2, P.shell, 0, 0.1, 0, 32), rbox(0.2, 0.3, 0.34, 0.05, P.dark, 0, 0.3, 0));
  const hub = (r, w) => turned(cyl(r, r, w, P.accent, 0, 0, 0, 24), Math.PI / 2);
  const tip = grp(0, -G, 0);
  const fingers = [-1, 1].map(() => rbox(0.04, 0.16, 0.11, 0.015, P.accent, 0, -G + 0.07, 0));
  const wrist = grp(L2, 0, 0, hub(0.08, 0.2), cyl(0.045, 0.045, G - 0.18, P.dark, 0, -(G - 0.18) / 2, 0, 16), rbox(0.5, 0.05, 0.13, 0.02, P.dark, 0, -G + 0.165, 0), ...fingers, tip);
  const elbow = grp(L1, 0, 0, hub(0.1, 0.24), rbox(L2, 0.11, 0.13, 0.05, P.shell, L2 / 2, 0, 0), wrist);
  const shoulder = grp(0, SH - 0.14, 0, hub(0.13, 0.4), rbox(L1, 0.14, 0.17, 0.06, P.shell, L1 / 2, 0, 0), elbow);
  turret.add(shoulder);
  root.add(turret);
  function pose(yaw, reach, height, grip) {
    const dx = reach, dy = height + G - SH;
    const d = clamp(Math.hypot(dx, dy), 0.3, L1 + L2 - 0.01);
    const s = Math.atan2(dy, dx) + Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d));
    const e = -(Math.PI - Math.acos((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)));
    turret.rotation.y = yaw;
    shoulder.rotation.z = s;
    elbow.rotation.z = e;
    wrist.rotation.z = -(s + e);
    const gap = 0.2 - 0.08 * grip;
    fingers[0].position.x = -gap;
    fingers[1].position.x = gap;
  }
  pose(0, 1.2, 0.8, 0);
  return { root, pose, tip };
}

function armDemo(P) {
  const arm = buildArm(P);
  const root = grp(0, 0, 0, arm.root, flat(P.shadow, 1.8, 1.8));
  const cube = rbox(0.2, 0.2, 0.2, 0.03, P.glow, 0, 0, 0);
  const spots = [[0.75, 1.25], [-0.55, 1.15]]; // yaw, reach
  const place = (i) => cube.position.set(Math.cos(spots[i][0]) * spots[i][1], 0.1, -Math.sin(spots[i][0]) * spots[i][1]);
  place(0);
  root.add(cube);
  for (const [yaw, r] of spots) {
    const pad = flat(P.line, 0.5, 0.5, 0.006);
    pad.position.x = Math.cos(yaw) * r;
    pad.position.z = -Math.sin(yaw) * r;
    root.add(pad);
  }
  let from = 0, step = 0, k = 0;
  const HI = 0.75, LO = 0.1;
  const cur = [spots[0][0], spots[0][1], HI, 0];
  let start = cur.slice();
  return {
    root,
    tick(t, dt) {
      const A = spots[from], B = spots[1 - from];
      const goals = [[A[0], A[1], LO, 0], [A[0], A[1], LO, 1], [A[0], A[1], HI, 1], [B[0], B[1], HI, 1], [B[0], B[1], LO, 1], [B[0], B[1], LO, 0], [B[0], B[1], HI, 0]];
      k += dt / (step === 3 ? 1.1 : 0.55);
      const g = goals[step], e = smooth(Math.min(1, k));
      for (let i = 0; i < 4; i++) cur[i] = start[i] + (g[i] - start[i]) * e;
      arm.pose(cur[0], cur[1], cur[2], cur[3]);
      if (k >= 1) {
        if (step === 1) arm.tip.attach(cube);
        if (step === 5) { root.attach(cube); place(1 - from); cube.rotation.set(0, 0, 0); }
        k = 0;
        start = g.slice();
        if (++step === goals.length) { step = 0; from = 1 - from; }
      }
    },
  };
}

/* ---------------------------------------------------------------- printer */

export const SHAPES = {
  vase: { name: 'Vase', height: 0.8, seg: 28, r: (t) => 0.2 + 0.1 * Math.sin(t * 5.4 + 0.5) + 0.07 * t },
  rocket: { name: 'Rocket', height: 0.9, seg: 20, r: (t) => (t < 0.14 ? 0.32 - t * 0.9 : t < 0.68 ? 0.19 : 0.19 * (1 - (t - 0.68) / 0.32) + 0.012) },
  tower: { name: 'Twisted tower', height: 0.7, seg: 4, twist: 1.6, r: (t) => 0.32 - 0.1 * t },
  gear: { name: 'Gear', height: 0.3, gear: true, r: (t) => (t < 0.55 ? 0.4 : 0.17) },
};

function gearGeometry() {
  const s = new THREE.Shape(), n = 10;
  for (let i = 0; i < n * 4; i++) {
    const a = (i / (n * 4)) * Math.PI * 2, r = i % 4 < 2 ? 1 : 0.76;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(r, 0);
  }
  s.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.24, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = solid(s, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, -0.5, 0);
  return g;
}

/** A part, sliced into layers that can be shown one at a time. */
export function makePrint(key, layer, mat) {
  const sh = SHAPES[key];
  const n = Math.max(1, Math.round(sh.height / layer));
  const geo = sh.gear ? gearGeometry() : new THREE.CylinderGeometry(1, 1, 1, sh.seg);
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.castShadow = im.receiveShadow = true;
  im.frustumCulled = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const radius = (i) => sh.r((i + 0.5) / n) * (i % 2 ? 1 : 0.975);
  for (let i = 0; i < n; i++) {
    q.setFromAxisAngle(UP, (sh.twist || 0) * (i / n) + (sh.seg === 4 ? Math.PI / 4 : 0));
    m.compose(p.set(0, (i + 0.5) * layer, 0), q, s.set(radius(i), layer, radius(i)));
    im.setMatrixAt(i, m);
  }
  im.count = 0;
  return { mesh: im, layers: n, layer, radius, show(count) { im.count = clamp(Math.round(count), 0, n); } };
}

/** A bed-slinger: the head rides the gantry in X, the bed slides in Z, the gantry climbs in Y. */
export function buildPrinter(P) {
  const BED = 0.22;
  const root = grp(0, 0, 0, rbox(1.7, 0.14, 1.3, 0.05, P.dark, 0, 0.07, 0), rbox(1.8, 0.1, 0.12, 0.03, P.shell, 0, 1.94, -0.1), box(0.26, 0.08, 0.02, P.glow, -0.5, 0.08, 0.655));
  for (const s of [-1, 1]) root.add(rbox(0.1, 1.78, 0.1, 0.03, P.shell, s * 0.8, 1.03, -0.1));
  const plate = grp(0, BED, 0.05);
  const bed = grp(0, 0, 0, rbox(1.15, 0.04, 1.05, 0.015, P.shell, 0, BED - 0.02, 0.05), plate);
  const head = grp(0, 0, 0, rbox(0.2, 0.2, 0.16, 0.04, P.accent, 0, 0.02, 0.1), turned(mesh(new THREE.ConeGeometry(0.045, 0.1, 12), P.dark, 0, -0.13, 0.15), Math.PI));
  const gantry = grp(0, 1, -0.1, rbox(1.6, 0.07, 0.07, 0.02, P.dark), head);
  const spool = grp(0.45, 2.24, -0.1, torus(0.17, 0.075, P.accent), turned(cyl(0.1, 0.1, 0.16, P.dark, 0, 0, 0, 20), Math.PI / 2));
  root.add(bed, gantry, spool, rod([0.45, 1.98, -0.1], [0.45, 2.24, -0.1], 0.025, P.dark));
  return {
    root, plate, spool,
    /** Put the nozzle `top` above the bed, at angle `a` around a circle of radius `r`. */
    nozzle(top, r, a) {
      gantry.position.y = BED + top + 0.185;
      head.position.x = Math.cos(a) * r;
      bed.position.z = -Math.sin(a) * r;
    },
  };
}

function printerDemo(P) {
  const pr = buildPrinter(P);
  const job = makePrint('vase', 0.04, P.glow);
  pr.plate.add(job.mesh);
  const root = grp(0, 0, 0, pr.root, flat(P.shadow, 2.6, 2.0));
  root.scale.setScalar(0.72);
  let n = 0;
  return {
    root,
    tick(t, dt) {
      n += dt * 3.2;
      const total = job.layers + 6;
      if (n > total) n = 0;
      const i = Math.min(job.layers - 1, Math.floor(n));
      job.show(n);
      const printing = n < job.layers;
      pr.nozzle((printing ? i + 1 : job.layers) * job.layer + (printing ? 0 : 0.15), printing ? job.radius(i) : 0, t * 9);
      if (printing) pr.spool.rotation.z -= dt * 1.5;
    },
  };
}

function droneDemo(P) {
  const d = buildDrone(P);
  const shadow = flat(P.shadow, 1.6, 1.6);
  d.root.scale.setScalar(1.25);
  const root = grp(0, 0, 0, d.root, shadow);
  return {
    root,
    tick(t, dt) {
      const s = Math.sin(t * 1.4), c = Math.cos(t * 1.4);
      d.root.position.set(s * 0.22, 1.02 - c * 0.12, 0);
      d.root.rotation.set(Math.sin(t * 0.9) * 0.06, 0, -c * 0.1);
      d.spin(dt, 1);
      shadow.position.x = s * 0.22;
      shadow.scale.setScalar(1.7 + c * 0.25);
    },
  };
}

function dogDemo(P) {
  const d = buildDog(P);
  const ground = dashes(P, 1.7);
  const root = grp(0, 0, 0, d.root, ground, flat(P.shadow, 2.0, 1.0));
  d.root.scale.setScalar(1.15);
  return { root, tick(t, dt) { d.gait(t * 7); ground.userData.tick(dt); } };
}

/* ------------------------------------------------------------------ badge */

function badgeOutline() {
  const w = 0.5, h = 0.675, r = 0.14, s = new THREE.Shape(), n = 8;
  [[w - r, -h + r], [w - r, h - r], [-w + r, h - r], [-w + r, -h + r]].forEach(([cx, cy], c) => {
    for (let i = 0; i <= n; i++) {
      const a = (c - 1 + i / n) * Math.PI / 2, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (c || i) s.lineTo(x, y);
      else s.moveTo(x, y);
    }
  });
  s.closePath();
  return s;
}
/** The badge outline as a slab from y0 up, lying flat; `holes` are [x, z, radius]. */
function slab(mat, y0, depth, holes = []) {
  const s = badgeOutline();
  for (const [x, z, r] of holes) {
    const hole = new THREE.Path();
    hole.absarc(x, -z, r, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  const g = solid(s, depth, 20);
  g.rotateX(-Math.PI / 2);
  return mesh(g, mat, 0, y0, 0);
}

/**
 * A name badge with a round screen, in six parts. It is built lying on its back:
 * the face looks up (+Y) and the lanyard end points to -Z. `show(what, name)` draws
 * the screen: 'off', 'name', 'face' or 'logo'.
 */
export function buildBadge(P, rear = P.glow) {
  const SZ = -0.2, BZ = 0.43, BX = [-0.23, 0, 0.23];
  const loop = turned(torus(0.2, 0.028, P.dark, 0, -0.07, -0.84), Math.PI / 2);
  const back = grp(0, 0, 0, slab(rear, -0.12, 0.07), rbox(0.2, 0.06, 0.1, 0.02, P.dark, 0, -0.085, -0.68), loop);
  const board = grp(0, 0, 0, rbox(0.72, 0.03, 0.44, 0.012, P.dark, 0, -0.035, -0.3), rbox(0.3, 0.035, 0.26, 0.012, P.shell, 0.14, -0.005, -0.3), rbox(0.1, 0.04, 0.16, 0.01, P.shell, -0.3, -0.005, -0.3));
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) board.add(box(0.03, 0.014, 0.03, P.accent, -0.3 + i * 0.075, -0.016, -0.3 + s * 0.19));
  const battery = grp(0, 0, 0, rbox(0.66, 0.06, 0.4, 0.02, P.shell, 0, -0.02, 0.36), box(0.67, 0.062, 0.1, P.accent, 0, -0.02, 0.36), box(0.05, 0.03, 0.12, P.dark, 0.34, -0.02, 0.36));

  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.325, 48), new THREE.MeshBasicMaterial({ map: tex }));
  glass.rotation.x = -Math.PI / 2;
  glass.position.set(0, 0.087, SZ);
  const screen = grp(0, 0, 0, cyl(0.36, 0.36, 0.07, P.dark, 0, 0.05, SZ, 48), glass, box(0.2, 0.012, 0.16, P.accent, 0, 0.012, SZ + 0.3));

  const front = grp(0, 0, 0, slab(P.accent, -0.05, 0.155, [[0, SZ, 0.335], ...BX.map((x) => [x, BZ, 0.068])]));
  const caps = grp(0, 0, 0, ...BX.map((x, i) => cyl(0.058, 0.058, 0.09, i === 1 ? P.glow : P.shell, x, 0.085, BZ, 24)));

  function show(what, name) {
    const TEAL = '#2dd4bf', VIOLET = '#a5a2ff', AMBER = '#fbbf24';
    g.fillStyle = what === 'off' ? '#05080f' : what === 'face' ? AMBER : '#0b1122';
    g.fillRect(0, 0, 256, 256);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineCap = 'round';
    if (what === 'name') {
      g.strokeStyle = TEAL;
      g.lineWidth = 7;
      g.beginPath(); g.arc(128, 128, 114, Math.PI * 0.8, Math.PI * 2.2); g.stroke();
      g.fillStyle = TEAL;
      g.font = '700 19px Manrope, system-ui, sans-serif';
      g.fillText('HELLO, I AM', 128, 78);
      const text = (name || '').trim() || 'YOUR NAME';
      let px = 60;
      do { g.font = `800 ${px}px Manrope, system-ui, sans-serif`; px -= 2; } while (g.measureText(text).width > 196 && px > 14);
      g.fillStyle = '#ffffff';
      g.fillText(text, 128, 130);
      g.fillStyle = VIOLET;
      g.font = '700 17px Manrope, system-ui, sans-serif';
      g.fillText('9UP LAB', 128, 182);
    } else if (what === 'face') {
      g.fillStyle = g.strokeStyle = '#0b1122';
      g.beginPath(); g.arc(90, 104, 15, 0, Math.PI * 2); g.arc(166, 104, 15, 0, Math.PI * 2); g.fill();
      g.lineWidth = 13;
      g.beginPath(); g.arc(128, 126, 62, Math.PI * 0.18, Math.PI * 0.82); g.stroke();
    } else if (what === 'logo') {
      const grad = g.createLinearGradient(60, 60, 196, 196);
      grad.addColorStop(0, TEAL);
      grad.addColorStop(1, VIOLET);
      g.strokeStyle = g.fillStyle = grad;
      g.lineWidth = 19;
      g.beginPath(); g.arc(128, 128, 70, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(128, 128, 30, 0, Math.PI * 2); g.fill();
    }
    tex.needsUpdate = true;
  }
  show('off');

  const parts = { back, board, battery, screen, front, caps };
  return { root: grp(0, 0, 0, ...Object.values(parts)), parts, show };
}

function badgeDemo(P) {
  const b = buildBadge(P);
  const hang = grp(0, 1.72, 0, b.root);
  b.root.rotation.x = Math.PI / 2; // stand it up: face to +Z, lanyard up
  b.root.position.y = -0.92;
  const root = grp(0, 0, 0, hang, flat(P.shadow, 1.3, 0.7));
  const SHOW = ['name', 'face', 'logo'];
  let on = -1;
  return {
    root,
    tick(t) {
      hang.rotation.z = Math.sin(t * 1.5) * 0.09;
      hang.rotation.y = Math.sin(t * 0.7) * 0.25;
      const i = Math.floor(t / 2.6) % SHOW.length;
      if (i !== on) b.show(SHOW[(on = i)], '9up');
    },
  };
}

/* ------------------------------------------------------------------- chip */

function label(text) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#0b1122';
  g.beginPath(); g.roundRect(3, 9, 122, 46, 23); g.fill();
  g.fillStyle = '#ffffff';
  g.font = '700 27px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set(0.34, 0.17, 1);
  return s;
}

export const CHIP_PINS = ['3V3', 'GND', 'GPIO 2'];

/**
 * An ESP32 dev board on a bench mat, with a USB cable and one LED to wire up.
 * `usb(k)` slides the plug in (k 0..1), `power(on)` and `busy(on)` set the two
 * lights on the board, `wire(i)` runs the LED's lead to pin i of CHIP_PINS (or
 * nowhere, for null) and `led(level)` lights the LED, 0..1.
 */
export function buildChip(P, wireMat = P.accent) {
  const root = grp(0, 0, 0, rbox(2.5, 0.1, 1.9, 0.04, P.shell, 0.1, 0.05, 0.25));
  const lamp = () => new THREE.MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 0 });
  const mPower = lamp(), mBusy = lamp(), mLed = lamp();
  mLed.transparent = true;
  mLed.opacity = 0.92;

  const BX = -0.1, BZ = -0.3, ROW = 0.27, TOP = 0.22;
  const board = grp(BX, 0, BZ, rbox(1.5, 0.04, 0.66, 0.02, P.dark, 0, 0.2, 0));
  for (const s of [-1, 1]) {
    board.add(box(1.3, 0.09, 0.06, P.dark, 0, 0.145, s * ROW));
    for (let i = 0; i < 10; i++) board.add(box(0.045, 0.02, 0.045, P.shell, -0.6 + i * 0.133, TOP + 0.008, s * ROW));
  }
  board.add(
    rbox(0.5, 0.07, 0.42, 0.02, P.shell, 0.4, TOP + 0.035, 0), box(0.07, 0.012, 0.4, P.accent, 0.7, TOP + 0.005, 0),
    rbox(0.22, 0.09, 0.24, 0.02, P.shell, -0.67, TOP + 0.045, 0),
    rbox(0.16, 0.035, 0.14, 0.01, P.shell, -0.12, TOP + 0.017, 0),
    box(0.06, 0.03, 0.04, mPower, -0.36, TOP + 0.014, 0.1), box(0.06, 0.03, 0.04, mBusy, -0.36, TOP + 0.014, -0.1),
  );
  for (const s of [-1, 1]) board.add(rbox(0.1, 0.04, 0.1, 0.012, P.shell, -0.5, TOP + 0.02, s * 0.2), cyl(0.028, 0.028, 0.03, P.dark, -0.5, TOP + 0.05, s * 0.2, 12));
  const plug = grp(0, 0, 0, rbox(0.34, 0.12, 0.24, 0.04, P.dark, -1.02, TOP + 0.045, 0), box(0.14, 0.05, 0.17, P.shell, -0.8, TOP + 0.045, 0),
    rod([-1.15, TOP + 0.045, 0], [-1.7, 0.14, 0.12], 0.035, P.dark), rod([-1.7, 0.14, 0.12], [-3.4, 0.14, 0.7], 0.035, P.dark), ball(0.035, P.dark, -1.7, 0.14, 0.12));
  board.add(plug);
  root.add(board);

  // the LED stands on the mat in front of the board; its short leg is already on a ground pin
  const LX = 0.55, LZ = 0.75, pinAt = (i) => new THREE.Vector3(BX - 0.6 + i * 0.133, TOP + 0.03, BZ + ROW);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: blob(), blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  halo.position.set(LX, 0.52, LZ);
  halo.scale.setScalar(1.1);
  root.add(cyl(0.12, 0.12, 0.16, mLed, LX, 0.45, LZ, 28), ball(0.12, mLed, LX, 0.53, LZ), cyl(0.14, 0.14, 0.03, mLed, LX, 0.37, LZ, 28), halo);
  for (const s of [-1, 1]) root.add(rod([LX + s * 0.06, 0.1, LZ], [LX + s * 0.06, 0.37, LZ], 0.014, P.shell));
  const lead = (from, to, mat) => {
    const mid = from.clone().lerp(to, 0.5);
    mid.y = 0.62;
    return mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 24, 0.022, 8), mat);
  };
  root.add(lead(new THREE.Vector3(LX + 0.06, 0.1, LZ + 0.1), pinAt(9), P.dark));

  const SPOTS = [0, 3, 6];
  const pins = SPOTS.map((spot, i) => {
    const at = pinAt(spot);
    const stud = cyl(0.042, 0.042, 0.06, P.glow, at.x, at.y, at.z, 16);
    const tag = label(CHIP_PINS[i]);
    tag.position.set(at.x, at.y + 0.2, at.z - 0.1);
    stud.userData.pin = tag.userData.pin = i;
    root.add(stud, tag);
    return [stud, tag];
  }).flat();
  plug.traverse((o) => { o.userData.usb = true; });

  let red = null;
  return {
    root, pins, plug,
    usb(k) { plug.position.x = -0.45 * (1 - k); },
    power(on) { mPower.color.set(on ? 0xff5a5a : 0x5a2a2a); mPower.emissive.set(0xff3030); mPower.emissiveIntensity = on ? 1.6 : 0; },
    busy(on) { mBusy.color.set(on ? 0x7fb8ff : 0x2a3a5a); mBusy.emissive.set(0x4d9dff); mBusy.emissiveIntensity = on ? 2 : 0; },
    wire(i) {
      if (red) { root.remove(red); red.geometry.dispose(); red = null; }
      if (i != null) root.add((red = lead(new THREE.Vector3(LX - 0.06, 0.1, LZ + 0.1), pinAt(SPOTS[i]), wireMat)));
    },
    led(level) {
      mLed.color.copy(P.accent.color);
      mLed.emissive.copy(P.accent.color);
      mLed.emissiveIntensity = 0.04 + level * 2.4;
      halo.material.color.copy(P.accent.color);
      halo.material.opacity = level * 0.75;
    },
  };
}

function chipDemo(P) {
  const c = buildChip(P);
  c.usb(1);
  c.power(true);
  c.busy(false);
  c.wire(2);
  const tilt = grp(0, 0.72, 0, c.root);
  c.root.position.set(-0.1, 0, -0.25);
  tilt.scale.setScalar(0.62);
  for (const p of c.pins) if (p.isSprite) p.visible = false;
  const root = grp(0, 0, 0, tilt, flat(P.shadow, 1.9, 1.0));
  return {
    root,
    tick(t) {
      tilt.rotation.set(0.6 + Math.sin(t * 0.9) * 0.04, 0, 0);
      tilt.position.y = 0.72 + Math.sin(t * 1.3) * 0.03;
      c.led(t % 1.2 < 0.6 ? 1 : 0);
    },
  };
}

/** The six machines of the home page, in the order of its cards. `yaw` is the three-quarter view each is shown from. */
export const GALLERY = [
  { key: 'drone', yaw: -0.5, build: droneDemo },
  { key: 'dog', yaw: -0.5, build: dogDemo },
  { key: 'arm', yaw: -0.15, scale: 0.86, build: armDemo },
  { key: 'printer', yaw: -0.5, build: printerDemo },
  { key: 'badge', yaw: 0.3, build: badgeDemo },
  { key: 'chip', yaw: 0.3, build: chipDemo },
];
