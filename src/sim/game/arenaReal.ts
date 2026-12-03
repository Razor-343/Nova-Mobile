// The arena on the real layout (ISL-63 switch-over). Real systems are AU across and their bodies orbit at km/s, while the
// arena flies ships at a few km/s with float32 meshes, so three things sit between the real layout and the arena:
//
// 1. A co-moving frame. Arena coordinates are star-centred positions minus the position of a frame body plus an anchor:
//    arena(b) = abs(b) - abs(F) + A. The frame body F is the body nearest the player, so it is static in the arena and
//    a station orbiting a planet at 7 km/s holds still while you dock. Switching F re-picks A so that every position is
//    continuous at the switch (A' = A + arena(F') - arena(F)). NPCs ride their own nearest body (carry()).
// 2. A floating origin. When the player strays far from the arena origin, everything shifts back (Arena.shiftAll), so
//    float32 render buffers and the spatial hash keep working near (0, 0) wherever in the system the ship is.
// 3. The D2 cruise drive (inSystemCruise.ts) moving the player between bodies, in km, read off the arena each step.
//
// Pure bookkeeping on top of realDetail.ts: no rendering, no RNG.
import { ASTRO } from '../../content/data/astro';
import { RealDetail, RealGameBody, updateRealOrbits, zoneOf } from './realDetail';
import { CruiseEnv, CruiseEvent, CruiseState, Well, disengage, engage, cruiseStep, newCruise } from './inSystemCruise';
import { KM_PER_GU, guToAu, guToKm, kmToGu } from './scale';
import { Belt, Zone, inBelt } from './systemGen';
import { placeHeights } from './layers';

/** Player distance from the arena origin (gu) that triggers a floating-origin shift: 1,000 km. */
export const REBASE_GU = 50000;
/** Bodies within this range of the player (gu, 3,000 km) count as local: NPC traffic spawns and travels among them. */
export const LOCAL_GU = 150000;
/** Ordinary traffic further than this from the player (gu, 1,600 km) has cruised off and is removed. */
export const DESPAWN_GU = 80000;
/** The autopilot takes the cruise drive when the destination's surface is further than this (gu, 30 km; 8 s at sublight). */
export const AUTO_CRUISE_GU = 1500;
/** Cruise arrival distance from a star, in its radii (the arena's heat damage starts inside 1.5). */
const STAR_APPROACH_RADII = 2;
/** A new frame body must be nearer than this share of the current one's distance, so the frame does not flap. */
const FRAME_HYSTERESIS = 0.8;

/** Distance from (x, z) to a body's surface (gu); negative inside it (a mining patch's radius is its extent). */
export const surfaceGu = (b: RealGameBody, x: number, z: number): number => Math.hypot(b.x - x, b.z - z) - b.radius;

/** What the HUD and the renderer read about the real layout around the player. */
export interface RealView { zone: Zone; starKm: number; belt: Belt | null; beltDensity: number; cruise: CruiseState; frame: RealGameBody }

export class RealSpace {
  frame = 0;
  /** Anchor A of the co-moving frame (gu). */
  ax = 0; az = 0;
  /** Accumulated floating-origin shift (gu): arena coordinates minus this are fixed through rebases (renderer cell keys). */
  shiftX = 0; shiftZ = 0;
  cruise: CruiseState = newCruise([0, 0]);
  /** Body positions at the previous placement, for carrying NPCs with their body. */
  private px: Float64Array; private pz: Float64Array;
  private placed = false;

  constructor(readonly det: RealDetail) {
    this.px = new Float64Array(det.bodies.length); this.pz = new Float64Array(det.bodies.length);
  }

  get bodies(): RealGameBody[] { return this.det.bodies; }
  get frameBody(): RealGameBody { return this.det.bodies[this.frame]; }

  /** Places every body at galaxy time t (s) in arena coordinates. */
  place(t: number): void {
    const bs = this.det.bodies;
    if (bs.length !== this.px.length) this.resize(bs.length); // player stations come and go with claims (ISL-120)
    if (this.placed) for (let i = 0; i < bs.length; i++) { this.px[i] = bs[i].x; this.pz[i] = bs[i].z; }
    updateRealOrbits(this.det, t);
    const f = bs[this.frame], fx = f.x, fz = f.z;
    for (const b of bs) { b.x = b.x - fx + this.ax; b.z = b.z - fz + this.az; }
    placeHeights(bs, f.h ?? 0);
    if (!this.placed) { this.placed = true; for (let i = 0; i < bs.length; i++) { this.px[i] = bs[i].x; this.pz[i] = bs[i].z; } }
  }

