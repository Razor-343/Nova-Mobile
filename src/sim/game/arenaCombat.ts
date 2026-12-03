// Arena glue for the combat sim (ISL-21c, addendum A2-A5). Turns a ship's fitted modules (or an explicit list of
// weapon records) into hardpoint mounts with ammo, heat, tracking and point defence, builds its armour, components,
// thermal system and crew, and resolves rounds against it. Player and AI ships are built and hit by exactly the same
// code: nothing here knows who is flying.
//
// Saves store module ids, not weapon records, so the legacy weapon modules are bridged to the closest weapon record
// and ammo (BRIDGE below). Hull and shield points stay the save/HUD unit; 1 point = HULL_MJ megajoules of structure.
import { AMMO, WEAPONS, kgToMass, metresToUnits, mpsToUnits } from '../../content';
import type { AmmoRecord, EngagementClass, HardpointSize, ModuleDef, ShipDef, WeaponDef, WeaponFamily, WeaponRecord } from '../../content/schema';
import { MODULE } from '../../content/tables';
import type { Rng } from '../../core/rng';
import type { ThrusterSpec } from '../body';
import type { WeaponSpec } from '../world';
import { ArmourSpec, FORE, AFT, PORT, STARBOARD } from '../combat/armour';
import { CombatShip, ComponentSpec, HitReport, standardLayout } from '../combat/components';
import { eccmFrom, seekerMode, CountermeasureKind } from '../combat/ecm';
import { PdMountSpec, PointDefence, TrackingComputer, TrackerSpec, withTracer } from '../combat/firecontrol';
import { CrewState } from '../combat/gforce';
import { ThermalSpec, ThermalSystem, WeaponHeat, weaponHeatSpec } from '../combat/heat';
import type { MissileSpec } from '../combat/missile';
import { HE_MJ_PER_KG, Munition, PENETRATED, RICOCHET, kineticMJ, munitionFromAmmo, roundMassKg } from '../combat/penetration';
import type { FirePreset } from '../combat/view';
import { fits, newIntent } from '../ai/tactics';
import type { Stats } from './state';

/** Megajoules of hull structure per hull (and shield) point. */
export const HULL_MJ = 0.25;
/** Most projectiles one mount puts in the pool per second; faster guns fire packets of several rounds per projectile. */
export const MAX_SHOT_RATE = 12;
/** Low tier: half the stream, twice the packet (addendum A2: merge PDC bursts into packets). */
export const MAX_SHOT_RATE_LOW = 6;
/** Research ranges for guns are effective ranges in air; with no drag, game reach for unguided guns is this multiple. */
export const VACUUM_RANGE = 3;
/** Rounds carried per mount when the weapon record gives no magazine, and reloads carried for launchers. */
export const FAMILY_MAGAZINE: Readonly<Record<WeaponFamily, number>> = {
  pdc: 1500, autocannon: 300, railgun: 40, coilgun: 1000, rocket: 19, missile: 4, torpedo: 2, laser: Infinity,
};
export const LAUNCHER_RELOADS: Readonly<Partial<Record<WeaponFamily, number>>> = { missile: 3, torpedo: 2 };
/** Seconds to change the loaded ammo type on a mount. */
export const AMMO_SWAP_S = 2;
/** Beam energy per second of firing per unit of record power draw (record lasers; bridged beams keep their dps). */
export const BEAM_MJ_PER_POWER = 0.04;
/** Laser hardpoints small enough to slew onto missiles: these lasers double as point defence on any bearing. */
export const PD_LASER_SIZES: readonly HardpointSize[] = ['XS', 'S', 'M'];
/** Beam energy (MJ) that burns through a missile, per kg of its round mass, and the least any round needs. */
export const BURN_MJ_PER_KG = 0.04;
export const MIN_BURN_MJ = 0.2;
/** Seconds a point-defence laser needs to slew and settle on a new missile. */
export const LASER_PD_RETARGET = 0.3;

// ------------------------------------------------------------------ records

