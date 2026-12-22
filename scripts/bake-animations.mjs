// Bakes Idle / Hop / Think animation clips into Pip's stage models.
//
//   npm run models
//
// Reads models-src/*.glb and writes public/models/stage-N.glb. The source models
// have no rig, but ears, eyes, tail and wings are separate meshes, so we group them
// under pivot nodes and key those (plus a whole-body "Pip" root at the feet).
// Stages listed with bake:false are copied as-is (the egg uses CSS fallback motion).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mkdirSync } from 'node:fs';

const STAGES = [
  { src: 'deer_egg', bake: false },
  { src: 'deer_stage1_newborn', bake: true },
  { src: 'deer_stage2_original', bake: true },
  { src: 'deer_stage3_prancer', bake: true },
  { src: 'deer_stage4_blossom_stag', bake: true },
  { src: 'deer_stage5_celestial_guardian', bake: true },
];
const FPS = 30;
const DEG = Math.PI / 180;

// ---------- small math helpers ----------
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
/** Euler (radians) about world X, Y, Z → quaternion. */
const euler = (x = 0, y = 0, z = 0) => qmul(quat([0, 1, 0], y), qmul(quat([1, 0, 0], x), quat([0, 0, 1], z)));
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const TAU = Math.PI * 2;
/** Smooth plateau: 0 → 1 between a and a+r, back to 0 between b-r and b. */
const bump = (t, a, b, r = 0.3) => smooth((t - a) / r) * (1 - smooth((t - (b - r)) / r));
/** Quick triangle pulse centred on c with half-width w. */
const pulse = (t, c, w) => Math.max(0, 1 - Math.abs(t - c) / w);
/** Ear flick: a quick dip and a damped wobble back, starting at c. */
const flick = (t, c) => {
  const u = t - c;
  if (u < 0 || u > 0.5) return 0;
  return Math.sin((u / 0.5) * TAU * 1.5) * (1 - u / 0.5);
};
/** Piecewise ease between [time, value] keys. */
const keys = (t, ks) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    const [t1, v1] = ks[i];
    const [t0, v0] = ks[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0));
  }
  return ks[ks.length - 1][1];
};

// ---------- clip definitions ----------
// Each returns per-time values for the pivots. `H` = model height. `s` = side (-1 / 1).
const CLIPS = {
  Idle: {
    duration: 10,
    root: (t) => ({
      scale: (() => {
        const b = 0.015 * Math.sin((TAU * t) / 2.5); // breathing, 4 breaths per loop
        return [1 - b * 0.5, 1 + b, 1 - b * 0.5];
      })(),
      rotation: euler(0, (10 * bump(t, 3.0, 4.3) - 8 * bump(t, 7.0, 8.1)) * DEG, 2 * Math.sin((TAU * t) / 5) * DEG),
    }),
    eye: (t) => 1 - 0.9 * Math.max(pulse(t, 2.0, 0.09), pulse(t, 6.4, 0.08), pulse(t, 6.7, 0.08)),
    ear: (t, s) => 16 * (s === -1 ? flick(t, 4.6) : flick(t, 8.3)) + 6 * flick(t, 1.2),
    tail: (t) => 4 * Math.sin((TAU * t) / 2.5) + 14 * Math.sin(TAU * t * 4) * bump(t, 5.2, 6.1, 0.15),
    wing: (t) => 7 * Math.sin((TAU * t) / 2.5),
  },
  Hop: {
    duration: 1.2,
    root: (t, H) => {
      const sy = keys(t, [[0, 1], [0.18, 0.86], [0.32, 1.08], [0.55, 1.0], [0.82, 1.04], [0.92, 0.9], [1.08, 1.02], [1.2, 1]]);
      const sxz = 1 + (1 - sy) * 0.6;
      const y = keys(t, [[0, 0], [0.2, 0], [0.55, 0.2 * H], [0.86, 0], [1.2, 0]]);
      return { translation: [0, y, 0], scale: [sxz, sy, sxz], rotation: euler(0, 0, 0) };
    },
    eye: (t) => 1 - 0.75 * pulse(t, 0.92, 0.08), // squeeze on landing
    ear: (t) => keys(t, [[0, 0], [0.18, -8], [0.45, 22], [0.8, 10], [0.95, -14], [1.2, 0]]),
    tail: (t) => 18 * Math.sin(TAU * t * 3) * (1 - t / 1.2),
    wing: (t) => 26 * Math.sin(TAU * t * 2.5) * (1 - t / 1.2),
  },
  Think: {
    duration: 3,
    root: (t, H) => ({
      // head tilt + thoughtful sway; little "taps" bounce 4 times per loop
      translation: [0, 0.012 * H * Math.max(0, Math.sin((TAU * t * 4) / 3)) ** 2, 0],
      rotation: euler(0, 6 * Math.sin((TAU * t) / 3) * DEG, (7 + 2 * Math.sin((TAU * t) / 1.5)) * DEG),
      scale: [1, 1, 1],
    }),
    eye: (t) => 1 - 0.9 * pulse(t, 1.6, 0.09),
    ear: (t, s) => (s === 1 ? -12 + 3 * Math.sin((TAU * t) / 1.5) : 6),
    tail: (t) => 6 * Math.sin((TAU * t) / 1.5),
    wing: (t) => 4 * Math.sin((TAU * t) / 3),
  },
};

