// Industry jobs (ISL-66, Addendum D3): content tables. Timed jobs that run on the real clock on ships and on player stations
// and finish while the app is closed. Data only, no sim, no DOM. The rules live in src/sim/jobs.ts (timing) and
// src/sim/game/jobs.ts (hosts, limits, inputs and outputs); validateJobs() in content/validateJobs.ts checks this file as part of
// validatePack. Every recipe and item carries a research note (A5) and is named in docs/research/jobs.md. Original names only.
import type { BaseModuleId } from './data/bases';
import type { CrewRole } from './data/crew';

export type JobKind = 'refine' | 'fabricate' | 'research' | 'train' | 'maintain' | 'comms' | 'trade';
export const JOB_KINDS: readonly JobKind[] = ['refine', 'fabricate', 'research', 'train', 'maintain', 'comms', 'trade'];
export const JOB_KIND_NAME: Record<JobKind, string> = {
  refine: 'Refining', fabricate: 'Fabrication', research: 'Research', train: 'Crew training', maintain: 'Maintenance', comms: 'Communications', trade: 'Trade brokerage',
};

/** What a finished item is for. `repair`: restores hull. `outpost` / `station`: waives the credit cost of a claim (bases.ts). `stock`: kept for later systems. */
export type ItemUse = 'repair' | 'outpost' | 'station' | 'stock';
export interface JobItem {
  id: string; name: string; desc: string; use: ItemUse;
  /** Credits it fetches from any station market (items are sold, never bought). */
  value: number;
  /** Research note (A5): the real-world analogue and where the figures are explained. */
  ref: { analogue: string; researchDoc: string };
}

/** What the player picks when queueing: a crew member to train, or a commodity to broker. */
export type JobPick = 'crew' | 'commodity';

export interface JobRecipe {
  id: string; name: string; desc: string; kind: JobKind;
  /** Where it can run: a ship, a player station, or both. */
  where: 'ship' | 'station' | 'both';
  /** Real milliseconds at no crew bonus. */
  ms: number;
  /** Power the job draws while it runs. */
  power: number;
  /** Inputs, paid when the job is queued (refunded if it is cancelled): commodity tonnes, fabricated items, survey data (cr of unsold data), credits. */
  in: { cargo?: Record<string, number>; items?: Record<string, number>; data?: number; credits?: number };
  /** Outputs, delivered when the job is collected. `cargo` and `items` are per run; `repair` is a hull fraction (a station clears one damaged module). */
  out: { cargo?: Record<string, number>; items?: Record<string, number>; data?: number; credits?: number; codex?: string[]; unlocks?: string[]; xp?: number; repair?: number };
  /** The crew role whose skill shortens the job (JOB_RULES.roleSpeed per skill point, capped). Training uses the trainee's own role. */
  role?: CrewRole;
  /** Needs a relay beacon in range (comms and trade). */
  relay?: boolean;
  /** `pick` supplies a trainee or a commodity; for `commodity`, `in.cargo` is keyed by the placeholder `*`. */
  pick?: JobPick;
  /** Locked until a research job (or the start of the game, when absent) unlocks it. */
  locked?: boolean;
  /** Needs at least one of these codex entries unlocked (anomalies found, storms flown): ties research to the exploration data of ISL-60. */
  needs?: { codexAny?: string[] };
  /** Training: the trainee's least skill. */
  minSkill?: number;
  /** Research note (A5): what the recipe models and how its figures were chosen. `ref` names the real analogue and the document. */
  note: string;
  ref: { analogue: string; researchDoc: string };
}

const MIN = 60_000;
const DOC = 'docs/research/jobs.md';
const R = (r: JobRecipe): JobRecipe => r;
const I = (i: JobItem): JobItem => i;

