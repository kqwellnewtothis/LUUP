/* ==========================================================================
   LUUP · js/shaders.js — GLSL Vinyl / Poly / Reflection Shaders & Studio Lights
   ========================================================================== */
import * as THREE from 'three';
import { lerp } from './utils.js';

const VINYL_VERT = /* glsl */ `
  varying vec2 vLocalXY;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldTangentX;
  varying vec3 vWorldTangentY;
  void main() {
    vUv = uv;
    vLocalXY = position.xy;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    mat3 nm = mat3(modelMatrix);
    vWorldNormal = normalize(nm * normal);
    vWorldTangentX = normalize(nm * vec3(1.0, 0.0, 0.0));
    vWorldTangentY = normalize(nm * vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const VINYL_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uArtMap;
  uniform float uRadius;
  uniform float uTrackSeed;
  uniform float uTranslucency;
  uniform float uPictureDisc;
  uniform float uWaterFilled;
  uniform float uGlitter;
  uniform float uRealScan;
  uniform float uTime;
  uniform float uWaterTilt;
  uniform float uSpinAngle;
  uniform vec3  uBaseColor;
  uniform float uSleeveShadow;
  uniform float uSleeveEdgeX;
  uniform float uOpacity;
  uniform vec3  uLightDir1;
  uniform vec3  uLightDir2;
  uniform vec3  uLightDir3;
  uniform vec3  uLightCol1;
  uniform vec3  uLightCol2;
  uniform vec3  uLightCol3;
  uniform float uBacklight;
  uniform vec4  uWaterLobes[8];
  uniform vec4  uAirPockets[4];

  varying vec2 vLocalXY;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldTangentX;
  varying vec3 vWorldTangentY;

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  void grooveZones(float r, float seed, out float inGroove, out float bandMod, out float isLip) {
    isLip = smoothstep(0.972, 0.992, r);
    float leadIn = smoothstep(0.958, 0.972, r);
    float deadWax = 1.0 - smoothstep(0.358, 0.390, r);
    float gap = 0.0;
    float bandIdx = 0.0;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float pos = 0.48 + fi * 0.118 + (hash11(seed + fi * 13.7) - 0.5) * 0.042;
      gap = max(gap, 1.0 - smoothstep(0.0035, 0.0095, abs(r - pos)));
      bandIdx += step(pos, r);
    }
    bandMod = 0.78 + 0.36 * hash11(seed * 3.1 + bandIdx * 7.3);
    inGroove = clamp((1.0 - leadIn) * (1.0 - deadWax) * (1.0 - gap * 0.92), 0.0, 1.0);
  }

  vec3 grooveSpec(vec3 N, vec3 T, vec3 L, vec3 V, float inGroove, float microRing, float bandMod, vec3 lightCol) {
    vec3 H = normalize(L + V);
    float ndl = max(dot(N, L), 0.0);
    if (ndl <= 0.001) return vec3(0.0);
    float aniso = clamp(1.0 - abs(dot(T, H)), 0.0, 1.0);
    float broad = pow(aniso, 9.0) * 0.34;
    float sharp = pow(aniso, 46.0) * 0.92;
    float razor = pow(aniso, 140.0) * 0.72;
    float anisoTotal = (broad + (sharp + razor) * (0.74 + 0.42 * microRing)) * bandMod;
    float ndh = max(dot(N, H), 0.0);
    float isoClear = pow(ndh, 96.0) * (0.50 + (1.0 - inGroove) * 0.85 + uPictureDisc * 0.35);
    vec3 irid = vec3(
      1.0 + 0.06 * sin(microRing * 6.283),
      1.0 + 0.03 * sin(microRing * 6.283 + 2.1),
      1.0 + 0.07 * sin(microRing * 6.283 + 4.2)
    );
    return (anisoTotal * inGroove * irid + isoClear) * lightCol * ndl;
  }

  void main() {
    float r = length(vLocalXY) / uRadius;
    if (r > 1.0 || r < 0.024) discard;

    vec2 artUv = vLocalXY / (uRadius * 2.0) + 0.5;
    vec3 albedo = texture2D(uArtMap, artUv).rgb;
    float angle = atan(vLocalXY.y, vLocalXY.x);
    float inGroove, bandMod, isLip;
    grooveZones(r, uTrackSeed, inGroove, bandMod, isLip);

    // If rendering an actual real-life Cover Art Archive disc scan, keep its center label crisp & ungrooved!
    float scanLabelMask = uRealScan * (1.0 - smoothstep(0.325, 0.355, r));
    inGroove *= (1.0 - scanLabelMask);

    float g1 = sin(r * 460.0);
    float g2 = sin(r * 980.0 + sin(angle * 2.0 + r * 60.0) * 0.45);
    float g3 = sin(r * 190.0 + hash11(floor(r * 160.0) + uTrackSeed) * 6.283);
    float microRing = clamp(0.5 + 0.28 * g1 + 0.14 * g2 + 0.14 * g3, 0.0, 1.0);
    float grooveSlope = (cos(r * 460.0) * 0.65 + cos(r * 980.0) * 0.35) * inGroove * 0.095;

    vec2 r2 = normalize(vLocalXY + vec2(1e-5));
    vec3 Rdir = normalize(vWorldTangentX * r2.x + vWorldTangentY * r2.y);
    vec3 Tdir = normalize(-vWorldTangentX * r2.y + vWorldTangentY * r2.x);

    float lipSlope = (r > 0.968) ? smoothstep(0.968, 0.996, r) * 0.22 : 0.0;
    vec3 N = normalize(vWorldNormal + Rdir * (grooveSlope + lipSlope));
    vec3 V = normalize(cameraPosition - vWorldPos);

    // =====================================================================
    // REAL-TIME WATER-FILLED LIQUID VINYL (e.g. Bon Jovi Slippery When Wet!)
    // =====================================================================
    if (uWaterFilled > 0.5) {
      // Rotate local disc coords back into world upright frame so water obeys gravity!
      float ca = cos(uSpinAngle), sa = sin(uSpinAngle);
      vec2 upXY = vec2(vLocalXY.x * ca - vLocalXY.y * sa, vLocalXY.x * sa + vLocalXY.y * ca) / uRadius;
      // Tilt water surface dynamically when user drags/tilts the vinyl!
      float tilt = uWaterTilt * 0.55;
      float ct = cos(tilt), st = sin(tilt);
      vec2 gXY = vec2(upXY.x * ct - upXY.y * st, upXY.x * st + upXY.y * ct);

      // Organic gravity-pooled liquid + squished amoeboid metaball water pockets (real liquid-filled vinyl physics!)
      float inChamber = smoothstep(0.352, 0.388, r) * (1.0 - smoothstep(0.912, 0.948, r));
      float wave = 0.045 * sin(gXY.x * 4.8 + uTime * 1.6) + 0.025 * cos(gXY.x * 8.4 - uTime * 2.2);
      // Base gravity pool height biased toward bottom (-Y), smoothly perturbed by metaball surface tension
      float meta = clamp((-gXY.y + 0.05 + wave) * 0.95, 0.0, 1.4);
      // Organic squished water lobes clinging inside the clear chamber (precomputed once per frame on CPU!)
      for (int i = 0; i < 8; i++) {
        vec4 lb = uWaterLobes[i];
        vec2 dvec = gXY - lb.xy;
        // Slightly flattened horizontally by gravity/surface tension
        float d2 = dot(dvec * vec2(0.85, 1.15), dvec * vec2(0.85, 1.15)) + 0.004;
        meta += (lb.z / d2) * lb.w;
      }
      // Carve organic trapped air pockets inside the lower water pool (precomputed on CPU!)
      for (int j = 0; j < 4; j++) {
        vec4 ap = uAirPockets[j];
        vec2 avec = gXY - ap.xy;
        meta -= (ap.z / (dot(avec, avec) + 0.005)) * ap.w;
      }

      float fluid = smoothstep(0.68, 0.80, meta) * inChamber;
      // Thin crisp refractive dark-and-bright meniscus ridge right along every liquid-air boundary!
      float edgeZone = exp(-pow((meta - 0.74) * 13.5, 2.0)) * inChamber;
      float darkEdge = exp(-pow((meta - 0.70) * 18.0, 2.0)) * inChamber;
      float brightEdge = exp(-pow((meta - 0.78) * 16.0, 2.0)) * inChamber;

      // Clear PVC base + subtle aqua-silver refractive liquid body
      float caustic = pow(0.5 + 0.5 * sin(gXY.x * 13.0 + gXY.y * 10.0 + uTime * 1.3), 2.5) * fluid;
      vec3 dryPvc = vec3(0.48, 0.52, 0.56) * (0.76 + 0.24 * microRing);
      vec3 wetWater = vec3(0.68, 0.77, 0.82) + vec3(0.14, 0.18, 0.20) * caustic;
      vec3 baseCol = mix(dryPvc, wetWater, fluid);
      // Subtle refractive darkening right outside liquid contour + crisp specular meniscus rim
      baseCol *= (1.0 - darkEdge * 0.34);

      // Authentic welded outer clear acrylic perimeter ring
      float weldRing = smoothstep(0.915, 0.945, r) * (1.0 - smoothstep(0.955, 0.985, r));
      baseCol = mix(baseCol, vec3(0.84, 0.90, 0.94), weldRing * 0.52);

      vec3 spec = vec3(0.0);
      spec += grooveSpec(N, Tdir, normalize(uLightDir1), V, inGroove, microRing, bandMod, uLightCol1 * 0.96);
      spec += grooveSpec(N, Tdir, normalize(uLightDir2), V, inGroove, microRing, bandMod, uLightCol2 * 0.60);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

      // Dramatic studio light-table transmission through water pockets when Backlight preset is active!
      float blAlign = 0.55 + 0.45 * pow(clamp(abs(dot(vWorldNormal, V)), 0.0, 1.0), 1.4);
      vec3 waterBackGlow = vec3(0.76, 0.92, 1.0) * uBacklight * blAlign * (0.28 + fluid * 0.42 + caustic * 0.34 + brightEdge * 0.45);

      vec3 col = baseCol * 0.64
               + spec * 0.70
               + waterBackGlow
               + vec3(0.95, 0.98, 1.0) * (brightEdge * 0.56 + edgeZone * 0.20 + fresnel * 0.42);
      col = col / (vec3(1.0) + max(col - vec3(0.84), vec3(0.0)) * 0.65);

      if (uSleeveShadow > 0.001) {
        float sh = smoothstep(-0.08, 0.68, vWorldPos.x - uSleeveEdgeX);
        col *= mix(1.0 - 0.65 * uSleeveShadow, 1.0, sh);
      }

      float waterAlpha = clamp(0.56 + fluid * 0.26 + edgeZone * 0.24 + weldRing * 0.30 + isLip * 0.32, 0.55, 0.96);
      float aa = 1.0 - smoothstep(0.994, 1.0, r);
      gl_FragColor = vec4(col, aa * waterAlpha * uOpacity);
      return;
    }

    // Standard / Colored / Translucent / Marble / Glitter / Real-Scan Vinyl Shading
    float albedoLum = dot(albedo, vec3(0.299, 0.587, 0.114));
    float grooveAO = 1.0 - inGroove * (0.09 + (1.0 - microRing) * (0.12 + albedoLum * 0.06));
    float ndl1 = max(dot(N, normalize(uLightDir1)), 0.0);
    float ndl2 = max(dot(N, normalize(uLightDir2)), 0.0);
    float ndl3 = max(dot(N, normalize(uLightDir3)), 0.0);
    vec3 diffTint = mix(vec3(1.0), uLightCol1 * 0.65 + uLightCol2 * 0.35, 0.35);
    float diffLight = mix(0.28 + ndl1 * 0.50 + ndl2 * 0.18 + ndl3 * 0.12, 0.24 + ndl1 * 0.44 + ndl2 * 0.14 + ndl3 * 0.10, albedoLum);
    vec3 diffuse = albedo * diffTint * grooveAO * diffLight;

    if (uTranslucency > 0.01) {
      float rimGlow = smoothstep(0.32, 0.96, r);
      float backLight = pow(clamp(dot(V, -normalize(uLightDir2)) * 0.5 + 0.5, 0.0, 1.0), 1.8);
      float tiltTrans = 0.55 + 0.45 * clamp(1.0 - abs(dot(vWorldNormal, V)) * 0.35 + uBacklight * 0.65, 0.0, 1.6);
      float blBoost = 1.0 + uBacklight * 2.15 * tiltTrans;
      vec3 sssCol = mix(albedo, uBaseColor, 0.45) * mix(vec3(1.0), uLightCol2, uBacklight * 0.45);
      diffuse += sssCol * uTranslucency * (1.0 - albedoLum * 0.42) * (0.18 + 0.26 * rimGlow) * (0.55 + 0.45 * backLight) * blBoost;
    } else if (uBacklight > 0.01) {
      // Opaque 180g black/solid vinyl catches a subtle warm translucent edge rim under strong backlight
      float edgeRim = smoothstep(0.92, 0.995, r) * pow(1.0 - max(dot(N, V), 0.0), 2.2);
      diffuse += uLightCol2 * edgeRim * uBacklight * 0.35;
    }

    float specGain = mix(1.05, 0.44, smoothstep(0.35, 0.92, albedoLum)) * (1.0 - scanLabelMask * 0.78);
    vec3 spec = vec3(0.0);
    spec += grooveSpec(N, Tdir, normalize(uLightDir1), V, inGroove, microRing, bandMod, uLightCol1 * 1.06);
    spec += grooveSpec(N, Tdir, normalize(uLightDir2), V, inGroove, microRing, bandMod, uLightCol2 * 0.66);
    spec += grooveSpec(N, Tdir, normalize(uLightDir3), V, inGroove, microRing, bandMod, uLightCol3 * 0.42);
    spec *= specGain;

    // Live view-dependent metallic glitter flecks suspended inside translucent glitter vinyl!
    vec3 glitterSpec = vec3(0.0);
    if (uGlitter > 0.01 && r > 0.34) {
      vec2 gCoord = (vLocalXY / uRadius) * 62.0;
      vec2 cell = floor(gCoord);
      vec2 fpos = fract(gCoord);
      vec2 rnd = hash22(cell + vec2(uTrackSeed * 3.1, 7.3));
      float distF = length(fpos - (0.2 + rnd * 0.6));
      float flakeMask = smoothstep(0.30, 0.06, distF) * step(0.42, rnd.x);
      vec3 flakeTilt = normalize(vec3((rnd.x - 0.5) * 1.5, (rnd.y - 0.5) * 1.5, 1.0));
      vec3 flakeN = normalize(vWorldNormal * flakeTilt.z + vWorldTangentX * flakeTilt.x + vWorldTangentY * flakeTilt.y);
      vec3 H1 = normalize(normalize(uLightDir1) + V);
      vec3 H2 = normalize(normalize(uLightDir2) + V);
      float glint = pow(max(dot(flakeN, H1), 0.0), 22.0) * 1.55 + pow(max(dot(flakeN, H2), 0.0), 18.0) * (1.05 + uBacklight * 1.25);
      vec3 flakeTint = mix(vec3(1.0, 0.84, 0.46), vec3(1.0, 0.97, 0.88), rnd.y);
      glitterSpec = flakeTint * flakeMask * glint * uGlitter;
    }

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    vec3 envRefl = mix(vec3(0.95, 0.94, 0.92), uLightCol2, 0.25) * fresnel * (0.28 + isLip * 0.42) * mix(1.0, 0.5, albedoLum);
    float deadRing = smoothstep(0.352, 0.356, r) * (1.0 - smoothstep(0.356, 0.360, r));
    vec3 col = diffuse + spec + glitterSpec + envRefl + vec3(0.05) * deadRing;
    col = col / (vec3(1.0) + max(col - vec3(0.82), vec3(0.0)) * 0.65);

    if (uSleeveShadow > 0.001) {
      float sh = smoothstep(-0.08, 0.68, vWorldPos.x - uSleeveEdgeX);
      col *= mix(1.0 - 0.68 * uSleeveShadow, 1.0, sh);
    }

    float aa = 1.0 - smoothstep(0.994, 1.0, r);
    gl_FragColor = vec4(col, aa * uOpacity);
  }
`;