  /** Station bodies are appended or dropped at the end of the list: keep the previous positions of the rest. */
  private resize(n: number): void {
    const px = new Float64Array(n), pz = new Float64Array(n), k = Math.min(n, this.px.length);
    px.set(this.px.subarray(0, k)); pz.set(this.pz.subarray(0, k));
    for (let i = k; i < n; i++) { px[i] = this.det.bodies[i].x; pz[i] = this.det.bodies[i].z; }
    this.px = px; this.pz = pz;
    if (this.frame >= n) this.frame = 0;
  }

  /** How far body i moved in the arena since the last placement (gu). */
  moved(i: number): [number, number] { const b = this.det.bodies[i]; return [b.x - this.px[i], b.z - this.pz[i]]; }

  /** Index of the body nearest (x, z) by surface distance. Stars count; the frame prefers what you are actually near. */
  nearest(x: number, z: number): number {
    let best = 0, bd = Infinity;
    for (const b of this.det.bodies) { const d = surfaceGu(b, x, z); if (d < bd) { bd = d; best = b.idx; } }
    return best;
  }

  /** Re-picks the frame body for a player at (x, z), or holds body `pin` when one is given (a gate's star, ISL-145). Positions stay continuous; only velocities change reference. */
  updateFrame(x: number, z: number, pin = -1): boolean {
    if (pin >= 0) { if (pin === this.frame) return false; this.setFrame(pin); return true; }
    const n = this.nearest(x, z); if (n === this.frame) return false;
    const cur = this.det.bodies[this.frame], nb = this.det.bodies[n];
    if (surfaceGu(nb, x, z) > surfaceGu(cur, x, z) * FRAME_HYSTERESIS && surfaceGu(cur, x, z) > 0) return false;
    this.setFrame(n);
    return true;
  }
  setFrame(n: number): void {
    const cur = this.det.bodies[this.frame], nb = this.det.bodies[n];
    this.ax += nb.x - cur.x; this.az += nb.z - cur.z; this.frame = n;
  }

  /** Floating origin: arena coordinates all move by (dx, dz). Bodies move now; the arena moves its own entities. */
  shift(dx: number, dz: number): void {
    this.ax += dx; this.az += dz; this.shiftX += dx; this.shiftZ += dz;
    for (let i = 0; i < this.det.bodies.length; i++) { const b = this.det.bodies[i]; b.x += dx; b.z += dz; this.px[i] += dx; this.pz[i] += dz; }
  }

  /** Where the player is, as the save records it: an offset from the frame body (real orbits move bodies while docked). */
  savePos(x: number, z: number): { pos: { x: number; z: number }; frame: string } {
    const f = this.frameBody; return { pos: { x: x - f.x, z: z - f.z }, frame: f.id };
  }

  /** Star position in the arena (bodies[0] is the primary). */
  get star(): RealGameBody { return this.det.bodies[0]; }
  starDistGu(x: number, z: number): number { return Math.hypot(x - this.star.x, z - this.star.z); }

  /** Jump limit (gu from the star): outside twice the star's drop-out zone, so the drive spools in open space. */
  jumpLimit(): number {
    const s = this.star; return 2 * Math.max(kmToGu(ASTRO.cruiseArriveKm), s.radius * ASTRO.cruiseArriveRadii);
  }

  zoneAt(x: number, z: number): Zone { return zoneOf(this.det, x - this.star.x, z - this.star.z); }