export const JOB_ITEMS: readonly JobItem[] = [
  I({ id: 'ammo-pack', name: 'Ammunition pack', desc: 'Pressed rounds in sealed cassettes. Held for the arsenal.', use: 'stock', value: 260,
    ref: { analogue: 'NATO linked-belt and cassette ammunition packs (20-30 mm), 1:1 packed by mass', researchDoc: DOC } }),
  I({ id: 'missile-pack', name: 'Missile pack', desc: 'A crated seeker round with its launch rail. Held for the arsenal.', use: 'stock', value: 900,
    ref: { analogue: 'Canistered missile rounds (Mk 41 and Sylver cells ship each missile sealed in its own canister)', researchDoc: DOC } }),
  I({ id: 'drone-pack', name: 'Drone pack', desc: 'A folded workshop drone and its charge. Held for the arsenal.', use: 'stock', value: 700,
    ref: { analogue: 'Small expendable and loitering drones shipped folded in a transit canister (Switchblade-class)', researchDoc: DOC } }),
  I({ id: 'repair-parts', name: 'Repair parts', desc: 'Plating, seals and wiring looms. Spend them on a maintenance job, or patch the hull at once for a little.', use: 'repair', value: 180,
    ref: { analogue: 'ISS orbital replacement units (ORU) and the shuttle-era spares pool: the standard answer to a failed part is to swap it', researchDoc: DOC } }),
  I({ id: 'outpost-kit', name: 'Outpost kit', desc: 'A crated pad, tent hab and survey stakes. Waives the credit cost of claiming ground.', use: 'outpost', value: 4000,
    ref: { analogue: 'Antarctic field-station and Mars-analogue habitat kits (flat-pack, assembled on site)', researchDoc: DOC } }),
  I({ id: 'station-kit', name: 'Station kit', desc: 'A core frame and docking lights. Waives the credit cost of an orbit claim, or of upgrading an outpost into a station.', use: 'station', value: 14000,
    ref: { analogue: 'ISS Node and Zarya module launches: a core is built on the ground and assembled in orbit', researchDoc: DOC } }),
  I({ id: 'gate-kit', name: 'Gate kit', desc: 'The frame and coils for a jump gate. Nothing can be built with it yet; it keeps its value.', use: 'stock', value: 30000,
    ref: { analogue: 'Large superconducting magnet cold-mass shipments (ITER toroidal field coils) and tokamak sector assembly', researchDoc: DOC } }),
];
/** The jobs tables as carried by a content pack. */
export interface JobsContent { recipes: readonly JobRecipe[]; items: readonly JobItem[] }
export const JOB_ITEM: Record<string, JobItem> = Object.fromEntries(JOB_ITEMS.map(i => [i.id, i]));

