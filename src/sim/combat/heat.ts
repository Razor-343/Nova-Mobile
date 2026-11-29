// Heat (addendum A2): per-weapon heat that drains into the ship's heat sinks, radiators that shed it to space
// (extended radiators shed more but make a bigger target), and overheating that first cuts rate of fire, then
// damages components. Heat is MJ, power MW (MJ/s).
import type { Rng } from '../../core/rng';
import type { WeaponFamily, WeaponRecord } from '../../content/schema';

export interface WeaponHeatSpec {
  /** Heat added per shot (or per second of beam), MJ. */
  heatPerShot: number;
  /** Thermal mass of the barrel / coils before it overheats, MJ. */
  capacity: number;
  /** Fraction of the weapon/sink load difference that flows into the ship sink per second. */
  conductance?: number;
}

/** Default waste heat per shot by family, MJ (used when a record has no heatPerShot), and shots of thermal mass. */
export const FAMILY_HEAT: Readonly<Record<WeaponFamily, { perShot: number; shots: number }>> = {
  pdc: { perShot: 0.02, shots: 600 }, autocannon: { perShot: 0.3, shots: 80 }, railgun: { perShot: 10, shots: 6 },
  coilgun: { perShot: 3, shots: 12 }, rocket: { perShot: 0.05, shots: 40 }, missile: { perShot: 0.1, shots: 20 },
  torpedo: { perShot: 0.5, shots: 8 }, laser: { perShot: 5, shots: 8 },
};

/** Heat spec for a weapon record: content `heatPerShot` is kJ (per second for beams); capacity is the family's shot count. */
export function weaponHeatSpec(w: Pick<WeaponRecord, 'family'> & Partial<Pick<WeaponRecord, 'heatPerShot'>>): WeaponHeatSpec {
  const d = FAMILY_HEAT[w.family];
  const per = w.heatPerShot !== undefined ? w.heatPerShot / 1000 : d.perShot;
  return { heatPerShot: per, capacity: Math.max(1e-6, per * d.shots) };
}

/** Load (heat / capacity) at which rate of fire starts to fall... */
export const THROTTLE_LOAD = 0.6;
/** ...and the multiplier reached at load 1. Above LOCKOUT_LOAD the weapon cannot fire. */
export const MIN_RATE_FACTOR = 0.25;
export const LOCKOUT_LOAD = 1.2;
/** MJ of component damage per second per unit of load above 1, per MJ of capacity. */
export const OVERHEAT_DAMAGE = 0.05;
/** Same for a weapon's own barrel / coils (they are small and fail fast). */
export const WEAPON_OVERHEAT_DAMAGE = 0.5;

/** Rate-of-fire multiplier for a heat load (0 = cold, 1 = at capacity). */
export function rateFactor(load: number): number {
  if (load <= THROTTLE_LOAD) return 1;
  if (load >= LOCKOUT_LOAD) return 0;
  if (load >= 1) return MIN_RATE_FACTOR;
  return 1 - (1 - MIN_RATE_FACTOR) * (load - THROTTLE_LOAD) / (1 - THROTTLE_LOAD);
}

export class WeaponHeat {
  heat = 0;
  readonly spec: WeaponHeatSpec;
  /** Index of the hardpoint component this weapon sits on (overheat damage goes there), or -1. */
  readonly component: number;
  constructor(spec: WeaponHeatSpec, component = -1) { this.spec = spec; this.component = component; }
  get load(): number { return this.heat / this.spec.capacity; }
  get rateFactor(): number { return rateFactor(this.load); }
  get canFire(): boolean { return this.load < LOCKOUT_LOAD; }
  /** Record one shot (or `n` shots / seconds of beam). */
  fired(n = 1): void { this.heat += this.spec.heatPerShot * n; }
}

