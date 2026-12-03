// Faction hull material sets (design 4.2, 4.4). Each faction has a base paint, a secondary colour, an emissive colour and a
// procedurally drawn panel/livery texture set (albedo detail, ORM and emissive), generated on a canvas at start-up.
// Nothing is loaded from disk. The sets are shared by every ship and station of the faction and live for the whole session.
import * as THREE from 'three';
import { RNG, hashStr } from '../core/util';
import { FACTIONS } from '../content/tables';
import { keep } from './dispose';

export type Livery = 'clean' | 'gunmetal' | 'hazard' | 'patch' | 'ceramic' | 'weathered' | 'rust' | 'scorched' | 'plain';
export interface HullSet {
  paint: number; secondary: number; dark: number; emissive: number; livery: Livery;
  /** PBR base values; the ORM texture modulates them. */
  metal: number; rough: number;
}

/** Pure data: one entry per faction id (plus 'player'). A test asserts every faction has a set. */
export const HULL_SETS: Record<string, HullSet> = {
  concord:     { paint: 0xe8eef6, secondary: 0x3f78d8, dark: 0x5d6572, emissive: 0x58a8ff, livery: 'clean',    metal: 0.35, rough: 0.42 },
  hegemony:    { paint: 0x4a4e57, secondary: 0x8a2a2c, dark: 0x22252b, emissive: 0xff3a30, livery: 'gunmetal', metal: 0.8,  rough: 0.45 },
  combine:     { paint: 0xe0b432, secondary: 0x17181b, dark: 0x3a3c40, emissive: 0xffd060, livery: 'hazard',   metal: 0.5,  rough: 0.55 },
  freehold:    { paint: 0x7d8a72, secondary: 0xb86a3a, dark: 0x3a3f3a, emissive: 0x6fe08a, livery: 'patch',    metal: 0.5,  rough: 0.65 },
  covenant:    { paint: 0xe9e2d4, secondary: 0x8a62d8, dark: 0x6a6478, emissive: 0xb88cff, livery: 'ceramic',  metal: 0.15, rough: 0.28 },
  drift:       { paint: 0x4f8f8a, secondary: 0xb89a62, dark: 0x2e3b3a, emissive: 0x58f0e0, livery: 'weathered',metal: 0.45, rough: 0.7 },
  redwake:     { paint: 0x8a4a30, secondary: 0xc4262e, dark: 0x2c2420, emissive: 0xff4a3a, livery: 'rust',     metal: 0.55, rough: 0.78 },
  ashen:       { paint: 0x1d1e22, secondary: 0x6d717a, dark: 0x0c0d10, emissive: 0xff9a50, livery: 'scorched', metal: 0.6,  rough: 0.7 },
  // ISL-22 factions (ISL-38 integration): hull sets follow each faction's colour and character.
  korvane:     { paint: 0x5f8fa8, secondary: 0x2a6f97, dark: 0x2b3a44, emissive: 0x6ac4ff, livery: 'clean',    metal: 0.55, rough: 0.4 },
  helix:       { paint: 0xdff3e4, secondary: 0x7ee08f, dark: 0x5a6e60, emissive: 0x9affb0, livery: 'ceramic',  metal: 0.2,  rough: 0.3 },
  ironvein:    { paint: 0x8a5a2e, secondary: 0xb5651d, dark: 0x2e2218, emissive: 0xffa040, livery: 'rust',     metal: 0.6,  rough: 0.75 },
  aurelian:    { paint: 0xe6c85a, secondary: 0x6a4a12, dark: 0x4a4228, emissive: 0xffe08a, livery: 'clean',    metal: 0.65, rough: 0.35 },
  thalassa:    { paint: 0x3a9bb8, secondary: 0xd8f0f6, dark: 0x1c3e4a, emissive: 0x40e8ff, livery: 'weathered',metal: 0.4,  rough: 0.6 },
  orison:      { paint: 0xefe6c4, secondary: 0xc9a24a, dark: 0x6a6450, emissive: 0xfff0b0, livery: 'ceramic',  metal: 0.15, rough: 0.35 },
  vesper:      { paint: 0x7a6ad0, secondary: 0xe8e4ff, dark: 0x2c2850, emissive: 0xb0a0ff, livery: 'plain',    metal: 0.4,  rough: 0.45 },
  kestrel:     { paint: 0xaeb6c2, secondary: 0x3a4250, dark: 0x30343c, emissive: 0xe0e8ff, livery: 'gunmetal', metal: 0.75, rough: 0.4 },
  brandt:      { paint: 0xd48a3a, secondary: 0x3a2a1c, dark: 0x4a3a2a, emissive: 0xffb860, livery: 'hazard',   metal: 0.55, rough: 0.5 },
  quorum:      { paint: 0x9cc0e0, secondary: 0x4a6a8a, dark: 0x3a4a5c, emissive: 0xa8d8ff, livery: 'clean',    metal: 0.35, rough: 0.4 },
  stellan:     { paint: 0x8a3a64, secondary: 0xd0c0a0, dark: 0x2e1a28, emissive: 0xff70b0, livery: 'gunmetal', metal: 0.7,  rough: 0.5 },
  tessera:     { paint: 0x2a8a78, secondary: 0xc8fff0, dark: 0x16342e, emissive: 0x50ffd8, livery: 'plain',    metal: 0.5,  rough: 0.3 },
  longhaul:    { paint: 0x9a9a82, secondary: 0xa0623a, dark: 0x3c3c30, emissive: 0xd8d090, livery: 'patch',    metal: 0.45, rough: 0.7 },
  rimward:     { paint: 0x4a8a5e, secondary: 0xe0d8b0, dark: 0x22382a, emissive: 0x70ff90, livery: 'weathered',metal: 0.45, rough: 0.65 },
  sable:       { paint: 0x2a2a36, secondary: 0x8a2a8a, dark: 0x0e0e14, emissive: 0xc050ff, livery: 'scorched', metal: 0.6,  rough: 0.6 },
  cinder:      { paint: 0x4a3a30, secondary: 0xff8c1a, dark: 0x1a1410, emissive: 0xff8020, livery: 'scorched', metal: 0.5,  rough: 0.8 },
  gravewind:   { paint: 0x5a2a3a, secondary: 0xb0a090, dark: 0x1e1014, emissive: 0xff3060, livery: 'rust',     metal: 0.55, rough: 0.75 },
  independent: { paint: 0xaab4c4, secondary: 0x5a6a86, dark: 0x3d4452, emissive: 0xd8e4ff, livery: 'plain',    metal: 0.45, rough: 0.5 },
  player:      { paint: 0xc4ccd8, secondary: 0x20c8ee, dark: 0x3a4250, emissive: 0x40e0ff, livery: 'clean',    metal: 0.5,  rough: 0.38 },
  // M4 wingmen: the player's livery with the friendly-green trim and lights the HUD uses for allies
  ally:        { paint: 0xc4ccd8, secondary: 0x4fae6a, dark: 0x3a4250, emissive: 0x6fe08a, livery: 'clean',    metal: 0.5,  rough: 0.38 },
};
export const hullSetFor = (faction: string): HullSet => HULL_SETS[faction] ?? HULL_SETS.independent;
export const missingHullSets = (): string[] => FACTIONS.map(f => f.id).filter(id => !HULL_SETS[id]);

