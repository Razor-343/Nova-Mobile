// Ammo balance matrix (addendum A7): every ammo type, fired from a weapon it fits, against each engagement class,
// scored with the arena's own combat model: hit probability from flight time, target evasion and dispersion (plus
// fuze radius), damage per hit from CombatShip.hit over randomised facings and obliquities, and rate of fire.
// Score = fraction of the target destroyed per second of fire. Deterministic (seeded).
import { AMMO, WEAPONS, metresToUnits, mpsToUnits } from '../../src/content';
import type { AmmoRecord, EngagementClass, WeaponRecord } from '../../src/content/schema';
import { ENGAGEMENT_CLASSES } from '../../src/content/schema';
import { SHIP } from '../../src/content/tables';
import { Rng } from '../../src/core/rng';
import { computeStats } from '../../src/sim/game/state';
import { BEAM_MJ_PER_POWER, LASER_PD_RETARGET, VACUUM_RANGE, ammoRecord, buildShipCombat, burnThroughMJ, laserPdCapable, missileSpecFor, weaponRecord } from '../../src/sim/game/arenaCombat';
import { fits } from '../../src/sim/ai/tactics';
import { HitReport } from '../../src/sim/combat/components';
import { HE_MJ_PER_KG, Munition, munitionFromAmmo } from '../../src/sim/combat/penetration';

interface ClassSpec { hull: string; mods: string[]; range: number; evasion: number; radius: number }
/** Representative targets: hull and fit, engagement range (gu), lateral acceleration it can dodge with (gu/s^2), radius (gu). */
export const CLASS_SPECS: Readonly<Record<EngagementClass, ClassSpec>> = {
  fighter: { hull: 'gnat', mods: [], range: 350, evasion: 300, radius: 6 },
  frigate: { hull: 'warden', mods: ['armor2'], range: 800, evasion: 100, radius: 22 },
  capital: { hull: 'tribune', mods: ['armor3', 'armor3'], range: 1400, evasion: 50, radius: 40 },
  swarm: { hull: '', mods: [], range: 250, evasion: 150, radius: 0.8 },
};

/** The weapon an ammo is scored from: the fitting weapon whose calibre is closest to the ammo's reference calibre. */
export function hostWeapon(a: AmmoRecord): WeaponRecord {
  const ref = a.refCalibreMm ?? a.calibreMm[0];
  const ws = WEAPONS.filter(w => fits(w, a)).sort((x, y) => Math.abs(x.calibreMm - ref) - Math.abs(y.calibreMm - ref) || (x.id < y.id ? -1 : 1));
  if (!ws.length) throw new Error(`no weapon fits ${a.id}`);
  return ws[0];
}

const guided = (w: WeaponRecord) => w.family === 'missile' || w.family === 'torpedo';

/** Probability that one round reaches a target of class `c`. */
export function hitProbability(w: WeaponRecord, a: AmmoRecord, c: ClassSpec): number {
  if (w.family === 'laser') return 1; // hit-scan
  if (guided(w)) {
    const s = missileSpecFor(w, a), accel = s.thrust / (s.dryMass + s.fuelMass);
    return Math.max(0.05, Math.min(0.95, 1 - c.evasion / accel));
  }
  const v = mpsToUnits(w.muzzleVelocity * a.velocityFactor), t = c.range / v;
  const dodge = 0.25 * c.evasion * t * t, spread = (w.spreadMrad ?? 1) / 1000 * c.range, aim = 0.004 * c.range;
  const sigma = Math.hypot(dodge, spread, aim);
  const burst = a.fuze === 'proximity' || a.fuze === 'airburst' || a.fuze === 'programmable' ? metresToUnits(a.blastRadiusM ?? 0) : 0;
  const r = c.radius + burst;
  return 1 - Math.exp(-(r * r) / (2 * sigma * sigma));
}

/** Mean damage (MJ of structure and components) per hit on a fresh ship of class `cls`, or 1 per kill for swarms. */
export function damagePerHit(w: WeaponRecord, a: AmmoRecord, cls: EngagementClass, rng: Rng, samples = 40): number {
  const c = CLASS_SPECS[cls];
  const speed = guided(w) ? missileSpecFor(w, a).cruiseSpeed / 0.75 : w.muzzleVelocity * a.velocityFactor;
  const m: Munition = w.family === 'laser'
    ? { effect: 'he', massKg: 0, speedMps: 0, calibreMm: w.calibreMm, penetration: 1, fillKg: w.powerDraw * BEAM_MJ_PER_POWER / HE_MJ_PER_KG }
    : munitionFromAmmo(a, speed, w.calibreMm);
  if (cls === 'swarm') return m.effect === 'inert' ? 0 : 1;
  const def = SHIP[c.hull], st = computeStats(def, c.mods), rep = new HitReport();
  let total = 0;
  for (let i = 0; i < samples; i++) {
    const ship = buildShipCombat(def, c.mods, st, []).hull;
    const hp0 = ship.components.reduce((s, k) => s + k.hp, 0), s0 = ship.structure;
    const bearing = rng.next() * Math.PI * 2, ob = (rng.next() - 0.5) * 1.6;
    const ox = Math.cos(bearing), oy = Math.sin(bearing);
    const vx = -Math.cos(bearing + ob), vy = -Math.sin(bearing + ob);
    ship.hit(m, ox, oy, vx, vy, 0, rng, rep);
    let emp = 0;
    if (rep.impact.empSeconds > 0) for (const k of rep.struck) emp += ship.components[k].maxHp * Math.min(1, rep.impact.empSeconds / 10);
    total += (s0 - ship.structure) + (hp0 - ship.components.reduce((s, k) => s + k.hp, 0)) + emp;
  }
  return total / samples;
}

