// Hit-location damage (addendum A2): component zones laid out inside the hull, penetrating hits traced through them,
// magazine cook-off chains, crippling, and damage control. Energies are MJ (see penetration.ts); component hp is the
// MJ it takes to wreck it. Layout coordinates are in hull radii, ship frame: +x toward the bow, +y to port.
import type { Rng } from '../../core/rng';
import { Armour, ArmourSpec, Facing, facingOfLocal, obliquity, toLocal } from './armour';
import { DISABLED, ImpactResult, Munition, resolveImpact } from './penetration';

export type Zone = 'drive' | 'reactor' | 'magazine' | 'bridge' | 'hardpoint' | 'crew' | 'cargo' | 'radiator';
export const ZONES: readonly Zone[] = ['drive', 'reactor', 'magazine', 'bridge', 'hardpoint', 'crew', 'cargo', 'radiator'];

export interface ComponentSpec {
  zone: Zone;
  /** Centre in hull radii, ship frame. */
  x: number; y: number;
  /** Radius in hull radii. */
  r: number;
  /** MJ to destroy. */
  hp: number;
  /** Magazines: stored chemical energy that can cook off, MJ. */
  ammoMJ?: number;
}

export class Component {
  readonly spec: ComponentSpec;
  readonly zone: Zone;
  hp: number;
  readonly maxHp: number;
  /** Seconds left disabled by EMP. */
  disabledFor = 0;
  /** Magazines: chemical energy still stored, MJ. */
  ammoMJ: number;
  /** Magazines: already cooked off. */
  cookedOff = false;
  constructor(spec: ComponentSpec) {
    this.spec = spec; this.zone = spec.zone; this.hp = this.maxHp = Math.max(1e-6, spec.hp); this.ammoMJ = spec.ammoMJ ?? 0;
  }
  get destroyed(): boolean { return this.hp <= 0; }
  /** Working: not destroyed and not disabled by EMP. */
  get functional(): boolean { return this.hp > 0 && this.disabledFor <= 0; }
  /** 0..1 performance: hp fraction, 0 when not functional. */
  get efficiency(): number { return this.functional ? this.hp / this.maxHp : 0; }
  /** Apply damage, returning the amount actually absorbed (hp cannot go below 0). */
  damage(mj: number): number { const d = Math.min(this.hp, Math.max(0, mj)); this.hp -= d; return d; }
}

export interface LayoutOptions { hardpoints?: number; magazines?: number; radiators?: number; magazineMJ?: number; scale?: number }

/**
 * Standard warship layout: bridge forward, crew behind it, reactor amidships, magazines either side aft of the reactor,
 * drive at the stern, cargo either side amidships, hardpoints and radiators on the flanks. `scale` multiplies all hp.
 */
export function standardLayout(o: LayoutOptions = {}): ComponentSpec[] {
  const k = o.scale ?? 1, hpN = o.hardpoints ?? 2, magN = o.magazines ?? 2, radN = o.radiators ?? 2, mag = o.magazineMJ ?? 40;
  const out: ComponentSpec[] = [
    { zone: 'bridge', x: 0.62, y: 0, r: 0.22, hp: 4 * k },
    { zone: 'crew', x: 0.3, y: 0, r: 0.24, hp: 5 * k },
    { zone: 'reactor', x: 0, y: 0, r: 0.26, hp: 10 * k },
    { zone: 'drive', x: -0.72, y: 0, r: 0.26, hp: 8 * k },
    { zone: 'cargo', x: 0.1, y: 0.5, r: 0.22, hp: 6 * k },
    { zone: 'cargo', x: 0.1, y: -0.5, r: 0.22, hp: 6 * k },
  ];
  for (let i = 0; i < magN; i++) out.push({ zone: 'magazine', x: -0.32, y: (i % 2 ? -1 : 1) * (0.3 + 0.12 * (i >> 1)), r: 0.16, hp: 3 * k, ammoMJ: mag });
  for (let i = 0; i < hpN; i++) out.push({ zone: 'hardpoint', x: 0.45 - 0.35 * (i >> 1), y: (i % 2 ? -1 : 1) * 0.78, r: 0.16, hp: 4 * k });
  for (let i = 0; i < radN; i++) out.push({ zone: 'radiator', x: -0.45, y: (i % 2 ? -1 : 1) * 0.85, r: 0.14, hp: 2 * k });
  return out;
}

export interface CombatShipSpec {
  armour: ArmourSpec;
  /** Defaults to standardLayout(). */
  layout?: ComponentSpec[];
  /** Hull structure points (MJ). */
  structure: number;
}

