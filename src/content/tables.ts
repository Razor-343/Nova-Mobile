// Flat re-exports of the content tables for game code (src/data.ts is the legacy path and re-exports the same names).
export type { Faction, Commodity, Slot, WeaponDef, ModuleDef, ShipDef } from './schema';
export { FACTIONS, FACTION } from './data/factions';
export { COMMODITIES, COMMODITY, ECON } from './data/commodities';
export { SLOT_NAME, MODULES, MODULE } from './data/modules';
export { SHIPS, SHIP } from './data/hulls';
export { autoFit } from './data/autofit';
export { RANKS } from './data/ranks';
export { GALAXY_SEED, YARD_VARIANTS, MAKER_MODULES, SHIP_MAKERS, registerMinors, forgetMinors } from './expand';
