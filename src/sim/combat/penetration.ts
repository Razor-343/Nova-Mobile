// Penetration and terminal effects (addendum A2, A4). Works in REAL units (kg, m/s, mm, MJ) so it can be fitted to
// the research tables; callers convert game-unit speeds with `realSpeed` (content/scale.ts SPEED_SCALE).
//
// Kinetic rounds use a De Marre-style relation: the steel thickness b a round defeats at normal incidence is
//   b = (v * sqrt(m) / (K * d^0.75))^(1/0.7)       (b and d in decimetres, m in kg, v in m/s, K ~ 2400 for steel)
// scaled by the ammo's relative `penetration` factor. Armour presents t / cos(theta) times its material resistance.
// Other warhead kinds use the effect models below. All randomness comes from the Rng passed in.
import type { Rng } from '../../core/rng';
import type { AmmoKind, AmmoRecord } from '../../content/schema';
import { SPEED_SCALE } from '../../content/scale';
import { Armour, Facing, REACTIVE_VS_HEAT, REACTIVE_VS_KINETIC } from './armour';

/** Terminal effect model, derived from the ammo record's `warhead`, `fuze` and `kind` (see `effectOf`). */
export type EffectKind = 'kinetic' | 'he' | 'heat' | 'airburst' | 'flechette' | 'emp' | 'frangible' | 'fragment' | 'inert';
export const EFFECT_KINDS: readonly EffectKind[] = ['kinetic', 'he', 'heat', 'airburst', 'flechette', 'emp', 'frangible', 'fragment', 'inert'];

/** Ammo records as the combat sim reads them (all ISL-30 combat fields are optional). */
export type CombatAmmo = Pick<AmmoRecord, 'kind' | 'massKg' | 'velocityFactor' | 'penetration' | 'calibreMm'>
  & Partial<Pick<AmmoRecord, 'warhead' | 'fuze' | 'fillKg' | 'refCalibreMm' | 'armourMult' | 'tracer'>>;

/** Default effect for an ammo `kind` when the record names no warhead. */
export function defaultEffect(kind: AmmoKind): EffectKind {
  switch (kind) {
    case 'kinetic': return 'kinetic';
    case 'explosive': return 'he';
    case 'fuzed': return 'airburst';
    case 'special': return 'kinetic'; // tracer, frangible, practice: plain (weak) kinetic rounds by their penetration
    case 'payload': return 'he';
  }
}

/** Warheads below this fill (kg) on a proximity/airburst/programmable fuze burst as fragment showers; larger ones are blast. */
export const AIRBURST_MAX_FILL_KG = 5;
/** Fusion warheads: blast energy per round, MJ (content gives no fill for them). */
export const FUSION_MJ = 20000;

/** Terminal effect of an ammo record: warhead first, then fuze, then kind. */
export function effectOf(a: CombatAmmo): EffectKind {
  const w = a.warhead, burst = a.fuze === 'proximity' || a.fuze === 'airburst' || a.fuze === 'programmable';
  switch (w) {
    case 'shaped': return 'heat';
    case 'emp': return 'emp';
    case 'chaff': return 'inert';
    case 'kkv': return 'kinetic';
    case 'fusion': return 'he';
    case 'fragmenting': case 'blastfrag': case 'incendiary': case 'cluster':
      if (w === 'fragmenting' && a.kind === 'special') return 'flechette';
      return burst && (a.fillKg ?? 0) < AIRBURST_MAX_FILL_KG ? 'airburst' : 'he';
    default: return defaultEffect(a.kind);
  }
}

/** Default explosive fill as a fraction of round mass when the record gives none. */
const FILL_FRACTION: Readonly<Record<EffectKind, number>> = {
  kinetic: 0, he: 0.12, heat: 0.15, airburst: 0.08, flechette: 0, emp: 0.05, frangible: 0, fragment: 0, inert: 0,
};