/* View-dependent Fresnel Clear Polyethylene Outer Sleeve Shader (invisible head-on, crisp sheen at angles + subtle vertical creases!) */
const POLY_VERT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const POLY_FRAG = /* glsl */ `
  precision mediump float;
  uniform float uOpacity;
  uniform vec3 uTint;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - abs(dot(N, V)), 3.2);
    // Subtle vertical polyethylene storage-bag crease highlights & top-edge rim glint
    float creaseA = pow(max(0.0, sin(vUv.x * 26.0 + vUv.y * 2.4)), 14.0) * 0.14;
    float creaseB = pow(max(0.0, sin(vUv.x * 51.0 - vUv.y * 1.6 + 1.9)), 18.0) * 0.08;
    float edgeGlint = smoothstep(0.94, 1.0, max(abs(vUv.x * 2.0 - 1.0), abs(vUv.y * 2.0 - 1.0))) * 0.18;
    float sheen = fres * 0.34 + (creaseA + creaseB) * (0.28 + fres * 0.9) + edgeGlint * (0.35 + fres * 0.65);
    gl_FragColor = vec4(uTint, clamp(sheen, 0.0, 0.44) * uOpacity);
  }
`;

const REFL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const REFL_FRAG = /* glsl */ `
  precision mediump float;
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uTint;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(uMap, vec2(vUv.x, 1.0 - vUv.y));
    float fade = pow(clamp(vUv.y, 0.0, 1.0), 1.9) * smoothstep(0.04, 0.98, vUv.y);
    gl_FragColor = vec4(tex.rgb * (0.82 * uTint), fade * uOpacity * tex.a);
  }
`;

