// Content-pack schema (ISL-20, design-doc 3.3, combat-addendum A1/A3/A4).
// These are the compile-time types. validate.ts re-checks the same shapes at runtime,
// so data loaded from JSON, mods or generators gets the same scrutiny as the authored TS tables.

/** Real-world analogue plus the research note that records the figures and how they are scaled.
 *  Real names live ONLY here and in docs/research; in-game names are original (addendum A8). */
export interface Ref {
  analogue: string;     // e.g. "M61A1 Vulcan, 20x102 mm"
  researchDoc: string;  // repo-relative path under docs/research/, e.g. "docs/research/weapons-pdc.md"
}

// ---------------------------------------------------------------- factions / commodities

export interface Faction {
  id: string; name: string; short: string; color: number; desc: string;
  pirate?: boolean; enemies: string[]; style: string; startRep: number;
  /** Procedural minor group (generators.ts). Absent on the authored major factions. */
  minor?: boolean;
}

export interface Commodity { id: string; name: string; base: number; illegal?: boolean; ore?: boolean; }

/** What each kind of settlement makes cheaply (out) and pays extra for (in). */
export interface Economy { name: string; out: string[]; in: string[]; }

// ---------------------------------------------------------------- modules and hulls

export type Slot = 'W' | 'T' | 'D' | 'C' | 'U';
export const SLOTS: readonly Slot[] = ['W', 'T', 'D', 'C', 'U'];

export interface WeaponDef {
  kind: 'bolt' | 'beam' | 'missile';
  dmg: number;      // per shot (bolt/missile) or per second (beam)
  shield: number;   // multiplier against shields
  hull: number;     // multiplier against hull
  rate: number;     // shots per second (ignored for beams)
  speed: number; range: number;
  energy: number;   // per shot, or per second for beams
  color: number;
  mining?: number;  // multiplier against asteroids (default 0.15)
  homing?: number;  // turn rate for missiles
}

/** Drive and armour modules, and every non-weapon module (no `w`, no `weaponId`), must carry a `ref` (addendum A1/A7). */
export type ModuleKind = 'drive' | 'armour';

export interface ModuleDef {
  id: string; name: string; slot: Slot; size: number; cost: number; mass: number;
  power: number;    // + generates, - draws
  tech: number; desc: string; fam: string;
  w?: WeaponDef;
  s: Record<string, number>; // stat bonuses, see computeStats in state.ts
  faction?: string; pirateOnly?: boolean;
  kind?: ModuleKind;
  ref?: Ref;
  /** Declared base content: sold by default outfitters, so it is not an orphan even if no hull fits it. */
  core?: boolean;
  /** Mounts exactly this weapon record (with `ammoId` or the record's defaultAmmo). Absent = legacy bridge behaviour. */
  weaponId?: string;
  ammoId?: string;
  /** Procedural manufacturer variants only (generators.ts): the authored module, the quality tier and an optional fault id. */
  variantOf?: string; tier?: QualityTier; fault?: string; maker?: string;
}

export type QualityTier = 'surplus' | 'standard' | 'prime' | 'masterwork';
export const QUALITY_TIERS: readonly QualityTier[] = ['surplus', 'standard', 'prime', 'masterwork'];

export interface ShipDef {
  id: string; name: string; cls: string; size: number; faction?: string; cost: number;
  hull: number; mass: number; cargo: number; fuel: number;
  slots: Record<Slot, number>;
  accel: number; turn: number; speed: number; power: number;
  shape: string; tech: number; desc: string; role: 'civ' | 'trade' | 'mine' | 'war' | 'explore';
  /** Optional stock loadout: module ids that must exist, fit the slot counts and keep power >= 0. */
  stdModules?: string[];
  /** Size class 1..6 (fighter to capital, see SIZE_CLASSES). Must agree with `hull` (SIZE_CLASS_HULL). `size` stays the 1-3 mount tier. */
  sizeClass: SizeClass;
  /** Real-world analogue (a vessel or aircraft class) and the research note that records the figures (addendum A1). */
  ref: Ref;
  /** In-game manufacturer id (see MANUFACTURERS in generators.ts), if the hull has one. */
  maker?: string;
  /** Set on procedural variants only: the authored hull this was derived from. */
  variantOf?: string;
}

