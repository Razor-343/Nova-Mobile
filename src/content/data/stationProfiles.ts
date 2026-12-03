// Living stations (ISL-195): tuning for the station profile (sim/game/stationProfile.ts). Data only; validateStationProfiles() checks it
// (tests/content/stationProfiles.test.ts). A profile is derived, never saved: population, upgrade level, wealth and condition of every station,
// base and settlement, from its type, galaxy location, owning faction and the system's security status. See docs/living-stations.md.

/** Population bands, sparsest first. A station's band is the last one whose `min` its headcount reaches. `crowd` scales the ambient
 *  figures of its interior (interior/npcs.ts) and `walkers` is the share of them that walk between rooms on the day shift. */
export const POP_BANDS = [
  { id: 'skeleton', name: 'Skeleton crew', min: 0, crowd: 0.35, walkers: 0.25 },
  { id: 'sparse', name: 'Sparse', min: 300, crowd: 0.6, walkers: 0.3 },
  { id: 'settled', name: 'Settled', min: 2_000, crowd: 1, walkers: 0.4 },
  { id: 'busy', name: 'Busy', min: 12_000, crowd: 1.4, walkers: 0.5 },
  { id: 'teeming', name: 'Teeming', min: 60_000, crowd: 1.8, walkers: 0.6 },
] as const;
export type PopBandId = typeof POP_BANDS[number]['id'];

/** `population` 0..1 of the profile: log10(headcount) mapped from POP_SCALE.lo (0) to POP_SCALE.hi (1). */
export const POP_SCALE = { lo: 1.5, hi: 6 } as const;

/** Upgrade levels run 0 (patched prefab) to UPGRADE_MAX (flagship). Interiors gate optional rooms on it (stationSets.ts `minUpgrade`). */
export const UPGRADE_MAX = 3;
export const UPGRADE_NAMES = ['Patched', 'Standard', 'Modern', 'Flagship'] as const;

/** Condition from wear (0 spotless .. 1 grimy): below `clean` reads clean, below `worn` worn, else patched. */
export const CONDITION_WEAR = { clean: 0.3, worn: 0.6 } as const;

/** Day and night on a station (galaxy clock hours, 0..24): on the day shift every walker walks; at night only `nightWalkers` of them do. */
export const SHIFTS = { dayFrom: 7, dayTo: 22, nightWalkers: 0.35 } as const;

/** Baseline per station type (galaxy.ts STATION_TYPES) and per settlement kind (`site:<kind>`, SITE_SERVICES): `pop` is log10 of the
 *  headcount of an average one, `upgrade` its average level (0..3) and `wealth` (0..1) before location, faction and security move them. */
export const PROFILE_TYPES: Record<string, { pop: number; upgrade: number; wealth: number }> = {
  tradehub: { pop: 4.1, upgrade: 1.5, wealth: 0.6 }, shipyard: { pop: 3.7, upgrade: 1.5, wealth: 0.55 }, refinery: { pop: 3.0, upgrade: 1.05, wealth: 0.4 },
  research: { pop: 2.9, upgrade: 1.5, wealth: 0.5 }, military: { pop: 3.6, upgrade: 1.4, wealth: 0.45 }, fueldepot: { pop: 2.5, upgrade: 0.9, wealth: 0.35 },
  habitat: { pop: 4.4, upgrade: 1.5, wealth: 0.5 }, miningstation: { pop: 2.9, upgrade: 0.9, wealth: 0.35 }, pirate: { pop: 3.2, upgrade: 0.75, wealth: 0.4 },
  'site:city': { pop: 5.1, upgrade: 1.5, wealth: 0.6 }, 'site:colony': { pop: 3.6, upgrade: 1.05, wealth: 0.4 }, 'site:outpost': { pop: 2.3, upgrade: 0.6, wealth: 0.25 },
  'site:dig': { pop: 2.4, upgrade: 0.6, wealth: 0.3 },
};

