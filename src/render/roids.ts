// Asteroids as instanced meshes: one draw call per shape variant instead of one mesh per rock (design 4.7). Each rock's damage drives a
// shader crack mask (design 4.6 mining): glowing fractures spread over it before it breaks.
import * as THREE from 'three';
import type { SimRoid } from '../sim/game/arena';
import { NOISE_GLSL } from './glsl';
import { asteroidGeometry, ROID_COLORS } from './meshes';

export const VARIANTS = 6;
/** Pure: crack progress 0..1 from remaining hit points (a rock starts with r * 9). */
export const crackOf = (hp: number, r: number): number => Math.min(1, Math.max(0, 1 - hp / (r * 9)));

interface Variant { mesh: THREE.InstancedMesh; crack: THREE.InstancedBufferAttribute; n: number; }

export class RoidField {
  readonly group = new THREE.Group();
  private variants: Variant[] = [];
  private mat: THREE.MeshStandardMaterial;
  private spin = new Map<SimRoid, [number, number]>();
  private dummy = new THREE.Object3D(); private col = new THREE.Color();

  /** `minCap`: instances per variant to allow for rocks that spawn later (the real layout spawns a patch's rocks on entry). */
  constructor(roids: readonly SimRoid[], minCap = 0) {
    const cap = Math.max(1, roids.length, minCap);
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.05, flatShading: true });
    this.mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCrack; varying float vCrack; varying vec3 vObjP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vCrack = aCrack; vObjP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vCrack; varying vec3 vObjP;\n${NOISE_GLSL}\nfloat crackMask(){ float n = vnoise(vObjP * 2.6) + 0.5 * vnoise(vObjP * 6.1); float d = abs(n - 0.75); return (1.0 - smoothstep(0.0, 0.035 + 0.11 * vCrack, d)) * smoothstep(0.04, 0.3, vCrack); }`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.0 - crackMask() * 0.8;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.42, 0.1) * crackMask() * vCrack * 1.5;');
    };
    this.mat.customProgramCacheKey = () => 'roidcrack';
    for (let v = 0; v < VARIANTS; v++) {
      const mesh = new THREE.InstancedMesh(asteroidGeometry(1, 1000 + v * 97), this.mat, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0;
      mesh.setColorAt(0, this.col.set(0x888888));
      const crack = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); crack.setUsage(THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute('aCrack', crack);
      this.variants.push({ mesh, crack, n: 0 }); this.group.add(mesh);
    }
  }
  private variantOf(o: SimRoid) { return o.id % VARIANTS; }

  update(dt: number, roids: readonly SimRoid[]) {
    for (const v of this.variants) v.n = 0;
    const d = this.dummy;
    for (const o of roids) {
      if (o.dead) continue;
      const v = this.variants[this.variantOf(o)]; if (v.n >= v.mesh.instanceMatrix.count) continue;
      let s = this.spin.get(o); if (!s) this.spin.set(o, s = [o.id * 1.7, o.id * 0.9]);
      s[0] += o.spin * dt; s[1] += o.spin * 0.6 * dt;
      d.position.set(o.x, -4, o.z); d.rotation.set(s[1], s[0], 0); d.scale.setScalar(o.r); d.updateMatrix();
      v.mesh.setMatrixAt(v.n, d.matrix); v.mesh.setColorAt(v.n, this.col.set(ROID_COLORS[o.type] ?? 0x7b7167));
      v.crack.setX(v.n, crackOf(o.hp, o.r)); v.n++;
    }
    for (const v of this.variants) {
      v.mesh.count = v.n; v.mesh.instanceMatrix.needsUpdate = true; if (v.mesh.instanceColor) v.mesh.instanceColor.needsUpdate = true; v.crack.needsUpdate = true; v.mesh.visible = v.n > 0;
    }
    if (this.spin.size > roids.length * 2 + 8) for (const k of this.spin.keys()) if (k.dead) this.spin.delete(k);
  }
  /** Draw calls this field costs right now. */
  get drawCalls() { return this.variants.filter(v => v.n > 0).length; }
  dispose() { for (const v of this.variants) { v.mesh.removeFromParent(); v.mesh.geometry.dispose(); v.mesh.dispose(); } this.mat.dispose(); this.variants = []; this.spin.clear(); }
}
