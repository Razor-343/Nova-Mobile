// Content-pack schema (ISL-20, design-doc 3.3, combat-addendum A1/A3/A4).
// These are the compile-time types. validate.ts re-checks the same shapes at runtime,
// so data loaded from JSON, mods or generators gets the same scrutiny as the authored TS tables.
import type { BoardingContent } from './boarding';
import type { JobsContent } from './jobs';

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
  /** In-game manufacturer id (MANUFACTURERS in generators.ts, or a generated ship maker from shipMakers.ts), if the hull has one. */
  maker?: string;
  /** Set on procedural variants only: the authored hull this was derived from. */
  variantOf?: string;
  /** Tech tier Mk I..V (1..5) of a manufacturer build (shipMakers.ts makerHull). Absent on authored hulls (read as Mk II). */
  mk?: MkTier;
  /** Size variant of a manufacturer build. Absent on authored hulls (read as 'M'). */
  sizeVariant?: SizeVariant;
}

/** Variant axes of addendum E9: tech tier and size. Gear uses the quality tiers above; hulls use these. */
export type MkTier = 1 | 2 | 3 | 4 | 5;
export const MK_TIERS: readonly MkTier[] = [1, 2, 3, 4, 5];
export const MK_LABEL: Record<MkTier, string> = { 1: 'Mk I', 2: 'Mk II', 3: 'Mk III', 4: 'Mk IV', 5: 'Mk V' };
export type SizeVariant = 'S' | 'M' | 'L' | 'XL' | 'capital';
export const SIZE_VARIANTS: readonly SizeVariant[] = ['S', 'M', 'L', 'XL', 'capital'];

// ---------------------------------------------------------------- ship classes (addendum E9)

/** The real-world ship classes hulls belong to. Figures are the real bands (metres, tonnes, people); `sizeClasses` is the hull-point band they map to. */
export type ShipClassId = 'fighter' | 'corvette' | 'frigate' | 'destroyer' | 'cruiser' | 'battlecruiser' | 'battleship' | 'carrier'
  | 'bulk' | 'container' | 'tanker' | 'ore' | 'liner' | 'tug' | 'mining' | 'survey' | 'salvage' | 'support';
export const SHIP_CLASS_IDS: readonly ShipClassId[] = ['fighter', 'corvette', 'frigate', 'destroyer', 'cruiser', 'battlecruiser', 'battleship', 'carrier',
  'bulk', 'container', 'tanker', 'ore', 'liner', 'tug', 'mining', 'survey', 'salvage', 'support'];
export type ShipClassGroup = 'warship' | 'hauler' | 'industrial';
export interface ShipClassDef {
  id: ShipClassId; name: string; group: ShipClassGroup;
  /** Real-world bands: overall length in metres, displacement or full-load mass in tonnes, crew (people). */
  lengthM: [number, number]; massT: [number, number]; crew: [number, number];
  /** Prose from the research note: typical armament, main drive and what the cargo space is for. */
  armament: string; drive: string; cargo: string;
  /** Cargo capacity band in tonnes (0 for ships that carry none). */
  cargoT: [number, number];
  /** Hull-point size classes (SIZE_CLASSES) a hull of this class may have. */
  sizeClasses: [SizeClass, SizeClass];
  /** Hull roles this class is made of. */
  roles: ShipDef['role'][];
  ref: Ref;
}

// ---------------------------------------------------------------- design languages (addendum E9)

