// The 3D meadow behind Rosy, built to look like a stylised game scene:
//   - dense shader grass (tapered blades, base-to-tip gradient, wind gusts, fake translucency)
//   - lumpy rounded trees and pines with top-to-bottom shading, soft shadows
//   - gradient sky with a sun disc and halo, drifting clouds, hazy far hills
//   - glowing fireflies, ACES tone mapping and soft VSM shadows
// Plain three.js, loaded lazily by Meadow3D.
import * as THREE from 'three';

export interface Meadow {
  /** Size the canvas to its box. */
  resize(width: number, height: number): void;
  /** Move the camera toward a pointer offset (-1..1 each way). */
  look(x: number, y: number): void;
  start(): void;
  stop(): void;
  dispose(): void;
}

// ---------- palette (matches the theme) ----------
const C = (hex: string) => new THREE.Color(hex);
const SKY_TOP = C('#7cc7b3');
const SKY_HORIZON = C('#f5f0d2');
const FOG = C('#d6ecd6');
const GROUND = C('#2f7d57');
const GRASS_BASE = C('#1d5f40');
const GRASS_TIP = C('#8fd49a');
const LEAF_DARK = ['#2f6f50', '#2a684a', '#356f4c'].map(C);
const LEAF_LIGHT = ['#7cc48f', '#8fcf8a', '#6fbf96'].map(C);
const TRUNK = C('#7a4e33');
const FLOWERS = ['#f28bb0', '#ffffff', '#ffd56b', '#f7b6cf', '#c9a7f0'].map(C);

/** Small seeded random, so the meadow looks the same on every visit. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ground height: flat where Rosy stands, gentle rolls around, rising into hills far back. */
function heightAt(x: number, z: number) {
  const roll = 0.45 * Math.sin(x * 0.16) * Math.cos(z * 0.13) + 0.25 * Math.sin(x * 0.33 + z * 0.21);
  const far = Math.max(0, -z - 16);
  const hills = far * 0.08 + Math.max(0, Math.sin(x * 0.07 + 1.3)) * far * 0.12;
  const centre = Math.min(1, Math.hypot(x, z + 2) / 9); // flatten near the front centre
  return (roll + hills) * centre;
}

/** Cheap smooth 3D noise from sines, for lumpy foliage. */
const lump = (x: number, y: number, z: number) =>
  Math.sin(x * 3.1 + y * 1.7) * Math.cos(z * 2.9 - x * 1.3) * 0.5 + Math.sin(y * 4.3 + z * 2.1) * 0.25;

