// Planet shader (design 4.3.5): 3D-noise surface with a biome lookup, a rotating cloud layer, a Fresnel atmosphere shell,
// night-side city lights, terminator glow and animated gas-giant bands. No canvas textures: the only texture is a tiny
// generated colour lookup per planet (256x2), freed with the planet when the system is left.
import * as THREE from 'three';
import { RNG, hashStr } from '../core/util';
import type { Body } from '../sim/game/galaxy';
import { NOISE_GLSL, LOGDEPTH_VS_PARS, LOGDEPTH_VS_MAIN, LOGDEPTH_FS_PARS, LOGDEPTH_FS_MAIN } from './glsl';

type RGB = [number, number, number];
export interface Biome {
  /** Four palette stops, dark to light. Land and sea gradients are built from them. */
  pal: RGB[];
  /** Fraction of the height range under water; 0 for dry worlds. */
  sea: number;
  giant: boolean; lava: boolean; ice: boolean;
  /** Atmosphere tint (sRGB hex) and strength 0..1; 0 = airless. */
  atmo: number; atmoStrength: number;
  /** Cloud cover 0..1 and tint (sRGB hex). */
  cloud: number; cloudTint: number;
  /** Noise frequency of the surface. */
  freq: number;
}

const PAL: Record<string, RGB[]> = {
  lava: [[30, 14, 10], [80, 30, 16], [255, 110, 30], [255, 220, 120]],
  barren: [[70, 64, 58], [120, 112, 102], [160, 152, 140], [200, 194, 184]],
  desert: [[120, 84, 50], [176, 132, 80], [214, 176, 118], [238, 214, 170]],
  terran: [[20, 50, 110], [36, 86, 150], [70, 130, 70], [150, 140, 90]],
  ocean: [[12, 36, 96], [24, 70, 140], [40, 110, 180], [90, 150, 110]],
  jungle: [[20, 60, 70], [26, 90, 40], [60, 130, 44], [130, 160, 70]],
  toxic: [[70, 80, 20], [130, 140, 40], [180, 176, 70], [220, 200, 120]],
  ice: [[120, 160, 190], [170, 200, 220], [215, 232, 242], [250, 252, 255]],
  gas: [[120, 80, 50], [190, 140, 90], [226, 190, 140], [240, 224, 190]],
  icegiant: [[40, 90, 130], [80, 150, 180], [130, 200, 215], [190, 230, 236]],
};
const GAS_ALT: RGB[][] = [[[60, 40, 90], [120, 80, 150], [180, 130, 190], [230, 200, 230]], [[90, 50, 30], [170, 80, 40], [220, 150, 80], [250, 220, 170]], [[40, 70, 60], [90, 140, 110], [160, 200, 160], [220, 236, 210]]];
const ATMO: Record<string, [number, number]> = { terran: [0x6aa8ff, 0.9], ocean: [0x6ab8ff, 1], jungle: [0x8fd8a0, 0.8], toxic: [0xd8e070, 0.8], gas: [0xf0c890, 0.7], icegiant: [0x9fe0f0, 0.8], desert: [0xe0b080, 0.45], lava: [0xff6030, 0.55], ice: [0xbfe0ff, 0.25] };
const CLOUD: Record<string, number> = { terran: 0.5, ocean: 0.62, jungle: 0.55, toxic: 0.5, desert: 0.15, ice: 0.2, lava: 0.35 };
const SEA: Record<string, number> = { terran: 0.5, ocean: 0.64, jungle: 0.36 };

/** Pure: the look of a world from its subtype and seed. */
export function biomeOf(sub: string, seed: number): Biome {
  const giant = sub === 'gas' || sub === 'icegiant';
  let pal = PAL[sub] ?? PAL.barren;
  const r = new RNG(seed);
  if (sub === 'gas' && r.chance(0.5)) pal = r.pick(GAS_ALT);
  const [atmo, atmoStrength] = ATMO[sub] ?? [0, 0];
  return { pal, sea: SEA[sub] ?? 0, giant, lava: sub === 'lava', ice: sub === 'ice' || sub === 'icegiant', atmo, atmoStrength, cloud: CLOUD[sub] ?? 0, cloudTint: sub === 'lava' ? 0x3a2218 : sub === 'toxic' ? 0xe8e8a8 : sub === 'desert' ? 0xf0dcc0 : 0xffffff, freq: giant ? 1 : 2.2 + r.range(-0.3, 0.5) };
}