const WEAPON_BY_ID = new Map(WEAPONS.map(w => [w.id, w]));
const AMMO_BY_ID = new Map(AMMO.map(a => [a.id, a]));
export const weaponRecord = (id: string): WeaponRecord => { const w = WEAPON_BY_ID.get(id); if (!w) throw new Error(`unknown weapon ${id}`); return w; };
export const ammoRecord = (id: string): AmmoRecord => { const a = AMMO_BY_ID.get(id); if (!a) throw new Error(`unknown ammo ${id}`); return a; };
/** Every ammo record that loads into a weapon. */
export const ammoFor = (w: WeaponRecord): AmmoRecord[] => AMMO.filter(a => fits(w, a));

/** Every projectile weapon in the content, indexed: the projectile pool's `family` is this index (the renderer draws by it). */
export const WEAPON_FAMILIES: WeaponDef[] = (() => {
  const out: WeaponDef[] = [];
  for (const id of Object.keys(MODULE)) { const w = MODULE[id].w; if (w && w.kind !== 'beam' && !out.includes(w)) out.push(w); }
  return out;
})();
const familyOf = (moduleId: string): number => { const w = MODULE[moduleId]?.w; return w ? Math.max(0, WEAPON_FAMILIES.indexOf(w)) : 0; };
/** Projectile look for record-only mounts (scripted fleets): the nearest legacy weapon's family. */
const VISUAL: Readonly<Record<WeaponFamily, string>> = {
  pdc: 'flak1', autocannon: 'auto2', railgun: 'rail2', coilgun: 'pulse1', rocket: 'seeker1', missile: 'seeker2', torpedo: 'torpedo2', laser: 'beam1',
};

/**
 * Starter-tier guns (the mark-1 bridges of pulse and auto) put far too little energy into a hull: at HULL_MJ a light
 * round takes ~0.02 MJ off ~30 MJ of structure, ~1,400 hits to kill a small pirate (ISL-70, requirement 3: a stock starter
 * must usually win against one Frontier pirate). These weapon ids get their rounds' energy scaled up here, in data, for
 * every ship that mounts them; heavier weapons keep their physical energies so mid- and late-game time-to-kill is unchanged.
 */
export const STARTER_EFFECT: Readonly<Record<string, number>> = { coil20: 60, ac25: 60 };

export type MountRole = 'gun' | 'pd' | 'missile' | 'beam';
/** primary = fire button / AI guns; secondary = launchers; auto = turrets and point defence engage on their own. */
export type Trigger = 'primary' | 'secondary' | 'auto';

export interface MountDef {
  weapon: WeaponRecord; ammo: AmmoRecord; role: MountRole; trigger: Trigger; turret: boolean;
  /** The legacy weapon this mount bridges (its shield multiplier, energy cost, mining factor and colour), if any. */
  legacy: WeaponDef | null;
  /** Projectile family for the renderer (index into WEAPON_FAMILIES). */
  visual: number;
  /** Structure-damage multiplier on this weapon's rounds (STARTER_EFFECT): 1 for everything but the starter-tier guns. */
  effect: number;
}

/** Whether a weapon record can shoot down missiles as a point-defence laser. */
export const laserPdCapable = (w: WeaponRecord): boolean => w.family === 'laser' && PD_LASER_SIZES.includes(w.hardpoint);

/** Beam energy on target per second at full rate (MJ/s): a bridged beam keeps its legacy dps. */
export const beamMJps = (m: MountDef): number => (m.legacy ? m.legacy.dmg * HULL_MJ : m.weapon.powerDraw * BEAM_MJ_PER_POWER);
/** Ship energy drawn per second while a beam is on. */
export const beamEnergyPerS = (m: MountDef): number => (m.legacy ? m.legacy.energy : m.weapon.powerDraw * 0.1);

/** Beam energy (MJ) that kills a missile or torpedo: grows with its round mass (a torpedo takes far longer). */
export const burnThroughMJ = (w: WeaponRecord, a: AmmoRecord): number => Math.max(MIN_BURN_MJ, BURN_MJ_PER_KG * roundMassKg(a, w.calibreMm));

export function roleOf(f: WeaponFamily): MountRole {
  return f === 'pdc' ? 'pd' : f === 'laser' ? 'beam' : f === 'missile' || f === 'torpedo' ? 'missile' : 'gun';
}

