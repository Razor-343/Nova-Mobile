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

export interface GpuBytes { geometry: number; texture: number; framebuffers: number; total: number }
const FRAME_BYTES_PER_PIXEL = 32; // 2 half-float colour targets (16) + depth (4) + double-buffered canvas (8) + bloom pyramid (~4)
/**
 * Estimated GPU bytes held by `scene` and the frame buffers (design 11.1 budgets 150 MB). three.js only reports object counts, so this
 * sums what is uploaded: every distinct geometry attribute and index array, and every distinct texture as width x height x 4 bytes
 * (x 4/3 when it has mipmaps). Shaders and driver overhead are not counted, so treat it as a close lower bound, not a measurement.
 * `resident` adds shared textures that stay uploaded whether or not the scene uses them (counted once if it does).
 */
export function estimateGpuBytes(r: THREE.WebGLRenderer, scene: THREE.Scene, resident: Iterable<THREE.Texture> = []): GpuBytes {
  const geos = new Set<THREE.BufferGeometry>(); const texs = new Set<THREE.Texture>(resident);
  const addTex = (v: unknown) => { if (v instanceof THREE.Texture) texs.add(v); };
  addTex(scene.background); addTex(scene.environment);
  scene.traverse(o => {
    const m = o as THREE.Mesh; if (m.geometry) geos.add(m.geometry);
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mat of mats) { for (const v of Object.values(mat)) addTex(v); const u = (mat as THREE.ShaderMaterial).uniforms; if (u) for (const k in u) addTex(u[k].value); }
  });
  let geometry = 0; const seenBuf = new Set<object>();
  for (const g of geos) {
    for (const a of [...Object.values(g.attributes), g.index]) {
      if (!a) continue; const buf = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : a;
      if (seenBuf.has(buf)) continue; seenBuf.add(buf); geometry += ((buf as THREE.BufferAttribute).array?.byteLength ?? 0);
    }
  }
  let texture = 0;
  for (const t of texs) {
    const im = t.image as { width?: number; height?: number; data?: ArrayBufferView } | undefined; if (!im) continue;
    const w = im.width ?? 0, h = im.height ?? 0; texture += Math.round(w * h * 4 * (t.generateMipmaps ? 4 / 3 : 1)); // 6 faces for cube maps are arrays of images
    if (Array.isArray(t.image)) texture += Math.round(w * h * 4 * 5);
  }
  const s = r.getDrawingBufferSize(new THREE.Vector2()); const framebuffers = Math.round(s.x * s.y * FRAME_BYTES_PER_PIXEL);
  return { geometry, texture, framebuffers, total: geometry + texture + framebuffers };
}