export interface ThermalSpec {
  /** Ship heat-sink capacity, MJ. */
  sinkCapacity: number;
  /** Radiator rating retracted / extended, MW at full sink load. */
  radiatorRetracted: number;
  radiatorExtended: number;
  /** Constant heat from reactor and life support, MW. */
  baseLoad?: number;
  /** Drive heat at full throttle, MW. */
  driveHeat?: number;
  /** Hit-radius multiplier while radiators are extended (default 1.3). */
  extendedCrossSection?: number;
}

/** Damage the thermal step asks the caller to apply (reused; read before the next step). */
export class OverheatReport {
  /** MJ for a ship component chosen by the caller-supplied picker (or -1 = structure). */
  shipMJ = 0;
  shipComponent = -1;
  /** Per weapon: MJ of damage to that weapon's component this step. */
  readonly weaponMJ: number[] = [];
}

/** Ship thermal system. Radiators shed in proportion to sink load (a hotter radiator radiates more). */
export class ThermalSystem {
  heat = 0;
  extended = false;
  /** 0..1 radiator condition, set by the caller from radiator components (damaged radiators shed less). */
  radiatorEfficiency = 1;
  readonly spec: ThermalSpec;
  readonly weapons: WeaponHeat[] = [];
  readonly report = new OverheatReport();

  constructor(spec: ThermalSpec) { this.spec = spec; }

  addWeapon(w: WeaponHeat): number { this.weapons.push(w); this.report.weaponMJ.push(0); return this.weapons.length - 1; }

  get load(): number { return this.heat / this.spec.sinkCapacity; }
  /** Current radiator rating, MW at full load. */
  get radiatorMW(): number { return (this.extended ? this.spec.radiatorExtended : this.spec.radiatorRetracted) * this.radiatorEfficiency; }
  /** Multiplier on the ship's hit radius (extended radiators are a bigger target). */
  get crossSection(): number { return this.extended ? (this.spec.extendedCrossSection ?? 1.3) : 1; }
  /** Infra-red signature relative to a cold ship (feeds IR seekers): grows with sink load and drive output. */
  irSignature(throttle = 0): number { return 1 + 2 * this.load + 4 * Math.max(0, throttle) + (this.extended ? 1 : 0); }

  /**
   * Advance dt seconds at drive throttle 0..1. Weapon heat drains into the sink, the sink sheds through radiators,
   * and overheat damage is reported in `this.report` (the caller applies it, e.g. CombatShip.damageComponent).
   * `pickComponent` chooses the ship component that takes sink overheat damage (called only when overheating).
   */
  step(dt: number, throttle: number, rng: Rng, pickComponent?: (rng: Rng) => number): OverheatReport {
    const s = this.spec, r = this.report;
    this.heat += ((s.baseLoad ?? 0) + (s.driveHeat ?? 0) * Math.max(0, Math.min(1, throttle))) * dt;
    for (let i = 0; i < this.weapons.length; i++) {
      const w = this.weapons[i];
      const k = w.spec.conductance ?? 0.5;
      const flow = Math.max(0, (w.load - this.load) * w.spec.capacity * k * dt);
      const moved = Math.min(flow, w.heat);
      w.heat -= moved; this.heat += moved;
      r.weaponMJ[i] = w.load > 1 ? (w.load - 1) * w.spec.capacity * WEAPON_OVERHEAT_DAMAGE * dt : 0;
    }
    const shed = this.radiatorMW * Math.min(1.5, this.load) * dt;
    this.heat = Math.max(0, this.heat - shed);
    const over = this.load - 1;
    r.shipMJ = over > 0 ? over * s.sinkCapacity * OVERHEAT_DAMAGE * dt : 0;
    r.shipComponent = r.shipMJ > 0 && pickComponent ? pickComponent(rng) : -1;
    return r;
  }

  /** Dump heat into an expendable sink (a heat-sink module charge), MJ. */
  vent(mj: number): void { this.heat = Math.max(0, this.heat - Math.max(0, mj)); }
}

/** Equilibrium sink load for a steady heat input (MW) and radiator rating (MW), valid while it stays below 1.5. */
export const equilibriumLoad = (inputMW: number, radiatorMW: number): number => (radiatorMW > 0 ? inputMW / radiatorMW : Infinity);