/** A mount from weapon and ammo ids. Throws if the ammo does not fit. */
export function mountDef(weaponId: string, ammoId?: string, o: { turret?: boolean; legacy?: WeaponDef | null; visual?: number; trigger?: Trigger; bridged?: boolean } = {}): MountDef {
  const weapon = weaponRecord(weaponId), ammo = ammoRecord(ammoId ?? weapon.defaultAmmo!);
  if (!fits(weapon, ammo)) throw new Error(`${ammo.id} does not fit ${weapon.id}`);
  const role = roleOf(weapon.family);
  const launcher = role === 'missile' || weapon.family === 'rocket';
  return {
    weapon, ammo, role, turret: o.turret ?? role === 'pd', legacy: o.legacy ?? null,
    trigger: o.trigger ?? (role === 'pd' ? 'auto' : launcher ? 'secondary' : o.turret ? 'auto' : 'primary'),
    visual: o.visual ?? familyOf(VISUAL[weapon.family]),
    effect: o.bridged ? STARTER_EFFECT[weapon.id] ?? 1 : 1, // only the bridged mark-1 modules (pulse1, auto1), not same-id wm- weapons
  };
}

/** Legacy weapon module family -> weapon record per mark (1..3), and the ammo loaded (record default if absent). */
export const BRIDGE: Readonly<Record<string, { ids: readonly [string, string, string]; ammo?: string }>> = {
  pulse: { ids: ['coil20', 'coil30', 'coil45'] },
  auto: { ids: ['ac25', 'ac30', 'ac40'] },
  ion: { ids: ['ac25', 'ac30', 'ac40'], ammo: 'emp-round' },
  plasma: { ids: ['ac57', 'ac76', 'ac100'], ammo: 'he-blast' },
  rail: { ids: ['rail25', 'rail40', 'rail60'] },
  beam: { ids: ['las150', 'las300', 'las600'] },
  mlaser: { ids: ['las50', 'las50', 'las50'] },
  seeker: { ids: ['msl70', 'msl127', 'msl178r'] },
  torpedo: { ids: ['torp324', 'torp400', 'torp533'] },
  pturret: { ids: ['coil20', 'coil30', 'coil45'] },
  flak: { ids: ['pdc20', 'pdc25', 'pdc30'] },
  bturret: { ids: ['las150', 'las300', 'las600'] },
  iturret: { ids: ['ac30', 'ac40', 'ac57'], ammo: 'emp-round' },
};
/** Point-defence grid modules: mounts per mark. */
export const PD_GRID: readonly (readonly string[])[] = [['pdc127', 'pdc127'], ['pdc20', 'pdc20'], ['pdc25', 'pdc25', 'pdc25']];

/** A module that names its weapon record (and optionally its ammo) directly; content sells one per record. */
export type RecordModule = ModuleDef & { weaponId?: string; ammoId?: string };

/**
 * Mounts for one fitted module ([] for non-weapon modules). A module with `weaponId` mounts exactly that record
 * (any family, any hardpoint size) loaded with `ammoId` or the record default; turret slots track. Modules without it
 * keep the legacy bridge, so old saves load with the same weapons. Player load and refit, saved loadouts and NPC
 * fits all come through here.
 */
export function mountsForModule(m: RecordModule): MountDef[] {
  if (m.weaponId) return [mountDef(m.weaponId, m.ammoId, { turret: m.slot === 'T', legacy: m.w ?? null })];
  if (m.fam === 'pd') return (PD_GRID[m.size - 1] ?? PD_GRID[0]).map(id => mountDef(id, undefined, { visual: familyOf('flak1') }));
  const b = BRIDGE[m.fam];
  if (!b || !m.w) return [];
  const id = b.ids[Math.min(3, Math.max(1, m.size)) - 1];
  const turret = m.slot === 'T';
  const w = weaponRecord(id);
  const role = roleOf(w.family);
  const visual = m.w.kind === 'beam' ? -1 : familyOf(m.id);
  return [mountDef(id, b.ammo, { turret, legacy: m.w, visual, bridged: true, trigger: role === 'pd' ? 'auto' : role === 'missile' ? 'secondary' : turret ? 'auto' : 'primary' })];
}

