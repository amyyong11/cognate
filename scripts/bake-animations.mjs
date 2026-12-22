// Bakes a soft skeleton plus Idle / Hop / Think animation clips into Pip's stage models.
//
//   npm run models
//
// Reads models-src/*.glb and writes public/models/stage-N.glb. The source models have no
// rig: the body is one merged mesh per material. So we add a small skeleton
//   Root (feet) → Body (belly) → Head (neck) → Ear×2, Eye×2;  Body → Tail, Wing×2
// and skin every vertex to it. Fur weights are soft and based on where each vertex sits:
// hooves stay on Root, the torso follows Body, anything near the head follows Head. That
// way the feet stay planted while the body sways and breathes, and the head can turn and
// tilt on its own. Eyes, ears, tail, wings and head accessories are rigid on their bone.
// Stages listed with bake:false are copied as-is (the egg uses CSS fallback motion).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mkdirSync } from 'node:fs';

const STAGES = [
  { src: 'deer_egg', bake: false },
  { src: 'deer_stage1_newborn', bake: true, sitting: true },
  { src: 'deer_stage2_original', bake: true },
  { src: 'deer_stage3_prancer', bake: true },
  { src: 'deer_stage4_blossom_stag', bake: true },
  { src: 'deer_stage5_celestial_guardian', bake: true },
];
const FPS = 30;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

// ---------- math helpers ----------
const quat = (axis, a) => {
  const s = Math.sin(a / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)];
};
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
/** Degrees: pitch about X (+ = nod forward), yaw about Y, roll about Z. */
const rot = ([p = 0, y = 0, r = 0]) => qmul(quat([0, 1, 0], y * DEG), qmul(quat([1, 0, 0], p * DEG), quat([0, 0, 1], r * DEG)));
// Character stance, added on top of every clip. The camera views the deer three-quarter
// on (body turned toward the viewer's right), so the head turns back to look at the
// viewer, chin up, with a slight cute tilt, and the chest lifts: a proud "here I am" pose.
const STANCE = { body: [-3, 0, 0], head: [-6, -16, -5] };
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smooth = (x) => {
  x = clamp01(x);
  return x * x * x * (x * (x * 6 - 15) + 10); // smootherstep: no velocity or acceleration pops
};
/** Smooth plateau: 0 → 1 between a and a+r, back to 0 between b-r and b. */
const ev = (t, a, b, r = 0.3) => smooth((t - a) / r) * (1 - smooth((t - (b - r)) / r));
/** Piecewise smooth ease between [time, value] keys. */
const keys = (t, ks) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    const [t1, v1] = ks[i];
    const [t0, v0] = ks[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0));
  }
  return ks[ks.length - 1][1];
};
/** Wrap t into [0, d) so lagged lookups stay seamless in looping clips. */
const wrap = (t, d) => ((t % d) + d) % d;
/** A blink: closes fast (70 ms), opens slower (130 ms). */
const blink = (u) => (u < 0 || u > 0.2 ? 0 : u < 0.07 ? smooth(u / 0.07) : 1 - smooth((u - 0.07) / 0.13));
/** Ear flick: a quick dip and a damped wobble back, starting at c. */
const flick = (t, c) => {
  const u = t - c;
  if (u < 0 || u > 0.6) return 0;
  return Math.sin((u / 0.6) * TAU * 1.5) * (1 - u / 0.6) ** 2;
};

// ---------- clips ----------
// Modelled on how real deer behave. Deer are prey animals: they stand very still and move
// in quick, precise bursts, then hold (no constant swaying). Ears swivel independently
// toward sounds; the tail flicks just before the head comes up from grazing; an alarmed
// deer stretches its neck, freezes, flags its tail and stamps a forefoot; a curious one
// holds a foreleg up and sniffs; resting deer cock one hind hoof; a happy bound is a
// stott (all four feet leave the ground together on stiff legs).
//
// Bone functions take time t (s) and return degrees unless noted:
//   body → { off:[x,y,z] (× height), rot:[pitch, yaw, roll] }    head → [pitch, yaw, roll]
//   ear  → { roll (+ = up), yaw (+ = swivel back) }                eye → Y scale (1 = open)
//   tail → [pitch (− = raised), yaw]   wing → flap
//   leg(t, side, front) → [upper, lower]: + swings the hoof back and up (lower = knee fold)

/**
 * Move-and-hold: start at ks[0][1]; at each later key [time, value, dur?] move to value
 * over dur seconds (default 0.28 s), then hold. This is how a deer's head and ears move.
 */
