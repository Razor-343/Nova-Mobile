// The flown interstellar drive (ISL-145, Addendum E2). It is a piece of flying, not a menu:
//  - the pilot picks a target star (galaxy map or interstellar planner) and flies out of the system;
//  - the drive only engages past the habitable zone's outer edge and outside every world's mass lock (jumpGates.ts driveBlock),
//    with heat-sink room to spare;
//  - the spool charges while the nose is held on the target star's bearing and bleeds away twice as fast off it, and it heats the
//    ship's own thermal system (an overheating ship aborts);
//  - fully charged, the trip departs (interstellar.ts depart, flown) and the ship is in the drive bubble: a small space it can fly
//    in at low speed while the trip runs on the galaxy clock, the stars shifting with real parallax and the target brightening.
// Arrival puts the ship at the destination's edge, past its habitable zone (jumpGates.ts arrivalPoint). Rules only: the arena
// steps these, the UI draws them. Figures are SUPERCRUISE parameters (docs/research/interstellar.md, "The flown drive").
import { SUPERCRUISE, LY } from '../../content/data/interstellar';
import { angDiff, clamp } from '../../core/util';
import { wallNow } from '../clock';
import type { ThermalSystem } from '../combat/heat';
import { P } from './state';
import { galaxy, type Body, type SysDetail, type Sys } from './galaxy';
import { driveBlock } from './jumpGates';
import { depart, here, placeOf, quote, shownName, tripProgress, type PlaceRef, type Result, type Zone } from './interstellar';
import { galaxySize, isScaled, neighbourSectors, sectorAtPoint, sectorSystems } from './galaxyScale';
import { darkSystem, darkSystemsNear } from './darkSystems';
import { starOf } from './starView';

/** What the spool needs from the arena. `det` is null while adrift in deep space (no system to leave). */
export interface DriveCtx { det: SysDetail | null; bodies: readonly Body[]; x: number; z: number; rot: number; star: { x: number; z: number }; thermal: ThermalSystem; zone: Zone | null }
export type SpoolEvent = { event: 'engaged' | 'aborted'; msg: string } | null;

const DEG = Math.PI / 180;

export class DriveSpool {
  target: PlaceRef | null = null;
  /** 0..1 */
  charge = 0;
  spooling = false;

  /** Sets (or clears) the drive target; a spool in progress stops. */
  setTarget(ref: PlaceRef | null): void { this.target = ref; this.stop(); }
  stop(): void { this.spooling = false; this.charge = 0; }
  /** Bearing (radians, galaxy map frame = arena x/z) from where the ship is to the target star, or null without a target. */
  bearing(): number | null {
    const a = placeOf(here()), b = this.target ? placeOf(this.target) : null;
    return a && b && (a.x !== b.x || a.y !== b.y) ? Math.atan2(b.y - a.y, b.x - a.x) : null;
  }
  /** Whether a nose at `rot` is on the target's bearing within SUPERCRUISE.alignDeg. */
  aligned(rot: number): boolean { const br = this.bearing(); return br !== null && Math.abs(angDiff(rot, br)) <= SUPERCRUISE.alignDeg * DEG; }
  targetName(): string { return this.target ? shownName(this.target) : ''; }

  /** Why the drive cannot spool here and now, or ''. The reason says what to do. */
  block(c: DriveCtx): string {
    if (P.trip) return 'A trip is already under way';
    if (!this.target || !placeOf(this.target)) return 'No drive target: pick a star on the galaxy map';
    if (c.det && !P.deep) { const b = driveBlock(c.det, c.bodies, c.x, c.z, c.star); if (b) return b; }
    if (c.thermal.load >= SUPERCRUISE.abortLoad) return 'Heat sinks saturated: let the ship cool before spooling the drive';
    const q = quote('supercruise', this.target, c.zone, wallNow(), true);
    return q.ok ? '' : q.why;
  }
  /** The pilot's DRIVE command: starts the spool, or cancels one in progress. */
  engage(c: DriveCtx): Result {
    if (this.spooling) { this.stop(); return { ok: false, msg: 'Drive spool cancelled' }; }
    const b = this.block(c); if (b) return { ok: false, msg: b };
    this.spooling = true; this.charge = 0;
    return { ok: true, msg: `Spooling the interstellar drive: hold the nose on ${this.targetName()}` };
  }
  /** One step of the spool. Heats the ship, charges while aligned, departs when full; aborts when the way out closes or the ship overheats. */
  step(c: DriveCtx, dt: number): SpoolEvent {
    if (!this.spooling) return null;
    const b = this.block(c); if (b) { this.stop(); return { event: 'aborted', msg: `Drive spool aborted: ${b}` }; }
    c.thermal.heat += SUPERCRUISE.spoolHeat * c.thermal.spec.sinkCapacity * dt;
    if (c.thermal.load >= SUPERCRUISE.abortLoad) { this.stop(); return { event: 'aborted', msg: 'Drive spool aborted: heat sinks saturated' }; }
    this.charge = clamp(this.charge + (this.aligned(c.rot) ? 1 : -2) * dt / SUPERCRUISE.spoolS, 0, 1);
    if (this.charge < 1) return null;
    const to = this.target!, r = depart(quote('supercruise', to, c.zone, wallNow(), true), true);
    this.stop(); if (r.ok) this.target = null;
    return { event: r.ok ? 'engaged' : 'aborted', msg: r.msg };
  }
}