/* ==========================================================================
   5B. STUDIO LIGHTING PRESETS, TACTILE PROCEDURAL MAPS & WEB AUDIO FOLEY
   ========================================================================== */
const LIGHTING_PRESETS = [
  {
    id: 'gallery', label: 'Gallery', envIntensity: 0.55, backlight: 0.0,
    ambCol: 0xf6f2ea, ambInt: 0.78,
    keyCol: 0xffffff, keyInt: 1.55, keyPos: [-4.2, 6.5, 9.8],
    rimCol: 0xffddb8, rimInt: 0.95, rimPos: [6.0, 2.5, 6.0],
    fillCol: 0xc8dcff, fillInt: 0.55, fillPos: [-5.0, -2.5, 6.5],
    vDir1: [-0.45, 0.72, 0.85], vDir2: [0.75, -0.35, 0.62], vDir3: [0.15, 0.35, 0.95],
    vCol1: [1.0, 0.99, 0.97],   vCol2: [1.0, 0.87, 0.72],   vCol3: [0.84, 0.91, 1.0],
  },
  {
    id: 'golden', label: 'Golden Hour', envIntensity: 0.48, backlight: 0.16,
    ambCol: 0xffecd2, ambInt: 0.68,
    keyCol: 0xffcf94, keyInt: 1.72, keyPos: [-6.4, 3.6, 8.2],
    rimCol: 0xff8c48, rimInt: 1.38, rimPos: [6.8, 1.4, 5.2],
    fillCol: 0x8ea8d8, fillInt: 0.46, fillPos: [-4.5, -3.2, 6.0],
    vDir1: [-0.72, 0.42, 0.66], vDir2: [0.86, 0.14, 0.46],  vDir3: [-0.25, -0.42, 0.85],
    vCol1: [1.0, 0.84, 0.62],   vCol2: [1.0, 0.64, 0.38],   vCol3: [0.68, 0.78, 0.98],
  },
  {
    id: 'store', label: 'Record Store', envIntensity: 0.72, backlight: 0.0,
    ambCol: 0xf4f7ff, ambInt: 0.92,
    keyCol: 0xf5f9ff, keyInt: 1.62, keyPos: [0.4, 8.6, 7.6],
    rimCol: 0xdceaff, rimInt: 0.92, rimPos: [-5.2, 4.8, 6.2],
    fillCol: 0xfff0d6, fillInt: 0.68, fillPos: [4.8, -1.8, 6.8],
    vDir1: [0.06, 0.92, 0.72],  vDir2: [-0.62, 0.52, 0.64], vDir3: [0.52, -0.22, 0.82],
    vCol1: [0.96, 0.98, 1.0],   vCol2: [0.86, 0.93, 1.0],   vCol3: [1.0, 0.95, 0.86],
  },
  {
    id: 'backlight', label: 'Backlight', envIntensity: 0.36, backlight: 1.0,
    ambCol: 0xdce6f8, ambInt: 0.44,
    keyCol: 0xe2ecff, keyInt: 0.95, keyPos: [-2.6, 4.4, 6.5],
    rimCol: 0xfff3d8, rimInt: 2.05, rimPos: [0.8, 1.0, -5.6],
    fillCol: 0x9cb8e8, fillInt: 0.56, fillPos: [4.6, -2.4, 5.8],
    vDir1: [-0.28, 0.54, 0.78], vDir2: [0.18, 0.14, -0.92], vDir3: [0.55, -0.30, 0.76],
    vCol1: [0.92, 0.96, 1.0],   vCol2: [1.0, 0.94, 0.82],   vCol3: [0.76, 0.88, 1.0],
  },
];

