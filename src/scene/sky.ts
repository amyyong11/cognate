// A physically based daytime sky with lit, drifting clouds.
//
// Atmosphere: the Preetham analytic model (Rayleigh + Mie scattering), the same model as
// three.js's Sky object and the basis of most game-engine procedural skyboxes.
// Clouds: a layer of domain-warped fractal noise projected onto a plane overhead. Each
// pixel takes a second sample a little toward the sun, so the side facing the sun is
// bright and the far side and the base fall into soft shadow (a cheap stand-in for light
// marching), with a silver lining around the sun and haze toward the horizon.
import * as THREE from 'three';

export interface SkyOptions {
  sunDir: THREE.Vector3;
  /** Overall brightness of the sky in the scene's tone mapping. */
  exposure?: number;
  /** 0..1: how much of the sky is cloud. */
  coverage?: number;
  /** Draw the sun's disc. Off for the copy that lights the scene: a tiny, blinding disc
   *  blurred into the ambient light would wash everything out. */
  sunDisc?: boolean;
}

export function createSkyMaterial({ sunDir, exposure = 1, coverage = 0.46, sunDisc = true }: SkyOptions) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      sunDir: { value: sunDir },
      turbidity: { value: 2.0 },
      rayleigh: { value: 3.0 },
      mieCoefficient: { value: 0.0045 },
      mieDirectionalG: { value: 0.82 },
      exposure: { value: exposure },
      coverage: { value: coverage },
      uTime: { value: 0 },
      sunDisc: { value: sunDisc ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      uniform vec3 sunDir;
      uniform float rayleigh;
      uniform float turbidity;
      uniform float mieCoefficient;
      varying vec3 vWorldPosition;
      varying vec3 vBetaR;
      varying vec3 vBetaM;
      varying float vSunE;

      const float e = 2.71828182845904523536028747135266249775724709369995957;
      const float pi = 3.141592653589793238462643383279502884197169;
      const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
      const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
      const float cutoffAngle = 1.6110731556870734;
      const float steepness = 1.5;
      const float EE = 1000.0;

      float sunIntensity(float zenithAngleCos) {
        zenithAngleCos = clamp(zenithAngleCos, -1.0, 1.0);
        return EE * max(0.0, 1.0 - pow(e, -((cutoffAngle - acos(zenithAngleCos)) / steepness)));
      }
      vec3 totalMie(float T) {
        float c = (0.2 * T) * 10E-18;
        return 0.434 * c * MieConst;
      }
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w; // always on the far plane
        vSunE = sunIntensity(sunDir.y);
        float sunfade = 1.0 - clamp(1.0 - exp(sunDir.y / 450000.0), 0.0, 1.0);
        vBetaR = totalRayleigh * (rayleigh - (1.0 * (1.0 - sunfade)));
        vBetaM = totalMie(turbidity) * mieCoefficient;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDir;
      uniform float mieDirectionalG;
      uniform float exposure;
      uniform float coverage;
      uniform float uTime;
      uniform float sunDisc;
      varying vec3 vWorldPosition;
      varying vec3 vBetaR;
      varying vec3 vBetaM;
      varying float vSunE;

      const float pi = 3.141592653589793238462643383279502884197169;
      const float rayleighZenithLength = 8.4E3;
      const float mieZenithLength = 1.25E3;
      const float sunAngularDiameterCos = 0.99995;
      const float THREE_OVER_SIXTEENPI = 0.05968310365946075;
      const float ONE_OVER_FOURPI = 0.07957747154594767;

      float rayleighPhase(float cosTheta) { return THREE_OVER_SIXTEENPI * (1.0 + cosTheta * cosTheta); }
      float hgPhase(float cosTheta, float g) {
        float g2 = g * g;
        return ONE_OVER_FOURPI * ((1.0 - g2) / pow(1.0 - 2.0 * g * cosTheta + g2, 1.5));
      }

      // ---- noise ----
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 6; i++) { v += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
        return v;
      }
      float cloudDensity(vec2 uv) {
        vec2 w = vec2(fbm(uv * 0.5 + uTime * 0.004), fbm(uv * 0.5 + 7.3 - uTime * 0.003));
        float d = fbm(uv + 1.4 * w);
        d -= (fbm(uv * 5.0 + 3.1) - 0.5) * 0.12; // wear the edges into wisps
        return smoothstep(1.0 - coverage, 1.0 - coverage + 0.22, d);
      }

      void main() {
        vec3 direction = normalize(vWorldPosition - cameraPosition);
        vec3 up = vec3(0.0, 1.0, 0.0);

        // ---- atmosphere (Preetham) ----
        float zenithAngle = acos(max(0.0, dot(up, direction)));
        float inverse = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / pi), -1.253));
        float sR = rayleighZenithLength * inverse;
        float sM = mieZenithLength * inverse;
        vec3 Fex = exp(-(vBetaR * sR + vBetaM * sM));
        float cosTheta = dot(direction, sunDir);
        vec3 betaRTheta = vBetaR * rayleighPhase(cosTheta * 0.5 + 0.5);
        vec3 betaMTheta = vBetaM * hgPhase(cosTheta, mieDirectionalG);
        vec3 Lin = pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * (1.0 - Fex), vec3(1.5));
        Lin *= mix(vec3(1.0), pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * Fex, vec3(0.5)),
                   clamp(pow(1.0 - dot(up, sunDir), 5.0), 0.0, 1.0));
        vec3 L0 = vec3(0.1) * Fex;
        float sundisk = smoothstep(sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, cosTheta);
        L0 += (vSunE * 19000.0 * Fex) * sundisk * sunDisc;
        vec3 sky = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
        // below the horizon: carry the horizon colour down (the hills and fog cover it)
        sky = mix(sky, sky * 0.9, smoothstep(0.0, -0.1, direction.y));

        // ---- clouds ----
        if (direction.y > 0.0) {
          vec2 uv = direction.xz / (direction.y + 0.08) * 2.2 + vec2(uTime * 0.02, uTime * 0.007);
          float d = cloudDensity(uv);
          if (d > 0.001) {
            // How much sunlight reaches this point: density along a short path toward the sun.
            vec2 toSun = normalize(sunDir.xz + 1e-4) * 0.09;
            float path = cloudDensity(uv + toSun) + 0.8 * cloudDensity(uv + toSun * 2.2) + 0.6 * cloudDensity(uv + toSun * 3.8);
            float T = exp(-path * 0.5);
            float powder = 1.0 - exp(-d * 3.0); // thin wisps catch less light than they pass
            vec3 sunCol = vec3(1.0, 0.97, 0.92) * (vSunE * 0.017);
            vec3 ambient = vec3(0.62, 0.68, 0.78) * (vSunE * 0.0062);
            vec3 cloud = ambient + sunCol * T * mix(0.55, 1.0, powder);
            // silver lining: thin edges glow when they're near the sun
            cloud += sunCol * (1.0 - d) * pow(max(cosTheta, 0.0), 8.0) * 0.9;
            // far clouds melt into the haze at the horizon
            float haze = smoothstep(0.0, 0.14, direction.y);
            cloud = mix(sky * 1.05, cloud, haze);
            sky = mix(sky, cloud, d * smoothstep(0.0, 0.025, direction.y));
          }
        }

        gl_FragColor = vec4(sky * exposure, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