/** The drive bubble: the little space a ship flies in during transit (arena-local units, centred on the bubble). */
export class DriveBubble {
  x = 0; z = 0; vx = 0; vz = 0; rot = 0;
  reset(rot: number): void { this.x = this.z = this.vx = this.vz = 0; this.rot = rot; }
  /** Stick (jx, jy, jmag) flies the ship at up to SUPERCRUISE.bubbleSpeed; the bubble wall stops it. */
  step(inp: { jx: number; jy: number; jmag: number }, dt: number): void {
    const want = inp.jmag > 0.15 ? Math.min(1, inp.jmag) * SUPERCRUISE.bubbleSpeed : 0, a = Math.atan2(inp.jy, inp.jx);   // numerics: the arena's stick dead zone
    if (want > 0) this.rot += angDiff(this.rot, a) * Math.min(1, dt * 4);
    const k = Math.min(1, dt * 2), tx = want ? Math.cos(this.rot) * want : 0, tz = want ? Math.sin(this.rot) * want : 0;
    this.vx += (tx - this.vx) * k; this.vz += (tz - this.vz) * k;
    this.x += this.vx * dt; this.z += this.vz * dt;
    const r = Math.hypot(this.x, this.z), R = SUPERCRUISE.bubbleRadius;
    if (r > R) { this.x *= R / r; this.z *= R / r; const n = (this.vx * this.x + this.vz * this.z) / (R * R); if (n > 0) { this.vx -= n * this.x; this.vz -= n * this.z; } }
  }
}

/** Where a flown transit is (galaxy map units), how far it has to go and the bearing it flies, for the bubble's starfield. */
export interface TransitView { x: number; y: number; bearing: number; progress: number; leftLy: number; fromName: string; toName: string; to: PlaceRef }
export function transitView(now = wallNow()): TransitView | null {
  const t = P?.trip; if (!t || t.mode !== 'supercruise') return null;
  const a = placeOf(t.from), b = placeOf(t.to); if (!a || !b) return null;
  const f = tripProgress(t, now);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, bearing: Math.atan2(b.y - a.y, b.x - a.x), progress: f, leftLy: t.ly * (1 - f), fromName: shownName(t.from), toName: shownName(t.to), to: t.to };
}
/** A star seen from the bubble: its offset from the ship in light-years (galaxy frame) and how bright it is at the source. */
export interface BubbleStar { id: number; dx: number; dy: number; heat: number; color: number; target: boolean }
/** The lane and charted dark systems within `ly` of a galaxy point: what the bubble's parallax field is drawn from. */
export function starsAround(x: number, y: number, ly: number, target: PlaceRef | null): BubbleStar[] {
  const near: Sys[] = [];
  if (!isScaled(galaxySize())) { const g = galaxy(); for (let i = 0; i < g.length; i++) near.push(g[i]); }
  else { const si = sectorAtPoint(x, y); if (si >= 0) for (const n of [si, ...neighbourSectors(si)]) near.push(...sectorSystems(n)); }
  for (const id of darkSystemsNear(x, y, ly)) { const d = darkSystem(id); if (d) near.push(d); }
  const out: BubbleStar[] = [], tid = target?.k === 'sys' ? target.id : -1;
  for (const s of near) {
    const dx = (s.x - x) * LY.perUnit, dy = (s.y - y) * LY.perUnit;
    if (dx * dx + dy * dy > ly * ly && s.id !== tid) continue;
    const v = starOf(s); out.push({ id: s.id, dx, dy, heat: v.heat, color: v.color, target: s.id === tid });
  }
  return out;
}