export const JOB_RECIPES: readonly JobRecipe[] = [
  // ---- refining (ship: needs an ore-refinery module; station: a refinery)
  R({ id: 'refine-ferrous', name: 'Smelt ferrous ore', desc: 'Four tonnes of ferrous ore make three of refined alloys.', kind: 'refine', where: 'both', ms: 20 * MIN, power: 2,
    in: { cargo: { ferrous: 4 } }, out: { cargo: { alloys: 3 } }, role: 'engineer',
    note: 'Electric-arc steelmaking recovers about 75 to 90 percent of the charge as metal; the game takes three quarters, matching the Refinery module ratio in the station tables.',
    ref: { analogue: 'Electric arc furnace steelmaking, 75-90 percent metallic yield per heat', researchDoc: DOC } }),
  R({ id: 'refine-ice', name: 'Melt and filter ice', desc: 'Four tonnes of volatile ice make three of purified water.', kind: 'refine', where: 'both', ms: 15 * MIN, power: 2,
    in: { cargo: { ice: 4 } }, out: { cargo: { water: 3 } }, role: 'engineer',
    note: 'Water recovery plants on the ISS reclaim 90 to 98 percent of the water; raw ice carries dust and volatiles, so a quarter is lost as sludge.',
    ref: { analogue: 'ISS Water Recovery System (about 93 percent) and lunar ice mining studies', researchDoc: DOC } }),
  R({ id: 'refine-rare', name: 'Separate rare earths', desc: 'Four tonnes of rare-earth ore make two tonnes of electronics.', kind: 'refine', where: 'both', ms: 40 * MIN, power: 3,
    in: { cargo: { rareearth: 4 } }, out: { cargo: { electronics: 2 } }, role: 'engineer',
    note: 'Rare-earth separation is a long solvent-extraction chain with low mass yield; the game collapses it to one slow job at a one-in-two yield by mass.',
    ref: { analogue: 'Solvent-extraction separation of rare-earth oxides (hundreds of stages) and magnet manufacture', researchDoc: DOC } }),
  R({ id: 'refine-crystal', name: 'Cut lattice crystal', desc: 'Three tonnes of lattice crystal make two of electronics.', kind: 'refine', where: 'both', ms: 45 * MIN, power: 3,
    in: { cargo: { crystal: 3 } }, out: { cargo: { electronics: 2 } }, role: 'engineer',
    note: 'Crystal boules lose a third to sawing kerf, sorting and off-cuts before they become usable wafers.',
    ref: { analogue: 'Silicon boule slicing into wafers (kerf loss near 40 percent)', researchDoc: DOC } }),

  // ---- fabrication (ship: a shipboard workshop; station: a factory)
  R({ id: 'fab-ammo', name: 'Press ammunition', desc: 'Two tonnes of alloys become an ammunition pack.', kind: 'fabricate', where: 'both', ms: 10 * MIN, power: 2,
    in: { cargo: { alloys: 2 } }, out: { items: { 'ammo-pack': 1 } }, role: 'engineer',
    note: 'Cartridge cases and projectiles are drawn and pressed from metal stock; a cassette of a few hundred rounds weighs on the order of a tonne with its packing.',
    ref: { analogue: 'Small-calibre cartridge manufacture (deep drawing of brass and steel cases)', researchDoc: DOC } }),
  R({ id: 'fab-repair', name: 'Make repair parts', desc: 'An alloy plate and a spool of polymer make two sets of repair parts.', kind: 'fabricate', where: 'both', ms: 12 * MIN, power: 1,
    in: { cargo: { alloys: 1, polymers: 1 } }, out: { items: { 'repair-parts': 2 } }, role: 'engineer',
    note: 'Shipboard fabrication of spares was shown on the ISS with polymer 3D printers; one tonne of stock yields many small parts.',
    ref: { analogue: 'ISS Additive Manufacturing Facility and the Made In Space printer, 2014-', researchDoc: DOC } }),
  R({ id: 'fab-drones', name: 'Assemble drones', desc: 'Electronics and alloys make a drone pack.', kind: 'fabricate', where: 'both', ms: 20 * MIN, power: 2,
    in: { cargo: { electronics: 2, alloys: 1 } }, out: { items: { 'drone-pack': 1 } }, role: 'engineer',
    note: 'A small drone is mostly avionics and a light airframe; the game prices it as two electronics and a plate.',
    ref: { analogue: 'Small unmanned aircraft production (avionics-dominated bill of materials)', researchDoc: DOC } }),
  R({ id: 'fab-missiles', name: 'Assemble missiles', desc: 'Alloys and electronics make a missile pack. Needs the survey analysis first.', kind: 'fabricate', where: 'both', ms: 25 * MIN, power: 3,
    in: { cargo: { alloys: 2, electronics: 1 } }, out: { items: { 'missile-pack': 1 } }, role: 'engineer', locked: true,
    note: 'A missile is a seeker, a motor and a warhead in a canister; the seeker electronics dominate the cost, so the game makes one electronics unit the gating input.',
    ref: { analogue: 'Missile final assembly and canister loading (seeker, motor, warhead integration)', researchDoc: DOC } }),
  R({ id: 'fab-outpost-kit', name: 'Build an outpost kit', desc: 'Machinery and alloys make a flat-pack outpost. Needs the anomaly analysis first.', kind: 'fabricate', where: 'station', ms: 60 * MIN, power: 3,
    in: { cargo: { machinery: 6, alloys: 10 } }, out: { items: { 'outpost-kit': 1 } }, role: 'engineer', locked: true,
    note: 'The kit uses the same tonnage as a rig order in the outpost tables (six machinery, ten alloys), prefabricated instead of hauled loose.',
    ref: { analogue: 'Prefabricated expedition-base kits (flat-pack hab modules, pallets and anchors)', researchDoc: DOC } }),
  R({ id: 'fab-station-kit', name: 'Build a station kit', desc: 'A core frame from machinery, alloys and electronics. Needs the precursor analysis first.', kind: 'fabricate', where: 'station', ms: 120 * MIN, power: 4,
    in: { cargo: { machinery: 12, alloys: 20, electronics: 6 } }, out: { items: { 'station-kit': 1 } }, role: 'engineer', locked: true,
    note: 'Sized between a station core and a reactor order in the station tables; a core is the heaviest single module to build.',
    ref: { analogue: 'Space-station core module fabrication (Zarya, Unity, Tianhe core module)', researchDoc: DOC } }),
  R({ id: 'fab-gate-kit', name: 'Build a gate kit', desc: 'Heavy machinery for a jump gate frame. Needs the precursor analysis first.', kind: 'fabricate', where: 'station', ms: 240 * MIN, power: 4,
    in: { cargo: { machinery: 20, alloys: 30, electronics: 15 } }, out: { items: { 'gate-kit': 1 } }, role: 'engineer', locked: true,
    note: 'A gate is the largest structure in the game; its kit is five times a station core by tonnage and takes four real hours so it is a long project, not a click.',
    ref: { analogue: 'ITER vacuum vessel sector and toroidal field coil assembly (years of fabrication, scaled down)', researchDoc: DOC } }),

  // ---- research (ship: a science module; station: a sensor array). Inputs are unsold survey data (ISL-60).
  R({ id: 'res-survey', name: 'Analyse survey data', desc: 'Reduce a batch of unsold survey data: it sells for more, and the analysis unlocks missile fabrication.', kind: 'research', where: 'both', ms: 30 * MIN, power: 2,
    in: { data: 500 }, out: { data: 700, codex: ['rs_survey'], unlocks: ['fab-missiles'] }, role: 'scientist',
    note: 'Raw instrument data is worth little until calibrated and catalogued; cataloguing adds a few tens of percent in value (here 40 percent) and sets the standards the next steps use.',
    ref: { analogue: 'Mission data processing pipelines: raw telemetry (level 0) to calibrated products (level 2) at NASA PDS and ESA PSA', researchDoc: DOC } }),
  R({ id: 'res-anomaly', name: 'Study an anomaly record', desc: 'Needs one anomaly or storm in the codex. Turns its data into a paper that sells for far more, and unlocks outpost kits.', kind: 'research', where: 'both', ms: 60 * MIN, power: 3,
    in: { data: 1200 }, out: { data: 2000, codex: ['rs_anomaly'], unlocks: ['fab-outpost-kit'] }, role: 'scientist',
    needs: { codexAny: ['fd_probe', 'fd_lens', 'fd_ghost', 'fd_rift', 'fd_void_storm'] },
    note: 'A single unusual observation is worth much more once it is written up and cross-checked against others; the game pays two thirds more than the raw data and requires that a find exists to study.',
    ref: { analogue: 'Peer-reviewed publication of a single anomalous observation (Voyager and Pioneer flyby anomaly studies)', researchDoc: DOC } }),
  R({ id: 'res-precursor', name: 'Study a precursor relic', desc: 'Consumes a tonne of relics and survey data. Unlocks station and gate kits.', kind: 'research', where: 'both', ms: 90 * MIN, power: 4,
    in: { data: 800, cargo: { relics: 1 } }, out: { data: 3000, codex: ['rs_precursor'], unlocks: ['fab-station-kit', 'fab-gate-kit'] }, role: 'scientist',
    note: 'Relics are destroyed in part by analysis; the game consumes one tonne to make a lasting paper, the strongest data sale in the tables.',
    ref: { analogue: 'Destructive analysis of returned samples (Hayabusa2 and OSIRIS-REx curation: a few percent of a sample is consumed per study)', researchDoc: DOC } }),

  // ---- crew training: needs a trainee; the longer course needs skill 3
  R({ id: 'train-basic', name: 'Basic drill', desc: 'A shift of drills for one crew member. A more skilled crew member of the same role aboard shortens it.', kind: 'train', where: 'both', ms: 20 * MIN, power: 1,
    in: { credits: 200 }, out: { xp: 45 }, pick: 'crew',
    note: 'Refresher training is cheap and short; the xp is a fraction of one skill level so several drills make a rank.',
    ref: { analogue: 'Shipboard watchstander drills and qualification boards (US Navy PQS)', researchDoc: DOC } }),
  R({ id: 'train-advanced', name: 'Advanced course', desc: 'A long course for one crew member of skill 3 or more. Bigger gain, higher fee.', kind: 'train', where: 'both', ms: 60 * MIN, power: 1,
    in: { credits: 800 }, out: { xp: 150 }, pick: 'crew', minSkill: 3,
    note: 'Specialist schools take weeks and cost several times what drills do; the game compresses that to an hour and a three-times xp reward.',
    ref: { analogue: 'Specialist schools (naval advanced technical training, flight instructor courses)', researchDoc: DOC } }),

  // ---- maintenance
  R({ id: 'maint-hull', name: 'Refit the hull', desc: 'Spend repair parts to restore a third of the hull. A station clears one damaged module.', kind: 'maintain', where: 'both', ms: 15 * MIN, power: 1,
    in: { items: { 'repair-parts': 1 } }, out: { repair: 0.33 }, role: 'engineer',
    note: 'Planned maintenance swaps a few parts and restores most of a system; the game restores a third of the hull for one set of parts.',
    ref: { analogue: 'Scheduled maintenance windows (ISS ORU swaps, aircraft C-checks)', researchDoc: DOC } }),

  // ---- communications and trade: only in range of a relay beacon
  R({ id: 'comm-uplink', name: 'Uplink survey data', desc: 'Send a batch of unsold survey data to the cartographers through a relay. Pays more than selling in person.', kind: 'comms', where: 'both', ms: 10 * MIN, power: 1,
    in: { data: 1000 }, out: { credits: 1150 }, role: 'nav', relay: true,
    note: 'Data relayed in bulk and sold ahead of the courier is worth a premium for its freshness; the game pays 15 percent over the guild rate.',
    ref: { analogue: 'Deep Space Network relay passes and the Tracking and Data Relay Satellite system (data downlink scheduling)', researchDoc: DOC } }),
  R({ id: 'trade-broker', name: 'Broker a cargo lot', desc: 'Sell ten tonnes of a chosen commodity at a price ten percent over its base, through a relay. Pays no market depth.', kind: 'trade', where: 'both', ms: 20 * MIN, power: 1,
    in: { cargo: { '*': 10 } }, out: {}, role: 'quartermaster', relay: true, pick: 'commodity',
    note: 'A broker who finds a buyer ahead of delivery earns a spread of about ten percent over spot; there is no depth modelling in the game, which keeps the job from competing with the market.',
    ref: { analogue: 'Commodity forward sales and freight brokerage (broker commission and spread)', researchDoc: DOC } }),
];
export const JOB_RECIPE: Record<string, JobRecipe> = Object.fromEntries(JOB_RECIPES.map(r => [r.id, r]));
export const JOBS: JobsContent = { recipes: JOB_RECIPES, items: JOB_ITEMS };

