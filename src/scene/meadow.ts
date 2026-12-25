// The 3D meadow behind Rosy, built the way a game engine would light an outdoor scene:
//   - a physically based sky (Rayleigh/Mie scattering) with lit, drifting noise clouds,
//     which also lights the scene (image-based lighting) and colours the distance haze
//   - procedural trees: branching bark-textured wood, leaf-card crowns and needle-card
//     conifers, swaying in the wind (see trees.ts)
//   - dense shader grass, noise-terrain hills fading into aerial perspective
//   - ACES tone mapping and soft VSM shadows
// Plain three.js, loaded lazily by Meadow3D.
import * as THREE from 'three';
import { createSkyMaterial } from './sky';
import { barkTexture, broadleaf, bush, conifer, foliageMaterial, groundTexture, leafTexture, matte, needleTexture, rng, woodMaterial, type TreeGeometry } from './trees';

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
const FOG = C('#c6d6dc'); // the sky's colour near the horizon: distance fades into it
const GROUND = C('#c4d6a8'); // multiplies the speckled ground texture
const GRASS_BASE = C('#1c4321');
const GRASS_TIP = C('#9cc463');
const FLOWERS = ['#f28bb0', '#ffffff', '#ffd56b', '#f7b6cf', '#c9a7f0'].map(C);

/** Ground height: flat where Rosy stands, gentle rolls around, rising into hills far back. */
function heightAt(x: number, z: number) {
  const roll = 0.45 * Math.sin(x * 0.16) * Math.cos(z * 0.13) + 0.25 * Math.sin(x * 0.33 + z * 0.21);
  const far = Math.max(0, -z - 16);
  const hills = far * 0.08 + Math.max(0, Math.sin(x * 0.07 + 1.3)) * far * 0.12;
  const centre = Math.min(1, Math.hypot(x, z + 2) / 9); // flatten near the front centre
  return (roll + hills) * centre;
}

/** Smooth value noise for the far hills. */
function vnoise(x: number, y: number) {
  const h = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
  const b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
  return a + (b - a) * v;
}