/** Shape vocabulary of a manufacturer design language. Every field is a closed enumeration or a [min, max] range the generator picks from. */
export type HullPrimitive = 'slab' | 'wedge' | 'cylinder' | 'twin' | 'disc' | 'spindle' | 'trunk' | 'hammer' | 'cathedral' | 'lattice' | 'needle' | 'pod';
export const HULL_PRIMITIVES: readonly HullPrimitive[] = ['slab', 'wedge', 'cylinder', 'twin', 'disc', 'spindle', 'trunk', 'hammer', 'cathedral', 'lattice', 'needle', 'pod'];
export type Symmetry = 'bilateral' | 'radial3' | 'radial4' | 'asymmetric' | 'stacked';
export const SYMMETRIES: readonly Symmetry[] = ['bilateral', 'radial3', 'radial4', 'asymmetric', 'stacked'];
export type Silhouette = 'needle' | 'brick' | 'delta' | 'ring' | 'hammerhead' | 'catamaran' | 'spindle' | 'saucer' | 'tower' | 'cluster';
export const SILHOUETTES: readonly Silhouette[] = ['needle', 'brick', 'delta', 'ring', 'hammerhead', 'catamaran', 'spindle', 'saucer', 'tower', 'cluster'];
export type EngineLayout = 'single' | 'twin' | 'cluster' | 'bank' | 'ring' | 'outboard';
export const ENGINE_LAYOUTS: readonly EngineLayout[] = ['single', 'twin', 'cluster', 'bank', 'ring', 'outboard'];
export type RadiatorLayout = 'flank' | 'dorsal' | 'wrap' | 'tail' | 'none';
export const RADIATOR_LAYOUTS: readonly RadiatorLayout[] = ['flank', 'dorsal', 'wrap', 'tail', 'none'];
export type WingRule = 'swept' | 'pylon' | 'fin' | 'strake' | 'delta' | 'canard' | 'none';
export const WING_RULES: readonly WingRule[] = ['swept', 'pylon', 'fin', 'strake', 'delta', 'canard', 'none'];
export type FinRule = 'dorsal' | 'ventral' | 'x' | 'twin' | 'none';
export const FIN_RULES: readonly FinRule[] = ['dorsal', 'ventral', 'x', 'twin', 'none'];
export type WindowPattern = 'strip' | 'dots' | 'bands' | 'none';
export const WINDOW_PATTERNS: readonly WindowPattern[] = ['strip', 'dots', 'bands', 'none'];
export type PanelPattern = 'smooth' | 'plated' | 'ribbed' | 'riveted';
export const PANEL_PATTERNS: readonly PanelPattern[] = ['smooth', 'plated', 'ribbed', 'riveted'];
export type NoseKind = 'bridge' | 'prow' | 'dish' | 'cockpit' | 'ram' | 'blunt';
export const NOSE_KINDS: readonly NoseKind[] = ['bridge', 'prow', 'dish', 'cockpit', 'ram', 'blunt'];
export type HabRule = 'ring' | 'wheel' | 'modules' | 'none';
export const HAB_RULES: readonly HabRule[] = ['ring', 'wheel', 'modules', 'none'];
export type DecalRule = 'stripe' | 'chevron' | 'roundel' | 'hazard' | 'glyph' | 'cross';
export const DECAL_RULES: readonly DecalRule[] = ['stripe', 'chevron', 'roundel', 'hazard', 'glyph', 'cross'];
/** Where the deckhouse sits on a slab or box hull: forward, amidships, right aft, a raised fore deck with an aft house, or no house at all. */
export type DeckRule = 'fore' | 'mid' | 'aft' | 'stepped' | 'flat';
export const DECK_RULES: readonly DeckRule[] = ['fore', 'mid', 'aft', 'stepped', 'flat'];

