// Runtime registration of the seeded generators (ISL-22, addendum A1). BASE_PACK stays the authored records only; this
// derives the generated ones from GALAXY_SEED, so they are identical on every load and a save needs only the ids.
//   YARD_VARIANTS   hull variants, sold by the yard of the base hull's faction (neutral hulls: any yard)
//   MAKER_MODULES   manufacturer quality tiers of the non-weapon modules, sold by some outfitters
//   registerMinors  the minor groups of a system, added to the FACTION lookup so saves and sites can name them
// Kept out of SHIPS/MODULES so NPC hull choice and autoFit keep to the authored lists.
//   SHIP_MAKERS     the ~300 ship manufacturers (ISL-146); their hull builds are not registered but resolved from the id on demand
import { SHIPS, SHIP, setHullResolver } from './data/hulls';
import { MODULES, MODULE } from './data/modules';
import { FACTION } from './data/factions';
import { makersFor, minorGroups, qualityVariant, yardVariants } from './generators';
import { shipMakers, resolveMakerHull, type ShipMaker } from './shipMakers';
import type { Faction, ModuleDef, ShipDef } from './schema';

export const GALAXY_SEED = 7741;

export const YARD_VARIANTS: ShipDef[] = yardVariants(SHIPS, GALAXY_SEED);
export const MAKER_MODULES: ModuleDef[] = MODULES
  .filter(m => !m.w && !m.weaponId && !m.variantOf)
  .flatMap(m => makersFor(m.id, GALAXY_SEED).map(mk => qualityVariant(m, mk, GALAXY_SEED)));
for (const h of YARD_VARIANTS) SHIP[h.id] = h;
for (const m of MAKER_MODULES) MODULE[m.id] = m;
export const SHIP_MAKERS: readonly ShipMaker[] = shipMakers(GALAXY_SEED);
// A maker hull id (`warden~kelrin-yards~m3L`) in a save or a fleet record resolves without being registered: the id says how to rebuild it.
setHullResolver(id => resolveMakerHull(id, GALAXY_SEED));

/** The seeded minor groups of one system, registered in FACTION on first call (idempotent). */
export function registerMinors(systemId: number, parent: Faction | undefined): Faction[] {
  const groups = minorGroups(GALAXY_SEED, systemId, parent && !parent.minor ? [parent] : []);
  for (const g of groups) FACTION[g.id] = g;
  return groups;
}
/** Drops minor groups from FACTION (their sector left the cache); a later lookup regenerates them (factions.ts). */
export function forgetMinors(ids: readonly string[]): void { for (const id of ids) delete FACTION[id]; }