const snaps = (t, ks, d = 0.28) => {
  let v = ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    const [ti, vi, di = d] = ks[i];
    if (t < ti) break;
    v += (vi - v) * smooth((t - ti) / di);
  }
  return v;
};
/** A foot stamp: lifts over 0.2 s, slams down in 0.07 s. */
const stamp = (t, c) => {
  const u = t - c;
  if (u < 0 || u > 0.27) return 0;
  return u < 0.2 ? smooth(u / 0.2) : 1 - (u - 0.2) / 0.07;
};

// Idle, 24 s: ruminate → step round to the side and graze → tail flick, head up, scan →
// alarm (freeze, stamp) → groom the flank → fly-shaking head shake → step round to the
// other side → rest on a cocked hind hoof → step back to face the viewer.
const IDLE = 24;

/**
 * Turning on the spot, the way a deer does it: the whole body rotates while the legs step
 * in a walking sequence (hind then fore on one side, then the other), each step lifting
 * the hoof with a knee fold and swinging it forward.
 */
const TURNS = [
  [2.9, 16], // [start time, body yaw to turn to]
  [16.0, -12],
  [21.4, 0],
];
// One leg at a time, each fully planted before the next lifts (a deer's slow walk keeps
// three hooves on the ground). The body turns a quarter of the way with each step, so it
// only rotates while a hoof is moving to its new spot.
const STEP_GAP = 0.38;
const SWING = 0.32;
const STEP_ORDER = [
  [false, -1],
  [true, -1],
  [false, 1],
  [true, 1],
];
/** Set per model: a stage that sits or holds a leg up in its pose doesn't walk or turn. */
let canWalk = true;
const swing = (t, c, i) => clamp01((t - (c + i * STEP_GAP)) / SWING);
const rootYaw = (t) => {
  if (!canWalk) return 0;
  let yaw = 0;
  for (const [c, target] of TURNS) {
    const from = yaw;
    let done = 0;
    for (let i = 0; i < 4; i++) done += smooth(swing(t, c, i)) / 4;
    yaw = from + (target - from) * done;
  }
  return yaw;
};
const steps = (t, side, front) => {
  if (!canWalk) return [0, 0];
  const i = STEP_ORDER.findIndex(([f, sd]) => f === front && sd === side);
  let upper = 0;
  let lower = 0;
  for (const [c] of TURNS) {
    const u = swing(t, c, i);
    if (u <= 0 || u >= 1) continue;
    const e = Math.sin(Math.PI * u);
    upper += -14 * e + 3 * Math.sin(TAU * u); // swing back-then-forward as it lifts
    lower += 55 * e;
  }
  return [upper, lower];
};
/** Weight moves away from whichever side has a hoof in the air. */
const stepShift = (t) => {
  let x = 0;
  STEP_ORDER.forEach(([front, side]) => (x -= side * Math.abs(steps(t, side, front)[1]) / 55));
  return x;
};
const breath = (t) => Math.sin((TAU * t) / 4);
const graze = (t) => snaps(t, [[0, 0], [2.0, 1, 0.7], [6.2, 0, 0.3]]); // head down slowly, up fast
const alarm = (t) => snaps(t, [[0, 0], [9.4, 1, 0.22], [11.9, 0, 0.7]]);
const groom = (t) => snaps(t, [[0, 0], [12.4, 1, 0.7], [14.5, 0, 0.55]]);
const shake = (t) => ev(t, 15.0, 15.8, 0.1);
const rest = (t) => snaps(t, [[0, 0], [17.6, 1, 1.0], [20.5, 0, 0.7]]);
const calm = (t) => (1 - graze(t)) * (1 - alarm(t)) * (1 - groom(t)) * (1 - shake(t));
const scanYaw = (t) => snaps(t, [[0, 0], [6.8, 24, 0.2], [7.8, -18, 0.24], [8.8, 0, 0.3], [18.6, 9, 0.45], [19.8, 0, 0.45], [21.2, -14, 0.3], [22.6, 0, 0.6]]);
const grazeYaw = (t) => graze(t) * snaps(t, [[0, 0], [3.9, -7, 0.4], [5.0, 5, 0.4], [6.0, 0, 0.3]]);
const tug = (t) => ev(t, 3.3, 3.5, 0.07) + ev(t, 4.4, 4.6, 0.07) + ev(t, 5.5, 5.7, 0.07); // tearing grass
const chew = (t) => Math.sin(TAU * t * 1.25); // rumination: a side-to-side grind of the muzzle
const shakeWave = (t, ph = 0) => Math.sin(TAU * (t - 15.0) * 5 + ph) * shake(t);
const idleHeadYaw = (t) => scanYaw(t) + grazeYaw(t) + 55 * groom(t) + 1.6 * chew(t) * calm(t) + 16 * shakeWave(t);

