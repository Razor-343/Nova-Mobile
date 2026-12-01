// One instanced draw call per effect type (design 4.6: "one instanced buffer per effect type, no per-particle meshes").
// Every instance carries position, direction, size, colour and a small parameter block; the vertex shader builds the quad (flat on the
// play plane, camera-facing, or a unit sphere) and the fragment shader draws the effect. Writing is a plain typed-array copy.
import * as THREE from 'three';
import { NOISE_GLSL, LOGDEPTH_VS_PARS, LOGDEPTH_VS_MAIN, LOGDEPTH_FS_PARS, LOGDEPTH_FS_MAIN } from '../glsl';

export type Mode = 'flat' | 'billboard' | 'sphere';
export const effectClock = { value: 0 };

const FLOATS = { pos: 3, rot: 4, size: 2, col: 4, par: 4 };

const vertex = (mode: Mode) => /* glsl */`
${LOGDEPTH_VS_PARS}
attribute vec3 iPos; attribute vec4 iRot; attribute vec2 iSize; attribute vec4 iCol; attribute vec4 iPar;
varying vec2 vUv; varying vec4 vCol; varying vec4 vPar; varying vec3 vN; varying vec3 vW; varying vec3 vImpact;
void main(){
  vUv = position.xy + 0.5; vCol = iCol; vPar = iPar; vImpact = iRot.xyz; vN = vec3(0.0, 1.0, 0.0);
  vec3 w;
  ${mode === 'flat' ? `
  // iRot.xy = direction on the play plane, iRot.z = anchor (0: quad starts at iPos, 0.5: centred, 1: ends at iPos)
  vec2 d = iRot.xy; float l = length(d); d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
  vec3 fwd = vec3(d.x, 0.0, d.y), side = vec3(-d.y, 0.0, d.x);
  w = iPos + fwd * (vUv.x - iRot.z) * iSize.x + side * position.y * iSize.y;`
    : mode === 'billboard' ? `
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float c = cos(iRot.z), s = sin(iRot.z); vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
  w = iPos + (right * q.x + up * q.y) * iSize.x;`
    : `
  w = iPos + position * iSize.x; vN = normalize(position);`}
  vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  ${LOGDEPTH_VS_MAIN}
}`;

const head = /* glsl */`
${LOGDEPTH_FS_PARS}
varying vec2 vUv; varying vec4 vCol; varying vec4 vPar; varying vec3 vN; varying vec3 vW; varying vec3 vImpact;
uniform float uTime;
${NOISE_GLSL}
`;

