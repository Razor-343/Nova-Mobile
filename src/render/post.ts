// Post-processing (design 4.5) on pmndrs/postprocessing (MIT): bloom, tone mapping, vignette, SMAA, chromatic aberration on hit and a
// heat-shimmer pass near stars. Quality tiers: Low has no composer (direct render with built-in ACES tone mapping), Medium adds
// half-resolution bloom, High adds full-resolution bloom and SMAA.
import * as THREE from 'three';
import {
  BlendFunction, BloomEffect, ChromaticAberrationEffect, Effect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing';
import type { Quality } from '../core/quality';

export interface PostPlan { composer: boolean; bloomScale: number; smaa: boolean; bloomIntensity: number; }
/** Pure: what each tier runs. */
export function postPlan(q: Quality): PostPlan {
  if (q === 'low') return { composer: false, bloomScale: 0, smaa: false, bloomIntensity: 0 };
  if (q === 'medium') return { composer: true, bloomScale: 0.5, smaa: false, bloomIntensity: 0.6 };
  return { composer: true, bloomScale: 1, smaa: true, bloomIntensity: 0.7 };
}

/** Pure: chromatic aberration offset (in UV units) for a hit pulse of 0..1. Zero when idle, so the pass can be skipped. */
export const chromaOffset = (pulse: number): number => pulse <= 0.01 ? 0 : 0.0035 * Math.min(1, pulse);

const HEAT_FRAG = /* glsl */`
uniform float uHeat; uniform float uClock;
void mainUv(inout vec2 uv) {
  float w = uHeat * 0.0045;
  uv += vec2(sin(uv.y * 70.0 + uClock * 7.0), cos(uv.x * 55.0 + uClock * 5.0)) * w * (0.4 + 0.6 * smoothstep(0.1, 0.9, uv.y));
}`;
class HeatEffect extends Effect {
  private clock = 0;
  constructor() { super('HeatEffect', HEAT_FRAG, { blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, THREE.Uniform>([['uHeat', new THREE.Uniform(0)], ['uClock', new THREE.Uniform(0)]]) }); }
  set heat(v: number) { this.uniforms.get('uHeat')!.value = v; }
  get heat(): number { return this.uniforms.get('uHeat')!.value; }
  update(_r: THREE.WebGLRenderer, _i: THREE.WebGLRenderTarget, dt: number) { this.clock += dt; this.uniforms.get('uClock')!.value = this.clock; }
}

/**
 * Marker in postprocessing's luminance shader (the bloom's input) that the NaN guard splices after. Exported so a test can fail
 * loudly if a library update renames it, instead of the guard silently disappearing.
 */
export const BLOOM_LUMINANCE_MARKER = 'vec4 texel=texture2D(inputBuffer,vUv);';
/**
 * One NaN (or infinite) texel anywhere in the frame spreads through the bloom's mip chain and blacks out most of the screen: that is
 * the black flicker of ISL-76 amplified from a single bad planet pixel. The shaders no longer produce NaN, and this is the backstop:
 * clamp the bloom's input texels to a finite range (GPUs return the non-NaN operand from min/max), so a bad pixel stays one pixel.
 * Returns false when the library's shader no longer matches (the frame still renders, without the backstop).
 */
export function guardBloomInput(bloom: BloomEffect): boolean {
  const m = bloom.luminanceMaterial, src = m.fragmentShader;
  if (!src.includes(BLOOM_LUMINANCE_MARKER)) { console.warn('post: bloom luminance shader changed; NaN guard not applied'); return false; }
  m.fragmentShader = src.replace(BLOOM_LUMINANCE_MARKER, BLOOM_LUMINANCE_MARKER + 'texel=min(max(texel,vec4(0.0)),vec4(65504.0));');
  m.needsUpdate = true;
  return true;
}

/** The renderer's post stack. Owns its render targets; call dispose() when the World is torn down. */
export class PostStack {
  private composer: EffectComposer | null = null;
  private chroma: ChromaticAberrationEffect | null = null;
  private chromaPass: EffectPass | null = null;
  private heatFx: HeatEffect | null = null;
  private heatPass: EffectPass | null = null;
  private pulse = 0;
  private plan: PostPlan = postPlan('low');
  quality: Quality = 'low';

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.Camera) { }

  /** (Re)build for a tier. Cheap to call repeatedly with the same tier. */
  setQuality(q: Quality) {
    if (this.composer && q === this.quality) return;
    this.quality = q; this.plan = postPlan(q);
    this.teardown();
    this.renderer.toneMapping = this.plan.composer ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    if (!this.plan.composer) return;
    const c = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    c.addPass(new RenderPass(this.scene, this.camera));
    // The composer hands "render to screen" to the last pass added and skips disabled passes, so the optional passes (heat shimmer,
    // chromatic aberration) must come before the always-on grade. With the chroma pass last, Medium (no SMAA) drew nothing to the
    // canvas except during a hit pulse and the 3D view froze on the last pulsed frame (found under ISL-76).
    this.heatFx = new HeatEffect();
    this.heatPass = new EffectPass(this.camera, this.heatFx); this.heatPass.enabled = false; c.addPass(this.heatPass);
    this.chroma = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0, 0), radialModulation: true, modulationOffset: 0.2 });
    this.chromaPass = new EffectPass(this.camera, this.chroma); this.chromaPass.enabled = false; c.addPass(this.chromaPass);
    const bloom = new BloomEffect({ intensity: this.plan.bloomIntensity, luminanceThreshold: 0.85, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.7, resolutionScale: this.plan.bloomScale });
    guardBloomInput(bloom);
    const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.55 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    c.addPass(new EffectPass(this.camera, bloom, vignette, tone));
    if (this.plan.smaa) c.addPass(new EffectPass(this.camera, new SMAAEffect()));
    this.composer = c;
    this.resize();
  }

  /** Chromatic aberration kick (0..1), decays by itself. Only used on a hit, per design. */
  hit(strength = 1) { this.pulse = Math.max(this.pulse, strength); }
  /** Star-proximity heat shimmer, 0..1. */
  set heat(v: number) { if (this.heatFx) { this.heatFx.heat = v; this.heatPass!.enabled = v > 0.02; } }

  /** Run every pass once (heat and chroma included) so their shaders compile now, behind the jump tunnel, instead of as a hitch in combat. */
  warm() {
    if (!this.composer) return;
    const h = this.heatPass?.enabled, c = this.chromaPass?.enabled;
    if (this.heatPass) this.heatPass.enabled = true;
    if (this.chromaPass) { this.chromaPass.enabled = true; this.chroma?.offset.set(0.0001, 0.0001); }
    this.composer.render(0);
    if (this.heatPass) this.heatPass.enabled = !!h;
    if (this.chromaPass) this.chromaPass.enabled = !!c;
  }

  resize() { if (!this.composer) return; const v = this.renderer.getSize(new THREE.Vector2()); this.composer.setSize(v.x, v.y, false); }

  render(dt: number) {
    if (!this.composer) { this.renderer.render(this.scene, this.camera); return; }
    this.pulse = Math.max(0, this.pulse - dt * 3.2);
    const o = chromaOffset(this.pulse);
    if (this.chroma && this.chromaPass) { this.chromaPass.enabled = o > 0; this.chroma.offset.set(o, o); }
    this.composer.render(dt);
  }

  private teardown() { this.composer?.dispose(); this.composer = null; this.chroma = null; this.chromaPass = null; this.heatFx = null; this.heatPass = null; }
  dispose() { this.teardown(); }
}