// ------------------------------------------------------------------ procedural textures

const S = 256, GRID = 4, CELL = S / GRID;
type Ctx = CanvasRenderingContext2D;
const rgba = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

/** Panel layout shared by the three maps so seams, lights and roughness line up. */
function panels(seed: number) {
  const r = new RNG(seed);
  return Array.from({ length: GRID * GRID }, () => ({ shade: r.range(0.78, 1), kind: r.next(), vents: r.int(2, 5), flip: r.chance(0.5) }));
}

function albedo(c: Ctx, set: HullSet, seed: number) {
  const r = new RNG(seed ^ 0xabc), pan = panels(seed);
  c.fillStyle = rgba(235); c.fillRect(0, 0, S, S);
  for (let i = 0; i < GRID * GRID; i++) {
    const x = (i % GRID) * CELL, y = Math.floor(i / GRID) * CELL, p = pan[i], v = Math.round(255 * p.shade);
    c.fillStyle = rgba(v); c.fillRect(x, y, CELL, CELL);
    // vents
    c.fillStyle = rgba(Math.round(v * 0.45));
    for (let k = 0; k < p.vents; k++) c.fillRect(x + 8 + k * 4, y + CELL - 14, 2, 7);
    if (p.kind > 0.8) { c.fillStyle = rgba(Math.round(v * 0.55)); c.fillRect(x + 10, y + 10, CELL - 30, 6); }
  }
  // seams
  c.fillStyle = rgba(60);
  for (let i = 0; i <= GRID; i++) { c.fillRect(i * CELL - 1, 0, 2, S); c.fillRect(0, i * CELL - 1, S, 2); }
  switch (set.livery) {
    case 'hazard': { // yellow/black diagonal band with stencilled numbers
      c.save(); c.beginPath(); c.rect(0, CELL * 2, S, CELL); c.clip();
      for (let x = -S; x < S * 2; x += 22) { c.fillStyle = rgba(30); c.beginPath(); c.moveTo(x, CELL * 3); c.lineTo(x + 11, CELL * 3); c.lineTo(x + 11 + CELL, CELL * 2); c.lineTo(x + CELL, CELL * 2); c.fill(); }
      c.restore();
      c.fillStyle = rgba(40); c.font = 'bold 26px monospace'; c.fillText(String(10 + (seed % 89)), 10, CELL * 1 - 14);
      break;
    }
    case 'gunmetal': // angular plating
      c.strokeStyle = rgba(30); c.lineWidth = 2;
      for (let i = 0; i < 9; i++) { const x = r.range(0, S), y = r.range(0, S); c.beginPath(); c.moveTo(x, y); c.lineTo(x + r.range(-60, 60), y + r.range(20, 70)); c.stroke(); }
      break;
    case 'patch': // mismatched panels: some cells much lighter or darker
      for (let i = 0; i < GRID * GRID; i++) if (r.chance(0.4)) { c.fillStyle = rgba(r.pick([120, 150, 250, 205]), 0.8); c.fillRect((i % GRID) * CELL + 2, Math.floor(i / GRID) * CELL + 2, CELL - 4, CELL - 4); }
      break;
    case 'rust': case 'weathered': case 'scorched': {
      const n = set.livery === 'scorched' ? 380 : 260;
      for (let i = 0; i < n; i++) { c.fillStyle = rgba(r.int(60, 170), r.range(0.05, 0.25)); c.fillRect(r.range(0, S), r.range(0, S), r.range(1, 6), r.range(8, 46)); }
      if (set.livery === 'rust') { c.fillStyle = rgba(70, 0.8); for (let k = 0; k < 3; k++) c.fillRect(0, CELL * k + 18, S, 5); }
      break;
    }
    case 'clean': c.fillStyle = rgba(150, 0.9); c.fillRect(0, CELL * 2 - 6, S, 8); break;
    case 'ceramic': c.fillStyle = rgba(190, 0.5); for (let i = 0; i < 40; i++) c.fillRect(r.range(0, S), r.range(0, S), r.range(4, 24), 1.5); break;
    default: break;
  }
}