/** What one hit did (reused; copy what you need). */
export class HitReport {
  facing: Facing = 0;
  readonly impact = new ImpactResult();
  /** Components struck, in order along the shot line (indices into ship.components). */
  readonly struck: number[] = [];
  cookOffs = 0;
  cookOffMJ = 0;
  /** Structure damage applied in total (impact + cook-offs + exit energy), MJ. */
  structureMJ = 0;
  reset(): this { this.facing = 0; this.struck.length = 0; this.cookOffs = 0; this.cookOffMJ = 0; this.structureMJ = 0; return this; }
}

/** Fraction of a component's absorbed damage that rolls a cook-off per MJ ratio (magazines). */
export const COOKOFF_CHANCE = 0.6;
/** Cook-off blast radius in hull radii. */
export const COOKOFF_RADIUS = 0.7;
const MAX_STRUCK = 32;

/** Combat state of one ship: armour, components, structure. Pure data + rules; position comes from the caller. */
export class CombatShip {
  readonly armour: Armour;
  readonly components: Component[];
  structure: number;
  readonly maxStructure: number;
  private readonly hitT = new Float64Array(MAX_STRUCK);
  private readonly hitI = new Int32Array(MAX_STRUCK);
  private readonly queue: number[] = [];
  private readonly loc = new Float64Array(2);

  constructor(spec: CombatShipSpec) {
    this.armour = new Armour(spec.armour);
    this.components = (spec.layout ?? standardLayout()).slice(0, MAX_STRUCK).map(c => new Component(c));
    this.structure = this.maxStructure = spec.structure;
  }

  get destroyed(): boolean { return this.structure <= 0; }
  private allDown(z: Zone): boolean {
    let any = false;
    for (const c of this.components) if (c.zone === z) { any = true; if (c.functional) return false; }
    return any;
  }
  /** Power is out: every reactor is down. */
  get powerless(): boolean { return this.allDown('reactor'); }
  /** No working drive (or no power). */
  get mobilityKill(): boolean { return this.allDown('drive') || this.powerless; }
  /** No working hardpoint (or no power). */
  get firepowerKill(): boolean { return this.allDown('hardpoint') || this.powerless; }
  /** Alive but unable to manoeuvre or fight: drifting, boardable (design 8.2). */
  get crippled(): boolean { return !this.destroyed && (this.mobilityKill || this.firepowerKill); }
  /** Mean efficiency of components in a zone (0 if none). */
  zoneEfficiency(z: Zone): number {
    let s = 0, n = 0;
    for (const c of this.components) if (c.zone === z) { s += c.efficiency; n++; }
    return n ? s / n : 0;
  }

  /**
   * Resolve a round against this ship. `ox, oy` is the hit point relative to the ship centre and `rvx, rvy` the
   * round's velocity relative to the ship, both world frame; `angle` is the ship heading.
   * Units of the offsets/velocity only need to be consistent (game units are fine): only directions are used.
   */
  hit(m: Munition, ox: number, oy: number, rvx: number, rvy: number, angle: number, rng: Rng, out: HitReport = new HitReport()): HitReport {
    out.reset();
    const l = toLocal(angle, ox, oy, this.loc);
    const lx = l[0], ly = l[1];
    const f = facingOfLocal(lx, ly);
    out.facing = f;
    const imp = resolveImpact(m, this.armour, f, obliquity(ox, oy, rvx, rvy), rng, out.impact);
    let structure = imp.structureMJ;
    toLocal(angle, rvx, rvy, this.loc);
    let dx = this.loc[0], dy = this.loc[1];
    const dl = Math.hypot(dx, dy);
    // Entry point on the unit hull circle; direction inward (a zero-velocity hit heads for the centre).
    const el = Math.hypot(lx, ly) || 1, ex = lx / el, ey = ly / el;
    if (dl > 0) { dx /= dl; dy /= dl; } else { dx = -ex; dy = -ey; }
    if (imp.outcome === DISABLED) {
      this.trace(ex, ey, dx, dy, out);
      for (const i of out.struck) { const c = this.components[i]; c.disabledFor = Math.max(c.disabledFor, imp.empSeconds); }
    } else if (imp.interiorMJ > 0) {
      structure += this.penetrate(ex, ey, dx, dy, imp.interiorMJ, rng, out);
    }
    this.structure -= structure;
    out.structureMJ += structure;
    return out;
  }