/** Pure: number of city-light clusters a world shows on its night side (0 = dark). */
export function cityLevel(b: Pick<Body, 'sites' | 'sub'>): number {
  if (b.sub === 'gas' || b.sub === 'icegiant') return 0;
  let n = 0;
  for (const s of b.sites ?? []) if (s.kind === 'city') n += 1.0; else if (s.kind === 'colony' || s.kind === 'outpost' || s.kind === 'dig') n += 0.35;
  return Math.min(1, n / 2);
}

/** 256x2 lookup: row 0 is the sea (or gas band) gradient, row 1 the land gradient. */
export function biomeLut(bi: Biome, seed: number): THREE.DataTexture {
  const W = 256, data = new Uint8Array(W * 2 * 4), p = bi.pal;
  const grad = (stops: RGB[], t: number): RGB => {
    const k = Math.min(stops.length - 1, Math.max(0, t) * (stops.length - 1)), i = Math.min(stops.length - 2, Math.floor(k)), f = k - i;
    return [stops[i][0] + (stops[i + 1][0] - stops[i][0]) * f, stops[i][1] + (stops[i + 1][1] - stops[i][1]) * f, stops[i][2] + (stops[i + 1][2] - stops[i][2]) * f];
  };
  const r = new RNG(seed + 31);
  for (let x = 0; x < W; x++) {
    const t = x / (W - 1);
    let sea: RGB, land: RGB;
    if (bi.giant) {
      // alternating light and dark bands, jittered per world
      const band = 0.5 + 0.5 * Math.sin(t * 34 + r.range(-0.15, 0.15)) * (0.6 + 0.4 * Math.sin(t * 11.3 + seed));
      sea = grad(p, band); land = sea;
    } else {
      sea = grad([p[0], p[1]], t);
      land = bi.sea ? grad([p[2], p[3]], t) : grad(p, t);
    }
    data.set([sea[0], sea[1], sea[2], 255], x * 4);
    data.set([land[0], land[1], land[2], 255], (W + x) * 4);
  }
  const tex = new THREE.DataTexture(data, W, 2, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// The surface's unlit colour, shared by the per-pixel path and the per-vertex far LOD. GIANT is a compile-time define, so a rocky
// world never runs the band code and a giant never runs the terrain (SwiftShader and some mobile GPUs pay for untaken branches).
const SURF_PARS = /* glsl */`
uniform sampler2D uLut; uniform vec3 uOff;
uniform float uTime, uSea, uFreq, uIce, uCity, uSeed;
${NOISE_GLSL}
vec3 lut(float row, float t){ return texture2D(uLut, vec2(clamp(t, 0.0, 1.0), row * 0.5 + 0.25)).rgb; }
// Colour at unit-sphere point p with detail k (0 = far LOD); also the land mask, the height and the city-cluster mask (the lights'
// fine cells are added per pixel: they are far finer than the far LOD's vertices).
vec3 albedo(vec3 p, float k, out float landMask, out float h, out float lights){
  vec3 col; landMask = 1.0; h = 0.0; lights = 0.0;
#ifdef GIANT
  // Differential rotation: each latitude drifts at its own speed, so the bands visibly flow.
  float lat = p.y, ang = atan(p.z, p.x + 1e-5) + uTime * (0.03 + 0.05 * sin(lat * 6.0 + uSeed)); // never atan(0, 0) at the poles: undefined, NaN on some GPUs
  vec3 q = vec3(cos(ang) * 1.6, lat * 5.0, sin(ang) * 1.6) + uOff;
  float turb = fbmLod(q * 1.3 + vec3(0.0, uTime * 0.01, 0.0), 3, 5, k);
  float t = 0.5 + 0.5 * sin(lat * 9.0 + turb * 3.2 + uSeed);
  col = lut(0.0, mix(t, turb, 0.35));
  float storm = smoothstep(0.075, 0.0, length(vec2(ang - 1.0 + sin(uTime * 0.02), lat + 0.28)));
  col = mix(col, col.bgr * 1.15 + 0.08, storm * 0.7);
#else
  h = fbmLod(p * uFreq + uOff, 4, 6, k);
  if (uSea > 0.0 && h < uSea) { landMask = 0.0; col = lut(0.0, h / uSea); }
  else col = lut(1.0, uSea > 0.0 ? (h - uSea) / (1.0 - uSea) : h);
  float cap = uSea > 0.0 ? smoothstep(0.82 - 0.1 * vnoise(p * 6.0), 0.95, abs(p.y)) : 0.0, ice = max(cap, uIce * smoothstep(0.55, 0.75, h) * 0.6);
  col = mix(col, vec3(0.92, 0.95, 0.98), ice * (uSea > 0.0 ? 0.9 : 0.6)); if (ice > 0.5) landMask = 1.0;
  if (uCity > 0.0 && landMask > 0.5) lights = smoothstep(0.62, 0.8, fbmLod(p * 7.0 + uOff + 5.0, 2, 4, k)) * uCity;
#endif
  return col;
}`;

// FAR (far LOD): the noise runs per vertex and only the lighting per pixel. A large world seen from about a radius up fills half the
// screen, and even the reduced octaves were a dozen 3D noises per pixel there (ISL-77); the sphere has about 1.5k vertices.
const surfVert = (far: string) => /* glsl */`
${LOGDEPTH_VS_PARS}
#if defined(FAR) && defined(USE_LOGDEPTHBUF)
uniform float logDepthBufFC;
#endif
varying vec3 vObj; varying vec3 vNW; varying vec3 vPosW; varying vec3 vLo;
uniform vec3 uSun;
#ifdef FAR
${far}
#endif
void main(){
  vLo = transpose(mat3(modelMatrix)) * normalize(uSun); // sun direction in object space, for relief shading
  vObj = position; vNW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0); vPosW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  ${LOGDEPTH_VS_MAIN}
#ifdef FAR
  farVertex(normalize(position));
#ifdef USE_LOGDEPTHBUF
  // The far LOD's log depth per vertex, the same mapping the fragment chunk writes per pixel (see FAR_DEPTH). Writing gl_FragDepth
  // costs SwiftShader as much as the rest of the far shader, and seen from more than ~0.75 radii up the screen-space interpolation is
  // off by about a thousandth of the distance: nothing else in view is that close to the surface (ISL-77).
  gl_Position.z = (log2(max(1e-6, 1.0 + gl_Position.w)) * logDepthBufFC - 1.0) * gl_Position.w;
#endif
#endif
}`;
const VERT = surfVert('');
const SURF_VERT = surfVert(`${SURF_PARS}
varying vec3 vCol; varying vec3 vMask;
void farVertex(vec3 p){ float land, h, lights; vCol = albedo(p, 0.0, land, h, lights); vMask = vec3(land, h, lights); }`);

// The fragment depth write, skipped at far LOD: the vertex shader writes the same log depth there.
const FAR_DEPTH = `#ifndef FAR\n${LOGDEPTH_FS_MAIN}\n#endif`;

const SURF_FRAG = /* glsl */`
${LOGDEPTH_FS_PARS}
varying vec3 vObj; varying vec3 vNW; varying vec3 vPosW; varying vec3 vLo;
uniform vec3 uSun, uAtmo, uLava;
uniform float uAtmoK, uLavaK, uDetail;
${SURF_PARS}
#ifdef FAR
varying vec3 vCol; varying vec3 vMask;
#endif
void main(){
  ${FAR_DEPTH}
  vec3 p = normalize(vObj), N = normalize(vNW), V = normalize(cameraPosition - vPosW), L = normalize(uSun);
  float ndl = dot(N, L);
  float landMask, h, lights, relief = 0.0;
#ifdef FAR
  vec3 col = vCol; landMask = vMask.x; h = vMask.y; lights = vMask.z;
#else
  vec3 col = albedo(p, uDetail, landMask, h, lights);
#ifndef GIANT
  // fine detail and relief: a second, higher-frequency layer, and a height difference toward the sun. Near views only (far LOD).
  if (uDetail > 0.0) {
    float h2 = fbm(p * uFreq * 5.0 + uOff * 1.7, 4);
    col *= 0.78 + 0.44 * mix(0.5, h2, uDetail);
    float hs = fbm(p * uFreq + uOff + normalize(vLo) * 0.045, 4);
    relief = clamp((h - hs) * 22.0, -0.55, 0.55) * landMask * uDetail;
  }
#endif
#endif
  float day = smoothstep(-0.06, 0.28, ndl);
  vec3 lit = col * (0.03 + day * (1.0 + relief));
  // SEA, ATMO and LAVA are compile-time defines, set only where the uniform is non-zero: the terms below add nothing elsewhere, but
  // SwiftShader pays for them on every pixel a large world covers (ISL-77).
#ifdef SEA
  // Ocean sun glint
  if (landMask < 0.5) { vec3 R = reflect(-L, N); lit += vec3(1.0, 0.95, 0.85) * pow(max(dot(R, V), 0.0), 60.0) * 0.7 * day; }
#endif
#ifdef ATMO
  // Terminator glow: warm band where day meets night on worlds with air
  float tq = ndl / 0.16; float term = exp(-tq * tq) * uAtmoK; // (x*x, not pow: pow of a negative base is NaN)
  lit += uAtmo * term * 0.22;
#endif
  // Night side: city lights on land, lava glow
  float night = 1.0 - smoothstep(-0.12, 0.12, ndl);
  if (lights * night > 0.0) {
#ifdef FAR
    // The fine cells per pixel, far LOD: one jittered dot per lit cell, one hash instead of a value noise's eight.
    vec3 cq = p * 70.0 + uOff, cf = fract(cq) - 0.5; float ch = hash13(floor(cq));
    vec3 cj = vec3(fract(ch * 13.7), fract(ch * 71.3), fract(ch * 29.1)) - 0.5;
    lit += vec3(1.0, 0.82, 0.5) * step(0.7, ch) * smoothstep(0.5, 0.15, length(cf - cj * 0.4)) * lights * night * 1.6;
#else
    lit += vec3(1.0, 0.82, 0.5) * smoothstep(0.78, 0.95, vnoise(p * 70.0 + uOff)) * lights * night * 1.6; // the fine cells per pixel
#endif
  }
#ifdef LAVA
  float crack = smoothstep(0.045, 0.0, abs(h - 0.55)) + smoothstep(0.03, 0.0, abs(h - 0.4));
  lit += uLava * crack * uLavaK * (0.5 + 0.5 * night);
#endif
#ifdef ATMO
  // Fresnel haze on the limb, lit side only. The base is clamped at both ends: where N and V are (nearly) parallel, the dot of two
  // normalized vectors rounds above 1.0 and pow() of a negative base is undefined in GLSL (NaN on real GPUs). One NaN texel spreads
  // through the bloom's mip chain and blacks out the frame, which flickered whenever a planet filled the screen (ISL-76).
  float fres = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 3.0);
  lit += uAtmo * fres * uAtmoK * 0.35 * smoothstep(-0.2, 0.4, ndl);
#endif
  gl_FragColor = vec4(lit, 1.0);
  #include <colorspace_fragment>
}`;

const CLOUD_PARS = /* glsl */`
uniform vec3 uOff; uniform float uTime;
${NOISE_GLSL}
float cloudNoise(vec3 p, float k){ return fbmLod(p * 3.2 + uOff + vec3(uTime * 0.004, 0.0, 0.0), 4, 6, k); }`;
const CLOUD_VERT = surfVert(`${CLOUD_PARS}
varying float vCloud;
void farVertex(vec3 p){ vCloud = cloudNoise(p, 0.0); }`);

const CLOUD_FRAG = /* glsl */`
${LOGDEPTH_FS_PARS}
varying vec3 vObj; varying vec3 vNW; varying vec3 vPosW;
uniform vec3 uSun, uTint; uniform float uCover, uDetail;
${CLOUD_PARS}
#ifdef FAR
varying float vCloud;
#endif
void main(){
  ${FAR_DEPTH}
  vec3 p = normalize(vObj), N = normalize(vNW), L = normalize(uSun);
#ifdef FAR
  float n = vCloud;
#else
  float n = cloudNoise(p, uDetail);
#endif
  float a = smoothstep(1.0 - uCover - 0.02, 1.0 - uCover + 0.22, n);
  float day = smoothstep(-0.1, 0.3, dot(N, L));
  vec3 c = uTint * (0.04 + day);
  gl_FragColor = vec4(c, a * 0.88);
  #include <colorspace_fragment>
}`;

const ATMO_FRAG = /* glsl */`
${LOGDEPTH_FS_PARS}
varying vec3 vObj; varying vec3 vNW; varying vec3 vPosW;
uniform vec3 uSun, uAtmo; uniform float uK;
void main(){
  ${LOGDEPTH_FS_MAIN}
  vec3 N = normalize(vNW), V = normalize(cameraPosition - vPosW);
  float f = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 2.6); // clamped at both ends: see the surface shader (ISL-76)
  float lit = smoothstep(-0.35, 0.45, dot(N, normalize(uSun)));
  gl_FragColor = vec4(uAtmo * f * lit * uK * 1.4, f * lit * uK);
  #include <colorspace_fragment>
}`;

const RING_FRAG = /* glsl */`
${LOGDEPTH_FS_PARS}
varying vec3 vObj; varying vec3 vNW; varying vec3 vPosW;
uniform vec3 uSun, uOff, uPlanet; uniform float uIn, uOut, uPR;
${NOISE_GLSL}
void main(){
  ${LOGDEPTH_FS_MAIN}
  float r = length(vObj.xy), t = (r - uIn) / (uOut - uIn);
  float bands = 0.35 + 0.65 * vnoise(vec3(t * 38.0, 0.0, uOff.x)) * (0.5 + 0.5 * vnoise(vec3(t * 9.0, 3.0, uOff.y)));
  float gap = smoothstep(0.0, 0.05, abs(t - 0.62 - 0.1 * sin(uOff.z)));
  float a = bands * gap * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.9, t) * 0.8;
  // The planet shades its own rings: a cheap cylindrical shadow along the sun direction
  vec3 toP = vPosW - uPlanet; float along = dot(toP, normalize(uSun)); float perp = length(toP - normalize(uSun) * along);
  float shadow = (along < 0.0) ? smoothstep(uPR * 0.96, uPR * 1.04, perp) : 1.0;
  vec3 c = mix(vec3(0.72, 0.65, 0.55), vec3(0.9, 0.84, 0.74), bands) * (0.12 + 0.88 * shadow);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

const hex3 = (c: number) => new THREE.Color(c); // ColorManagement converts the sRGB hex to linear
const seedOff = (seed: number) => { const r = new RNG(seed ^ 0x2c1b3c6d); return new THREE.Vector3(r.range(0, 60), r.range(0, 60), r.range(0, 60)); };

/**
 * Pure: how much of the surface's fine noise to draw (1 = all, 0 = far LOD), from the camera's height above the drawn surface.
 * Seen from more than about half a radius up (and never within a few thousand units, so small worlds flown past keep it all) the
 * extra octaves, fine-detail layer and relief are below what the view shows, but each one is a full 3D noise per pixel, and a large
 * world can fill half the screen (ISL-77). Fades smoothly, with the faded octaves held at their mean so nothing shifts.
 */
export function surfaceDetail(altitude: number, radius: number): number {
  const lo = Math.max(0.25 * radius, 1500), hi = Math.max(0.75 * radius, 3000);
  const t = Math.min(1, Math.max(0, (altitude - lo) / (hi - lo)));
  return 1 - t * t * (3 - 2 * t);
}

/** Pure: the surface shader's compile-time defines. A term whose uniform is zero for this world is compiled out, not skipped per pixel. */
export function surfDefines(bi: Biome): Record<string, string> {
  const d: Record<string, string> = {};
  if (bi.giant) d.GIANT = '';
  if (bi.sea > 0) d.SEA = '';
  if (bi.atmoStrength > 0) d.ATMO = '';
  if (bi.lava) d.LAVA = '';
  return d;
}

export interface PlanetHandle {
  /** Advance animation. `sun` is the world-space direction from the planet toward its star. */
  tick(time: number, sun: THREE.Vector3): void;
}

/** Builds a planet or moon as a group: surface sphere (spun via userData.spin), cloud layer, atmosphere shell, optional rings. */
export function planetMesh(b: Body): THREE.Group {
  const g = new THREE.Group();
  const bi = biomeOf(b.sub, b.seed);
  const off = seedOff(b.seed);
  const sun = { value: new THREE.Vector3(1, 0, 0) }, time = { value: 0 }, detail = { value: 1 };
  const atmoCol = bi.atmo ? hex3(bi.atmo) : new THREE.Color(0, 0, 0);
  const seg = Math.round(THREE.MathUtils.clamp(b.radius / 8, 28, 48));
  const mk = (frag: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, ...extra });
  const lod: THREE.ShaderMaterial[] = []; let far = false; // materials with a per-vertex far path, and whether it is on

  const lutTex = biomeLut(bi, b.seed);
  const surf = mk(SURF_FRAG, {
    uLut: { value: lutTex }, uSun: sun, uOff: { value: off }, uAtmo: { value: atmoCol }, uLava: { value: hex3(0xff6a1a) }, uTime: time,
    uSea: { value: bi.sea }, uFreq: { value: bi.freq }, uIce: { value: bi.ice ? 1 : 0 },
    uCity: { value: cityLevel(b) }, uAtmoK: { value: bi.atmoStrength }, uLavaK: { value: bi.lava ? 1 : 0 }, uSeed: { value: (hashStr(b.id) % 100) / 10 }, uDetail: detail,
  }, { vertexShader: SURF_VERT, defines: surfDefines(bi) });
  lod.push(surf);
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(b.radius, seg, Math.round(seg * 0.65)), surf);
  sphere.rotation.x = -1.15; // tip the pole away from the camera so the texture seam is hidden
  g.add(sphere); g.userData.spin = sphere;
  // Far LOD, set per draw from the camera's height above the drawn surface (the group may be drawn larger than true scale at range).
  // At zero detail the materials switch to their per-vertex path (a define: three.js picks the program after onBeforeRender).
  sphere.onBeforeRender = (_r, _s, cam) => {
    const m = sphere.matrixWorld.elements, c = cam.matrixWorld.elements, r = b.radius * Math.hypot(m[0], m[1], m[2]);
    detail.value = surfaceDetail(Math.hypot(c[12] - m[12], c[13] - m[13], c[14] - m[14]) - r, r);
    if ((detail.value === 0) !== far) { far = !far; for (const x of lod) { if (far) x.defines.FAR = ''; else delete x.defines.FAR; x.needsUpdate = true; } }
  };

  let cloud: THREE.Mesh | null = null;
  if (bi.cloud > 0) {
    cloud = new THREE.Mesh(new THREE.SphereGeometry(b.radius * 1.012, seg, Math.round(seg * 0.65)), mk(CLOUD_FRAG, {
      uSun: sun, uOff: { value: off.clone().add(new THREE.Vector3(9, 4, 1)) }, uTint: { value: new THREE.Color(bi.cloudTint) }, uTime: time, uCover: { value: bi.cloud }, uDetail: detail,
    }, { vertexShader: CLOUD_VERT, transparent: true, depthWrite: false }));
    lod.push(cloud.material as THREE.ShaderMaterial);
    cloud.rotation.x = -1.15; g.add(cloud);
  }
  if (bi.atmo) {
    const a = new THREE.Mesh(new THREE.SphereGeometry(b.radius * 1.07, 32, 20), mk(ATMO_FRAG, { uSun: sun, uAtmo: { value: atmoCol }, uK: { value: bi.atmoStrength } },
      { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(a);
  }
  let ring: THREE.Mesh | null = null;
  if (b.ring) {
    const rin = b.radius * 1.35, rout = b.radius * 2.3;
    ring = new THREE.Mesh(new THREE.RingGeometry(rin, rout, 64, 1), mk(RING_FRAG, {
      uSun: sun, uOff: { value: off }, uPlanet: { value: new THREE.Vector3() }, uIn: { value: rin }, uOut: { value: rout }, uPR: { value: b.radius },
    }, { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2 + 0.18; g.add(ring);
  }
  const handle: PlanetHandle = {
    tick(t, dir) {
      time.value = t; sun.value.copy(dir);
      if (cloud && sphere) cloud.rotation.y = sphere.rotation.y * 1.35 + t * 0.003;
      if (ring) (ring.material as THREE.ShaderMaterial).uniforms.uPlanet.value.copy(g.position);
    },
  };
  g.userData.planet = handle;
  return g;
}