// ---------- geometry ----------
function worldBox(nodes) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const visit = (n) => {
    const m = n.getMesh();
    if (m) {
      const wm = n.getWorldMatrix();
      for (const prim of m.listPrimitives()) {
        const pos = prim.getAttribute('POSITION');
        const mn = pos.getMin([]);
        const mx = pos.getMax([]);
        for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) {
          const p = [
            wm[0] * x + wm[4] * y + wm[8] * z + wm[12],
            wm[1] * x + wm[5] * y + wm[9] * z + wm[13],
            wm[2] * x + wm[6] * y + wm[10] * z + wm[14],
          ];
          for (let i = 0; i < 3; i++) {
            b[i] = Math.min(b[i], p[i]);
            b[i + 3] = Math.max(b[i + 3], p[i]);
          }
        }
      }
    }
    n.listChildren().forEach(visit);
  };
  nodes.forEach(visit);
  return b;
}

/** Move scene-root `nodes` under a new pivot node placed at `p` (world). */
function makePivot(doc, scene, name, nodes, p) {
  const pivot = doc.createNode(name).setTranslation(p);
  for (const n of nodes) {
    scene.removeChild(n);
    const t = n.getTranslation();
    n.setTranslation([t[0] - p[0], t[1] - p[1], t[2] - p[2]]);
    pivot.addChild(n);
  }
  scene.addChild(pivot);
  return pivot;
}

async function bake(io, srcPath, outPath) {
  const doc = await io.read(srcPath);
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const roots = () => scene.listChildren();
  const byName = (re) => roots().filter((n) => re.test(n.getName()));
  const H = worldBox(roots())[4];
  const pivots = { eye: [], ear: [], tail: [], wing: [] };

  for (const s of [-1, 1]) {
    const sx = `_${s}`;
    const eyes = byName(new RegExp(`^(Eye|EyeSparkle|EyeGlow|Lash)${sx}$`));
    const eyeBall = eyes.find((n) => n.getName() === `Eye${sx}`);
    if (eyeBall) {
      const b = worldBox([eyeBall]);
      pivots.eye.push({ s, node: makePivot(doc, scene, `EyePivot${sx}`, eyes, [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]) });
    }
    const ears = byName(new RegExp(`^(Ear|EarInner)${sx}$`));
    if (ears.length) {
      const b = worldBox(ears);
      const innerX = s === 1 ? b[0] : b[3]; // the edge nearest the head
      pivots.ear.push({ s, node: makePivot(doc, scene, `EarPivot${sx}`, ears, [innerX, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]) });
    }
    const wing = byName(new RegExp(`^Wing${sx}$`));
    if (wing.length) {
      const b = worldBox(wing);
      const innerX = s === 1 ? b[0] : b[3];
      pivots.wing.push({ s, node: makePivot(doc, scene, `WingPivot${sx}`, wing, [innerX, (b[1] + b[4]) / 2, b[5]]) });
    }
  }
  const tail = byName(/^Tail$/);
  if (tail.length) {
    const b = worldBox(tail);
    pivots.tail.push({ s: 1, node: makePivot(doc, scene, 'TailPivot', tail, [(b[0] + b[3]) / 2, b[4], b[5]]) });
  }
  const pip = makePivot(doc, scene, 'Pip', roots(), [0, 0, 0]);

  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(new Float32Array(arr)).setBuffer(buffer);

  for (const [clipName, clip] of Object.entries(CLIPS)) {
    const anim = doc.createAnimation(clipName);
    const n = Math.round(clip.duration * FPS);
    const times = Array.from({ length: n + 1 }, (_, i) => (i / n) * clip.duration);
    const input = acc('SCALAR', times);
    const channel = (node, path, fn) => {
      const out = times.flatMap(fn);
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(acc(path === 'rotation' ? 'VEC4' : 'VEC3', out)).setInterpolation('LINEAR');
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    const probe = clip.root(0, H);
    for (const path of ['translation', 'rotation', 'scale']) {
      if (probe[path]) channel(pip, path, (t) => clip.root(t, H)[path]);
    }
    for (const { node } of pivots.eye) channel(node, 'scale', (t) => [1, clip.eye(t), 1]);
    // ears roll about Z (tips up/down), tail and wings swing about Y
    for (const { s, node } of pivots.ear) channel(node, 'rotation', (t) => euler(0, 0, s * clip.ear(t, s) * DEG));
    for (const { node } of pivots.tail) channel(node, 'rotation', (t) => euler(0, clip.tail(t) * DEG, 0));
    for (const { s, node } of pivots.wing) channel(node, 'rotation', (t) => euler(0, -s * clip.wing(t) * DEG, 0));
  }

  await io.write(outPath, doc);
  const found = Object.entries(pivots).map(([k, v]) => `${k}×${v.length}`).join(' ');
  console.log(`  baked Idle/Hop/Think  (${found})`);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); // keep e.g. KHR_materials_unlit
mkdirSync('public/models', { recursive: true });
for (const [i, st] of STAGES.entries()) {
  const out = `public/models/stage-${i + 1}.glb`;
  console.log(`${st.src} → ${out}`);
  if (st.bake) await bake(io, `models-src/${st.src}.glb`, out);
  else await io.write(out, await io.read(`models-src/${st.src}.glb`));
}
