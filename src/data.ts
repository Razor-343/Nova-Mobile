// Compatibility shim: static content now lives in src/content/ (schema + data tables). Export names are unchanged.
export type { Faction, Commodity, Slot, WeaponDef, ModuleDef, ShipDef } from './content/schema';
export { FACTIONS, FACTION } from './content/data/factions';
export { COMMODITIES, COMMODITY, ECON } from './content/data/commodities';
export { SLOT_NAME, MODULES, MODULE } from './content/data/modules';
export { SHIPS, SHIP } from './content/data/hulls';
export { autoFit } from './content/data/autofit';
export { RANKS } from './content/data/ranks';