/* Reusable 256x256 seamless tileable cardboard/paper fiber bump & roughness textures */


const WATER_LOBE_SEEDS = Array.from({ length: 8 }, (_, i) => {
  const h = p => { p = ((p * 0.1031) % 1 + 1) % 1; p *= p + 33.33; p *= p + p; return ((p % 1) + 1) % 1; };
  const r = 0.115 + h(i * 41.1 + 1.3) * 0.145;
  return {
    bx0: (h(i * 17.3 + 1.1) - 0.5) * 1.44,
    by0: lerp(-0.72, 0.44, h(i * 29.7 + 3.4)),
    fx: 0.45 + h(i + 0.3) * 0.35,
    fy: 0.55 + h(i + 5.0) * 0.30,
    phx: i * 2.1, phy: i * 1.7,
    r2: r * r, weight: 0.52,
  };
});
const WATER_POCKET_SEEDS = Array.from({ length: 4 }, (_, j) => {
  const h = p => { p = ((p * 0.1031) % 1 + 1) % 1; p *= p + 33.33; p *= p + p; return ((p % 1) + 1) % 1; };
  const r = 0.085 + h(j * 19.9 + 0.7) * 0.095;
  return {
    ax0: (h(j * 53.7 + 2.2) - 0.5) * 1.22,
    ay0: lerp(-0.70, -0.06, h(j * 31.3 + 9.1)),
    pha: j * 3.1, phb: j * 2.4,
    r2: r * r, weight: 0.42,
  };
});