/** One round arriving at a target, in real units. */
export interface Munition {
  effect: EffectKind;
  massKg: number;
  /** Impact speed relative to the target, m/s. */
  speedMps: number;
  calibreMm: number;
  /** Relative penetration factor (AmmoRecord.penetration, 1 = ball). */
  penetration: number;
  fillKg: number;
  /** Effectiveness per armour material (AmmoRecord.armourMult); absent = the sim's material table. */
  armourMult?: AmmoRecord['armourMult'];
}

/**
 * Build a Munition from an ammo record, the impact speed (real m/s) and the calibre it was fired from (default: the
 * ammo's smallest fit). Mass and fill scale with (calibre / refCalibreMm)^3 when the record gives a reference calibre.
 */
export function munitionFromAmmo(ammo: CombatAmmo, speedMps: number, calibreMm = ammo.calibreMm[0]): Munition {
  const effect = effectOf(ammo);
  const k = ammo.refCalibreMm ? Math.pow(calibreMm / ammo.refCalibreMm, 3) : 1;
  const massKg = ammo.massKg * k;
  let fillKg = ammo.fillKg !== undefined ? ammo.fillKg * k : massKg * FILL_FRACTION[effect];
  if (ammo.warhead === 'fusion' && !(fillKg > 0)) fillKg = FUSION_MJ / HE_MJ_PER_KG;
  return { effect, massKg, speedMps, calibreMm, penetration: ammo.penetration, fillKg, armourMult: ammo.armourMult };
}

/** Round mass (kg) at a calibre, honouring refCalibreMm scaling. */
export const roundMassKg = (ammo: CombatAmmo, calibreMm: number): number =>
  ammo.massKg * (ammo.refCalibreMm ? Math.pow(calibreMm / ammo.refCalibreMm, 3) : 1);

/** Convert a game-unit speed (gu/s) to real m/s. */
export const realSpeed = (gameSpeed: number): number => gameSpeed / SPEED_SCALE;

/** De Marre coefficient for rolled steel (m/s, dm, kg). */
export const DE_MARRE_K = 2400;
/** Chemical energy of explosive fill, MJ/kg (TNT ~4.2-4.6). */
export const HE_MJ_PER_KG = 4.6;
/** Shaped-charge jets penetrate about this many charge diameters of steel. */
export const HEAT_CALIBRES = 5;
/** Ablation scale: mm of steel-like plate removed per MJ absorbed. */
export const ABLATE_MM_PER_MJ = 2;
/** Base EMP disable time, seconds, for a 40 mm round. */
export const EMP_BASE_S = 3;

/** Steel thickness (mm, normal incidence) a kinetic penetrator defeats. 0 for non-positive inputs. */
export function deMarrePenetrationMm(massKg: number, speedMps: number, calibreMm: number, factor = 1): number {
  if (!(massKg > 0 && speedMps > 0 && calibreMm > 0 && factor > 0)) return 0;
  const d = calibreMm / 100; // mm -> dm
  const b = Math.pow(speedMps * Math.sqrt(massKg) / (DE_MARRE_K * Math.pow(d, 0.75)), 1 / 0.7);
  return b * 100 * factor;
}

/** Kinetic energy, MJ. */
export const kineticMJ = (massKg: number, speedMps: number): number => 0.5 * massKg * speedMps * speedMps * 1e-6;

/** Impact outcome codes. */
export const STOPPED = 0, PENETRATED = 1, RICOCHET = 2, SURFACE = 3, DISABLED = 4;

