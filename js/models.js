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

/* ---------------------------------------------------------------- chicken */

function buildChicken(P) {
  const root = grp();
  for (const s of [-1, 1]) root.add(rod([0, 0.56, s * 0.16], [0, 0.05, s * 0.16], 0.03, P.accent), rbox(0.24, 0.05, 0.15, 0.02, P.accent, 0.05, 0.03, s * 0.16));
  const hip = grp(0, 0.6, 0);
  const body = ball(0.42, P.shell, 0, 0.22, 0);
  body.scale.set(1.18, 0.95, 0.95);
  hip.add(body, turned(cyl(0.43, 0.43, 0.07, P.dark, -0.06, 0.22, 0, 32), 0, 0, Math.PI / 2 + 0.12));
  const wings = [-1, 1].map((s) => {
    const w = grp(0.05, 0.36, s * 0.39);
    const m = ball(0.21, P.dark, -0.06, -0.1, 0);
    m.scale.set(1.15, 0.72, 0.28);
    w.add(m);
    hip.add(w);
    return w;
  });
  for (let i = 0; i < 3; i++) hip.add(turned(rbox(0.3, 0.05, 0.12, 0.02, P.accent, -0.5, 0.42 + i * 0.04, (i - 1) * 0.1), 0, (i - 1) * -0.35, -0.75 - i * 0.06));
  const neck = grp(0.34, 0.46, 0);
  neck.add(rod([0, 0, 0], [0.08, 0.2, 0], 0.07, P.dark), ball(0.215, P.shell, 0.11, 0.32, 0));
  neck.add(turned(mesh(new THREE.ConeGeometry(0.075, 0.22, 16), P.accent, 0.36, 0.3, 0), 0, 0, -Math.PI / 2));
  for (let i = 0; i < 3; i++) neck.add(ball(0.055 - i * 0.008, P.accent, 0.16 - i * 0.09, 0.535 - i * 0.012, 0));
  for (const s of [-1, 1]) neck.add(ball(0.036, P.glow, 0.23, 0.37, s * 0.15));
  hip.add(neck);
  root.add(hip, flat(P.shadow, 1.7, 1.1));
  for (const [x, z] of [[0.92, 0.06], [1.04, -0.08], [0.84, -0.12]]) root.add(ball(0.03, P.accent, x, 0.03, z));
  return {
    root,
    tick(t) {
      const u = (t % 3) / 3;
      const k = u < 0.38 ? 0 : u < 0.48 ? smooth((u - 0.38) / 0.1) : u < 0.55 ? 1 - 0.35 * smooth((u - 0.48) / 0.07)
        : u < 0.62 ? 0.65 + 0.35 * smooth((u - 0.55) / 0.07) : u < 0.76 ? 1 - smooth((u - 0.62) / 0.14) : 0;
      hip.rotation.z = -k * 0.55;
      neck.rotation.z = -k * 0.75 + (u > 0.8 && u < 0.95 ? Math.sin((u - 0.8) / 0.15 * Math.PI) * 0.18 : 0);
      const flap = u > 0.8 && u < 0.98 ? Math.abs(Math.sin((u - 0.8) / 0.18 * Math.PI * 3)) : 0;
      wings.forEach((w, i) => { w.rotation.x = (i ? 1 : -1) * flap * 0.7; });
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

/* ---------------------------------------------------------------- scooter */

function buildScooter(P) {
  const root = grp();
  const ride = grp();
  const wheels = [-0.62, 0.64].map((x) => {
    const w = grp(x, 0.21, 0, torus(0.16, 0.055, P.dark), turned(cyl(0.11, 0.11, 0.07, P.accent, 0, 0, 0, 20), Math.PI / 2), box(0.3, 0.03, 0.04, P.shell), box(0.03, 0.3, 0.04, P.shell));
    ride.add(w);
    return w;
  });
  ride.add(
    rbox(0.98, 0.07, 0.26, 0.03, P.shell, -0.04, 0.2, 0), rbox(0.6, 0.02, 0.2, 0.008, P.dark, -0.06, 0.245, 0),
    turned(rbox(0.36, 0.04, 0.13, 0.015, P.dark, -0.62, 0.44, 0), 0, 0, 0.12),
    rod([-0.5, 0.22, 0], [-0.72, 0.42, 0], 0.02, P.dark),
    rod([0.42, 0.2, 0], [0.57, 0.5, 0], 0.045, P.dark),
    rod([0.64, 0.21, 0.07], [0.57, 0.5, 0.04], 0.022, P.dark), rod([0.64, 0.21, -0.07], [0.57, 0.5, -0.04], 0.022, P.dark),
    rod([0.57, 0.5, 0], [0.4, 1.5, 0], 0.035, P.shell),
    rod([0.4, 1.5, -0.3], [0.4, 1.5, 0.3], 0.028, P.dark),
    rod([0.4, 1.5, 0.2], [0.4, 1.5, 0.32], 0.04, P.accent), rod([0.4, 1.5, -0.2], [0.4, 1.5, -0.32], 0.04, P.accent),
    rbox(0.07, 0.1, 0.14, 0.02, P.dark, 0.43, 1.42, 0), ball(0.055, P.glow, 0.5, 1.2, 0), ball(0.03, P.glow, -0.8, 0.43, 0),
  );
  const ground = dashes(P, 3.2);
  const streaks = [0.5, 0.85, 1.2].map((y, i) => {
    const s = box(0.5, 0.012, 0.012, P.line, 0, y, (i - 1) * 0.12);
    root.add(s);
    return s;
  });
  root.add(ride, ground, flat(P.shadow, 2.2, 0.9));
  return {
    root,
    tick(t, dt) {
      for (const w of wheels) w.rotation.z -= dt * 12;
      ride.position.y = Math.sin(t * 9) * 0.008;
      ride.rotation.z = Math.sin(t * 1.3) * 0.012;
      ground.userData.tick(dt);
      streaks.forEach((s, i) => {
        const u = (t * 0.9 + i * 0.37) % 1;
        s.position.x = -0.7 - u * 1.1;
        s.scale.x = Math.sin(u * Math.PI);
      });
    },
  };
}

/* ---------------------------------------------------------------- console */

function buildConsole(P) {
  const root = grp();
  const pad = grp(0, 0.95, 0);
  pad.add(rbox(1.5, 0.62, 0.22, 0.1, P.shell));
  for (const s of [-1, 1]) {
    pad.add(turned(mesh(new THREE.CapsuleGeometry(0.19, 0.34, 6, 16), P.shell, s * 0.62, -0.3, 0), 0, 0, s * 0.28));
    pad.add(rbox(0.34, 0.09, 0.17, 0.03, P.dark, s * 0.5, 0.31, -0.01));
  }
  pad.add(rbox(0.3, 0.1, 0.06, 0.02, P.dark, -0.44, 0.07, 0.11), rbox(0.1, 0.3, 0.06, 0.02, P.dark, -0.44, 0.07, 0.11));
  const buttons = [[0, 0.115], [0.115, 0], [0, -0.115], [-0.115, 0]].map(([x, y]) => {
    const b = turned(cyl(0.05, 0.05, 0.05, P.dark, 0.44 + x, 0.07 + y, 0.115, 20), Math.PI / 2);
    pad.add(b);
    return b;
  });
  const sticks = [-1, 1].map((s) => {
    const st = grp(s * 0.19, -0.14, 0.1, cyl(0.035, 0.035, 0.08, P.dark, 0, 0, 0.03, 12), ball(0.075, P.dark, 0, 0, 0.07));
    st.children[0].rotation.x = Math.PI / 2;
    pad.add(turned(cyl(0.1, 0.1, 0.02, P.accent, s * 0.19, -0.14, 0.105, 24), Math.PI / 2), st);
    return st;
  });
  pad.add(rbox(0.3, 0.13, 0.02, 0.008, P.dark, 0, 0.14, 0.11), ball(0.03, P.glow, 0, -0.01, 0.11));
  const arcs = [0.2, 0.36].map((R) => {
    const a = torus(R, 0.016, P.accent, 0, 1.42, 0, Math.PI * 0.6);
    a.rotation.z = Math.PI * 0.2;
    root.add(a);
    return a;
  });
  root.add(pad, flat(P.shadow, 1.9, 0.9));
  return {
    root,
    tick(t) {
      pad.position.y = 0.93 + Math.sin(t * 1.25) * 0.04;
      pad.rotation.set(-0.35 + Math.sin(t * 0.9) * 0.05, 0, Math.sin(t * 1.25) * 0.07);
      const on = Math.floor(t * 2) % 4;
      buttons.forEach((b, i) => {
        b.material = i === on ? P.glow : P.dark;
        b.position.z = i === on ? 0.1 : 0.115;
      });
      sticks.forEach((s, i) => s.rotation.set(Math.sin(t * 2.2 + i * 2) * 0.3, Math.cos(t * 1.7 + i) * 0.3, 0));
      arcs.forEach((a, i) => {
        const u = (t / 2.4 + 1 - i * 0.14) % 1;
        a.visible = u < 0.7;
        a.scale.setScalar(0.92 + u * 0.14);
        a.position.y = 1.42 + Math.sin(t * 1.25) * 0.04;
      });
    },
  };
}

/* --------------------------------------------------------------------- VR */

function buildVR(P) {
  const root = grp();
  const hmd = grp(0, 0.95, 0);
  hmd.add(rbox(1.3, 0.56, 0.5, 0.2, P.shell), rbox(1.14, 0.4, 0.06, 0.03, P.dark, 0, 0.01, 0.235));
  const scan = box(0.1, 0.34, 0.02, P.glow, 0, 0.01, 0.262);
  hmd.add(scan);
  for (const s of [-1, 1]) hmd.add(ball(0.035, P.accent, s * 0.47, 0.14, 0.262), turned(cyl(0.13, 0.13, 0.1, P.accent, s * 0.67, 0, -0.08, 24), 0, 0, Math.PI / 2));
  const strap = torus(0.64, 0.05, P.dark, 0, 0, -0.1, Math.PI);
  strap.rotation.x = -Math.PI / 2;
  strap.scale.y = 1.15;
  const top = torus(0.52, 0.035, P.dark, 0, -0.12, -0.3, Math.PI * 0.62);
  top.rotation.y = Math.PI / 2;
  top.rotation.z = Math.PI * 0.2;
  hmd.add(strap, top, ball(0.09, P.dark, 0, -0.27, 0.16));
  const sparks = [[-1.15, 1.5, 0.2], [1.2, 0.5, 0.1], [1.05, 1.62, -0.1]].map((p) => {
    const s = mesh(new THREE.OctahedronGeometry(0.07), P.glow, ...p);
    root.add(s);
    return s;
  });
  root.add(hmd, flat(P.shadow, 1.8, 1.0));
  return {
    root,
    tick(t) {
      hmd.position.y = 0.95 + Math.sin(t * 1.35) * 0.05;
      hmd.rotation.set(Math.sin(t * 0.8) * 0.05, 0, Math.sin(t * 1.35 + 1) * 0.03);
      const u = (t % 3.2) / 3.2;
      scan.position.x = -0.5 + smooth(clamp((u - 0.1) / 0.6, 0, 1)) * 1.0;
      scan.visible = u > 0.08 && u < 0.74;
      sparks.forEach((s, i) => {
        const k = Math.max(0, Math.sin(t * 2.4 + i * 2.1));
        s.scale.setScalar(0.25 + k);
        s.rotation.y = t + i;
      });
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
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 16 });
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

/** The eight machines of the home page, in the order of its cards. `yaw` is the three-quarter view each is shown from. */
export const GALLERY = [
  { key: 'drone', yaw: -0.5, build: droneDemo },
  { key: 'chicken', yaw: -0.45, build: buildChicken },
  { key: 'dog', yaw: -0.5, build: dogDemo },
  { key: 'arm', yaw: -0.15, scale: 0.86, build: armDemo },
  { key: 'scooter', yaw: -0.45, scale: 1.05, build: buildScooter },
  { key: 'console', yaw: -0.3, build: buildConsole },
  { key: 'vr', yaw: -0.55, build: buildVR },
  { key: 'printer', yaw: -0.5, build: printerDemo },
];
