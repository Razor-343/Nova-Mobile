// Jump effect (design 4.6): charge-up distortion, a streak tunnel, then an arrival flash. The tunnel is near-opaque when the jump
// completes, so building the next system's scene (the only long stall in the game) happens behind it.
import * as THREE from 'three';
import { keep } from '../dispose';
import { NOISE_GLSL } from '../glsl';
import { clamp } from '../../core/util';

export interface JumpPhase { charge: number; tunnel: number; flash: number; }

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Pure: effect strengths for a jump `progress` (0 = drive spooling, 1 = jump) and `after` seconds since arrival (-1 = not arrived). */
export function jumpPhase(progress: number, after: number): JumpPhase {
  if (after >= 0) { const k = clamp(1 - after / 1.1, 0, 1); return { charge: 0, tunnel: k * k, flash: Math.pow(clamp(1 - after / 0.55, 0, 1), 2) }; }
  return { charge: smooth(0.0, 0.55, progress), tunnel: smooth(0.5, 0.85, progress), flash: 0 };
}

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv; uniform float uTime, uCharge, uTunnel, uFlash, uAspect;
${NOISE_GLSL}
void main(){
  vec2 p = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0); float r = length(p), a = atan(p.y, p.x + 1e-4); // (never atan(0, 0): NaN poisons the bloom)
  // streaks: angular cells whose brightness slides toward the viewer along 1/r
  float cells = 70.0, ai = floor((a / 6.2831853 + 0.5) * cells), h = hash13(vec3(ai, 3.0, 7.0));
  float depth = 1.0 / (r + 0.08) + uTime * (3.0 + 6.0 * uTunnel) * (0.6 + h);
  float streak = smoothstep(0.55, 1.0, fract(depth * (0.5 + h))) * smoothstep(0.0, 0.5, h + 0.2);
  float across = abs(fract((a / 6.2831853 + 0.5) * cells) - 0.5) * 2.0;
  streak *= smoothstep(0.9, 0.2, across + 0.15 * h);
  vec3 tint = mix(vec3(0.35, 0.6, 1.0), vec3(0.8, 0.5, 1.0), h);
  vec3 tun = mix(vec3(0.0, 0.01, 0.05), tint * 1.8, streak * smoothstep(0.02, 0.5, r)) + vec3(0.1, 0.25, 0.7) * pow(max(0.0, 1.0 - r), 3.0) * 0.8;
  float tunA = clamp(uTunnel * 1.15, 0.0, 1.0);
  // charge-up: contracting rings and a blue pulse at the edges
  float rings = smoothstep(0.08, 0.0, abs(fract(r * 2.2 + uTime * 0.9 * uCharge) - 0.5) - 0.38) * smoothstep(0.1, 1.0, r);
  float edge = smoothstep(0.35, 1.3, r) * (0.5 + 0.5 * sin(uTime * 9.0));
  vec3 chg = vec3(0.14, 0.32, 0.8) * (rings * 0.8 + edge * 0.6);
  float chgA = uCharge * (1.0 - uTunnel) * clamp(rings * 0.45 + edge * 0.4, 0.0, 0.5);
  vec3 col = mix(chg, tun, tunA); float al = max(chgA, tunA);
  col = mix(col, vec3(1.0), uFlash); al = max(al, uFlash);
  gl_FragColor = vec4(col, al);
}`;

export class JumpTunnel {
  readonly mesh: THREE.Mesh;
  private u = { uTime: { value: 0 }, uCharge: { value: 0 }, uTunnel: { value: 0 }, uFlash: { value: 0 }, uAspect: { value: 1 } };
  /** Length of the current jump countdown, captured on its first frame (public so tests and captures can script a phase). */
  total = 0; private after = -1;
  /** 0..1 strength, read by the camera to widen the field of view. */
  phase: JumpPhase = { charge: 0, tunnel: 0, flash: 0 };
  constructor() {
    const mat = keep(new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, uniforms: this.u,
      transparent: true, depthTest: false, depthWrite: false,
    }));
    this.mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 999; this.mesh.visible = false; this.mesh.name = 'jump-tunnel';
  }
  /** Mark the arrival (system loaded): the tunnel eases out and a flash plays. */
  arrived() { this.after = 0; this.total = 0; }
  /** `jumping` is the simulation's countdown (0 when not jumping). */
  update(dt: number, jumping: number, aspect: number) {
    this.u.uTime.value += dt; this.u.uAspect.value = aspect;
    if (jumping > 0) { if (this.total <= 0) this.total = jumping; this.after = -1; this.phase = jumpPhase(1 - jumping / this.total, -1); }
    else if (this.after >= 0) { this.after += dt; this.phase = jumpPhase(1, this.after); if (this.after > 1.2) { this.after = -1; this.phase = jumpPhase(0, -1); } }
    else { this.total = 0; this.phase = jumpPhase(0, -1); }
    this.u.uCharge.value = this.phase.charge; this.u.uTunnel.value = this.phase.tunnel; this.u.uFlash.value = this.phase.flash;
    this.mesh.visible = this.phase.charge > 0.01 || this.phase.tunnel > 0.01 || this.phase.flash > 0.01;
  }
}
