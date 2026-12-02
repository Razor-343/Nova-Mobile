// ISL-55 (M5.5a) shared contract: the plain-data types of owned assets, station storage and crews (Addendum B1, B3).
// Types, defaults and the pure crew-effect maths only. No import of state.ts, so state.ts, migrate.ts and the UI can all depend
// on it without cycles. Behaviour lives in assets.ts (storage, ships, crew, fleet jobs).
import { CREW_TRAITS, CrewRole } from '../../content/data/crew';
import type { PropertyKind } from '../../content/data/volumes';

export type { CrewRole };
export type FleetRole = 'escort' | 'hauler' | 'miner' | 'patrol' | 'scout';
export const FLEET_ROLES: readonly FleetRole[] = ['escort', 'hauler', 'miner', 'patrol', 'scout'];
export type JobRole = Exclude<FleetRole, 'escort'>;
export const JOB_ROLES: readonly JobRole[] = ['hauler', 'miner', 'patrol', 'scout'];

/** `ship` value of a crew member aboard the ship the player is flying. */
export const FLAGSHIP = 'flag';

export interface CrewMember {
  id: string; name: string; portrait: number; role: CrewRole;
  skill: number;                    // 1..10
  xp: number; wage: number;         // credits per day, paid on day ticks
  morale: number;                   // 0..100
  traits: string[];                 // ids from content/data/crew.ts CREW_TRAITS
  /** FLAGSHIP, an OwnedShip id, or null when ashore at `at`. */
  ship: string | null; at: string;  // `at`: site id where they wait while ashore
  hiredDay: number;
  unpaid: number;                   // consecutive unpaid days; three and they quit
  /** ISL-64: years of galaxy time they did not live through (cryosleep, time dilation on a long haul); see interstellar.ts crewAge. */
  dilation?: number;
}

/** An off-screen job, simulated in summary on day ticks (assets.ts runJobs). */
export interface FleetJob {
  role: JobRole; sys: number;       // the system the job works in (hauler: destination system)
  from?: string; to?: string;       // hauler: site ids of the source and destination stores
  commodity?: string;               // hauler: what to carry; miner: ore mined (chosen when set)
  next: number;                     // day the current cycle finishes
  done: number; earned: number;     // cycles completed and credits earned (or goods delivered) since assignment
  last: string;                     // result line of the latest cycle, shown in the assets window
}

/** A ship the player owns that is not the one flown. Keeps its fitting, cargo and damage. */
export interface OwnedShip {
  id: string; ship: string; mods: string[]; hull: number; fuel: number; cargo: Record<string, number>;
  sys: number; site: string;        // where it is parked (the job's home while it works)
  insured: boolean;
  captain: string | null;           // CrewMember id
  role: JobRole | null; job: FleetJob | null;
  impounded: boolean;
}

/**
 * Where a stored stack sits, for the drag-and-drop windows (E-D1) and walkable warehouses (E8). Optional everywhere: a stack with
 * no placement is simply "somewhere in the store". `lot` is a PropertyLot id, or null for the free personal storage; x, y, z are
 * metres inside that space and rot is a yaw in degrees.
 */
export interface Placement { lot: string | null; x: number; y: number; z: number; rot: number }
/** A hangar lot, warehouse or ship berth the player bought at a station. One-time purchase, no rent. */
export interface PropertyLot { id: string; kind: PropertyKind; m3: number; paid: number }

/** The player's storage at one station. Capacity is the free personal storage plus the lots; there are no time-based fees. */
export interface StationStore {
  mods: string[]; cargo: Record<string, number>;
  lots: PropertyLot[];
  /** Optional placement of stacks, keyed by item key (volume.ts: `c:<commodity>`, `m:<module>`, `s:<ownedShipId>`). */
  place: Record<string, Placement>;
}