export const mountsForModules = (mods: readonly string[]): MountDef[] => mods.flatMap(id => (MODULE[id] ? mountsForModule(MODULE[id]) : []));

// ------------------------------------------------------------------ mounts

export class CombatMount {
  readonly def: MountDef;
  ammo!: AmmoRecord;
  readonly heat: WeaponHeat;
  readonly tracker: TrackingComputer;
  rounds: number;
  readonly maxRounds: number;
  /** Seconds until the next shot; ammo swaps add AMMO_SWAP_S. */
  cooldown = 0;
  /** Projectiles per second and rounds per projectile. */
  shotRate = 0; packet = 1;
  /** Projectile description (guns, point defence and rockets). */
  spec!: WeaponSpec;
  /** Missile description (missiles and torpedoes). */
  missile: MissileSpec | null = null;
  /** Game reach, gu. */
  range = 0;
  roundKg = 0;
  /** Index of the hardpoint component carrying this mount, -1 none. */
  hardpoint = -1;
  /** Index into the ship's legacy `weapons` list (beams draw from it), -1 none. */
  legacyIndex = -1;
  fired = 0;
  /** Point-defence lasers: the missile body being burned (-1 none), seconds left to settle on it, and whether the
   *  laser spent the last step on missiles (fire control then leaves it to point defence). */
  pdTarget = -1; pdSettle = 0; pdBusy = false;
  /** Sim tick of the last beam emission, so one beam never fires twice in a step. */
  beamTick = -1;
  private trackerSpec: TrackerSpec;

  constructor(def: MountDef, maxShotRate: number, heatComponent = -1) {
    this.def = def;
    const w = def.weapon;
    this.heat = new WeaponHeat(weaponHeatSpec(w), heatComponent);
    this.trackerSpec = { sigma: 0.025, jitter: 0.004 + (w.spreadMrad ?? 1) / 1000, walkGain: 0.3 };
    this.tracker = new TrackingComputer(this.trackerSpec);
    const mag = (w.magazine ?? FAMILY_MAGAZINE[w.family]) * (LAUNCHER_RELOADS[w.family] ?? 1);
    this.rounds = this.maxRounds = mag;
    this.load(def.ammo, maxShotRate);
  }

  get family(): WeaponFamily { return this.def.weapon.family; }
  get role(): MountRole { return this.def.role; }
  get isLauncher(): boolean { return this.role === 'missile' || this.family === 'rocket'; }

  /** Load an ammo type (validated by the caller); rebuilds the projectile and missile specs. */
  load(a: AmmoRecord, maxShotRate: number): void {
    const w = this.def.weapon;
    this.ammo = a;
    this.tracker.spec = withTracer(this.trackerSpec, a.tracer);
    this.roundKg = w.family === 'laser' ? 0 : roundMassKg(a, w.calibreMm);
    const rps = w.rpm / 60;
    this.shotRate = Math.min(rps, maxShotRate);
    this.packet = this.shotRate > 0 ? rps / this.shotRate : 1;
    const speed = mpsToUnits(w.muzzleVelocity * a.velocityFactor);
    const guns = w.family === 'pdc' || w.family === 'autocannon' || w.family === 'coilgun';
    this.range = metresToUnits(w.rangeM) * (guns ? VACUUM_RANGE : 1);
    if (this.role === 'missile') {
      this.missile = missileSpecFor(w, a);
      this.range = Math.min(this.range, this.missile.cruiseSpeed * this.missile.maxLife * 0.8);
    } else this.missile = null;
    const radius = w.family === 'pdc' ? Math.min(2, 0.8 * Math.sqrt(this.packet)) : 2;
    this.spec = {
      family: Math.max(0, this.def.visual), projectileMass: kgToMass(this.roundKg) * this.packet, muzzleSpeed: Math.max(1, speed), radius,
      life: speed > 0 ? Math.min(6, this.range / speed) : 0, spread: (w.spreadMrad ?? 0) / 1000,
    };
  }

