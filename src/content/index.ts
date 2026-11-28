import type { ContentPack } from './schema';
import { FACTIONS } from './data/factions';
import { COMMODITIES, ECON } from './data/commodities';
import { MODULES } from './data/modules';
import { SHIPS } from './data/hulls';
import { WEAPONS } from './data/weapons';
import { AMMO } from './data/ammo';
import { EVENTS, CHAINS } from './events';

export * from './schema';
export * from './scale';
export * from './generators';
export { WEAPONS, AMMO };

/** The authored base pack. validate.ts checks it in tests/content.test.ts. */
export const BASE_PACK: ContentPack = {
  factions: FACTIONS, commodities: COMMODITIES, economies: ECON, modules: MODULES, hulls: SHIPS,
  weapons: WEAPONS, ammo: AMMO, events: EVENTS, chains: CHAINS,
};