/** Shift a clip later by `d` seconds, holding its first pose until then. */
function delayed(d, clip) {
  const out = { ...clip, duration: clip.duration + d };
  for (const [k, fn] of Object.entries(clip)) if (typeof fn === 'function') out[k] = (t, ...rest) => fn(Math.max(0, t - d), ...rest);
  return out;
}

const CLIPS = {
  Idle: {
    duration: IDLE,
    root: (t) => ({ yaw: rootYaw(t) }),
    body: (t) => ({
      off: [0.008 * rest(t) + 0.008 * stepShift(t), 0.004 * breath(t) - 0.02 * graze(t) - 0.01 * rest(t), 0.012 * graze(t)],
      rot: [5 * graze(t) - 3 * alarm(t) + 0.5 * breath(t), 12 * groom(t) + 3 * (scanYaw(t) / 24) + 0.25 * (rootYaw(t - 0.2) - rootYaw(t)), 2 * rest(t) - 1.2 * stepShift(t)],
    }),
    head: (t) => [
      34 * graze(t) - 4 * tug(t) - 12 * alarm(t) + groom(t) * (16 + 3 * Math.sin(TAU * t * 3)) + 1.2 * breath(t - 0.4),
      idleHeadYaw(t),
      10 * groom(t) + 12 * shakeWave(t, 1) + 3 * rest(t),
    ],
    ear: (t, s) => {
      const swivel =
        s === -1
          ? snaps(t, [[0, 0], [0.8, 35, 0.14], [1.9, 0, 0.18], [2.6, 28, 0.14], [3.6, -4, 0.14], [5.2, 40, 0.14], [6.0, 0, 0.14]])
          : snaps(t, [[0, 0], [1.6, 42, 0.14], [2.8, 8, 0.18], [4.4, 45, 0.14], [5.4, 0, 0.14]]);
      const turn = idleHeadYaw(t - 0.1) - idleHeadYaw(t); // a little drag when the head turns
      return {
        roll: -8 * graze(t) + 12 * alarm(t) - 10 * rest(t) + 18 * flick(t, s === -1 ? 7.4 : 13.0) + 12 * flick(t, s === -1 ? 18.0 : 3.0) + 25 * shakeWave(t, 0.8),
        yaw: swivel * (1 - alarm(t)) - 15 * alarm(t) + 12 * rest(t) + 0.25 * s * turn,
      };
    },
    eye: (t) =>
      1 - 0.92 * Math.max(blink(t - 1.2), blink(t - 6.45), blink(t - 12.1), blink(t - 15.9), blink((t - 18.8) * 0.45), blink(t - 21.35)),
    tail: (t) => {
      const swish = Math.max(ev(t, 5.7, 6.2, 0.07), ev(t, 13.3, 14.0, 0.1), ev(t, 18.2, 18.7, 0.08));
      return [-50 * alarm(t), 24 * Math.sin(TAU * t * 4.5) * swish];
    },
    wing: (t) => 4 * breath(t - 0.6) - 8 * alarm(t) + ev(t, 22.6, 23.9, 0.4) * (12 + 8 * Math.sin(TAU * (t - 22.6) * 2)),
    leg: (t, side, front) => {
      const [su, sl] = steps(t, side, front);
      if (front && side === -1) {
        const step = ev(t, 4.8, 5.35, 0.15) + ev(t, 7.2, 7.7, 0.14); // shuffles while grazing
        return [su - 12 * step, sl + 50 * step];
      }
      if (front && side === 1) {
        const st = stamp(t, 10.1) + stamp(t, 10.65); // alarm stamps
        const shuffle = ev(t, 5.6, 6.1, 0.14);
        return [su - 24 * st - 10 * shuffle, sl + 80 * st + 45 * shuffle];
      }
      if (!front && side === -1) return [su - 10 * rest(t), sl + 40 * rest(t)]; // cocked hind hoof
      if (!front && side === 1) {
        const shuffle = ev(t, 13.0, 13.45, 0.13); // re-plants a hind hoof while grooming
        return [su + 8 * shuffle, sl + 40 * shuffle];
      }
      return [su, sl];
    },
  },

  // Hop (once): a stott. Small crouch, all four feet leave the ground together on stiff,
  // straight legs, head high and tail flagged, then land on all four and settle.
  // (Starts with a 0.26 s pause so the blend from the previous clip has put every hoof
  // down before the crouch: a deer can't spring off a lifted leg.)
  Hop: delayed(0.26, {
    duration: 1.2,
    root: (t, H) => {
      const u = clamp01((t - 0.24) / 0.46); // airborne 0.24–0.70 s
      const sy = keys(t, [[0, 1], [0.2, 0.96], [0.28, 1.03], [0.5, 1], [0.7, 1], [0.78, 0.95], [0.92, 1.01], [1.2, 1]]);
      const sxz = 1 + (1 - sy) * 0.4;
      return { translation: [0, 4 * 0.2 * H * u * (1 - u), 0], scale: [sxz, sy, sxz] };
    },
    body: (t) => ({
      off: [0, keys(t, [[0, 0], [0.2, -0.035], [0.3, 0.005], [0.5, 0], [0.72, 0], [0.8, -0.03], [1.0, 0.003], [1.2, 0]]), 0],
      rot: [keys(t, [[0, 0], [0.2, 2], [0.36, -3], [0.6, 0], [0.8, 2], [1.0, 0], [1.2, 0]]), 0, 0],
    }),
    head: (t) => [keys(t, [[0, 0], [0.2, 4], [0.36, -12], [0.66, -8], [0.84, 5], [1.0, -2], [1.2, 0]]), 0, 0],
    ear: (t) => ({ roll: keys(t, [[0, 0], [0.3, 10], [0.6, 14], [0.84, -6], [1.0, 3], [1.2, 0]]), yaw: -12 * ev(t, 0.2, 0.9, 0.15) }),
    eye: (t) => 1 - 0.6 * ev(t, 0.78, 0.92, 0.05),
    tail: (t) => [-55 * ev(t, 0.15, 1.1, 0.15), 0],
    wing: (t) => 6 * ev(t, 0.2, 0.9, 0.15) + 20 * Math.sin(TAU * (t - 0.24) * 3) * ev(t, 0.22, 0.9, 0.15),
    leg: (t, side, front) => [(front ? -6 : 6) * ev(t, 0.26, 0.68, 0.12), 0], // stiff legs, a slight splay
  }),

  // Think (4 s loop): curious. One foreleg raised and held, neck stretched forward, ears
  // pricked forward, quick sniffing bobs; one ear swivels back to listen.
  Think: {
    // 12 s so the raised foreleg is held, not re-lifted every few seconds. It goes up only
    // after the blend from the previous clip has planted every hoof.
    duration: 12,
    root: () => ({}),
    body: (t) => ({ off: [0, 0.003 * Math.sin((TAU * t) / 2), 0.015], rot: [2, 4, 0] }),
    head: (t) => {
      const u = wrap(t, 4);
      return [
        -4 + 1.5 * Math.sin(TAU * u * 6) * (ev(u, 0.5, 1.4, 0.12) + ev(u, 2.5, 3.3, 0.12)),
        snaps(u, [[0, 0], [1.7, 9, 0.3], [3.4, 0, 0.35]]),
        2 * Math.sin((TAU * t) / 4),
      ];
    },
    ear: (t, s) => ({
      roll: 10,
      yaw: -18 + (s === 1 ? snaps(wrap(t, 4), [[0, 0], [1.9, 50, 0.14], [3.0, 0, 0.16]]) : 0),
    }),
    eye: (t) => 1 - 0.9 * Math.max(blink(t - 2.2), blink(t - 7.1), blink(t - 10.4)),
    tail: (t) => [-6, 10 * Math.sin(TAU * t * 4) * ev(wrap(t, 4), 1.0, 1.5, 0.08)],
    wing: (t) => 4 * Math.sin((TAU * t) / 4),
    leg: (t, side, front) => {
      const up = snaps(t, [[0, 0], [0.6, 1, 0.4], [11.3, 0, 0.5]]);
      return front && side === -1 ? [-32 * up, (100 + 3 * Math.sin((TAU * t) / 2)) * up] : [0, 0];
    },
  },
};