  /** Mass of the rounds left (game mass units). */
  get ammoMass(): number { return Number.isFinite(this.rounds) ? kgToMass(this.roundKg) * this.rounds : 0; }

  /** What a round fired now carries to impact: `packet` is the rounds actually spent on it. */
  shot(packet: number, shield = this.def.legacy?.shield ?? 1): Shot {
    return { mount: this, ammo: this.ammo, calibreMm: this.def.weapon.calibreMm, packet, shield };
  }
}

/**
 * One projectile or missile as fired: ammo, calibre, packet and shield multiplier are fixed at launch, so an ammo
 * swap on the mount (player or AI `setAmmo`) never changes rounds already in flight. `mount` is kept for stats only.
 */
export interface Shot {
  readonly mount: CombatMount; readonly ammo: AmmoRecord; readonly calibreMm: number; readonly packet: number; readonly shield: number;
}

/** Missile spec for a launcher record and its payload (A2: missiles ~1/10 of a railgun slug's speed, torpedoes slower and longer-legged). */
export function missileSpecFor(w: WeaponRecord, a: AmmoRecord): MissileSpec {
  const torp = w.family === 'torpedo';
  // A payload's own seeker overrides the launcher's; 'none' on a payload means it has none of its own.
  const seeker = a.seeker && a.seeker !== 'none' ? a.seeker : w.seeker;
  const cruise = torp ? 140 : Math.max(170, Math.min(320, mpsToUnits(w.muzzleVelocity) * 0.4));
  const range = metresToUnits(w.rangeM);
  const dry = Math.max(0.005, kgToMass(roundMassKg(a, w.calibreMm)) * 1.5);
  const ve = 1000, dv = cruise * (torp ? 5 : 3);
  const fuel = dry * (Math.exp(dv / ve) - 1);
  const accel = torp ? 140 : 360;
  return {
    seeker: seekerMode(seeker), dryMass: dry, fuelMass: fuel, thrust: accel * (dry + fuel), exhaustVelocity: ve,
    fov: 0.7, seekerRange: Math.min(2600, range), navGain: 4, cruiseSpeed: cruise,
    eccm: eccmFrom(a.ecmSusceptibility ?? w.ecmSusceptibility, seeker),
    fuzeRadius: Math.max(3, metresToUnits(a.blastRadiusM ?? 40)), armTime: 0.4,
    maxLife: Math.max(6, Math.min(40, range / cruise * 1.4)), radius: torp ? 1.6 : 0.8,
  };
}

// ------------------------------------------------------------------ ships

export interface CombatStats {
  shots: number; pdShots: number; launches: number; intercepts: number;
  hitsTaken: number; penetrationsTaken: number; ricochetsTaken: number; stoppedTaken: number; cookOffs: number;
  /** Hits taken per facing (fore, port, aft, starboard). */
  facingHits: [number, number, number, number];
  decoysDeployed: number; evasions: number; shotsByFamily: Partial<Record<WeaponFamily, number>>;
}
const newStats = (): CombatStats => ({
  shots: 0, pdShots: 0, launches: 0, intercepts: 0, hitsTaken: 0, penetrationsTaken: 0, ricochetsTaken: 0, stoppedTaken: 0, cookOffs: 0,
  facingHits: [0, 0, 0, 0], decoysDeployed: 0, evasions: 0, shotsByFamily: {},
});

export interface ShipCombatOptions {
  /** Override the armour (scripted fleets). */
  armour?: ArmourSpec;
  countermeasures?: Partial<Record<CountermeasureKind, number>>;
  jam?: number;
  maxShotRate?: number;
}

