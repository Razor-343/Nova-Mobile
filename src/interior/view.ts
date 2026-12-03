// One live interior: scene, avatar, camera and input. Owns every GPU resource it creates and releases them all in dispose().
import * as THREE from 'three';
import { disposeObject } from '../render/dispose';
import { generateInterior, type InteractivePoint, type InteriorInput, type InteriorLayout, type RoomLock } from './generate';
import { spawnAvatar, stepAvatar, type Avatar, type MoveInput } from './avatar';
import { CELL_M, ROOMS } from './rooms';
import { buildAvatar, buildInteriorScene } from './scene';


export class InteriorView {
  readonly layout: InteriorLayout; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  readonly avatar: Avatar; readonly input: MoveInput = { move: 0, strafe: 0, rise: 0 };
  pitch = 0.75; private body: THREE.Group; private root: THREE.Group; private disposed = false; private clock = 0; private crowd: ((t: number) => void) | null = null;
  /** `source` is a hull fit (a ship interior) or a ready layout (a station, with its closed doors applied: stations.ts applyLocks). */
  constructor(source: InteriorInput | InteriorLayout, readonly zeroG: boolean) {
    this.layout = 'walk' in source ? source : generateInterior(source); this.avatar = spawnAvatar(this.layout);
    if (this.layout.kind === 'station') this.avatar.yaw = Math.PI; // arrive from the docking end, facing along the spine
    this.scene.background = new THREE.Color(0x070b14);
    this.root = buildInteriorScene(this.layout); this.body = buildAvatar(); this.scene.add(this.root, this.body);
    this.root.traverse(o => { if (typeof o.userData.tick === 'function') this.crowd = o.userData.tick; });
  }
  /** Name of the room the avatar stands in, or the corridor. */
  roomName(): string { const cx = Math.floor(this.avatar.x / CELL_M), cz = Math.floor(this.avatar.z / CELL_M); const r = this.layout.rooms.find(q => cx >= q.x && cx < q.x + q.w && cz >= q.y && cz < q.y + q.h); return r ? ROOMS[r.type].name : 'Corridor'; }
  /** The interactive point within `reach` metres of the avatar, nearest first. */
  pointNear(reach = 1.9): InteractivePoint | null {
    let best: InteractivePoint | null = null, bd = reach; const a = this.avatar;
    for (const p of this.layout.points) { const d = Math.hypot((p.x + 0.5) * CELL_M - a.x, (p.y + 0.5) * CELL_M - a.z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  /** The closed door within `reach` metres of the avatar. */
  lockNear(reach = 3): RoomLock | null {
    let best: RoomLock | null = null, bd = reach; const a = this.avatar;
    for (const k of this.layout.locks) { const d = Math.hypot((k.door.x + 0.5) * CELL_M - a.x, (k.door.y + 0.5) * CELL_M - a.z); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  update(dt: number) {
    this.clock += dt; this.crowd?.(this.clock);
    stepAvatar(this.layout, this.avatar, this.input, dt, this.zeroG);
    const a = this.avatar, moving = Math.hypot(a.vx, a.vz) > 0.1;
    this.body.position.set(a.x, a.y, a.z);
    this.body.rotation.y = -(this.zeroG || !moving ? a.yaw : Math.atan2(a.vz, a.vx));
    if (this.zeroG) this.body.rotation.z = Math.sin(performance.now() / 900) * 0.12; // a slow tumble sells the float
    const d = 3.4, h = Math.sin(this.pitch) * d, f = Math.cos(this.pitch) * d;
    this.camera.position.set(a.x - Math.cos(a.yaw) * f, a.y + 1.2 + h, a.z - Math.sin(a.yaw) * f); this.camera.lookAt(a.x, a.y + 1, a.z);
  }
  render(r: THREE.WebGLRenderer) {
    const c = r.domElement; this.camera.aspect = c.width / Math.max(1, c.height); this.camera.updateProjectionMatrix(); r.info.reset(); /* the flight renderer keeps autoReset off */ r.render(this.scene, this.camera);
  }
  dispose() { if (this.disposed) return; this.disposed = true; disposeObject(this.scene); this.scene.clear(); }
}
