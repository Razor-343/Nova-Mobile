// One live interior: scene, avatar, camera and input. Owns every GPU resource it creates and releases them all in dispose().
// First person (ISL-198) is the default: the camera sits at the avatar's eye, the body is hidden, and the reticle picks what you look at (aim.ts).
// Third person keeps the orbit camera behind the body. Zero-g first person floats in six degrees of freedom: look turns, `input.roll` rolls.
import * as THREE from 'three';
import { disposeObject } from '../render/dispose';
import { generateInterior, type InteractivePoint, type InteriorInput, type InteriorLayout, type RoomLock } from './generate';
import { DECK_H, eyeOf, lookBasis, spawnAvatar, stepAvatar, takeLift, turnLook, type Avatar, type MoveInput } from './avatar';
import { aimAt, nearestTarget, targetsOf, type Target } from './aim';
import { CELL_M, ROOMS } from './rooms';
import { buildAvatar, buildInteriorScene } from './scene';
import { getViewMode, type ViewMode } from './viewMode';

export const ROLL_RATE = 1.6; // radians per second at full roll input

export interface ViewOptions { /** First or third person (default: the setting). */ mode?: ViewMode; /** Docked: the airlock leads somewhere and is a target. */ airlock?: boolean }

export class InteriorView {
  readonly layout: InteriorLayout; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
  readonly avatar: Avatar; readonly input: MoveInput & { roll: number } = { move: 0, strafe: 0, rise: 0, roll: 0 };
  readonly mode: ViewMode; readonly targets: readonly Target[];
  /** Third-person orbit pitch. */ pitch = 0.75;
  /** Galaxy clock hour of day (0..24), for crowd schedules; index.ts sets it each frame. */ hours = 12;
  private body: THREE.Group; private root: THREE.Group; private disposed = false; private clock = 0; private crowd: ((t: number, hours: number) => void) | null = null;
  private aim: Target | null = null;
  /** `source` is a hull fit (a ship interior) or a ready layout (a station, with its closed doors applied: stations.ts applyLocks). */
  constructor(source: InteriorInput | InteriorLayout, readonly zeroG: boolean, opts: ViewOptions = {}) {
    this.layout = 'walk' in source ? source : generateInterior(source); this.avatar = spawnAvatar(this.layout);
    this.mode = opts.mode ?? getViewMode(); this.targets = targetsOf(this.layout, !!opts.airlock);
    if (this.layout.kind === 'station') this.avatar.yaw = Math.PI; // arrive from the docking end, facing along the spine
    this.scene.background = new THREE.Color(0x070b14);
    this.root = buildInteriorScene(this.layout); this.body = buildAvatar(); this.body.visible = this.mode === 'third'; this.scene.add(this.root, this.body);
    this.root.traverse(o => { if (typeof o.userData.tick === 'function') this.crowd = o.userData.tick; });
    this.place();
  }
  get firstPerson(): boolean { return this.mode === 'first'; }
  /** The room the avatar stands in, or null in a corridor. */
  room() { const a = this.avatar, cx = Math.floor(a.x / CELL_M), cz = Math.floor(a.z / CELL_M); return this.layout.rooms.find(q => ((q as { deck?: number }).deck ?? 0) === a.deck && cx >= q.x && cx < q.x + q.w && cz >= q.y && cz < q.y + q.h) ?? null; }
  /** Name of the room the avatar stands in, or the corridor. */
  roomName(): string { const r = this.room(); return r ? ROOMS[r.type].name : 'Corridor'; }
  /** The interactive point within `reach` metres of the avatar, nearest first. */
  pointNear(reach = 1.9): InteractivePoint | null {
    let best: InteractivePoint | null = null, bd = reach; const a = this.avatar;
    for (const p of this.layout.points) { if (((p as { deck?: number }).deck ?? 0) !== a.deck) continue; const d = Math.hypot((p.x + 0.5) * CELL_M - a.x, (p.y + 0.5) * CELL_M - a.z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  /** The closed door within `reach` metres of the avatar. */
  lockNear(reach = 3): RoomLock | null {
    let best: RoomLock | null = null, bd = reach; const a = this.avatar;
    for (const k of this.layout.locks) { const d = Math.hypot((k.door.x + 0.5) * CELL_M - a.x, (k.door.y + 0.5) * CELL_M - a.z); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  /** What the reticle points at (first person only), as of the last update. */
  aimed(): Target | null { return this.aim; }
  /** What the use button acts on: the aimed target, else the nearest one within reach. */
  target(): Target | null { return this.aim ?? nearestTarget(this.targets, this.avatar.x, this.avatar.z, this.avatar.deck); }
  /** A look drag, in screen pixels (right, down). */
  look(dx: number, dy: number): void {
    if (this.firstPerson) turnLook(this.avatar, dx * 0.005, dy * 0.005, this.zeroG);
    else { this.avatar.yaw += dx * 0.006; this.pitch = Math.max(0.25, Math.min(1.3, this.pitch + dy * 0.004)); }
  }
  /** Ride the ladder or lift `t` (or the one underfoot). */
  climb(t: Target | null = this.target()): boolean { return takeLift(this.layout, this.avatar, t?.kind === 'lift' ? t.lift : undefined); }
  update(dt: number) {
    this.clock += dt; this.crowd?.(this.clock, this.hours);
    if (this.zeroG && this.firstPerson) this.avatar.roll = ((this.avatar.roll + this.input.roll * ROLL_RATE * dt + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    stepAvatar(this.layout, this.avatar, this.input, dt, this.zeroG, this.firstPerson);
    this.place();
  }
  private place() {
    const a = this.avatar, base = a.deck * DECK_H;
    if (this.firstPerson) {
      const e = eyeOf(a, this.zeroG), b = lookBasis(a.yaw, a.pitch, a.roll);
      this.camera.position.set(e.x, e.y, e.z); this.camera.up.set(b.u[0], b.u[1], b.u[2]); this.camera.lookAt(e.x + b.f[0], e.y + b.f[1], e.z + b.f[2]);
      const dir: [number, number, number] = b.f; this.aim = aimAt(this.targets, this.layout, e, dir, a.deck);
      return;
    }
    const moving = Math.hypot(a.vx, a.vz) > 0.1;
    this.body.position.set(a.x, base + a.y, a.z);
    this.body.rotation.y = -(this.zeroG || !moving ? a.yaw : Math.atan2(a.vz, a.vx));
    if (this.zeroG) this.body.rotation.z = Math.sin(performance.now() / 900) * 0.12; // a slow tumble sells the float
    const d = 3.4, h = Math.sin(this.pitch) * d, f = Math.cos(this.pitch) * d;
    this.camera.up.set(0, 1, 0); this.camera.position.set(a.x - Math.cos(a.yaw) * f, base + a.y + 1.2 + h, a.z - Math.sin(a.yaw) * f); this.camera.lookAt(a.x, base + a.y + 1, a.z);
    this.aim = null;
  }
  render(r: THREE.WebGLRenderer) {
    const c = r.domElement; this.camera.aspect = c.width / Math.max(1, c.height); this.camera.updateProjectionMatrix(); r.info.reset(); /* the flight renderer keeps autoReset off */ r.render(this.scene, this.camera);
  }
  dispose() { if (this.disposed) return; this.disposed = true; disposeObject(this.scene); this.scene.clear(); }
}