/** Save v7 section: everything the player owns besides the flown ship, plus crews. */
export interface AssetsState {
  storage: Record<string, StationStore>;   // key: site id
  ships: OwnedShip[]; crew: CrewMember[];
  nextId: number;                          // counter for OwnedShip and CrewMember ids
  jobsDay: number;                         // last day the fleet jobs were processed
  digest: { cycles: number; credits: number; goods: number };   // this week's off-screen results, summarised in the news on day 7
}
export const assetsDefaults = (day = 1): AssetsState => ({ storage: {}, ships: [], crew: [], nextId: 1, jobsDay: day, digest: { cycles: 0, credits: 0, goods: 0 } });
export const emptyStore = (): StationStore => ({ mods: [], cargo: {}, lots: [], place: {} });

// ------------------------------------------------------------------ crew effects (pure)

export interface CrewFx {
  aim: number; reload: number;                         // gunner: multipliers on fire-control accuracy and reload rate
  repair: number; heat: number; power: number;         // engineer: repair-rate multiplier, extra cooling, extra power fraction
  turn: number; thrust: number; evasion: number;       // pilot
  jumpFuel: number;                                    // nav (Navigator): multiplier on fuel per jump
  boarding: number;                                    // marine: multiplier on boarding strength
  casualty: number; moraleRegen: number;               // medic: multiplier on casualty chance, morale per day
  scan: number;                                        // scientist: multiplier on survey value
  tradeMargin: number;                                  // quartermaster: multiplier on sale proceeds
}
export const NO_FX: Readonly<CrewFx> = { aim: 1, reload: 1, repair: 1, heat: 0, power: 0, turn: 1, thrust: 1, evasion: 0, jumpFuel: 1, boarding: 1, casualty: 1, moraleRegen: 0, scan: 1, tradeMargin: 1 };

const TRAIT = Object.fromEntries(CREW_TRAITS.map(t => [t.id, t]));
/** One crew member's effective strength: skill, scaled by traits and by morale (0.75 at morale 0, 1.1 at 100). */
export function crewPower(c: Pick<CrewMember, 'skill' | 'traits' | 'morale'>): number {
  let mul = 1; for (const t of c.traits) mul *= TRAIT[t]?.skillMul ?? 1;
  return c.skill * mul * (0.75 + 0.35 * Math.min(100, Math.max(0, c.morale)) / 100);
}

/** What the crew aboard one ship do for it. Each effect sums the strength of its role's members and saturates at a cap. */
export function crewFx(aboard: ReadonlyArray<Pick<CrewMember, 'role' | 'skill' | 'traits' | 'morale'>>): CrewFx {
  if (!aboard.length) return { ...NO_FX };
  const s: Record<CrewRole, number> = { gunner: 0, engineer: 0, pilot: 0, nav: 0, marine: 0, medic: 0, scientist: 0, quartermaster: 0 };
  for (const c of aboard) s[c.role] += crewPower(c);
  const cap = (v: number, hi: number) => Math.min(hi, v);
  return {
    aim: 1 + cap(s.gunner * 0.02, 0.3), reload: 1 + cap(s.gunner * 0.015, 0.25),
    repair: 1 + cap(s.engineer * 0.04, 0.6), heat: cap(s.engineer * 0.03, 0.5), power: cap(s.engineer * 0.015, 0.2),
    turn: 1 + cap(s.pilot * 0.02, 0.25), thrust: 1 + cap(s.pilot * 0.012, 0.15), evasion: cap(s.pilot * 0.02, 0.3),
    jumpFuel: 1 - cap(s.nav * 0.02, 0.25),
    boarding: 1 + cap(s.marine * 0.08, 1),
    casualty: 1 - cap(s.medic * 0.05, 0.6), moraleRegen: cap(s.medic * 0.1, 1.5),
    scan: 1 + cap(s.scientist * 0.04, 0.5),
    tradeMargin: 1 + cap(s.quartermaster * 0.008, 0.1),
  };
}

