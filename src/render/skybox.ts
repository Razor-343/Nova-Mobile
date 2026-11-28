// Per-system procedural nebula skybox (design 4.3.6). A seeded fragment shader is rendered once into a cubemap on system entry;
// the same cubemap is prefiltered with PMREM into the environment map that lights PBR metals (design 4.4).
// Both render targets are owned by a SkyHandle and freed by dispose() when the system is left.
import * as THREE from 'three';
import { RNG } from '../core/util';
import { NOISE_GLSL } from './glsl';
import type { Quality } from '../core/quality';

export interface SkyParams {
  seed: number;
  colA: [number, number, number]; colB: [number, number, number]; dust: [number, number, number];
  density: number; scale: number; intensity: number; warp: number;
  band: [number, number, number]; bandWidth: number; offset: [number, number, number];
}

const hsl = (h: number, s: number, l: number): [number, number, number] => { const c = new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l); return [c.r, c.g, c.b]; };

/** Pure: deterministic sky parameters from the system seed and its star colour. Different seeds give visibly different skies. */
export function skyParams(seed: number, starColor: number): SkyParams {
  const r = new RNG(seed ^ 0x5bd1e995);
  const star = new THREE.Color(starColor), hs = { h: 0, s: 0, l: 0 }; star.getHSL(hs);
  // The star tints the sky: nebulae sit near its hue or across the wheel from it, kept dark and desaturated (contrast budget, 4.2).
  const base = r.chance(0.5) ? hs.h : hs.h + 0.5 + r.range(-0.1, 0.1);
  const bn = new THREE.Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).normalize();
  return {
    seed,
    colA: hsl(base + r.range(-0.06, 0.06), r.range(0.45, 0.7), r.range(0.22, 0.34)),
    colB: hsl(base + r.range(0.1, 0.35), r.range(0.4, 0.65), r.range(0.16, 0.28)),
    dust: hsl(base + 0.05, 0.3, 0.02),
    density: r.range(0.38, 0.62), scale: r.range(1.1, 2.4), intensity: r.range(0.1, 0.22), warp: r.range(0.5, 1.6),
    band: [bn.x, bn.y, bn.z], bandWidth: r.range(0.25, 0.6),
    offset: [r.range(0, 100), r.range(0, 100), r.range(0, 100)],
  };
}

/** Cubemap edge length per quality tier (design: 256 to 512). */
export const SKY_SIZE: Record<Quality, number> = { low: 256, medium: 384, high: 512 };

const VERT = /* glsl */`varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uColA, uColB, uDust, uBand, uOff;
uniform float uDensity, uScale, uIntensity, uWarp, uBandW;
${NOISE_GLSL}
float stars(vec3 d, float scale, float thr){
  vec3 p = d * scale; vec3 c = floor(p); vec3 f = fract(p) - 0.5;
  float h = hash13(c); if (h < thr) return 0.0;
  vec3 o = (hash33(c) - 0.5) * 0.6;
  float dist = length(f - o); float s = smoothstep(0.22, 0.0, dist);
  return s * (0.4 + 0.6 * hash13(c + 7.0));
}
void main(){
  vec3 d = normalize(vDir);
  vec3 p = d * uScale + uOff;
  vec3 q = vec3(fbm(p + 3.1, 4), fbm(p + 7.7, 4), fbm(p + 1.3, 4));
  float n = fbm(p * 1.4 + q * uWarp * 2.0, 6);
  float bq = dot(d, normalize(uBand)) / uBandW; float band = exp(-bq * bq);
  float cloud = smoothstep(uDensity - 0.12, uDensity + 0.28, n + band * 0.28);
  float tone = fbm(p * 0.8 + q * 1.5 + 9.0, 4);
  vec3 col = mix(uColA, uColB, tone) * cloud * uIntensity;
  float dust = smoothstep(0.55, 0.8, fbm(p * 2.2 + q * 2.0 + 21.0, 5));
  col = mix(col, uDust, dust * 0.6 * cloud);
  col += uColA * 0.05 * band;
  // a few soft bright knots inside the clouds
  col += mix(uColB, vec3(1.0), 0.4) * pow(smoothstep(0.62, 0.9, n), 3.0) * 0.18 * cloud;
  float s = stars(d, 160.0, 0.82) * 0.9 + stars(d, 70.0, 0.9) * 1.2 + stars(d, 28.0, 0.95) * 1.6;
  vec3 tint = mix(vec3(1.0, 0.92, 0.85), vec3(0.8, 0.9, 1.0), hash13(floor(d * 90.0)));
  col += tint * s * (1.0 - cloud * 0.5);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface SkyHandle { background: THREE.Texture; environment: THREE.Texture; dispose(): void; }

/** Owns a PMREM generator for the renderer's lifetime. Call build() per system and dispose() the handle on exit. */
export class SkyBuilder {
  private pmrem: THREE.PMREMGenerator | null = null;
  constructor(private renderer: THREE.WebGLRenderer) { }

  build(p: SkyParams, quality: Quality): SkyHandle {
    const r = this.renderer;
    const size = SKY_SIZE[quality];
    const target = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthTest: false, depthWrite: false,
      uniforms: { uColA: { value: v3(p.colA) }, uColB: { value: v3(p.colB) }, uDust: { value: v3(p.dust) }, uBand: { value: v3(p.band) }, uOff: { value: v3(p.offset) },
        uDensity: { value: p.density }, uScale: { value: p.scale }, uIntensity: { value: p.intensity }, uWarp: { value: p.warp }, uBandW: { value: p.bandWidth } },
    });
    const geo = new THREE.BoxGeometry(2, 2, 2);
    const scene = new THREE.Scene(); scene.add(new THREE.Mesh(geo, mat));
    new THREE.CubeCamera(0.1, 10, target).update(r, scene);
    geo.dispose(); mat.dispose();
    this.pmrem ??= new THREE.PMREMGenerator(r);
    const env = this.pmrem.fromCubemap(target.texture);
    let done = false;
    return {
      background: target.texture, environment: env.texture,
      dispose() { if (done) return; done = true; target.dispose(); env.dispose(); },
    };
  }
  dispose() { this.pmrem?.dispose(); this.pmrem = null; }
}