/** Six size classes (addendum A1), fighter to capital. Independent of the 1-3 `size` mount tier. */
export type SizeClass = 1 | 2 | 3 | 4 | 5 | 6;
export const SIZE_CLASSES: readonly SizeClass[] = [1, 2, 3, 4, 5, 6];
export const SIZE_CLASS_NAME: Record<SizeClass, string> = { 1: 'Fighter', 2: 'Corvette', 3: 'Frigate', 4: 'Cruiser', 5: 'Battleship', 6: 'Capital' };
/** Inclusive hull-point range of each size class. validate.ts checks every hull against it. */
export const SIZE_CLASS_HULL: Record<SizeClass, [number, number]> = {
  1: [0, 299], 2: [300, 899], 3: [900, 1999], 4: [2000, 3499], 5: [3500, 5999], 6: [6000, Infinity],
};
export const sizeClassOfHull = (hull: number): SizeClass => SIZE_CLASSES.find(c => hull <= SIZE_CLASS_HULL[c][1]) ?? 6;

/** Stat keys a module's `s` table may use; computeStats (sim/game/state.ts) is the only reader. */
export const STAT_KEYS: readonly string[] = [
  'hull', 'shield', 'regen', 'resist', 'ecap', 'eregen', 'thrust', 'turn', 'speed', 'jump', 'fuel', 'cruise', 'cargo', 'scan', 'scoop',
  'tractor', 'refine', 'cabins', 'heat', 'repair', 'stealth', 'probes', 'salvage', 'drill', 'grav', 'pd',
];


// ---------------------------------------------------------------- weapons and ammo (A3, A4)

export type WeaponFamily = 'pdc' | 'autocannon' | 'railgun' | 'coilgun' | 'rocket' | 'missile' | 'torpedo' | 'laser';
export const WEAPON_FAMILIES: readonly WeaponFamily[] = ['pdc', 'autocannon', 'railgun', 'coilgun', 'rocket', 'missile', 'torpedo', 'laser'];
export type HardpointSize = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'Spinal';
export const HARDPOINT_SIZES: readonly HardpointSize[] = ['XS', 'S', 'M', 'L', 'XL', 'Spinal'];

/** Engagement classes the ammo balance matrix (addendum A7) is computed over. */
export type EngagementClass = 'fighter' | 'frigate' | 'capital' | 'swarm';
export const ENGAGEMENT_CLASSES: readonly EngagementClass[] = ['fighter', 'frigate', 'capital', 'swarm'];
export type ArmourMaterial = 'steel' | 'composite' | 'ceramic' | 'whipple' | 'reactive';
export const ARMOUR_MATERIALS: readonly ArmourMaterial[] = ['steel', 'composite', 'ceramic', 'whipple', 'reactive'];
export type FuzeKind = 'none' | 'contact' | 'delay' | 'proximity' | 'airburst' | 'programmable';
export const FUZE_KINDS: readonly FuzeKind[] = ['none', 'contact', 'delay', 'proximity', 'airburst', 'programmable'];
export type WarheadKind = 'none' | 'blastfrag' | 'shaped' | 'kkv' | 'cluster' | 'fusion' | 'emp' | 'fragmenting' | 'incendiary' | 'chaff';
export const WARHEAD_KINDS: readonly WarheadKind[] = ['none', 'blastfrag', 'shaped', 'kkv', 'cluster', 'fusion', 'emp', 'fragmenting', 'incendiary', 'chaff'];
export type SeekerKind = 'none' | 'ir' | 'radar' | 'passive' | 'optical' | 'multimode';
export const SEEKER_KINDS: readonly SeekerKind[] = ['none', 'ir', 'radar', 'passive', 'optical', 'multimode'];

export interface WeaponRecord {
  id: string; name: string; desc: string;
  family: WeaponFamily;
  hardpoint: HardpointSize;
  calibreMm: number;
  /** Mounted mass in game mass units (see content/scale.ts MASS_SCALE). */
  mass: number;
  /** Electrical draw while firing or charging, in game power units (same scale as ModuleDef.power, positive = draw). */
  powerDraw: number;
  /** Rounds per minute (real-world figure; the sim converts via content/scale.ts). */
  rpm: number;
  /** Muzzle velocity in real m/s at velocityFactor 1 (the sim converts via SPEED_SCALE). */
  muzzleVelocity: number;
  /** Effective range in real metres (the sim converts via DIST_SCALE). */
  rangeM: number;
  cost: number; tech: number;
  /** Ammo id loaded by default; must fit this weapon. */
  defaultAmmo?: string;
  ref: Ref;
  core?: boolean;
  // ---- optional combat-sim inputs (ISL-30). Absent = the sim uses its family default.
  /** Waste heat per shot in kJ (per second of beam time for lasers). */
  heatPerShot?: number;
  /** Seconds to charge before each shot (railguns, capacitor weapons). */
  chargeTimeS?: number;
  /** Fraction of barrel life consumed per shot (1 = worn out). */
  barrelWearPerShot?: number;
  /** Seeker on the launcher or its default round (missiles); ammo `seeker` overrides. */
  seeker?: SeekerKind;
  /** 0..1, how easily ECM/decoys defeat this weapon's guidance. */
  ecmSusceptibility?: number;
  /** Damage multiplier by target class, applied on top of ammo `vsClass`. */
  vsClass?: Partial<Record<EngagementClass, number>>;
  /** Rounds held in the mount's own magazine. */
  magazine?: number;
  /** Dispersion cone half-angle, milliradians. */
  spreadMrad?: number;
}