/** Fragment shaders by effect. Output is (rgb * intensity, alpha mask); additive effects use SrcAlpha/One blending. */
export const FRAG = {
  // Soft additive disc. par.z > 0.5 turns it into a fireball: noisy edge and a white -> orange -> red ramp over its life.
  glow: head + /* glsl */`void main(){
${LOGDEPTH_FS_MAIN}

  vec2 p = vUv * 2.0 - 1.0; float r = length(p); float age = vPar.x;
  vec3 col = vCol.rgb; float a;
  if (vPar.z > 0.5) {
    float n = vnoise(vec3(p * 2.6, vPar.y * 17.0 + uTime * 2.0)); r += (n - 0.5) * 0.55;
    a = smoothstep(1.0, 0.25, r);
    col = mix(vec3(1.0, 0.95, 0.75), mix(vCol.rgb, vec3(0.45, 0.06, 0.02), smoothstep(0.35, 1.0, age)), smoothstep(0.0, 0.5, age)) * (1.6 - age);
  } else { a = pow(max(1.0 - r, 0.0), 2.0) + pow(max(1.0 - r * 1.7, 0.0), 3.0); }
  gl_FragColor = vec4(col * vCol.a, clamp(a, 0.0, 1.0) * (1.0 - age * age)); }`,
  // Alpha-blended soft smoke blob.
  smoke: head + /* glsl */`void main(){
${LOGDEPTH_FS_MAIN}

  vec2 p = vUv * 2.0 - 1.0; float n = vnoise(vec3(p * 2.2, vPar.y * 31.0)); float r = length(p) + (n - 0.5) * 0.7;
  float a = smoothstep(1.0, 0.2, r) * vCol.a * (1.0 - vPar.x) * 0.7;
  gl_FragColor = vec4(vCol.rgb, a); }`,
  // Elongated additive streak, bright head (u = 1) fading to a thin tail.
  streak: head + /* glsl */`void main(){
${LOGDEPTH_FS_MAIN}

  float u = vUv.x, v = abs(vUv.y * 2.0 - 1.0);
  float a = pow(max(u, 0.0), 1.6) * (1.0 - v * v) * (1.0 - vPar.x);
  vec3 col = mix(vCol.rgb, vec3(1.0), pow(max(u, 0.0), 6.0) * 0.8) * vCol.a;
  gl_FragColor = vec4(col, a); }`,
  // Expanding shockwave ring on the play plane.
  ring: head + /* glsl */`void main(){
${LOGDEPTH_FS_MAIN}

  vec2 p = vUv * 2.0 - 1.0; float r = length(p); float age = vPar.x;
  float t = mix(0.22, 0.04, age); float a = smoothstep(t, 0.0, abs(r - (0.78 + 0.2 * age))) * (1.0 - age) * (0.6 + 0.4 * vnoise(vec3(p * 5.0, vPar.y * 9.0)));
  gl_FragColor = vec4(vCol.rgb * vCol.a, a); }`,
  // Engine exhaust cone with scrolling noise; u = 0 at the nozzle. par.z = blue shift (cruise), par.y = seed.
  plume: head + /* glsl */`void main(){
${LOGDEPTH_FS_MAIN}

  float u = vUv.x, v = vUv.y * 2.0 - 1.0;
  float half_ = pow(max(1.0 - u, 0.0), 0.65) * 0.95 + 0.04;
  float edge = smoothstep(1.0, 0.0, abs(v) / half_);
  float n = vnoise(vec3(u * 9.0 - uTime * 11.0 + vPar.y * 13.0, v * 3.0, vPar.y));
  float core = pow(max(1.0 - u, 0.0), 1.5) * (0.55 + 0.9 * n) * edge;
  vec3 hot = mix(vec3(1.0), vCol.rgb, smoothstep(0.0, 0.5, u));
  vec3 col = mix(hot, vec3(0.45, 0.7, 1.4), vPar.z);
  gl_FragColor = vec4(col * vCol.a * 1.3, clamp(core, 0.0, 1.0)); }`,
  // Continuous beam: hot core, noisy glow, scrolling energy. u = 0 at the emitter.
  beam: head + /* glsl */`void main(){
${LOGDEPTH_FS_MAIN}

  float u = vUv.x, v = vUv.y * 2.0 - 1.0;
  float core = exp(-v * v * 14.0), glow = exp(-v * v * 3.0);
  float n = vnoise(vec3(u * vPar.z - uTime * 24.0, v * 4.0, vPar.y));
  float a = clamp(core + glow * (0.35 + 0.75 * n) * 0.6, 0.0, 1.0) * vCol.a * smoothstep(0.0, 0.02, u);
  gl_FragColor = vec4(mix(vCol.rgb, vec3(1.0), core * 0.85) * 1.5, a); }`,
  // Dark scorch mark left on a hull; alpha blended.
  scorch: head + /* glsl */`void main(){
${LOGDEPTH_FS_MAIN}

  vec2 p = vUv * 2.0 - 1.0; float n = vnoise(vec3(p * 3.0, vPar.y * 21.0)); float r = length(p) + (n - 0.5) * 0.6;
  gl_FragColor = vec4(0.02, 0.015, 0.012, smoothstep(1.0, 0.3, r) * vCol.a * (1.0 - vPar.x)); }`,
  // Hex-pattern shield bubble that ripples out from the impact point (vImpact is a unit vector from the ship centre).
  shield: head + /* glsl */`
  float hexEdge(vec2 p){ vec2 r = vec2(1.0, 1.7320508), h = r * 0.5; vec2 a = mod(p, r) - h, b = mod(p - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b; vec2 q = abs(g); return 0.5 - max(dot(q, normalize(vec2(1.0, 1.7320508))), q.x); }
  void main(){
${LOGDEPTH_FS_MAIN}

  vec3 n = normalize(vN); float age = vPar.x; vec3 imp = vImpact + vec3(1e-4, 0.0, 0.0);
  vec2 q = (abs(n.y) > 0.55 ? n.xz : abs(n.x) > abs(n.z) ? n.zy : n.xy) * 6.5;
  float lines = smoothstep(0.07, 0.0, hexEdge(q));
  float d = acos(clamp(dot(n, normalize(imp)), -1.0, 1.0));
  float wave = smoothstep(0.55, 0.0, abs(d - age * 2.6)) * (1.0 - age);
  vec3 V = normalize(cameraPosition - vW); float fres = pow(clamp(1.0 - abs(dot(n, V)), 0.0, 1.0), 2.0); // |dot| of unit vectors can round above 1: a negative pow() base is NaN (ISL-76)
  float a = (lines * 0.9 + 0.12) * wave + fres * 0.22 * (1.0 - age);
  gl_FragColor = vec4(vCol.rgb * 1.8, clamp(a, 0.0, 1.0)); }`,
} as const;
export type EffectName = keyof typeof FRAG;

