// Procedural trees in the style of game-engine foliage (SpeedTree-like):
//   - real branching wood: tapered tubes that fork, bend and reach for the light
//   - canopies of many alpha-cut leaf-cluster cards, with "canopy" normals (pointing out
//     from the crown's centre) so the crown shades as one soft volume, darker inside
//   - conifers built from whorls of drooping needle-spray cards around a straight trunk
//   - wind sway in the vertex shader (more at the branch tips), light through backlit leaves
// Textures are drawn on canvases at start-up, so there are no image files to load.
import * as THREE from 'three';

/** Small seeded random, so the meadow looks the same on every visit. */
export function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Geometry under construction. `sway`: 0 at the trunk, 1 at the outermost tips. */
class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  sway: number[] = [];
  idx: number[] = [];
  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: number, s: number) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.col.push(c, c, c);
    this.sway.push(s);
    return this.pos.length / 3 - 1;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A tapered tube along `pts` (parallel-transport frames, so it never twists). */
function tube(b: Builder, pts: THREE.Vector3[], radii: number[], sway: number[], radial = 7, vScale = 1) {
  const T = V();
  const N = V();
  const B = V();
  const first = pts[1].clone().sub(pts[0]).normalize();
  N.copy(Math.abs(first.y) < 0.9 ? UP : V(1, 0, 0)).cross(first).normalize();
  let along = 0;
  const base = b.pos.length / 3;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const c = pts[Math.min(pts.length - 1, i + 1)];
    T.copy(c).sub(a).normalize();
    N.sub(T.clone().multiplyScalar(N.dot(T))).normalize();
    B.copy(T).cross(N);
    if (i > 0) along += pts[i].distanceTo(pts[i - 1]);
    for (let j = 0; j <= radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const n = N.clone().multiplyScalar(Math.cos(ang)).addScaledVector(B, Math.sin(ang));
      b.vert(pts[i].clone().addScaledVector(n, radii[i]), n, j / radial, (along / (radii[0] * 6.3)) * vScale, 1, sway[i]);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < pts.length - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = base + i * row + j;
      const c = a + row;
      b.idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
}

/** A card (quad) centred at `c`, spanning ±R·w/2 and ±U·h/2; the texture's v runs along U. */
function cardRU(b: Builder, c: THREE.Vector3, R: THREE.Vector3, U: THREE.Vector3, w: number, h: number, shadeN: THREE.Vector3, ao: number, sway: number, uvRot = 0) {
  const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const at = (k: number) => uvs[(k + uvRot) % 4];
  const i0 = b.vert(c.clone().addScaledVector(R, -w / 2).addScaledVector(U, -h / 2), shadeN, at(0)[0], at(0)[1], ao, sway);
  b.vert(c.clone().addScaledVector(R, w / 2).addScaledVector(U, -h / 2), shadeN, at(1)[0], at(1)[1], ao, sway);
  b.vert(c.clone().addScaledVector(R, w / 2).addScaledVector(U, h / 2), shadeN, at(2)[0], at(2)[1], ao, sway);
  b.vert(c.clone().addScaledVector(R, -w / 2).addScaledVector(U, h / 2), shadeN, at(3)[0], at(3)[1], ao, sway);
  b.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}

/** A card centred at `c`, facing `n`, `w` × `h`, spun by `spin` around its normal. */
function card(b: Builder, c: THREE.Vector3, n: THREE.Vector3, w: number, h: number, spin: number, shadeN: THREE.Vector3, ao: number, sway: number, uvRot = 0) {
  const r = V().crossVectors(Math.abs(n.y) > 0.95 ? V(1, 0, 0) : UP, n).normalize();
  const u = V().crossVectors(n, r).normalize();
  const R = r.clone().multiplyScalar(Math.cos(spin)).addScaledVector(u, Math.sin(spin));
  const U = u.clone().multiplyScalar(Math.cos(spin)).addScaledVector(r, -Math.sin(spin));
  cardRU(b, c, R, U, w, h, shadeN, ao, sway, uvRot);
}

const randomUnit = (rand: Rand) => {
  const z = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return V(r * Math.cos(a), z, r * Math.sin(a));
};

export interface TreeGeometry {
  wood: THREE.BufferGeometry | null;
  leaves: THREE.BufferGeometry;
}

// ---------- broadleaf ----------
/** A deciduous tree about 5–6 units tall, its crown made of leaf-cluster cards. */
export function broadleaf(seed: number): TreeGeometry {
  const rand = rng(seed);
  const wood = new Builder();
  const clusters: { p: THREE.Vector3; s: number }[] = [];
  const MAX = 3;

  const grow = (origin: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number, sway0: number) => {
    const segs = depth === 0 ? 6 : 4;
    const pts = [origin.clone()];
    const radii = [r0];
    const sw = [sway0];
    const d = dir.clone();
    const p = origin.clone();
    for (let k = 1; k <= segs; k++) {
      // gentle wander, a pull upward toward the light, a sag on long thin limbs
      d.addScaledVector(randomUnit(rand), 0.18).addScaledVector(UP, depth === 0 ? 0.06 : 0.1 - depth * 0.05).normalize();
      p.addScaledVector(d, len / segs);
      pts.push(p.clone());
      radii.push(r0 * (1 - (k / segs) * (depth === MAX ? 0.85 : 0.55)));
      sw.push(sway0 + (k / segs) * (depth === 0 ? 0.15 : 0.3));
    }
    tube(wood, pts, radii, sw, depth === 0 ? 9 : depth === 1 ? 7 : 5);
    if (depth < MAX) {
      const kids = depth === 0 ? 5 : depth === 1 ? 3 : 3;
      for (let c = 0; c < kids; c++) {
        const t = depth === 0 ? 0.5 + (c / kids) * 0.5 : 0.35 + rand() * 0.65;
        const i = Math.min(segs - 1, Math.floor(t * segs));
        const at = pts[i].clone().lerp(pts[i + 1], t * segs - i);
        // branch off at 30–55°, spread evenly around the parent with some jitter
        const parent = pts[i + 1].clone().sub(pts[i]).normalize();
        const side = V().crossVectors(parent, Math.abs(parent.y) > 0.9 ? V(1, 0, 0) : UP).normalize();
        side.applyAxisAngle(parent, (c / kids) * Math.PI * 2 + rand() * 1.2 + seed);
        const ang = (30 + rand() * 25) * (Math.PI / 180);
        const kd = parent.clone().multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang)).normalize();
        const r = radii[i] * (0.55 + rand() * 0.15);
        grow(at, kd, len * (0.62 + rand() * 0.16), r, depth + 1, sw[i]);
      }
    }
    if (depth >= MAX - 1) {
      // leaf clusters along the outer part of the twig
      const n = depth === MAX ? 3 : 1;
      for (let k = 0; k < n; k++) clusters.push({ p: pts[segs - Math.floor(rand() * 2)].clone(), s: depth === MAX ? 1 : 1.2 });
    }
  };
  grow(V(0, -0.2, 0), V(0, 1, 0), 2.6, 0.26, 0, 0);

  // Crown centre and size, for canopy normals and inner shading.
  const centre = clusters.reduce((a, c) => a.add(c.p), V()).multiplyScalar(1 / clusters.length);
  centre.y -= 0.25;
  const reach = Math.max(...clusters.map((c) => c.p.distanceTo(centre)));
  const leaves = new Builder();
  for (const { p, s } of clusters) {
    for (let k = 0; k < 7; k++) {
      const c = p.clone().addScaledVector(randomUnit(rand), 0.45 * s);
      const out = c.clone().sub(centre).normalize();
      // most cards face out of the crown, some lie at random, for a full, uneven silhouette
      const facing = out.clone().addScaledVector(randomUnit(rand), 0.9).normalize();
      const shadeN = out.clone().addScaledVector(facing, 0.25).normalize();
      const depthIn = c.distanceTo(centre) / reach;
      const ao = 0.38 + 0.62 * THREE.MathUtils.smoothstep(depthIn, 0.15, 1.0) * (0.8 + 0.2 * out.y);
      const size = (0.95 + rand() * 0.55) * s;
      card(leaves, c, facing, size, size, rand() * Math.PI * 2, shadeN, ao, 0.55 + 0.45 * depthIn, Math.floor(rand() * 4));
    }
  }
  return { wood: wood.geometry(), leaves: leaves.geometry() };
}