/** Result of one impact. Reuse one instance per caller; `resolveImpact` overwrites every field. */
export class ImpactResult {
  outcome = STOPPED;
  /** Steel-equivalent penetration of the round after reactive tiles (mm). */
  penetrationMm = 0;
  /** Steel-equivalent thickness presented: t / cos(theta) * material resistance (mm). */
  effectiveMm = 0;
  /** Energy carried past the armour into the components behind it, MJ. */
  interiorMJ = 0;
  /** Energy applied to the hull structure (surface, spall and blast), MJ. */
  structureMJ = 0;
  /** Plate removed from the struck facing, mm. */
  ablatedMm = 0;
  /** Seconds the struck components are disabled by EMP. */
  empSeconds = 0;
  /** A reactive tile fired. */
  tileUsed = false;
  get penetrated(): boolean { return this.outcome === PENETRATED; }
  get ricochet(): boolean { return this.outcome === RICOCHET; }
  reset(): this {
    this.outcome = STOPPED; this.penetrationMm = this.effectiveMm = this.interiorMJ = this.structureMJ = this.ablatedMm = this.empSeconds = 0;
    this.tileUsed = false;
    return this;
  }
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const MAX_OBLIQUITY = 88 * Math.PI / 180;

/**
 * Resistance of the struck material against this munition, relative to steel. With a content `armourMult` table the
 * ratio armourMult.steel / armourMult[material] is used (steel stays the De Marre anchor, content sets how the round
 * fares against each class); otherwise the sim's MATERIALS factor `base`.
 */
function resistance(m: Munition, a: Armour, base: number): number {
  const t = m.armourMult;
  if (!t) return base;
  const steel = t.steel ?? 1, mat = t[a.material] ?? steel;
  if (a.material === 'steel') return 1;
  if (!(mat > 0)) return Infinity;
  return steel > 0 ? steel / mat : Infinity;
}

function ablate(a: Armour, f: Facing, absorbedMJ: number, out: ImpactResult): void {
  out.ablatedMm = a.ablate(f, absorbedMJ * ABLATE_MM_PER_MJ * a.props.ablation);
}

/**
 * Resolve one round striking `facing` of `armour` at obliquity `theta` (radians from the normal, before sloping).
 * Mutates the armour (ablation, reactive tiles) and writes the result into `out`. Deterministic given `rng`.
 * Energy bookkeeping: interiorMJ + structureMJ never exceeds the round's kinetic plus chemical energy.
 */
export function resolveImpact(m: Munition, armour: Armour, facing: Facing, theta: number, rng: Rng, out: ImpactResult = new ImpactResult()): ImpactResult {
  out.reset();
  const th = Math.min(MAX_OBLIQUITY, Math.max(0, theta) + armour.slope[facing]);
  const cos = Math.cos(th), t = armour.mm[facing], p = armour.props;
  const ke = kineticMJ(m.massKg, m.speedMps), chem = m.fillKg * HE_MJ_PER_KG;
  switch (m.effect) {
    case 'kinetic': case 'frangible': case 'fragment': case 'flechette': {
      // Small, fast bodies are what Whipple shields are built for.
      const small = m.effect === 'fragment' || m.effect === 'flechette' || (m.massKg < 0.5 && m.speedMps > 2000);
      let pen = deMarrePenetrationMm(m.massKg, m.speedMps, m.calibreMm, m.penetration);
      if (m.effect === 'frangible') pen *= 0.3;
      if (m.effect === 'flechette') pen = Math.min(pen, 6 * m.penetration); // darts: lots of small holes
      if (t > 0 && m.effect === 'kinetic' && armour.tiles[facing] > 0 && rng.next() < 0.5 && armour.useTile(facing)) {
        pen *= 1 - REACTIVE_VS_KINETIC; out.tileUsed = true;
      }
      const eff = t / cos * resistance(m, armour, small ? p.fragment : p.kinetic);
      out.penetrationMm = pen; out.effectiveMm = eff;
      if (t <= 0) { out.outcome = PENETRATED; out.interiorMJ = ke * 0.8; out.structureMJ = ke * 0.2; return out; }
      // Ricochet: shallow hits glance off unless the round heavily overmatches the plate.
      const over = clamp01(pen / (t * p.kinetic) - 1);
      const crit = p.ricochetDeg + 15 * over;
      const pRic = m.effect === 'frangible' ? 0 : clamp01((th * 180 / Math.PI - crit) / 10 + 0.5);
      if (pRic > 0 && rng.next() < pRic) {
        out.outcome = RICOCHET; out.structureMJ = ke * 0.05 * cos;
        ablate(armour, facing, ke * 0.1, out);
        return out;
      }
      if (pen >= eff) {
        const r = eff / pen; // 0..1: fraction of the round's capacity used up by the plate
        out.outcome = PENETRATED;
        out.interiorMJ = ke * (1 - r) * 0.85;
        out.structureMJ = ke * (0.1 + 0.2 * r);
        ablate(armour, facing, ke * r, out);
      } else {
        const r = pen / eff;
        out.outcome = STOPPED;
        out.interiorMJ = r > 0.7 ? ke * 0.1 * r * r : 0; // spall behind a near-penetration
        out.structureMJ = ke * 0.3;
        ablate(armour, facing, ke * 0.6, out);
      }
      return out;
    }
    case 'he': {
      // Blast against the surface; only thin plate is breached. A little kinetic help from the casing (semi-AP).
      const blast = chem + ke;
      const breach = 12 * Math.cbrt(Math.max(0, m.fillKg)) * 10 + deMarrePenetrationMm(m.massKg, m.speedMps, m.calibreMm, m.penetration) * 0.3;
      const eff = t / cos * resistance(m, armour, p.blast);
      out.penetrationMm = breach; out.effectiveMm = eff;
      if (breach >= eff) {
        out.outcome = PENETRATED; out.interiorMJ = blast * 0.5; out.structureMJ = blast * 0.4;
        ablate(armour, facing, blast * 0.3, out);
      } else {
        out.outcome = SURFACE; out.interiorMJ = blast * 0.03; out.structureMJ = blast * 0.35 / p.blast;
        ablate(armour, facing, blast * 0.5, out);
      }
      return out;
    }
    case 'heat': {
      // Shaped-charge jet: penetration set by charge diameter, not impact speed; contact fuze, no ricochet below 80 deg.
      let pen = m.calibreMm * HEAT_CALIBRES * m.penetration;
      if (t > 0 && armour.tiles[facing] > 0 && armour.useTile(facing)) { pen *= 1 - REACTIVE_VS_HEAT; out.tileUsed = true; }
      const eff = t / cos * resistance(m, armour, p.chemical);
      out.penetrationMm = pen; out.effectiveMm = eff;
      if (th > 80 * Math.PI / 180 && t > 0) { out.outcome = RICOCHET; out.structureMJ = ke * 0.05; return out; }
      if (pen >= eff) {
        out.outcome = PENETRATED; out.interiorMJ = chem * 0.6 + ke * 0.5; out.structureMJ = chem * 0.2;
        ablate(armour, facing, chem * 0.2, out);
      } else {
        out.outcome = STOPPED; out.structureMJ = chem * 0.25 + ke * 0.3;
        ablate(armour, facing, chem * 0.4, out);
      }
      return out;
    }
    case 'airburst': {
      // Fuze fires beside the target: a cone of pellets plus a weak blast. Deadly to thin skins, scratches plate.
      const total = chem + ke, pellet = 4 * m.penetration;
      const eff = t * resistance(m, armour, p.fragment); // pellets arrive from every angle: no obliquity bonus
      out.penetrationMm = pellet; out.effectiveMm = eff;
      if (pellet >= eff) { out.outcome = PENETRATED; out.interiorMJ = total * 0.45; out.structureMJ = total * 0.35; }
      else { out.outcome = SURFACE; out.structureMJ = total * 0.12; ablate(armour, facing, total * 0.4, out); }
      return out;
    }
    case 'inert': return out; // chaff, dazzle: no terminal effect
    case 'emp': {
      // No structural damage; disables systems. Thick conductive plate screens part of the pulse.
      out.outcome = DISABLED;
      const screen = clamp01(t / 400);
      out.empSeconds = EMP_BASE_S * Math.min(8 / 3, Math.max(1 / 3, m.calibreMm / 40)) * (1 - 0.5 * screen);
      out.structureMJ = ke * 0.05;
      return out;
    }
  }
}