/** How location, security (the system's patrol cover) and tech move an NPC station: added to log10(headcount), the upgrade level and wealth. */
export const PROFILE_WEIGHTS = {
  /** Per point of security (-1..1). High-sec stations are bigger, better kept and richer; null-sec ones are small and patched. */
  popPerSec: 0.45, upgradePerSec: 0.36, wealthPerSec: 0.12,
  /** Per unit of `core` (0 = the galaxy's rim, 1 = its centre): the old core worlds are crowded, well built and rich. */
  popPerCore: 0.5, upgradePerCore: 0.5, wealthPerCore: 0.15,
  /** Per tech level above 3 of the site (1..5). */
  popPerTech: 0.12, upgradePerTech: 0.21, wealthPerTech: 0.05,
  /** A faction capital's stations. */
  capitalPop: 0.4, capitalUpgrade: 0.5, capitalWealth: 0.1,
  /** Deterministic per-station spread (uniform, +-): two hubs in one system still differ. */
  popJitter: 0.25, upgradeJitter: 0.3, wealthJitter: 0.08,
  /** Wear 0 = spotless, 1 = patched and grimy (sets `condition`). */
  wearBase: 0.45, wearPerSec: -0.3, wearPerUpgrade: -0.15,
} as const;

/** Faction character: added to log10(headcount), the upgrade level, wealth and wear. Factions not listed use DEFAULT_TRAIT (PIRATE_TRAIT for pirates). */
export interface FactionTrait { pop: number; upgrade: number; wealth: number; wear: number }
export const DEFAULT_TRAIT: FactionTrait = { pop: 0, upgrade: 0, wealth: 0, wear: 0 };
export const PIRATE_TRAIT: FactionTrait = { pop: -0.2, upgrade: -0.35, wealth: 0.05, wear: 0.3 };
export const FACTION_TRAITS: Record<string, FactionTrait> = {
  concord: { pop: 0.25, upgrade: 0.35, wealth: 0.12, wear: -0.15 },   // wealthy old core worlds
  hegemony: { pop: 0.1, upgrade: 0.2, wealth: 0, wear: -0.05 },       // order at gunpoint: clean, functional
  combine: { pop: 0.2, upgrade: 0.1, wealth: 0.1, wear: 0.05 },       // industrial cartel
  freehold: { pop: -0.15, upgrade: -0.2, wealth: -0.08, wear: 0.15 }, // frontier settlers
  covenant: { pop: -0.2, upgrade: 0.25, wealth: 0, wear: -0.1 },      // small, scholarly, well kept
  drift: { pop: -0.3, upgrade: -0.25, wealth: -0.1, wear: 0.2 },      // nomads living aboard their ships
  independent: { pop: -0.05, upgrade: -0.05, wealth: 0, wear: 0.05 },
  korvane: { pop: 0.05, upgrade: 0.3, wealth: 0.05, wear: -0.15 },
  helix: { pop: 0.1, upgrade: 0.25, wealth: 0.08, wear: -0.2 },
  ironvein: { pop: -0.1, upgrade: -0.1, wealth: -0.05, wear: 0.2 },
  aurelian: { pop: 0.15, upgrade: 0.2, wealth: 0.1, wear: -0.05 },
};

/** Player stations and outposts (ISL-27): headcount from their built modules (residents and the traffic a module draws) plus staff,
 *  upgrade level from how much is built. A module not listed adds `PLAYER_POP.other`. */
export const PLAYER_POP: Record<string, number> & { other: number } = {
  core: 12, reactor: 4, dock: 40, habitat: 150, hab: 20, storage: 4, depot: 4, factory: 30, shipyard: 60, turret: 6, sensor: 6, market: 90, rig: 8, refinery: 12,
  other: 8,
};
/** Upgrade level of a player holding: (built modules + module levels above 1) / this, capped at UPGRADE_MAX. */
export const PLAYER_MODULES_PER_UPGRADE = 3;
/** Wealth of a player holding: `base` + `perUpgrade` per upgrade level + `perStaff` per staff member, capped at 1. */
export const PLAYER_WEALTH = { base: 0.2, perUpgrade: 0.15, perStaff: 0.02 } as const;