/** Combat state of one arena ship. */
export class ShipCombat {
  readonly hull: CombatShip;
  readonly thermal: ThermalSystem;
  readonly crew = new CrewState();
  readonly mounts: CombatMount[];
  /** Point-defence controller over the 'pd' mounts (index i of the controller = pdMounts[i]). */
  readonly pd: PointDefence | null;
  readonly pdMounts: CombatMount[];
  /** Lasers that also shoot down missiles (laserPdCapable). */
  readonly pdLasers: CombatMount[];
  readonly cm: Record<CountermeasureKind, number>;
  cmCooldown = 0;
  /** Radar jammer strength (0 none) and the ECCM of this ship's own sensors. */
  readonly jam: number;
  readonly eccm = 0.3;
  preset: FirePreset = 'balanced';
  lastG = 0;
  /** Sensor picture: contact id -> IR | RADAR bitmask (sensors.ts). */
  readonly seen = new Map<number, number>();
  readonly intent = newIntent();
  readonly stats = newStats();
  /** Thruster ratings before damage (drive damage scales them down). */
  base: ThrusterSpec | null = null;
  readonly maxShotRate: number;

  constructor(readonly size: number, structure: number, armour: ArmourSpec, layout: ComponentSpec[], thermal: ThermalSpec, mounts: MountDef[], o: ShipCombatOptions = {}) {
    this.hull = new CombatShip({ armour, structure, layout });
    this.thermal = new ThermalSystem(thermal);
    this.maxShotRate = o.maxShotRate ?? MAX_SHOT_RATE;
    const hps: number[] = [];
    this.hull.components.forEach((c, i) => { if (c.zone === 'hardpoint') hps.push(i); });
    this.mounts = mounts.map((d, i) => {
      const hp = hps.length ? hps[i % hps.length] : -1;
      const m = new CombatMount(d, this.maxShotRate, hp);
      m.hardpoint = hp;
      if (d.role !== 'beam') this.thermal.addWeapon(m.heat); else this.thermal.addWeapon(m.heat);
      return m;
    });
    this.pdMounts = this.mounts.filter(m => m.role === 'pd');
    this.pdLasers = this.mounts.filter(m => m.role === 'beam' && laserPdCapable(m.def.weapon));
    this.pd = this.pdMounts.length ? new PointDefence(this.pdMounts.map(pdSpec)) : null;
    this.cm = { chaff: o.countermeasures?.chaff ?? 0, flare: o.countermeasures?.flare ?? 0, decoy: o.countermeasures?.decoy ?? 0 };
    this.jam = o.jam ?? 0;
  }

  /** Mass of every round aboard (game mass units). */
  get ammoMass(): number { let s = 0; for (const m of this.mounts) s += m.ammoMass; return s; }
  /** Longest reach per kind, gu. */
  reach(pred: (m: CombatMount) => boolean): number { let r = 0; for (const m of this.mounts) if (pred(m) && m.rounds > 0) r = Math.max(r, m.range); return r; }
  /** Refill every magazine and countermeasure (docking, arrival). */
  rearm(): void { for (const m of this.mounts) m.rounds = m.maxRounds; }
}

function pdSpec(m: CombatMount): PdMountSpec {
  return { rate: m.shotRate, muzzleSpeed: m.spec.muzzleSpeed, range: m.range, retarget: 0.3, tracker: m.tracker.spec };
}

/** Thermal budget by hull size (1..3): sinks in MJ, radiators and loads in MW. */
export function thermalFor(size: number): ThermalSpec {
  const k = [1, 3.5, 12][Math.min(3, Math.max(1, size)) - 1];
  return { sinkCapacity: 80 * k, radiatorRetracted: 2 * k, radiatorExtended: 6 * k, baseLoad: 0.3 * k, driveHeat: 1.2 * k };
}

/** Armour for a hull: material from its plating, thickness from size and fitted armour, heaviest at the bow. */
export function armourFor(def: ShipDef, mods: readonly string[], st: Stats): ArmourSpec {
  const reactive = mods.some(id => MODULE[id]?.fam === 'reactive');
  const material = reactive ? 'reactive' : def.role === 'war' ? 'composite' : 'steel';
  const base = [10, 35, 110][Math.min(3, Math.max(1, def.size)) - 1] + (st.hullMax - def.hull) * 0.12;
  const t: [number, number, number, number] = [0, 0, 0, 0];
  t[FORE] = base * 1.5; t[PORT] = t[STARBOARD] = base; t[AFT] = base * 0.55;
  return { material, thicknessMm: t, slopeDeg: [20, 0, 0, 0] };
}