interface Style { mode: Mode; additive: boolean; frontOnly?: boolean }
const STYLE: Record<EffectName, Style> = {
  glow: { mode: 'billboard', additive: true }, smoke: { mode: 'billboard', additive: false }, streak: { mode: 'flat', additive: true },
  ring: { mode: 'flat', additive: true }, plume: { mode: 'flat', additive: true }, beam: { mode: 'flat', additive: true },
  scorch: { mode: 'flat', additive: false }, shield: { mode: 'sphere', additive: true },
};

export class EffectBuffer {
  readonly mesh: THREE.Mesh;
  count = 0;
  private geo: THREE.InstancedBufferGeometry;
  private a: Record<'pos' | 'rot' | 'size' | 'col' | 'par', THREE.InstancedBufferAttribute>;

  constructor(readonly name: EffectName, readonly capacity: number) {
    const st = STYLE[name];
    const base = st.mode === 'sphere' ? new THREE.IcosahedronGeometry(1, 2) : new THREE.PlaneGeometry(1, 1);
    // Flat quads lie in XY of the plane geometry; the vertex shader maps them onto the XZ play plane.
    const geo = new THREE.InstancedBufferGeometry(); geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('normal', base.attributes.normal); geo.setAttribute('uv', base.attributes.uv);
    const mk = (n: keyof typeof FLOATS) => { const at = new THREE.InstancedBufferAttribute(new Float32Array(capacity * FLOATS[n]), FLOATS[n]); at.setUsage(THREE.DynamicDrawUsage); return at; };
    this.a = { pos: mk('pos'), rot: mk('rot'), size: mk('size'), col: mk('col'), par: mk('par') };
    geo.setAttribute('iPos', this.a.pos); geo.setAttribute('iRot', this.a.rot); geo.setAttribute('iSize', this.a.size); geo.setAttribute('iCol', this.a.col); geo.setAttribute('iPar', this.a.par);
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex(st.mode), fragmentShader: FRAG[name], uniforms: { uTime: effectClock },
      transparent: true, depthWrite: false, depthTest: true, side: st.mode === 'sphere' ? THREE.FrontSide : THREE.DoubleSide,
      blending: st.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = st.additive ? 5 : 4; // visible until the first end(), so renderer.compile() sees it
    this.mesh.name = 'fx-' + name;
  }
  begin() { this.count = 0; }
  get full() { return this.count >= this.capacity; }
  /** Append one instance. Returns false when the buffer is full (the budget). */
  add(x: number, y: number, z: number, rx: number, ry: number, rz: number, rw: number, sx: number, sy: number, r: number, g: number, b: number, a: number, age: number, seed: number, p2 = 0, p3 = 0): boolean {
    const i = this.count; if (i >= this.capacity) return false; this.count++;
    const A = this.a;
    A.pos.array.set([x, y, z], i * 3); A.rot.array.set([rx, ry, rz, rw], i * 4); A.size.array.set([sx, sy], i * 2); A.col.array.set([r, g, b, a], i * 4); A.par.array.set([age, seed, p2, p3], i * 4);
    return true;
  }
  end() {
    const n = this.count;
    for (const k of Object.keys(this.a) as (keyof typeof FLOATS)[]) { const at = this.a[k]; at.clearUpdateRanges(); if (n) at.addUpdateRange(0, n * FLOATS[k]); at.needsUpdate = n > 0; }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