// ---------- geometry ----------
const mat4apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

function box(nodes) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const n of nodes)
    for (const prim of n.getMesh().listPrimitives()) {
      const a = prim.getAttribute('POSITION').getArray();
      for (let i = 0; i < a.length; i += 3)
        for (let k = 0; k < 3; k++) {
          b[k] = Math.min(b[k], a[i + k]);
          b[k + 3] = Math.max(b[k + 3], a[i + k]);
        }
    }
  return b;
}
const centre = (b) => [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];

async function bake(io, srcPath, outPath, sitting = false) {
  const doc = await io.read(srcPath);
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];

  // 1. Flatten: bake every mesh node's world transform into its vertices so all meshes
  //    sit at the scene root with identity transforms (simplest setup for skinning).
  const meshNodes = [];
  const groups = [];
  const visit = (n) => {
    (n.getMesh() ? meshNodes : groups).push(n);
    n.listChildren().forEach(visit);
  };
  scene.listChildren().forEach(visit);
  for (const n of meshNodes) {
    const m = n.getWorldMatrix();
    const identity = m.every((v, i) => v === (i % 5 === 0 ? 1 : 0));
    if (!identity)
      for (const prim of n.getMesh().listPrimitives()) {
        const pos = prim.getAttribute('POSITION');
        const a = pos.getArray().slice();
        for (let i = 0; i < a.length; i += 3) a.set(mat4apply(m, a[i], a[i + 1], a[i + 2]), i);
        pos.setArray(a);
        const nor = prim.getAttribute('NORMAL');
        if (nor) {
          const b = nor.getArray().slice();
          for (let i = 0; i < b.length; i += 3) {
            const v = [m[0] * b[i] + m[4] * b[i + 1] + m[8] * b[i + 2], m[1] * b[i] + m[5] * b[i + 1] + m[9] * b[i + 2], m[2] * b[i] + m[6] * b[i + 1] + m[10] * b[i + 2]];
            const l = Math.hypot(...v) || 1;
            b.set(v.map((x) => x / l), i);
          }
          nor.setArray(b);
        }
      }
  }
  for (const c of scene.listChildren()) scene.removeChild(c);
  for (const n of meshNodes) {
    n.getParentNode()?.removeChild(n);
    n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
    scene.addChild(n);
  }
  for (const g of groups) g.dispose();

  // 2. Measure the body.
  const named = (re) => meshNodes.filter((n) => re.test(n.getName()));
  const all = box(meshNodes);
  const H = all[4];
  const eyes = named(/^Eye_-?1$/);
  const ears = named(/^Ear_-?1$/);
  const eyeBox = box(eyes);
  const earBox = box(ears);
  const head = [0, (eyeBox[1] + eyeBox[4]) / 2 - 0.05 * H, (earBox[2] + earBox[5]) / 2]; // head centre
  const headR = eyeBox[5] - head[2]; // eye front to mid-ear ≈ head radius
  const belly = named(/Cream|Blend/);
  const legTop = belly.length ? box(belly)[1] : 0.25 * head[1];
  const furZMin = box(named(/^Deer/))[2];
  const bodyPivot = [0, legTop, (furZMin + head[2]) / 2];
  const neck = [0, head[1] - 0.85 * headR, head[2] - 0.25 * headR];

  // Legs. A stage sculpted with a foreleg in the air (the prancer, the guardian) is given
  // a planted leg instead: the lifted leg's triangles are removed and the other foreleg is
  // mirrored into its place. Every stage then stands on four legs by default, and the
  // animations lift and put down legs themselves.
  const fur = meshNodes.filter((n) => /^Deer/.test(n.getName()));
  const furPts = () => {
    const out = [];
    for (const n of fur)
      for (const prim of n.getMesh().listPrimitives()) {
        const a = prim.getAttribute('POSITION').getArray();
        for (let i = 0; i < a.length; i += 3) if (a[i + 1] < legTop) out.push([a[i], a[i + 1], a[i + 2]]);
      }
    return out;
  };
  const groundZ = furPts().filter((p) => p[1] < 0.15 * legTop).map((p) => p[2]);
  const zMid = groundZ.length ? (Math.min(...groundZ) + Math.max(...groundZ)) / 2 : 0;
  const inQuad = (x, z, side, front) => Math.sign(x) === side && z > zMid === front;
  let mirrored = null;
  const floor = Math.min(...furPts().map((p) => p[1]));
  if (!sitting)
    for (const front of [true, false])
      for (const side of [-1, 1]) {
        const ys = furPts().filter((p) => inQuad(p[0], p[2], side, front)).map((p) => p[1]);
        if (ys.length && Math.min(...ys) - floor > 0.15 * legTop) mirrored = { front, side };
      }
  if (mirrored) {
    const { front, side } = mirrored;
    for (const n of fur)
      for (const prim of n.getMesh().listPrimitives()) {
        const pos = prim.getAttribute('POSITION').getArray();
        const idx = prim.getIndices().getArray();
        const nv = pos.length / 3;
        // The whole quarter (hoof up to the chest, 1.5 × leg height) is swapped, so the cut
        // edges fall on the symmetric body (centre line, mid-belly, chest), not on the leg.
        const region = (v, sd) => pos[v * 3 + 1] < 1.5 * legTop && inQuad(pos[v * 3], pos[v * 3 + 2], sd, front);
        // The copy reaches a hair past the centre line so the two halves overlap, not crack.
        const source = (v) =>
          pos[v * 3 + 1] < 1.5 * legTop && pos[v * 3 + 2] > zMid === front && pos[v * 3] * side < 0.04 * legTop;
        const keep = [];
        const copy = [];
        for (let i = 0; i < idx.length; i += 3) {
          const tri = [idx[i], idx[i + 1], idx[i + 2]];
          if (!tri.every((v) => region(v, side))) keep.push(...tri);
          if (tri.every(source) && !tri.every((v) => region(v, side))) copy.push(...tri);
        }
        if (keep.length === idx.length && !copy.length) continue;
        // Append mirrored copies of the partner leg's vertices (x and normal x flipped).
        const used = [...new Set(copy)];
        const remap = new Map(used.map((v, i) => [v, nv + i]));
        for (const sem of prim.listSemantics()) {
          const acc = prim.getAttribute(sem);
          const k = acc.getElementSize();
          const src = acc.getArray();
          const out = new src.constructor(src.length + used.length * k);
          out.set(src);
          used.forEach((v, i) => {
            for (let c = 0; c < k; c++) out[(nv + i) * k + c] = src[v * k + c] * ((sem === 'POSITION' || sem === 'NORMAL' || sem === 'TANGENT') && c === 0 ? -1 : 1);
          });
          acc.setArray(out);
        }
        for (let i = 0; i < copy.length; i += 3) keep.push(remap.get(copy[i]), remap.get(copy[i + 2]), remap.get(copy[i + 1])); // flip winding
        prim.getIndices().setArray(new Uint32Array(keep));
      }
    console.log(`  ${front ? 'fore' : 'hind'}leg ${side} was sculpted in the air: replaced with a mirror of its partner`);
  }

  // Each leg: a straight column over its hoof, shoulder at the belly line, knee halfway.
  const legPts = furPts();
  const mean = (ps) => ps.reduce((m, p) => m.map((v, i) => v + p[i] / ps.length), [0, 0, 0]);
  const feet = [];
  for (const front of [true, false])
    for (const side of [-1, 1]) {
      const low = legPts.filter((p) => inQuad(p[0], p[2], side, front) && p[1] < 0.4 * legTop);
      if (!low.length) continue;
      const c = mean(low);
      const r = Math.max(...low.map((p) => Math.hypot(p[0] - c[0], p[2] - c[2])));
      feet.push({ front, side, r, S: [c[0], legTop, c[2]], K: [c[0], 0.5 * legTop, c[2]], F: [c[0], 0, c[2]] });
    }
  const standing = sitting || feet.length < 4 ? 0 : 1; // the newborn sits: its legs stay put

  // 3. Skeleton.
  const joints = [];
  const bone = (name, world, parent) => {
    const pw = parent ? parent.world : [0, 0, 0];
    const node = doc.createNode(name).setTranslation([world[0] - pw[0], world[1] - pw[1], world[2] - pw[2]]);
    (parent ? parent.node : scene).addChild(node);
    const b = { node, world, rest: node.getTranslation(), index: joints.length };
    joints.push(b);
    return b;
  };
  const root = bone('Root', [0, 0, 0], null);
  const body = bone('Body', bodyPivot, root);
  const headB = bone('Head', neck, body);
  // Legs hang from Root (not Body) so the hooves stay planted while the body sways.
  for (const f of feet) {
    const name = `${f.front ? 'F' : 'B'}${f.side}`;
    f.b = bone(`Leg_${name}`, f.S, root);
    f.knee = bone(`Knee_${name}`, f.K, f.b);
  }
  const rigid = new Map(); // mesh node → bone
  const bones = { eye: [], ear: [], tail: [], wing: [] };
  for (const s of [-1, 1]) {
    const sx = `_${s}`;
    const eyeParts = named(new RegExp(`^(Eye|EyeSparkle|EyeGlow|Lash)${sx}$`));
    if (eyeParts.length) {
      const b = bone(`Eye${sx}`, centre(box(named(new RegExp(`^Eye${sx}$`)))), headB);
      eyeParts.forEach((n) => rigid.set(n, b));
      bones.eye.push({ s, b });
    }
    const earParts = named(new RegExp(`^(Ear|EarInner)${sx}$`));
    if (earParts.length) {
      const e = box(earParts);
      const b = bone(`Ear${sx}`, [s === 1 ? e[0] : e[3], (e[1] + e[4]) / 2, (e[2] + e[5]) / 2], headB);
      earParts.forEach((n) => rigid.set(n, b));
      bones.ear.push({ s, b });
    }
    const wingParts = named(new RegExp(`^Wing\\w*${sx}$`));
    if (wingParts.length) {
      const w = box(wingParts);
      const b = bone(`Wing${sx}`, [s === 1 ? w[0] : w[3], (w[1] + w[4]) / 2, w[5]], body);
      wingParts.forEach((n) => rigid.set(n, b));
      bones.wing.push({ s, b });
    }
  }
  const tail = named(/^Tail$/);
  if (tail.length) {
    const t = box(tail);
    const b = bone('Tail', [(t[0] + t[3]) / 2, t[4], t[5]], body);
    tail.forEach((n) => rigid.set(n, b));
    bones.tail.push({ s: 1, b });
  }
  // Everything on the face or on top of the head moves rigidly with the head.
  const neckAxis = (() => {
    const v = [neck[0] - head[0], neck[1] - head[1], neck[2] - head[2]];
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  })();
  const towardNeck = (x, y, z) => ((x - head[0]) * neckAxis[0] + (y - head[1]) * neckAxis[1] + (z - head[2]) * neckAxis[2]) / headR;
  const nearHead = (x, y, z) => Math.hypot(x - head[0], y - head[1], z - head[2]) < 1.9 * headR;
  for (const n of meshNodes) {
    if (rigid.has(n) || /^Deer/.test(n.getName())) continue;
    const b = box([n]);
    const c = centre(b);
    const onTop = b[1] > head[1] - 0.2 * headR && Math.abs(c[2] - head[2]) < 1.5 * headR;
    if (onTop || (nearHead(...c) && towardNeck(...c) < 0.45)) rigid.set(n, headB);
  }

  // 4. Skin weights. The whole head is weight 1 (so face parts never slide over the fur);
  //    only a band at the neck blends into the body. Leg vertices go to their leg bone,
  //    blending into the body around the top of the leg.
  const headW = (x, y, z) => (nearHead(x, y, z) ? 1 - smooth((towardNeck(x, y, z) - 0.5) / 0.45) : 0);
  const segDist = (p, a, b) => {
    const ab = b.map((v, i) => v - a[i]);
    const u = clamp01(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / (ab.reduce((m, v) => m + v * v, 0) || 1));
    return Math.hypot(...p.map((v, i) => v - (a[i] + u * ab[i])));
  };
  const legW = (x, y, z) => {
    if (y > 1.1 * legTop) return null;
    const p = [x, y, z];
    let best = null;
    for (const f of feet) {
      if (Math.sign(x) !== f.side) continue;
      const du = segDist(p, [f.S[0], 1.1 * legTop, f.S[2]], f.K);
      const dl = segDist(p, f.K, f.F);
      const d = Math.min(du, dl);
      if (d < 1.7 * f.r + 0.04 * H && (!best || d < best.d)) best = { d, f, du, dl };
    }
    if (!best) return null;
    const lower = smooth(0.5 + (best.du - best.dl) / (0.2 * legTop)); // share on the shin bone
    return { f: best.f, w: 1 - smooth((y - 0.75 * legTop) / (0.35 * legTop)), lower };
  };
  const skin = doc.createSkin('PipSkin').setSkeleton(root.node);
  joints.forEach((j) => skin.addJoint(j.node));
  const ibm = new Float32Array(joints.length * 16);
  joints.forEach((j, i) => {
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.world[0], -j.world[1], -j.world[2], 1], i * 16);
  });
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer));

  for (const n of meshNodes) {
    const fixed = rigid.get(n);
    for (const prim of n.getMesh().listPrimitives()) {
      const a = prim.getAttribute('POSITION').getArray();
      const count = a.length / 3;
      const J = new Uint16Array(count * 4);
      const W = new Float32Array(count * 4);
      for (let v = 0; v < count; v++) {
        if (fixed) {
          J[v * 4] = fixed.index;
          W[v * 4] = 1;
          continue;
        }
        const [x, y, z] = [a[v * 3], a[v * 3 + 1], a[v * 3 + 2]];
        const wh = headW(x, y, z);
        const leg = wh > 0 ? null : legW(x, y, z);
        const wl = leg ? leg.w : 0;
        const wb = Math.max(0, 1 - wh - wl);
        const lower = leg ? leg.lower : 0; // below the knee
        J.set([headB.index, body.index, leg ? leg.f.b.index : root.index, leg ? leg.f.knee.index : root.index], v * 4);
        W.set([wh, wb, wl * (1 - lower), wl * lower], v * 4);
      }
      prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(J).setBuffer(buffer));
      prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(W).setBuffer(buffer));
    }
    n.setSkin(skin);
  }

  // Biomechanics guard for every frame of every clip: a deer keeps at least three hooves
  // on the ground, so only one leg may be lifted at a time (the leader keeps its lift,
  // any other is lowered). The sitting newborn never walks or turns.
  canWalk = !!standing;
  const lift = ([u, l]) => Math.abs(l) + 0.5 * Math.abs(u);
  const legPoses = (clip, t) => {
    const want = new Map(feet.map((f) => [f, standing ? clip.leg(t, f.side, f.front) : [0, 0]]));
    const leader = feet.reduce((a, b) => (lift(want.get(b)) > lift(want.get(a)) ? b : a));
    const k = 1 - smooth(lift(want.get(leader)) / 10);
    for (const f of feet) if (f !== leader) want.set(f, want.get(f).map((v) => v * k));
    return want;
  };

  // Check every frame: never more than one hoof up, and every hoof planted when a turn
  // starts. Fails the build if a clip breaks a rule.
  const hoovesUp = (clip, t) => feet.filter((f) => lift(legPoses(clip, t).get(f)) > 4).length;
  for (const [clipName, clip] of Object.entries(CLIPS))
    for (let t = 0; t <= clip.duration; t += 1 / 120) {
      const up = hoovesUp(clip, t);
      if (up > 1) throw new Error(`${clipName} @${t.toFixed(2)}s: ${up} hooves off the ground at once`);
    }
  if (canWalk)
    for (const [c] of TURNS)
      if (hoovesUp(CLIPS.Idle, c - 0.01)) throw new Error(`Idle: a hoof is up when the turn at ${c}s starts`);

  // 5. Animations.
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(new Float32Array(arr)).setBuffer(buffer);
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  for (const [clipName, clip] of Object.entries(CLIPS)) {
    const anim = doc.createAnimation(clipName);
    const n = Math.round(clip.duration * FPS);
    const times = Array.from({ length: n + 1 }, (_, i) => (i / n) * clip.duration);
    const input = acc('SCALAR', times);
    const channel = (node, path, fn) => {
      const sampler = doc
        .createAnimationSampler()
        .setInput(input)
        .setOutput(acc(path === 'rotation' ? 'VEC4' : 'VEC3', times.flatMap(fn)))
        .setInterpolation('LINEAR');
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    channel(root.node, 'translation', (t) => clip.root(t, H).translation ?? [0, 0, 0]);
    channel(root.node, 'scale', (t) => clip.root(t, H).scale ?? [1, 1, 1]);
    channel(root.node, 'rotation', (t) => rot([0, clip.root(t, H).yaw ?? 0, 0]));
    channel(body.node, 'translation', (t) => add(body.rest, clip.body(t, H).off.map((v) => v * H)));
    channel(body.node, 'rotation', (t) => rot(add(clip.body(t, H).rot, STANCE.body)));
    channel(headB.node, 'rotation', (t) => rot(add(clip.head(t), STANCE.head)));
    for (const { b } of bones.eye) channel(b.node, 'scale', (t) => [1, clip.eye(t), 1]);
    for (const { s, b } of bones.ear)
      channel(b.node, 'rotation', (t) => {
        const e = clip.ear(t, s);
        return rot([0, s * e.yaw, s * e.roll]);
      });
    for (const f of feet) {
      channel(f.b.node, 'rotation', (t) => rot([legPoses(clip, t).get(f)[0], 0, 0]));
      channel(f.knee.node, 'rotation', (t) => rot([legPoses(clip, t).get(f)[1], 0, 0]));
    }
    for (const { b } of bones.tail) channel(b.node, 'rotation', (t) => rot([clip.tail(t)[0], clip.tail(t)[1], 0]));
    for (const { s, b } of bones.wing) channel(b.node, 'rotation', (t) => rot([0, -s * clip.wing(t), 0]));
  }

  await io.write(outPath, doc);
  const rigidHead = [...rigid].filter(([, b]) => b === headB).map(([m]) => m.getName());
  console.log(`  skinned ${meshNodes.length} meshes to ${joints.length} bones; feet=${feet.length} standing=${standing} walks=${canWalk}`);
  console.log(`  rigid on head: ${rigidHead.join(', ') || 'none'}`);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); // keep e.g. KHR_materials_unlit
mkdirSync('public/models', { recursive: true });
for (const [i, st] of STAGES.entries()) {
  const out = `public/models/stage-${i + 1}.glb`;
  console.log(`${st.src} → ${out}`);
  if (st.bake) await bake(io, `models-src/${st.src}.glb`, out, st.sitting);
  else await io.write(out, await io.read(`models-src/${st.src}.glb`));
}