/** R = ambient occlusion (dark in seams), G = roughness, B = metalness. */
function orm(c: Ctx, set: HullSet, seed: number) {
  const pan = panels(seed), r = new RNG(seed + 1);
  c.fillStyle = 'rgb(255,128,128)'; c.fillRect(0, 0, S, S);
  for (let i = 0; i < GRID * GRID; i++) {
    const x = (i % GRID) * CELL, y = Math.floor(i / GRID) * CELL, p = pan[i];
    const rough = Math.round(255 * Math.min(1, Math.max(0, set.rough * (0.75 + p.kind * 0.5)))), metal = Math.round(255 * Math.min(1, Math.max(0, set.metal * (0.7 + (1 - p.shade) * 2))));
    c.fillStyle = `rgb(255,${rough},${metal})`; c.fillRect(x, y, CELL, CELL);
    c.fillStyle = 'rgb(140,200,200)'; for (let k = 0; k < p.vents; k++) c.fillRect(x + 8 + k * 4, y + CELL - 14, 2, 7);
  }
  c.fillStyle = 'rgb(90,255,200)'; for (let i = 0; i <= GRID; i++) { c.fillRect(i * CELL - 2, 0, 4, S); c.fillRect(0, i * CELL - 2, S, 4); }
  if (set.livery === 'weathered' || set.livery === 'rust' || set.livery === 'scorched') for (let i = 0; i < 200; i++) { c.fillStyle = `rgba(${r.int(100, 200)},255,${r.int(40, 120)},0.18)`; c.fillRect(r.range(0, S), r.range(0, S), r.range(1, 5), r.range(6, 30)); }
}

/** Light strips and glyphs that glow (multiplied by the faction emissive colour). */
function emissive(c: Ctx, set: HullSet, seed: number) {
  const r = new RNG(seed ^ 0x77), pan = panels(seed);
  c.fillStyle = '#000'; c.fillRect(0, 0, S, S);
  c.fillStyle = '#fff';
  for (let i = 0; i < GRID * GRID; i++) {
    const x = (i % GRID) * CELL, y = Math.floor(i / GRID) * CELL, p = pan[i];
    if (set.livery === 'gunmetal') { if (p.kind > 0.35) c.fillRect(x + 6, y + 30, CELL - 12, 2); } // red slit-lights
    else if (set.livery === 'ceramic') { if (p.kind > 0.55) { c.fillRect(x + 12, y + 12, 3, 12); c.fillRect(x + 12, y + 12, 12, 3); c.fillRect(x + 24, y + 12, 3, 8); } } // glyphs
    else if (p.kind > 0.5) { for (let k = 0; k < 4; k++) c.fillRect(x + 6 + k * 14, y + 20, 8, 3); } // window rows
  }
  if (set.livery === 'clean' || set.livery === 'plain') c.fillRect(0, CELL * 2 + 4, S, 2); // running-light strip
  void r;
}

