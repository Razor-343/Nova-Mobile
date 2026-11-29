// GPU resource lifetime: dispose geometry, materials and textures when objects leave the scene.
// Resources shared across objects (bolt geometry, cached glow texture) are flagged with `keep` and never disposed here.
import * as THREE from 'three';

type Res = THREE.BufferGeometry | THREE.Material | THREE.Texture;
const kept = new WeakSet<object>();
let disposed = 0;

/** Mark a long-lived shared resource so disposeObject leaves it alone. */
export function keep<T extends Res>(r: T): T { kept.add(r); return r; }

function disposeRes(r: Res) { if (kept.has(r)) return; r.dispose(); disposed++; }

/** Dispose everything under `root` (the root itself is not removed from its parent). */
export function disposeObject(root: THREE.Object3D) {
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); // instance matrix/colour buffers
    if (m.geometry && !(o as THREE.Sprite).isSprite) disposeRes(m.geometry); // sprites share one internal quad
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) disposeRes(v);
      // ShaderMaterial textures live in uniforms.
      const u = (mat as THREE.ShaderMaterial).uniforms;
      if (u) for (const k in u) { const v = u[k].value; if (v instanceof THREE.Texture) disposeRes(v); }
      disposeRes(mat);
    }
  });
}

/** Remove from the parent and dispose in one step. */
export function removeAndDispose(o: THREE.Object3D) { o.removeFromParent(); disposeObject(o); }

export interface ResourceCounts { geometries: number; textures: number; programs: number; disposed: number; }
/** Debug counter: live GPU objects as reported by the renderer, plus how many resources we have disposed. */
export function resourceCounts(r: THREE.WebGLRenderer): ResourceCounts {
  return { geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs?.length ?? 0, disposed };
}