// ---------- conifer ----------
/** A spruce/fir about 7–8 units tall: a straight trunk and whorls of drooping needle sprays. */
export function conifer(seed: number): TreeGeometry {
  const rand = rng(seed);
  const H = 7.2 + rand() * 1.2;
  const wood = new Builder();
  const pts: THREE.Vector3[] = [];
  const radii: number[] = [];
  const sw: number[] = [];
  for (let k = 0; k <= 8; k++) {
    pts.push(V((rand() - 0.5) * 0.04, -0.2 + (k / 8) * H, (rand() - 0.5) * 0.04));
    radii.push(0.22 * (1 - (k / 8) * 0.9));
    sw.push((k / 8) * 0.3);
  }
  tube(wood, pts, radii, sw, 8);

  const leaves = new Builder();
  const WHORLS = 15;
  for (let i = 0; i < WHORLS; i++) {
    const f = i / (WHORLS - 1); // 0 at the bottom tier, 1 at the top
    const y = 1.0 + f * (H - 1.6);
    const L = 0.45 + (1 - f) ** 1.1 * 2.3 + rand() * 0.2;
    const n = 6 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const az = (k / n) * Math.PI * 2 + i * 0.7 + rand() * 0.5;
      const out = V(Math.cos(az), 0, Math.sin(az));
      const droop = 0.15 + rand() * 0.25 + (1 - f) * 0.15;
      const dir = out.clone().addScaledVector(UP, -droop).normalize();
      const mid = V(0, y, 0).addScaledVector(dir, L * 0.5);
      const side = V().crossVectors(UP, out).normalize();
      // two cards per branch: one lying flat along the branch, one tilted, for volume.
      // The texture's stem (v) runs from the trunk (v = 0) out to the tip.
      for (const tilt of [0, 1.1]) {
        const R = side.clone().applyAxisAngle(dir, tilt);
        const shadeN = out.clone().multiplyScalar(0.8).addScaledVector(UP, 0.6).normalize();
        const ao = 0.4 + 0.6 * (0.35 + 0.65 * f) * (0.7 + 0.3 * rand());
        cardRU(leaves, mid, R, dir, L * 0.62, L, shadeN, ao, 0.3 + 0.7 * (0.4 + 0.6 * f) * 0.8);
      }
    }
  }
  // the leader at the very top
  for (const a of [0, Math.PI / 2]) {
    const nrm = V(Math.cos(a), 0, Math.sin(a));
    card(leaves, V(0, H - 0.1, 0), nrm, 0.7, 1.1, 0, V(0, 1, 0), 1, 0.9, 0);
  }
  return { wood: wood.geometry(), leaves: leaves.geometry() };
}