export function createMeadow(canvas: HTMLCanvasElement, { still = false } = {}): Meadow {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG, 30, 170);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 900);
  const camBase = new THREE.Vector3(0, 2.3, 13);
  const target = new THREE.Vector3(0, 1.9, 0);
  camera.position.copy(camBase);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const rand = rng(11);
  const uTime = { value: 0 };

  // ---------- sky: gradient, sun disc + halo ----------
  const sunDir = new THREE.Vector3(-0.32, 0.3, -1).normalize();
  scene.add(
    new THREE.Mesh(
      keep(new THREE.SphereGeometry(800, 32, 16)),
      keep(
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          fog: false,
          uniforms: { top: { value: SKY_TOP }, horizon: { value: SKY_HORIZON }, sunDir: { value: sunDir } },
          vertexShader: /* glsl */ `
            varying vec3 vDir;
            void main() {
              vDir = normalize(position);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
          fragmentShader: /* glsl */ `
            uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir;
            varying vec3 vDir;
            void main() {
              vec3 d = normalize(vDir);
              float h = clamp(d.y, 0.0, 1.0);
              vec3 c = mix(horizon, top, pow(smoothstep(0.0, 0.6, h), 0.8));
              float s = max(dot(d, sunDir), 0.0);
              c += vec3(1.0, 0.9, 0.65) * (smoothstep(0.9993, 0.9997, s) * 6.0 + pow(s, 40.0) * 0.6 + pow(s, 5.0) * 0.18);
              gl_FragColor = vec4(c, 1.0);
            }`,
        }),
      ),
    ),
  );

  // ---------- light ----------
  scene.add(new THREE.HemisphereLight('#e9f7ef', '#356b47', 1.35));
  const sun = new THREE.DirectionalLight('#fff0cf', 2.6);
  sun.position.set(-16, 26, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 100 });
  sun.shadow.radius = 7;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  // ---------- ground ----------
  const groundGeo = keep(new THREE.PlaneGeometry(320, 320, 200, 200));
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position as THREE.BufferAttribute;
  const gcol = new Float32Array(gp.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const z = gp.getZ(i);
    const y = heightAt(x, z);
    gp.setY(i, y);
    const n = 0.5 + 0.5 * Math.sin(x * 0.5 + Math.cos(z * 0.4) * 2.0);
    tmp.copy(GROUND).offsetHSL(0, 0, -0.03 + n * 0.05 + Math.min(0.08, y * 0.01));
    tmp.toArray(gcol, i * 3);
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 3));
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- far hills: layered ridges the fog turns blue-green ----------
  const ridgeMat = keep(new THREE.MeshStandardMaterial({ color: '#5f9f86', roughness: 1 }));
  const ridgeGeo = keep(new THREE.SphereGeometry(1, 32, 16));
  for (let i = 0; i < 9; i++) {
    const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridge.position.set(-160 + i * 40 + rand() * 20, -6, -150 - rand() * 50);
    ridge.scale.set(40 + rand() * 30, 18 + rand() * 16, 24);
    scene.add(ridge);
  }

  // ---------- trees ----------
  // Foliage: lumpy spheres, dark underneath and light on top (baked in vertex colours).
  const foliage = [0, 1, 2].map((k) => {
    const g = keep(new THREE.IcosahedronGeometry(1, 4));
    const p = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(1 + 0.12 * lump(v.x + k, v.y, v.z));
      p.setXYZ(i, v.x, v.y, v.z);
      const t = THREE.MathUtils.smoothstep(v.y, -0.9, 0.9);
      tmp.copy(LEAF_DARK[k]).lerp(LEAF_LIGHT[k], t);
      tmp.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
  const leafMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  const trunkGeo = keep(new THREE.CylinderGeometry(0.13, 0.24, 1.8, 10));
  const trunkMat = keep(new THREE.MeshStandardMaterial({ color: TRUNK, roughness: 0.95 }));
  const pineGeo = keep(new THREE.ConeGeometry(1, 1.6, 9));
  const pineMat = keep(new THREE.MeshStandardMaterial({ color: '#2f7354', roughness: 0.8 }));

  const placeTree = (x: number, z: number, s: number, pine = false) => {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.9;
    trunk.castShadow = true;
    tree.add(trunk);
    if (pine) {
      for (let i = 0; i < 4; i++) {
        const tier = new THREE.Mesh(pineGeo, pineMat);
        tier.position.y = 1.8 + i * 0.75;
        tier.scale.setScalar(1.35 - i * 0.27);
        tier.castShadow = true;
        tree.add(tier);
      }
    } else {
      const geo = foliage[Math.floor(rand() * foliage.length)];
      for (const [bx, by, bz, r] of [
        [0, 2.5, 0, 1.25],
        [-0.75, 2.0, 0.25, 0.85],
        [0.8, 2.05, -0.1, 0.9],
        [0.1, 3.25, 0.05, 0.8],
        [0.05, 2.2, 0.75, 0.75],
      ]) {
        const blob = new THREE.Mesh(geo, leafMat);
        blob.position.set(bx, by, bz);
        blob.scale.setScalar(r * (0.9 + rand() * 0.2));
        blob.rotation.set(rand() * 3, rand() * 3, 0);
        blob.castShadow = true;
        tree.add(blob);
      }
    }
    tree.position.set(x, heightAt(x, z) - 0.05, z);
    tree.scale.setScalar(s);
    tree.rotation.y = rand() * Math.PI * 2;
    scene.add(tree);
  };
  // Framing trees at the sides, a wood behind, an open lane down the middle.
  for (const [x, z, s, pine] of [
    [-10, -2, 1.3, 0], [-13.5, -7, 1.6, 1], [9.5, -3, 1.25, 0], [13.5, -8, 1.7, 0], [-7.5, -12, 1.1, 0], [8, -14, 1.3, 1],
  ] as const)
    placeTree(x, z, s, !!pine);
  for (let i = 0; i < 34; i++) {
    const z = -18 - rand() * 50;
    const x = (rand() - 0.5) * (44 + -z * 1.4);
    if (Math.abs(x) < 5 + (-z - 18) * 0.2 && z > -38) continue;
    placeTree(x, z, 1 + rand() * 1.0, rand() < 0.3);
  }

  // Bushes along the edges of the clearing
  const bushMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  for (let i = 0; i < 26; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * (6 + rand() * 14);
    const z = -2 - rand() * 18;
    const bush = new THREE.Mesh(foliage[i % 3], bushMat);
    bush.position.set(x, heightAt(x, z) + 0.25, z);
    bush.scale.set(0.9 + rand() * 0.6, 0.6 + rand() * 0.3, 0.9 + rand() * 0.5);
    bush.castShadow = true;
    scene.add(bush);
  }

  // ---------- grass: instanced shader blades ----------
  const blade = keep(new THREE.PlaneGeometry(0.07, 1, 1, 5));
  blade.translate(0, 0.5, 0);
  {
    const p = blade.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - p.getY(i)) ** 0.8); // taper to a point
  }
  const BLADES = 60000;
  const grassGeo = keep(new THREE.InstancedBufferGeometry());
  grassGeo.index = blade.index;
  grassGeo.setAttribute('position', blade.attributes.position);
  const offsets = new Float32Array(BLADES * 3);
  const params = new Float32Array(BLADES * 3); // height, angle, shade
  for (let i = 0; i < BLADES; i++) {
    // Denser near the camera, thinning toward the wood.
    const z = 9.5 - Math.pow(rand(), 1.4) * 42;
    const spread = 14 + (9.5 - z) * 0.75;
    const x = (rand() - 0.5) * 2 * spread;
    offsets.set([x, heightAt(x, z), z], i * 3);
    const near = THREE.MathUtils.clamp((z - 2) / 7.5, 0, 1); // shorter right in front of the lens
    params.set([(0.28 + rand() * 0.32) * (1 - 0.45 * near), rand() * Math.PI, rand()], i * 3);
  }
  grassGeo.setAttribute('offset', new THREE.InstancedBufferAttribute(offsets, 3));
  grassGeo.setAttribute('params', new THREE.InstancedBufferAttribute(params, 3));
  grassGeo.instanceCount = BLADES;
  const grassMat = keep(
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          base: { value: GRASS_BASE },
          tip: { value: GRASS_TIP },
          sunCol: { value: C('#fff1c8') },
        },
      ]),
      vertexShader: /* glsl */ `
        attribute vec3 offset;
        attribute vec3 params;
        uniform float uTime;
        varying float vH;
        varying float vShade;
        #include <fog_pars_vertex>
        void main() {
          vec3 p = position;
          float h = p.y;
          p.y *= params.x;
          float c = cos(params.y), s = sin(params.y);
          p = vec3(p.x * c, p.y, p.x * s);
          // wind: a slow gust rolling across the field plus a quick flutter
          float gust = sin(uTime * 0.9 - offset.x * 0.12 + offset.z * 0.08) * 0.5 + 0.5;
          float flutter = sin(uTime * 3.1 + offset.x * 1.7 + offset.z * 1.3);
          float bend = h * h;
          p.x += (0.06 + gust * 0.16 + flutter * 0.025) * bend * params.x * 2.0;
          p.z += 0.04 * bend;
          vec4 mvPosition = viewMatrix * vec4(offset + p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vH = h;
          vShade = params.z;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 base; uniform vec3 tip; uniform vec3 sunCol;
        varying float vH;
        varying float vShade;
        #include <fog_pars_fragment>
        void main() {
          vec3 col = mix(base, tip, pow(vH, 1.3)) * (0.82 + 0.36 * vShade);
          col *= mix(0.6, 1.0, smoothstep(0.0, 0.35, vH));   // darker at the roots
          col += sunCol * pow(vH, 4.0) * 0.18;                  // light through the tips
          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
        }`,
    }),
  );
  grassMat.uniforms.uTime = uTime;
  const grass = new THREE.Mesh(grassGeo, grassMat);
  grass.frustumCulled = false;
  scene.add(grass);

  // ---------- flowers ----------
  const flowerGeo = keep(new THREE.IcosahedronGeometry(0.07, 1));
  const FLOWER_N = 360;
  const flowers = new THREE.InstancedMesh(flowerGeo, keep(new THREE.MeshStandardMaterial({ roughness: 0.55 })), FLOWER_N);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  for (let i = 0; i < FLOWER_N; i++) {
    const z = 6 - Math.pow(rand(), 1.2) * 34;
    const x = (rand() - 0.5) * 2 * (12 + (6 - z) * 0.7);
    p3.set(x, heightAt(x, z) + 0.3 + rand() * 0.12, z);
    flowers.setMatrixAt(i, m.compose(p3, q, sc.set(1.2, 0.7, 1.2).multiplyScalar(0.7 + rand() * 0.6)));
    flowers.setColorAt(i, FLOWERS[Math.floor(rand() * FLOWERS.length)]);
  }
  scene.add(flowers);

  // ---------- clouds ----------
  const cloudMat = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#f3f6ee', emissiveIntensity: 0.65, roughness: 1 }));
  const clouds: THREE.Group[] = [];
  for (let i = 0; i < 8; i++) {
    const cloud = new THREE.Group();
    const puffs = 5 + Math.floor(rand() * 4);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(foliage[j % 3], cloudMat);
      const along = (j - puffs / 2) * 1.5;
      puff.position.set(along + rand(), (1 - Math.abs(along) / puffs) * 1.2 + rand() * 0.4, rand() * 1.4);
      puff.scale.set(1.5 + rand(), 1.1 + rand() * 0.6, 1.3);
      cloud.add(puff);
    }
    cloud.position.set(-140 + i * 38 + rand() * 12, 26 + rand() * 16, -120 - rand() * 50);
    cloud.scale.setScalar(2.2 + rand() * 1.6);
    clouds.push(cloud);
    scene.add(cloud);
  }

  // ---------- fireflies / pollen (bright, so they bloom) ----------
  const FLIES = 110;
  const flyBase = new Float32Array(FLIES * 3);
  for (let i = 0; i < FLIES; i++) {
    const x = (rand() - 0.5) * 34;
    const z = -rand() * 26 + 3;
    flyBase.set([x, heightAt(x, z) + 0.5 + rand() * 3.2, z], i * 3);
  }
  const flyGeo = keep(new THREE.BufferGeometry());
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyBase.slice(), 3));
  const flyMat = keep(
    new THREE.PointsMaterial({
      size: 0.28,
      map: keep(glowTexture()),
      color: new THREE.Color(2.4, 2.0, 1.1),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(new THREE.Points(flyGeo, flyMat));

  // ---------- loop ----------
  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  let t0 = 0;
  let raf = 0;
  let running = false;

  const frame = () => {
    const t = t0 ? (performance.now() - t0) / 1000 : 0;
    uTime.value = t;
    eased.lerp(pointer, 0.04);
    camera.position.set(
      camBase.x + Math.sin(t * 0.06) * 0.5 + eased.x * 0.9,
      camBase.y + Math.sin(t * 0.09) * 0.08 - eased.y * 0.25,
      camBase.z,
    );
    camera.lookAt(target);
    for (const [i, c] of clouds.entries()) {
      c.position.x += 0.01 * (1 + (i % 3) * 0.3);
      if (c.position.x > 170) c.position.x = -170;
    }
    const fp = flyGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < FLIES; i++) {
      fp.setXYZ(
        i,
        flyBase[i * 3] + Math.sin(t * 0.4 + i) * 0.6,
        flyBase[i * 3 + 1] + Math.sin(t * 0.7 + i * 1.7) * 0.35,
        flyBase[i * 3 + 2] + Math.cos(t * 0.3 + i * 0.6) * 0.5,
      );
    }
    fp.needsUpdate = true;
    flyMat.opacity = 0.7 + 0.3 * Math.sin(t * 1.3);
    renderer.render(scene, camera);
    if (running) raf = requestAnimationFrame(frame);
  };

  return {
    resize(w, h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      // Narrow screens: pull back so the trees still frame the scene.
      camera.position.z = camBase.z = 13 + Math.max(0, 1.4 - camera.aspect) * 6;
      camera.updateProjectionMatrix();
      if (!running) frame();
    },
    look(x, y) {
      if (!still) pointer.set(x, y);
    },
    start() {
      if (still || running) return frame();
      running = true;
      if (!t0) t0 = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      disposables.forEach((d) => d.dispose());
      flowers.dispose();
      renderer.dispose();
    },
  };
}

/** Soft round glow for the fireflies. */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,240,1)');
  grad.addColorStop(0.3, 'rgba(255,230,150,0.8)');
  grad.addColorStop(1, 'rgba(255,220,140,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