  /** Components along the ray from (ex, ey) in direction (dx, dy) within the hull diameter, sorted near to far. */
  private trace(ex: number, ey: number, dx: number, dy: number, out: HitReport): number {
    let n = 0;
    for (let i = 0; i < this.components.length; i++) {
      const s = this.components[i].spec;
      const fx = ex - s.x, fy = ey - s.y;
      const b = fx * dx + fy * dy, c = fx * fx + fy * fy - s.r * s.r;
      let t: number;
      if (c <= 0) t = 0;
      else { const disc = b * b - c; if (b >= 0 || disc < 0) continue; t = -b - Math.sqrt(disc); }
      if (t > 2) continue;
      // insertion sort (stable: equal t keeps index order)
      let j = n++;
      while (j > 0 && this.hitT[j - 1] > t) { this.hitT[j] = this.hitT[j - 1]; this.hitI[j] = this.hitI[j - 1]; j--; }
      this.hitT[j] = t; this.hitI[j] = i;
    }
    for (let k = 0; k < n; k++) out.struck.push(this.hitI[k]);
    return n;
  }

  /** Deposit interior energy front to back; each component absorbs up to its remaining hp. Returns energy left for structure. */
  private penetrate(ex: number, ey: number, dx: number, dy: number, mj: number, rng: Rng, out: HitReport): number {
    const n = this.trace(ex, ey, dx, dy, out);
    let left = mj;
    const q = this.queue; q.length = 0;
    for (let k = 0; k < n && left > 0; k++) {
      const c = this.components[out.struck[k]];
      const before = c.hp;
      const d = c.damage(left);
      // A wrecked component still soaks some energy: shots do not sail through empty compartments for free.
      left -= Math.max(d, Math.min(left, c.maxHp * 0.25));
      if (c.zone === 'magazine' && this.rollCookOff(c, d, before, rng)) q.push(out.struck[k]);
    }
    this.chain(rng, out);
    return left;
  }

  private rollCookOff(c: Component, dealt: number, before: number, rng: Rng): boolean {
    if (c.cookedOff || c.ammoMJ <= 0 || dealt <= 0) return false;
    const p = c.hp <= 0 ? 1 : Math.min(1, COOKOFF_CHANCE * dealt / Math.max(1e-9, before));
    return rng.next() < p;
  }

  /** Process queued cook-offs: each releases its ammo, wrecks its magazine and blasts neighbours, which may chain. */
  private chain(rng: Rng, out: HitReport): void {
    const q = this.queue;
    for (let qi = 0; qi < q.length; qi++) {
      const m = this.components[q[qi]];
      if (m.cookedOff) continue;
      const e = m.ammoMJ;
      m.cookedOff = true; m.ammoMJ = 0; m.hp = 0;
      out.cookOffs++; out.cookOffMJ += e;
      this.structure -= e * 0.5; out.structureMJ += e * 0.5;
      for (let i = 0; i < this.components.length; i++) {
        const c = this.components[i];
        if (c === m || c.hp <= 0) continue;
        const d = Math.hypot(c.spec.x - m.spec.x, c.spec.y - m.spec.y) - c.spec.r;
        if (d > COOKOFF_RADIUS) continue;
        const before = c.hp;
        const dealt = c.damage(e * 0.5 / (1 + (d * d) / (0.3 * 0.3)));
        if (c.zone === 'magazine' && this.rollCookOff(c, dealt, before, rng)) q.push(i);
      }
    }
    q.length = 0;
  }

  /** Damage one component directly (overheating, boarding, scripted events). May cook off a magazine. */
  damageComponent(i: number, mj: number, rng: Rng, out: HitReport = new HitReport()): HitReport {
    out.reset();
    const c = this.components[i];
    if (!c) return out;
    const before = c.hp, d = c.damage(mj);
    out.struck.push(i);
    if (c.zone === 'magazine' && this.rollCookOff(c, d, before, rng)) { this.queue.length = 0; this.queue.push(i); this.chain(rng, out); }
    return out;
  }

  /**
   * Damage control for dt seconds: `rateMJ` per second (scaled by `crewFactor`, e.g. CrewState.repairFactor and crew
   * zone efficiency) goes to the most damaged surviving component first; wrecked components and cooked magazines stay down.
   * Also counts down EMP timers. Returns MJ repaired.
   */
  repair(dt: number, rateMJ: number, crewFactor = 1): number {
    for (const c of this.components) if (c.disabledFor > 0) c.disabledFor = Math.max(0, c.disabledFor - dt);
    let budget = Math.max(0, rateMJ * crewFactor * dt), done = 0;
    while (budget > 1e-12) {
      let best: Component | null = null, frac = 1;
      for (const c of this.components) {
        if (c.hp <= 0 || c.cookedOff || c.hp >= c.maxHp) continue;
        const f = c.hp / c.maxHp;
        if (f < frac) { frac = f; best = c; }
      }
      if (!best) break;
      const add = Math.min(budget, best.maxHp - best.hp);
      best.hp += add; budget -= add; done += add;
    }
    return done;
  }
}