export function createMeadow(canvas: HTMLCanvasElement, { still = false } = {}): Meadow {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG, 0.0055);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 900);
  const camBase = new THREE.Vector3(0, 2.3, 13);
  const target = new THREE.Vector3(0, 1.9, 0);
  camera.position.copy(camBase);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const rand = rng(11);
  const uTime = { value: 0 };

  // ---------- sky (and the light it gives the scene) ----------
  // Sun high on the left and a little behind the trees, so they're side-lit and cast
  // shadows across the meadow toward the viewer.
  const sunDir = new THREE.Vector3(-0.55, 0.5, -0.67).normalize();
  const skyMat = keep(createSkyMaterial({ sunDir, exposure: 0.3, coverage: 0.5 }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(800, 48, 24)), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  {
    // Image-based lighting: the sky (without clouds' motion) becomes the ambient light,
    // so shaded sides pick up its blue and lit sides its warmth, as in a game engine.
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(keep(new THREE.SphereGeometry(50, 32, 16)), keep(createSkyMaterial({ sunDir, exposure: 0.3, coverage: 0.5, sunDisc: false }))));
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = keep(pmrem.fromScene(envScene, 0.02).texture);
    scene.environmentIntensity = 0.6;
    pmrem.dispose();
  }

  scene.add(new THREE.HemisphereLight('#dfeefa', '#3d5c38', 0.35));
  const sun = new THREE.DirectionalLight('#fff1d6', 3.1);
  sun.position.copy(sunDir).multiplyScalar(40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 110 });
  sun.shadow.radius = 5;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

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
  const groundTex = keep(groundTexture());
  groundTex.repeat.set(90, 90);
  const ground = new THREE.Mesh(groundGeo, keep(matte(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: groundTex }))));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- far hills: noise terrain that the haze turns blue ----------
  {
    const g = keep(new THREE.PlaneGeometry(700, 240, 220, 70));
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -200);
    const p = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      let h = 0;
      for (let o = 0, f = 0.012, a = 1; o < 5; o++, f *= 2.1, a *= 0.48) h += vnoise(x * f + 31, z * f + 7) * a;
      const back = THREE.MathUtils.smoothstep(-z, 70, 200); // rise toward the back
      const y = -4 + h * 26 * back + back * 8;
      p.setY(i, y);
      // forest-covered slopes: darker in the hollows, a touch lighter on the crests
      tmp.set('#2f5a3c').offsetHSL(0, -0.05, (h - 0.9) * 0.08);
      tmp.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, keep(matte(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })))));
  }

  // ---------- trees ----------
  const foliageU = { uTime, uSunView: { value: new THREE.Vector3() } };
  const leafMat = keep(foliageMaterial(keep(leafTexture()), foliageU, 1, 0.32));
  const needleMat = keep(foliageMaterial(keep(needleTexture()), foliageU, 0.6, 0.22));
  const bushMat = keep(foliageMaterial(keep(leafTexture(17)), foliageU, 0.4));
  const barkMat = keep(woodMaterial(keep(barkTexture()), foliageU));
  const kinds: { geo: TreeGeometry; leaf: THREE.Material; at: THREE.Matrix4[] }[] = [
    { geo: broadleaf(101), leaf: leafMat, at: [] },
    { geo: broadleaf(202), leaf: leafMat, at: [] },
    { geo: broadleaf(303), leaf: leafMat, at: [] },
    { geo: conifer(404), leaf: needleMat, at: [] },
    { geo: conifer(505), leaf: needleMat, at: [] },
  ];
  const bushes = { geo: bush(606), leaf: bushMat, at: [] as THREE.Matrix4[] };
  const place = (list: THREE.Matrix4[], x: number, z: number, s: number, sink = 0.05) =>
    list.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, heightAt(x, z) - sink, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2),
        new THREE.Vector3(s, s * (0.9 + rand() * 0.2), s),
      ),
    );
  const placeTree = (x: number, z: number, s: number, pine = false) =>
    place(kinds[pine ? 3 + Math.floor(rand() * 2) : Math.floor(rand() * 3)].at, x, z, pine ? s * 0.85 : s * 0.8);
  // Framing trees at the sides, a wood behind, an open lane down the middle.
  for (const [x, z, s, pine] of [
    [-10, -2, 1.3, 0], [-13.5, -7, 1.6, 1], [9.5, -3, 1.25, 0], [13.5, -8, 1.7, 0], [-7.5, -12, 1.1, 0], [8, -14, 1.3, 1],
  ] as const)
    placeTree(x, z, s, !!pine);
  for (let i = 0; i < 60; i++) {
    const z = -18 - rand() * 60;
    const x = (rand() - 0.5) * (44 + -z * 1.4);
    if (Math.abs(x) < 5 + (-z - 18) * 0.2 && z > -38) continue;
    placeTree(x, z, 1 + rand() * 1.0, rand() < 0.4);
  }
  // Bushes along the edges of the clearing
  for (let i = 0; i < 26; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * (6 + rand() * 14);
    const z = -2 - rand() * 18;
    place(bushes.at, x, z, 0.9 + rand() * 0.7, 0.15);
  }
  const instanced: THREE.InstancedMesh[] = [];
  for (const k of [...kinds, bushes]) {
    if (!k.at.length) continue;
    const parts: [THREE.BufferGeometry | null, THREE.Material][] = [
      [k.geo.wood, barkMat],
      [k.geo.leaves, k.leaf],
    ];
    for (const [geo, mat] of parts) {
      if (!geo) continue;
      keep(geo);
      const mesh = new THREE.InstancedMesh(geo, mat, k.at.length);
      k.at.forEach((mx, i) => mesh.setMatrixAt(i, mx));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      instanced.push(mesh);
      scene.add(mesh);
    }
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
    skyMat.uniforms.uTime.value = t;
    foliageU.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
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
      instanced.forEach((m) => m.dispose());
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