/** Which running station module offers which job kinds (each running module is one bay, times its level). */
export const STATION_BAYS: Partial<Record<BaseModuleId, readonly JobKind[]>> = {
  core: ['maintain'],
  refinery: ['refine'],
  factory: ['fabricate', 'maintain'],
  sensor: ['research', 'comms'],
  habitat: ['train'],
  market: ['trade', 'comms'],
  dock: ['maintain'],
};

export const JOB_RULES = {
  /** Jobs queued per host, running and waiting together (done jobs wait for collection and do not count). */
  queueMax: 8,
  /** Ship: one bay for a bare hull, plus one per workshop module (refinery, science, repair, salvage, drilling), up to this many. */
  shipSlotMax: 4,
  /** Power a ship can spare for jobs even with none left over: a bare workshop's batteries. */
  shipBasePower: 2,
  /** Crew skill points of the matching role shorten a job by this fraction each, capped at `speedCap` (a 50 percent bonus is a 33 percent shorter job). */
  roleSpeed: 0.03, speedCap: 0.5,
  /** An instructor (same role, higher skill) shortens training by this much per skill point of difference, capped. */
  instructorSpeed: 0.05, instructorCap: 0.4,
  /** Fraction of a job's input refunded when it is cancelled before it finishes. */
  refund: 1,
  /** Hull fraction one set of repair parts patches when used directly. */
  patch: 0.1,
  /** Trade brokerage price over the commodity's base price. */
  brokerMargin: 1.1,
};

/** Relay beacons (comms and trade). Every settled system's own beacon covers it and its neighbours one jump out; a player station's running sensor array reaches further. */
export const RELAY = { settledJumps: 1, stationJumps: 2 };