function makeWaterUniformArrays() {
  return {
    lobes: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0.02, 0.52)),
    pockets: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0.012, 0.42)),
  };
}
function updateWaterUniforms(mat, sec) {
  if (!mat || !mat.uniforms || !mat.uniforms.uWaterFilled || mat.uniforms.uWaterFilled.value <= 0.5) return;
  const lobes = mat.uniforms.uWaterLobes.value;
  const pockets = mat.uniforms.uAirPockets.value;
  for (let i = 0; i < 8; i++) {
    const s = WATER_LOBE_SEEDS[i];
    lobes[i].set(
      s.bx0 + 0.055 * Math.sin(sec * s.fx + s.phx),
      s.by0 + 0.045 * Math.cos(sec * s.fy + s.phy),
      s.r2, s.weight
    );
  }
  for (let j = 0; j < 4; j++) {
    const s = WATER_POCKET_SEEDS[j];
    pockets[j].set(
      s.ax0 + 0.04 * Math.cos(sec * 0.55 + s.pha),
      s.ay0 + 0.03 * Math.sin(sec * 0.65 + s.phb),
      s.r2, s.weight
    );
  }
}


export {
  VINYL_VERT, VINYL_FRAG, POLY_VERT, POLY_FRAG, REFL_VERT, REFL_FRAG,
  LIGHTING_PRESETS, WATER_LOBE_SEEDS, WATER_POCKET_SEEDS,
  makeWaterUniformArrays, updateWaterUniforms,
};