  /** The belt the point (x, z) lies in, if any, and how dense it is there (0..1: gaps are empty, edges thin out). */
  beltAt(x: number, z: number): { belt: Belt; density: number } | null {
    for (const gb of this.det.belts) {
      const b = gb.belt, parent = this.det.bodies[gb.parentIdx];
      const isRing = b.kind === 'ring', isTrojan = b.kind === 'trojan';
      const host = isTrojan ? this.star : parent;
      const dx = x - host.x, dz = z - host.z, d = Math.hypot(dx, dz);
      const r = isRing ? guToKm(d) : guToAu(d);
      if (!inBelt(b, r)) continue;
      if (isTrojan && b.arc) {
        const ga = Math.atan2(parent.z - host.z, parent.x - host.x), a = Math.atan2(dz, dx);
        let off = a - ga - b.arc.offset; off = Math.atan2(Math.sin(off), Math.cos(off));
        if (Math.abs(off) > b.arc.halfAngle) continue;
      }
      const span = b.outer - b.inner, edge = Math.min(r - b.inner, b.outer - r) / (span * 0.5);
      const density = Math.min(1, 0.25 + edge) * (b.kind === 'main' || isRing ? 1 : b.kind === 'trojan' ? 0.8 : b.kind === 'kuiper' ? 0.5 : 0.3);
      return { belt: b, density };
    }
    return null;
  }

  /** Gravity wells for the cruise drive, in km in the arena frame. Mining patches and wrecks are not wells. */
  wells(): Well[] {
    const out: Well[] = [];
    for (const b of this.det.bodies) {
      if (b.kind === 'field' || b.kind === 'derelict') continue;
      out.push({ id: b.id, pos: [b.x * KM_PER_GU, b.z * KM_PER_GU], radiusKm: b.kind === 'station' ? b.radius * KM_PER_GU : b.radiusKm,
        massE: b.massE, lock: b.kind === 'station' });
    }
    return out;
  }

  /** A destination that is not a well (a mining patch, a wreck): arrive at its centre or hull. */
  destWell(b: RealGameBody): Well {
    return { id: b.id, pos: [b.x * KM_PER_GU, b.z * KM_PER_GU], radiusKm: b.kind === 'derelict' ? b.radius * KM_PER_GU : 0, massE: 0 };
  }

  /** Starts the drive for the player at (x, z). Returns the refusal event, if any. */
  engage(x: number, z: number, hostileKm: number): CruiseEvent {
    this.cruise = { ...this.cruise, pos: [x * KM_PER_GU, z * KM_PER_GU] };
    const r = engage(this.cruise, { wells: this.wells(), dest: null, heading: [1, 0], hostileKm });
    this.cruise = r.state; return r.event;
  }
  stop(): void { this.cruise = disengage(this.cruise); }
  get cruising(): boolean { return this.cruise.mode !== 'off'; }

  /**
   * One cruise step for a player at (x, z) heading `rot`, toward `dest` (a body, or null to fly the heading).
   * Returns the displacement in gu and the event (arrival, drop-out).
   */
  step(x: number, z: number, rot: number, dest: RealGameBody | null, hostileKm: number, dt: number): { dx: number; dz: number; event: CruiseEvent } {
    const wells = this.wells();
    let destId = dest?.id ?? null;
    // A star is approached to a safe distance (the autopilot stops at 1.9 radii, clear of the heat), not to its surface.
    if (dest?.kind === 'star') { destId = `${dest.id}#approach`; wells.push({ id: destId, pos: [dest.x * KM_PER_GU, dest.z * KM_PER_GU], radiusKm: dest.radiusKm * STAR_APPROACH_RADII, massE: 0 }); }
    else if (dest && !wells.some(w => w.id === dest.id)) wells.push(this.destWell(dest));
    const env: CruiseEnv = { wells, dest: destId, heading: [Math.cos(rot), Math.sin(rot)], hostileKm };
    const from: [number, number] = [x * KM_PER_GU, z * KM_PER_GU];
    const r = cruiseStep({ ...this.cruise, pos: from }, env, dt);
    this.cruise = r.state;
    return { dx: kmToGu(r.state.pos[0] - from[0]), dz: kmToGu(r.state.pos[1] - from[1]), event: r.event };
  }

  /** Read-outs for the HUD and renderer. */
  view(x: number, z: number): RealView {
    const bz = this.beltAt(x, z);
    return { zone: this.zoneAt(x, z), starKm: guToKm(this.starDistGu(x, z)), belt: bz?.belt ?? null, beltDensity: bz?.density ?? 0, cruise: this.cruise, frame: this.frameBody };
  }
}
