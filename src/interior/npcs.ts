// Ambient figures of station interiors (ISL-186): every NPC is one instance of a shared body and head mesh, so the whole crowd is two draw calls and four buffers.
// They idle in place (a slow sway and turn) and block nothing; there is no dialogue. Disposed with the scene by disposeObject (InstancedMesh included).
import * as THREE from 'three';
import { CELL_M } from './rooms';
import type { InteriorLayout } from './generate';

export interface NpcCrowd extends THREE.Group { userData: { tick(seconds: number): void } }

export function buildNpcs(l: InteriorLayout): NpcCrowd {
  const n = l.npcs.length, g = new THREE.Group() as NpcCrowd;
  const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 0.6, 2, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshLambertMaterial({ color: 0xf0d0b0 }), n);
  const c = new THREE.Color(); l.npcs.forEach((p, k) => { body.setColorAt(k, c.setHex(p.tint)); });
  const o = new THREE.Object3D();
  const pose = (t: number) => {
    l.npcs.forEach((p, k) => {
      const sway = Math.sin(t * 0.9 + p.phase), yaw = p.phase + Math.sin(t * 0.25 + p.phase) * 0.9;
      o.position.set(p.x * CELL_M + sway * 0.03, 0.6, p.y * CELL_M); o.rotation.set(0, yaw, sway * 0.04); o.updateMatrix(); body.setMatrixAt(k, o.matrix);
      o.position.set(p.x * CELL_M + sway * 0.03, 1.4 + Math.sin(t * 1.3 + p.phase) * 0.01, p.y * CELL_M); o.updateMatrix(); head.setMatrixAt(k, o.matrix);
    });
    body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
  };
  body.frustumCulled = head.frustumCulled = false; // instances sit anywhere in the station; the geometry's own sphere is at the origin
  pose(0); g.add(body, head); g.userData = { tick: pose };
  return g;
}