/** Countermeasure stock and jammer by hull: warships carry decoys and a jammer. */
export function countermeasuresFor(def: ShipDef): { cm: Record<CountermeasureKind, number>; jam: number } {
  const war = def.role === 'war';
  return { cm: { chaff: 2 + def.size * 2, flare: 2 + def.size * 2, decoy: war ? def.size * 2 : 0 }, jam: war ? 0.5 * def.size : 0 };
}

/** Build a ship's combat state from its hull, stats and mounts. */
export function buildShipCombat(def: ShipDef, mods: readonly string[], st: Stats, mounts: MountDef[], o: ShipCombatOptions = {}): ShipCombat {
  const structure = st.hullMax * HULL_MJ;
  // Component toughness scales with the hull; together the components hold about as much as the structure, so
  // sustained fire knocks out drives, reactors and hardpoints before the hull fails (crippled, A5 beat 5).
  const k = Math.max(0.05, structure / 90);
  const stored = mounts.reduce((s, m) => s + storedChemMJ(m), 0);
  const layout = standardLayout({ hardpoints: Math.min(6, Math.max(1, mounts.length)), magazines: 2, radiators: 2, magazineMJ: Math.max(2 * k, Math.min(400, stored * 0.25)), scale: k });
  const c = countermeasuresFor(def);
  return new ShipCombat(def.size, structure, o.armour ?? armourFor(def, mods, st), layout, thermalFor(def.size), mounts, { countermeasures: o.countermeasures ?? c.cm, jam: o.jam ?? c.jam, maxShotRate: o.maxShotRate });
}

function storedChemMJ(m: MountDef): number {
  const w = m.weapon, mag = (w.magazine ?? FAMILY_MAGAZINE[w.family]) * (LAUNCHER_RELOADS[w.family] ?? 1);
  if (!Number.isFinite(mag)) return 0;
  return munitionFromAmmo(m.ammo, 0, w.calibreMm).fillKg * HE_MJ_PER_KG * mag;
}

// ------------------------------------------------------------------ hits

/** What a target needs for hit resolution: shield points (legacy), heading and its combat state. */
export interface HitTarget { shield: number; rot: number; combat: ShipCombat }

/**
 * Resolve `packet` rounds of munition `m` against a ship. Shields (legacy points, HULL_MJ each) take the round's
 * energy first, scaled by the weapon's shield multiplier; what is left reaches the armour as a slower, smaller round
 * and goes through penetration, hit location, cook-off and structure. Same rule for every ship.
 */
export function applyMunition(s: HitTarget, m: Munition, packet: number, shieldMult: number, ox: number, oy: number, rvx: number, rvy: number, rng: Rng, report: HitReport): void {
  const c = s.combat, st = c.stats;
  let n = Math.max(1, Math.round(packet));
  for (let k = 0; k < n; k++) {
    let speed = m.speedMps, fill = m.fillKg;
    if (s.shield > 0) {
      const e = (kineticMJ(m.massKg, speed) + fill * HE_MJ_PER_KG) * shieldMult;
      if (e <= 0) continue;
      const cap = s.shield * HULL_MJ;
      if (cap >= e) { s.shield -= e / HULL_MJ; continue; }
      s.shield = 0;
      const f = 1 - cap / e;
      speed *= Math.sqrt(f); fill *= f;
    }
    const sv = m.speedMps, fv = m.fillKg;
    m.speedMps = speed; m.fillKg = fill;
    const r = c.hull.hit(m, ox, oy, rvx, rvy, s.rot, rng, report);
    m.speedMps = sv; m.fillKg = fv;
    st.hitsTaken++; st.facingHits[r.facing]++; st.cookOffs += r.cookOffs;
    if (r.impact.outcome === PENETRATED) st.penetrationsTaken++;
    else if (r.impact.outcome === RICOCHET) st.ricochetsTaken++;
    else st.stoppedTaken++;
    if (c.hull.destroyed) { n = 0; break; }
  }
}

/** Engagement class a ship counts as for ammo choice. */
export const classOfSize = (size: number): EngagementClass => (size <= 1 ? 'fighter' : size === 2 ? 'frigate' : 'capital');