export interface DesignLanguage {
  id: string; name: string;
  /** One line on the look and the real design lineage it draws on (the research note has more). */
  summary: string;
  primitives: HullPrimitive[]; symmetry: Symmetry[]; silhouette: Silhouette;
  cross: 'angular' | 'round' | 'ragged';
  nose: NoseKind[]; hab: HabRule[]; wings: WingRule[]; fins: FinRule[];
  engines: EngineLayout[]; radiators: RadiatorLayout[];
  windows: WindowPattern[]; panels: PanelPattern[]; decals: DecalRule[];
  /** Deckhouse placements the language allows (slab, lattice and twin hulls). Absent: any. */
  decks?: DeckRule[];
  /** Parameter ranges, every one as a fraction of hull length (or a plain multiplier where noted). */
  ranges: {
    /** beam, depth and the nose and tail tapers are multipliers on the hull primitive's base proportions. */
    beam: [number, number]; depth: [number, number]; taper: [number, number]; tailTaper: [number, number]; fwdAt: [number, number];
    wingSpan: [number, number]; wingSweep: [number, number]; radSpan: [number, number]; nozzleR: [number, number];
    /** Greeble density multiplier on the size-class default. */
    greeble: [number, number];
    /** Radiator count added to the role's default (integers). */
    radiators: [number, number];
  };
  jagged?: boolean;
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
  // Long-haul parts (ISL-64, content/data/interstellar.ts LONG_HAUL_KEYS)
  'lhAccel', 'lhBeta', 'lhFlow', 'lhBrake', 'lhCryo', 'lhLife',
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
export interface ChainOutcome extends Outcome { next?: string; effects?: Effects; }
export interface ChainChoice { label: string; need?: string; needLabel?: string; cost?: number; requires?: Requires; outcomes: ChainOutcome[]; }
export interface ChainStep { id: string; title: string; text: string; choices: ChainChoice[]; }
export interface EventChain {
  id: string; title: string;
  where: 'ruins' | 'wild' | 'derelict' | 'any';
  /** M5: gate for the chain being offered at all, and a tag list the generator and codex can match on. */
  requires?: Requires; tags?: string[];
  /** Step id where the chain begins. Every other step must be reachable from here (else it is an orphan). */
  start: string;
  steps: ChainStep[];
}

// ---------------------------------------------------------------- M5: campaign, codex, rivals, chain templates (ISL-26)
// Design 7.2-7.3 and Addendum A1. All of it is data; the engine lives in src/sim/game/campaign.ts. Original writing only.

/** Condition on the player's state. Every present key must hold (AND). Flags are plain strings stored in Player.story.flags. */
export interface Requires {
  rep?: Record<string, number>;      // faction id -> minimum reputation
  repBelow?: Record<string, number>; // faction id -> reputation must be below
  flags?: string[]; notFlags?: string[];
  rank?: number;                     // minimum pilot rank (sim/progression.ts)
  act?: 1 | 2 | 3;                   // campaign act currently reached or passed
  patron?: string;                   // Act II patron faction id chosen
  ending?: Ending;
  credits?: number;
}
/** Consequences, applied once, in a fixed order: flags, rep, credits, codex, rivals. */
export interface Effects {
  setFlags?: string[]; clearFlags?: string[];
  rep?: Record<string, number>;      // faction id -> delta
  credits?: number;
  codex?: string[];                  // codex entry ids to unlock
  rival?: { id: string; event: RivalEvent };  // feeds rival memory (see RivalDef)
  /** Campaign only: set the Act II patron or the ending. */
  patron?: string; ending?: Ending;
}
export type Ending = 'seal' | 'open' | 'faction';
export const ENDINGS: readonly Ending[] = ['seal', 'open', 'faction'];
/** Act II patron candidates (design 7.2). `Requires.patron` and `Effects.patron` must name one of these. */
export const PATRON_FACTIONS: readonly string[] = ['concord', 'hegemony', 'combine', 'freehold'];
export const RIVAL_EVENTS: readonly RivalEvent[] = ['met', 'spared', 'killed', 'fled', 'robbed', 'helped', 'insulted'];
export type RivalEvent = 'met' | 'spared' | 'killed' | 'fled' | 'robbed' | 'helped' | 'insulted';

/** A named character. `portrait` indexes the procedural portraits (ui/portraits.ts, taken modulo PORTRAITS). */
export interface Character {
  id: string; name: string; title: string; faction: string; portrait: number;
  /** One sentence that sums the character up (design 7.2: speakable in one sentence). */
  oneLine: string;
}

export interface DialogueChoice { label: string; requires?: Requires; effects?: Effects; /** node id; omitted = the conversation ends */ next?: string; }
export interface DialogueNode { id: string; speaker: string; /** Character id, or 'narrator' */ text: string; choices: DialogueChoice[]; }

/** What the player must do after the briefing. `dialogue` missions have no objective: finishing the conversation completes them. */
export type CampaignObjective =
  | { kind: 'dialogue' }
  | { kind: 'deliver'; cargo: string; qty: number; to: SiteRef }
  | { kind: 'go'; to: SiteRef }
  | { kind: 'bounty'; target: string /** rival id or generated name */; ship: string; sys: SysRef }
  | { kind: 'escort'; sys: SysRef; ships: number }
  | { kind: 'expedition'; sys: SysRef; stages: number; chain?: string }
  | { kind: 'blockade'; sys: SysRef }
  | { kind: 'board'; sys: SysRef; ship: string }
  | { kind: 'battle'; sys: SysRef; waves: number };
/** Systems and sites are seeded, so missions name a rule instead of an id: `near` the giver, in a `faction`'s space, or the `gate` region. */
export type SysRef = { rule: 'near' | 'faction' | 'frontier' | 'gate'; faction?: string; jumps?: number };
export type SiteRef = { rule: 'giver' | 'faction' | 'frontier' | 'gate'; faction?: string };

export interface CampaignMission {
  id: string; act: 1 | 2 | 3; order: number; title: string; summary: string; giver: string;
  requires: Requires;
  /** Dialogue shown when offered/accepted (`brief`) and when the objective is met (`debrief`). Node ids are unique across the mission. */
  brief: { start: string; nodes: DialogueNode[] };
  debrief: { start: string; nodes: DialogueNode[] };
  objective: CampaignObjective;
  reward: { credits: number; rep?: Record<string, number>; xp?: number };
  /** Applied when the debrief ends. Choice effects inside the dialogue apply immediately. */
  onComplete?: Effects;
  /** Failing (timeout, dying, abandoning) is allowed; the mission becomes offerable again unless `noRetry`. */
  noRetry?: boolean;
}

export type CodexCategory = 'faction' | 'maker' | 'precursor' | 'star' | 'commodity' | 'character' | 'place';
export interface CodexEntry {
  id: string; category: CodexCategory; title: string; text: string;
  /** How it unlocks: `scan` (a star class or body kind id), `relic`, `campaign` (by Effects.codex), `faction` (first dealing), `find` (an anomaly contact id, or `void-storm`; ISL-27), `research` (a research job's recipe id; ISL-66) or `start`. */
  unlock: { by: 'start' | 'scan' | 'relic' | 'campaign' | 'faction' | 'visit' | 'find' | 'research'; key?: string };
}

/** A named rival pilot template. Instances are seeded from the galaxy seed + id; memory is stored per rival in Player.story.rivals. */
export interface RivalDef {
  id: string; name: string; callsign?: string; faction: string; portrait: number; ship: string; mods?: string[];
  oneLine: string;
  /** Lines chosen by memory state; every list needs >= 2 lines so repeat meetings do not repeat. */
  lines: { first: string[]; spared: string[]; killedAlly?: string[]; robbed: string[]; helped: string[]; fled: string[]; beaten: string[] };
  /** Home regions: faction ids whose space they patrol. */
  patrols: string[];
}
/** Per-rival memory stored in the save. */
export interface RivalMemory { met: number; spared: number; fled: number; robbed: number; helped: number; insulted: number; killed: boolean; lastSys: number; lastDay: number; grudge: number /* -100..100 */; }

/** An authored chain template the generator reassembles: slots are filled from seeded pools so one template yields many valid chains. */
export interface ChainTemplate {
  id: string; title: string; where: 'ruins' | 'wild' | 'derelict' | 'any'; tags?: string[]; requires?: Requires;
  /** Named pools; `{pool}` in any text is replaced from the seeded pick. */
  pools: Record<string, string[]>;
  start: string; steps: ChainStep[];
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
  /** M5 (ISL-26). */
  characters: Character[];
  campaign: CampaignMission[];
  codex: CodexEntry[];
  rivals: RivalDef[];
  chainTemplates: ChainTemplate[];
  /** M6 boarding (ISL-59): tuning and encounter text. Optional so packs that predate it still validate. */
  boarding?: BoardingContent;
  /** M6 industry jobs (ISL-66): recipes and fabricated items. Optional so packs that predate it still validate. */
  jobs?: JobsContent;
  /** Addendum E9 (ISL-146): real ship classes and the hull -> class map, and the manufacturer design languages. Optional for older packs. */
  shipClasses?: ShipClassDef[];
  hullClasses?: Record<string, ShipClassId>;
  designLanguages?: DesignLanguage[];
}