function canvasTex(draw: (c: Ctx) => void, color: boolean): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return keep(t);
}

// ------------------------------------------------------------------ materials

export interface HullMaterials { body: THREE.MeshStandardMaterial; lights: THREE.ShaderMaterial; textures: THREE.Texture[]; /** Star-proximity glow 0..1 (hull cooking orange). */ heat: THREE.IUniform<number>; }
const sets = new Map<string, HullMaterials>();
/** Shared clock for blinking lights; written once per frame by the scene. */
export const lightClock = { value: 0 };

const LIGHT_VERT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aKind; attribute float aPhase;
varying float vKind; varying float vPhase; varying vec3 vN;
void main(){ vKind = aKind; vPhase = aPhase; vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
// aKind: 0 faction emissive, 1 port (red), 2 starboard (green), 3 white strobe, 4 canopy glass, 5 engine nozzle.
// aPhase < 0 means steady; otherwise the light blinks with that phase offset.
const LIGHT_FRAG = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uEmis; uniform float uTime;
varying float vKind; varying float vPhase; varying vec3 vN;
void main(){
  #include <logdepthbuf_fragment>
  vec3 c = uEmis * 1.6;
  if (vKind > 0.5 && vKind < 1.5) c = vec3(1.0, 0.08, 0.05) * 2.4;
  else if (vKind > 1.5 && vKind < 2.5) c = vec3(0.05, 1.0, 0.2) * 2.2;
  else if (vKind > 2.5 && vKind < 3.5) c = vec3(1.0) * 3.2;
  else if (vKind > 3.5 && vKind < 4.5) c = vec3(0.35, 0.65, 0.9) * (0.7 + 0.3 * vN.y);
  else if (vKind > 4.5) c = vec3(0.45, 0.75, 1.0) * 2.0;
  float on = 1.0;
  if (vPhase >= 0.0) { float t = fract(uTime * (vKind > 2.5 && vKind < 3.5 ? 0.9 : 0.5) + vPhase); on = vKind > 2.5 && vKind < 3.5 ? step(0.9, t) : smoothstep(0.0, 0.1, t) * smoothstep(0.55, 0.45, t) * 0.9 + 0.1; }
  gl_FragColor = vec4(c * on, 1.0);
}`;

/** Builds (once) and returns the shared material set for a faction. Textures are uploaded eagerly by `uploadHullSets`. */
export function hullMaterials(faction: string): HullMaterials {
  const key = HULL_SETS[faction] ? faction : 'independent';
  let m = sets.get(key); if (m) return m;
  const set = HULL_SETS[key], seed = hashStr(key);
  const map = canvasTex(c => albedo(c, set, seed), true);
  const ormTex = canvasTex(c => orm(c, set, seed), false);
  const emTex = canvasTex(c => emissive(c, set, seed), true);
  const col = (h: number) => new THREE.Color(h);
  const heat = { value: 0 };
  const uniforms = { uPaint: { value: col(set.paint) }, uSec: { value: col(set.secondary) }, uDark: { value: col(set.dark) }, uHeat: heat };
  const body = keep(new THREE.MeshStandardMaterial({
    vertexColors: true, map, aoMap: ormTex, roughnessMap: ormTex, metalnessMap: ormTex, metalness: 1, roughness: 1,
    emissive: col(set.emissive), emissiveMap: emTex, emissiveIntensity: 1.4, flatShading: true,
  }));
  // vertex colour is a one-hot zone mask (paint / secondary / dark); resolve it to the faction's colours
  body.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPaint; uniform vec3 uSec; uniform vec3 uDark; uniform float uHeat;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= uPaint * vColor.r + uSec * vColor.g + uDark * vColor.b;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.34, 0.05) * uHeat * (0.25 + 0.75 * (vColor.r + vColor.g));');
  };
  body.customProgramCacheKey = () => 'hullzones';
  const lights = keep(new THREE.ShaderMaterial({ vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, uniforms: { uEmis: { value: col(set.emissive) }, uTime: lightClock } }));
  m = { body, lights, textures: [map, ormTex, emTex], heat };
  sets.set(key, m); return m;
}

/** Creates every faction set and uploads its textures now, so GPU texture counts are stable from the first frame on. */
export function uploadHullSets(renderer: Pick<THREE.WebGLRenderer, 'initTexture'> | null) {
  for (const id of Object.keys(HULL_SETS)) { const m = hullMaterials(id); if (renderer) for (const t of m.textures) renderer.initTexture(t); }
}
/** Every hull texture built so far: resident on the GPU for the session whether or not a ship of that faction is in the scene. */
export function hullTextures(): THREE.Texture[] { return [...sets.values()].flatMap(m => m.textures); }