export type AmmoKind = 'kinetic' | 'explosive' | 'fuzed' | 'special' | 'payload';

export interface AmmoRecord {
  id: string; name: string; desc: string;
  kind: AmmoKind;
  /** Weapon families this ammo can be loaded into. */
  families: WeaponFamily[];
  /** Inclusive calibre range (mm) this ammo fits. */
  calibreMm: [number, number];
  /** Mass per round, kg (real figure). */
  massKg: number;
  /** Muzzle velocity multiplier relative to the weapon's rated muzzleVelocity. */
  velocityFactor: number;
  /** Relative armour penetration, 1 = baseline ball ammunition. */
  penetration: number;
  /** Cargo price per round and legality: ammo is a commodity (A4). */
  price: number; illegal?: boolean;
  ref: Ref;
  core?: boolean;
  // ---- optional combat-sim inputs (ISL-30). Absent = neutral / not applicable.
  /** Calibre at which `massKg` is quoted; the sim scales mass by (calibre / refCalibreMm)^3. Absent = fixed mass. */
  refCalibreMm?: number;
  warhead?: WarheadKind;
  fuze?: FuzeKind;
  /** Explosive fill per round, kg (real figure, at refCalibreMm). */
  fillKg?: number;
  /** Lethal blast / burst radius in real metres. */
  blastRadiusM?: number;
  /** Effectiveness against each armour material, 1 = neutral (armour.md). */
  armourMult?: Partial<Record<ArmourMaterial, number>>;
  /** Damage multiplier by target class (1 = neutral). */
  vsClass?: Partial<Record<EngagementClass, number>>;
  /** 0..1 suitability per engagement class: the inputs of the A7 ammo balance matrix. */
  suitability?: Record<EngagementClass, number>;
  /** A4 design rule: the situation where this is the right choice, and the cost that stops it being used everywhere. */
  strength?: string; drawback?: string;
  /** Faction ids that sell it; absent = every faction. */
  availability?: string[];
  tracer?: boolean;
  seeker?: SeekerKind;
  /** 0..1, how easily ECM/decoys defeat guidance. */
  ecmSusceptibility?: number;
  /** Multiplier on how visible the shooter becomes (tracer glare, plume); 1 = none. */
  signature?: number;
}

// ---------------------------------------------------------------- events and chains

export interface Outcome {
  p: number; text: string;
  credits?: [number, number]; cargo?: [string, number, number]; hull?: number; // hull: fraction of max hull lost
  data?: [number, number]; rep?: [string, number]; days?: number; fuel?: number;
}
export interface Choice { label: string; need?: string; needLabel?: string; cost?: number; outcomes: Outcome[]; }
export interface GameEvent { id: string; where: 'ruins' | 'wild' | 'derelict'; title: string; text: string; choices: Choice[]; }

/** An outcome that may lead on to another step of the chain. No `next` ends the chain. */
export interface ChainOutcome extends Outcome { next?: string; }
export interface ChainChoice { label: string; need?: string; needLabel?: string; cost?: number; outcomes: ChainOutcome[]; }
export interface ChainStep { id: string; title: string; text: string; choices: ChainChoice[]; }
export interface EventChain {
  id: string; title: string;
  where: 'ruins' | 'wild' | 'derelict' | 'any';
  /** Step id where the chain begins. Every other step must be reachable from here (else it is an orphan). */
  start: string;
  steps: ChainStep[];
}

// ---------------------------------------------------------------- the pack

export interface ContentPack {
  factions: Faction[];
  commodities: Commodity[];
  economies: Record<string, Economy>;
  modules: ModuleDef[];
  hulls: ShipDef[];
  weapons: WeaponRecord[];
  ammo: AmmoRecord[];
  events: GameEvent[];
  chains: EventChain[];
}
