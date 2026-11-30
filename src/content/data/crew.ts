// Crew content (Addendum B3): roles, their effects and personality traits. Pure data, checked by tests/content/crew.test.ts.
// Effects are per skill point (1..10) and sum over the crew aboard, capped (see sim/game/holdings.ts crewFx).

export type CrewRole = 'gunner' | 'engineer' | 'pilot' | 'nav' | 'marine' | 'medic' | 'scientist' | 'quartermaster';
export const CREW_ROLES: readonly CrewRole[] = ['gunner', 'engineer', 'pilot', 'nav', 'marine', 'medic', 'scientist', 'quartermaster'];

export interface CrewRoleDef {
  id: CrewRole; name: string; effect: string;
  /** Base daily wage at skill 0; the wage is base + perSkill * skill. */
  wage: number;
}
export const CREW_ROLE_DEFS: readonly CrewRoleDef[] = [
  { id: 'gunner', name: 'Gunner', effect: 'Fire-control accuracy and reload rate', wage: 10 },
  { id: 'engineer', name: 'Engineer', effect: 'In-flight repair, heat and power', wage: 12 },
  { id: 'pilot', name: 'Pilot', effect: 'Turn and thrust response, evasion; can captain a parked ship', wage: 14 },
  { id: 'nav', name: 'Navigator', effect: 'Jump fuel and plotting', wage: 11 },
  { id: 'marine', name: 'Marine', effect: 'Boarding strength', wage: 11 },
  { id: 'medic', name: 'Medic', effect: 'Crew survival and morale', wage: 10 },
  { id: 'scientist', name: 'Scientist', effect: 'Scanning and exploration', wage: 12 },
  { id: 'quartermaster', name: 'Quartermaster', effect: 'Trade margins and storage fees', wage: 12 },
];
export const CREW_WAGE_PER_SKILL = 7;

export interface CrewTrait { id: string; name: string; desc: string; /** morale shift per day towards its resting value */ morale: number; /** multiplies the crew member's effect */ skillMul: number; wageMul: number }
export const CREW_TRAITS: readonly CrewTrait[] = [
  { id: 'steady', name: 'Steady', desc: 'Stays calm when the ship takes hits.', morale: 0.5, skillMul: 1, wageMul: 1 },
  { id: 'gifted', name: 'Gifted', desc: 'A natural. Asks to be paid like one.', morale: 0, skillMul: 1.15, wageMul: 1.25 },
  { id: 'frugal', name: 'Frugal', desc: 'Happy with a modest wage.', morale: 0, skillMul: 1, wageMul: 0.85 },
  { id: 'restless', name: 'Restless', desc: 'Gets bored aboard a parked ship.', morale: -0.5, skillMul: 1.05, wageMul: 1 },
  { id: 'veteran', name: 'Veteran', desc: 'Has seen worse than this.', morale: 0.25, skillMul: 1.1, wageMul: 1.15 },
  { id: 'green', name: 'Green', desc: 'Keen, cheap and still learning.', morale: 0.25, skillMul: 0.9, wageMul: 0.8 },
];

/** Daily rent per unit of goods held above a station's free capacity (a credit sink, design 10.1). */
export const STORAGE = {
  rentPerUnit: 2,
  /** Free capacity by site kind (units: 1 per module, 1 per tonne, shipSize x 8 per parked hull). Unlisted kinds use `defaultCap`. */
  capByKind: { station: 80, city: 60, outpost: 30, orbital: 80, port: 60 } as Record<string, number>,
  defaultCap: 40,
  shipUnits: 8,
  /** Unpaid days before the goods are impounded. */
  impoundAfter: 5,
  /** Releasing an impound costs the rent owed plus this fraction of the goods' value. */
  impoundFee: 0.1,
  /** Module resale value fraction (storage keeps the old 60%). */
  sellFraction: 0.6,
};

/** Fleet limits (B3). Escorts fly with the player; jobs run off-screen. */
export const FLEET_LIMITS = { jobBase: 8, jobPerRank: 1, jobMax: 24, ownedMax: 32, crewMax: 120 };

export interface FleetRoleDef { id: string; name: string; desc: string; /** days per cycle for the job */ cycle: number }
export const FLEET_ROLE_DEFS: readonly FleetRoleDef[] = [
  { id: 'escort', name: 'Escort', desc: 'Flies with you and takes wingman commands.', cycle: 0 },
  { id: 'hauler', name: 'Hauler', desc: 'Carries goods from one station store to another.', cycle: 2 },
  { id: 'miner', name: 'Miner', desc: 'Mines ore in a system and delivers it to a station store.', cycle: 3 },
  { id: 'patrol', name: 'Patrol', desc: 'Defends a system: earns bounties, strengthens its owner.', cycle: 2 },
  { id: 'scout', name: 'Scout', desc: 'Explores neighbouring systems and reveals map data.', cycle: 3 },
];