/** Size of a class target: structure plus component hp (1 for a missile). */
function targetSize(cls: EngagementClass): number {
  if (cls === 'swarm') return 1;
  const c = CLASS_SPECS[cls], def = SHIP[c.hull], st = computeStats(def, c.mods), s = buildShipCombat(def, c.mods, st, []).hull;
  return s.maxStructure + s.components.reduce((n, k) => n + k.maxHp, 0);
}

export interface MatrixRow { ammo: string; weapon: string; family: string; score: Record<EngagementClass, number> }

let sizes: Record<EngagementClass, number> | null = null;
const classSize = (cls: EngagementClass): number => (sizes ??= Object.fromEntries(ENGAGEMENT_CLASSES.map(c => [c, targetSize(c)])) as Record<EngagementClass, number>)[cls];

/** The missile a swarm is made of, for laser burn-through: the 127 mm rack's default round. */
const SWARM_MISSILE = 'msl127';

/**
 * Missiles a laser burns down per second, as the arena resolves it (Arena.laserDefence): only point-defence lasers
 * (XS to M) engage missiles; each kill takes the settle time plus burn-through energy over beam power.
 */
export function laserSwarmRate(w: WeaponRecord, a: AmmoRecord): number {
  if (!laserPdCapable(w)) return 0;
  const msl = weaponRecord(SWARM_MISSILE), burn = burnThroughMJ(msl, ammoRecord(msl.defaultAmmo!));
  const mjps = w.powerDraw * BEAM_MJ_PER_POWER * (a.vsClass?.swarm ?? 1);
  return 1 / (LASER_PD_RETARGET + burn / mjps);
}

/** Score row of ammo `a` fired from weapon `w`: fraction of the target destroyed per second. Out-of-reach classes score 0. */
export function scoreRow(w: WeaponRecord, a: AmmoRecord, rng: Rng): MatrixRow {
  const guns = w.family === 'pdc' || w.family === 'autocannon' || w.family === 'coilgun';
  const reach = metresToUnits(w.rangeM) * (guns ? VACUUM_RANGE : 1);
  const score = {} as Record<EngagementClass, number>;
  for (const cls of ENGAGEMENT_CLASSES) {
    const c = CLASS_SPECS[cls];
    // Lasers against missiles: the arena's point-defence path, not a hit roll (missiles fly into laser reach).
    if (w.family === 'laser' && cls === 'swarm') { score[cls] = laserSwarmRate(w, a); continue; }
    if (reach < c.range * 0.8) { score[cls] = 0; continue; }
    const rate = w.family === 'laser' ? 1 : w.rpm / 60;
    score[cls] = hitProbability(w, a, c) * rate * damagePerHit(w, a, cls, rng) / classSize(cls);
  }
  return { ammo: a.id, weapon: w.id, family: w.family, score };
}

/** The A7 matrix: every ammo type from its host weapon, against every engagement class. */
export function balanceMatrix(seed = 7): MatrixRow[] {
  const rng = new Rng(seed);
  return AMMO.map(a => scoreRow(hostWeapon(a), a, rng));
}

/** The loading decision for one weapon: every ammo that fits it, scored from that weapon. */
export function weaponMatrix(w: WeaponRecord, seed = 7): MatrixRow[] {
  const rng = new Rng(seed);
  return AMMO.filter(a => fits(w, a)).map(a => scoreRow(w, a, rng));
}

/** Classes this weapon can reach at all (some ammo scores above zero). */
export const reachable = (rows: readonly MatrixRow[]): EngagementClass[] => ENGAGEMENT_CLASSES.filter(c => rows.some(r => r.score[c] > 0));

/** Best ammo per class over a set of rows. */
export function bestPerClass(rows: readonly MatrixRow[]): Record<EngagementClass, string> {
  const out = {} as Record<EngagementClass, string>;
  for (const cls of ENGAGEMENT_CLASSES) {
    let best = rows[0];
    for (const r of rows) if (r.score[cls] > best.score[cls]) best = r;
    out[cls] = best.ammo;
  }
  return out;
}