// ---------- bush ----------
/** A low shrub: a mound of leaf cards with no visible wood. */
export function bush(seed: number): TreeGeometry {
  const rand = rng(seed);
  const leaves = new Builder();
  const centre = V(0, 0.35, 0);
  for (let k = 0; k < 70; k++) {
    const d = randomUnit(rand);
    d.y = Math.abs(d.y) * 0.8;
    const c = centre.clone().add(d.clone().multiply(V(1.1, 0.65, 1.1)).multiplyScalar(0.4 + rand() * 0.6));
    const out = c.clone().sub(centre).normalize();
    const facing = out.clone().addScaledVector(randomUnit(rand), 0.8).normalize();
    const ao = 0.35 + 0.65 * THREE.MathUtils.smoothstep(c.distanceTo(centre), 0.2, 1.0) * (0.75 + 0.25 * out.y);
    const s = 0.55 + rand() * 0.35;
    card(leaves, c, facing, s, s, rand() * Math.PI * 2, out, ao, 0.5, Math.floor(rand() * 4));
  }
  return { wood: null, leaves: leaves.geometry() };
}

// ---------- textures ----------
const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** A cluster of broad leaves on a twig, on a transparent background. */
export function leafTexture(seed = 3) {
  const rand = rng(seed);
  return canvasTex(512, 512, (g) => {
    g.clearRect(0, 0, 512, 512);
    // twigs
    g.strokeStyle = 'rgba(70,52,36,0.9)';
    g.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(256, 470);
      g.quadraticCurveTo(256 + (rand() - 0.5) * 160, 300, 120 + rand() * 270, 70 + rand() * 120);
      g.stroke();
    }
    const leaf = (x: number, y: number, a: number, s: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.scale(s, s);
      const hue = 88 + rand() * 34;
      const light = 24 + rand() * 22;
      const grad = g.createLinearGradient(-14, 0, 14, 0);
      grad.addColorStop(0, `hsl(${hue} 48% ${light - 6}%)`);
      grad.addColorStop(0.5, `hsl(${hue} 52% ${light + 6}%)`);
      grad.addColorStop(1, `hsl(${hue} 46% ${light - 3}%)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-18, -14, -16, -44, 0, -60);
      g.bezierCurveTo(16, -44, 18, -14, 0, 0);
      g.fill();
      g.strokeStyle = `hsla(${hue} 40% ${light + 18}% / 0.55)`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, -2);
      g.lineTo(0, -56);
      g.stroke();
      g.restore();
    };
    // fill a rough disc, larger leaves inside, small ones round the edge
    for (let i = 0; i < 150; i++) {
      const r = Math.sqrt(rand()) * 215;
      const a = rand() * Math.PI * 2;
      leaf(256 + Math.cos(a) * r, 250 + Math.sin(a) * r, rand() * Math.PI * 2, 0.8 + (1 - r / 215) * 0.7 + rand() * 0.3);
    }
  });
}

/** A spray of conifer needles along a stem that runs up the middle (v = 0 at the trunk). */
export function needleTexture(seed = 5) {
  const rand = rng(seed);
  return canvasTex(256, 512, (g) => {
    g.clearRect(0, 0, 256, 512);
    const stem = (x0: number, y0: number, x1: number, y1: number, w: number, len: number) => {
      // a solid core of overlapping needles first, so the spray reads as dense foliage
      const ang0 = Math.atan2(y1 - y0, x1 - x0);
      const px = -Math.sin(ang0);
      const py = Math.cos(ang0);
      const core = len * 0.62;
      g.fillStyle = `hsl(${128 + rand() * 14} 38% 15%)`;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2 + px * core, (y0 + y1) / 2 + py * core, x1, y1);
      g.quadraticCurveTo((x0 + x1) / 2 - px * core, (y0 + y1) / 2 - py * core, x0, y0);
      g.fill();
      g.strokeStyle = 'rgba(66,52,40,0.95)';
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      const n = Math.hypot(x1 - x0, y1 - y0) / 1.6;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        const l = len * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
        for (const s of [-1, 1]) {
          const hue = 120 + rand() * 30;
          g.strokeStyle = `hsl(${hue} ${35 + rand() * 20}% ${16 + rand() * 16}%)`;
          g.lineWidth = 2.3;
          g.beginPath();
          g.moveTo(x, y);
          const ang = Math.atan2(y1 - y0, x1 - x0) + s * (0.9 + rand() * 0.4);
          g.lineTo(x + Math.cos(ang) * l, y + Math.sin(ang) * l);
          g.stroke();
        }
      }
    };
    // main stem from the base (bottom) to the tip (top), with side shoots
    stem(128, 510, 128, 20, 4, 34);
    for (let i = 0; i < 12; i++) {
      const y = 480 - i * 37 - rand() * 8;
      for (const s of [-1, 1]) {
        const len = (1 - i / 10) * 95 + 20;
        stem(128, y, 128 + s * len, y - len * 0.75, 2, 18);
      }
    }
  });
}

/** Meadow ground seen between the grass: speckled greens with a few earthy patches. */
export function groundTexture(seed = 13) {
  const rand = rng(seed);
  const t = canvasTex(256, 256, (g) => {
    g.fillStyle = '#4b7233';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const hue = 70 + rand() * 45;
      g.fillStyle = `hsla(${hue} ${30 + rand() * 30}% ${18 + rand() * 30}% / ${0.35 + rand() * 0.5})`;
      g.fillRect(x, y, 1 + rand() * 2.5, 2 + rand() * 5);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Bark: dark vertical furrows on grey-brown, tiling round the trunk. */
export function barkTexture(seed = 9) {
  const rand = rng(seed);
  return canvasTex(256, 512, (g) => {
    g.fillStyle = '#5b4636';
    g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 380; i++) {
      const x = rand() * 256;
      const y = rand() * 512;
      const l = 30 + rand() * 120;
      const dark = rand() < 0.6;
      g.strokeStyle = dark ? `rgba(28,20,14,${0.25 + rand() * 0.4})` : `rgba(150,128,105,${0.12 + rand() * 0.2})`;
      g.lineWidth = 1 + rand() * (dark ? 4 : 2);
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + (rand() - 0.5) * 10, y + l * 0.3, x + (rand() - 0.5) * 10, y + l * 0.6, x + (rand() - 0.5) * 6, y + l);
      g.stroke();
      // wrap so the texture tiles
      if (x < 12 || x > 244) {
        g.save();
        g.translate(x < 128 ? 256 : -256, 0);
        g.stroke();
        g.restore();
      }
    }
  });
}

// ---------- materials ----------
/**
 * Keep the sky's soft ambient light but drop its mirror-like reflection. Leaves, needles and
 * soil are very matte; at grazing angles the reflection would turn them a frosty sky-white.
 */
export function matte(m: THREE.MeshStandardMaterial) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      `#include <lights_fragment_maps>
      radiance = vec3(0.0);`,
    );
  };
  return m;
}

export interface FoliageUniforms {
  uTime: { value: number };
  uSunView: { value: THREE.Vector3 };
}

/** Leaves/needles: alpha-cut cards, canopy shading, wind sway, light through when backlit. */
/**
 * `alphaTest`: where a card's texture counts as solid. Kept low because, seen from afar, the
 * texture's fine needles and leaf edges blur to half-transparent and would otherwise vanish.
 */
export function foliageMaterial(map: THREE.Texture, u: FoliageUniforms, swayAmount = 1, alphaTest = 0.4) {
  const m = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    alphaTest,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime;
    s.uniforms.uSunView = u.uSunView;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSway;
        uniform float uTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 wp = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp;
          float gust = sin(uTime * 0.8 + wp.x * 0.11 + wp.z * 0.07) * 0.5 + 0.5;
          float sway = sin(uTime * 1.4 + wp.x * 0.3 + wp.z * 0.2) * (0.5 + gust);
          float flutter = sin(uTime * 6.0 + wp.x * 3.1 + wp.y * 2.3 + wp.z * 1.7);
          float k = aSway * aSway * ${swayAmount.toFixed(2)};
          transformed.x += (sway * 0.07 + flutter * 0.012) * k;
          transformed.z += (sway * 0.035 + flutter * 0.012) * k;
          transformed.y += flutter * 0.01 * k;
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunView;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Leaves are not glossy: sun glare on cards seen against the light turned whole crowns beige-white.
        reflectedLight.directSpecular *= 0.1;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          // light passing through leaves when looking toward the sun
          float back = pow(clamp(dot(-normalize(vViewPosition), uSunView), 0.0, 1.0), 4.0);
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.95, 0.7) * back * 0.45;
        }
        #include <opaque_fragment>`,
      );
  };
  return matte(m);
}

/** Bark, swaying with the leaves so the two stay together. */
export function woodMaterial(map: THREE.Texture, u: FoliageUniforms) {
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95, color: '#d8cfc4' });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aSway;\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 wp = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp;
          float gust = sin(uTime * 0.8 + wp.x * 0.11 + wp.z * 0.07) * 0.5 + 0.5;
          float sway = sin(uTime * 1.4 + wp.x * 0.3 + wp.z * 0.2) * (0.5 + gust);
          float k = aSway * aSway;
          transformed.x += sway * 0.07 * k;
          transformed.z += sway * 0.035 * k;
        }`,
      );
  };
  return matte(m);
}
