import type { ContentPack } from './schema';
import { FACTIONS } from './data/factions';
import { COMMODITIES, ECON } from './data/commodities';
import { MODULES } from './data/modules';
import { SHIPS } from './data/hulls';
import { WEAPONS } from './data/weapons';
import { AMMO } from './data/ammo';
import { EVENTS, CHAINS } from './events';
import { CHARACTERS } from './campaign/characters';
import { CAMPAIGN } from './campaign/missions';
import { CODEX } from './campaign/codex';
import { RIVALS } from './campaign/rivals';
import { CHAIN_TEMPLATES } from './events/templates';
import { YARD_VARIANTS, MAKER_MODULES } from './expand';
import { BOARDING } from './boarding';
import { JOBS } from './jobs';
import { SHIP_CLASSES, HULL_CLASS } from './data/shipClasses';
import { DESIGN_LANGUAGES } from './data/designLanguages';

export * from './schema';
export * from './scale';
export * from './generators';
export * from './shipMakers';
export { SHIP_CLASSES, SHIP_CLASS, HULL_CLASS, shipClassOf, hullLengthM, hullCrew, hullMassT, baseHullId } from './data/shipClasses';
export { DESIGN_LANGUAGES, DESIGN_LANGUAGE } from './data/designLanguages';
export { GALAXY_SEED, YARD_VARIANTS, MAKER_MODULES, SHIP_MAKERS, registerMinors } from './expand';
export { WEAPONS, AMMO, CHARACTERS, CAMPAIGN, CODEX, RIVALS, CHAIN_TEMPLATES, BOARDING, JOBS };

/** The authored base pack. validate.ts checks it in tests/content.test.ts. */
export const BASE_PACK: ContentPack = {
  factions: FACTIONS, commodities: COMMODITIES, economies: ECON, modules: MODULES, hulls: SHIPS,
  weapons: WEAPONS, ammo: AMMO, events: EVENTS, chains: CHAINS,
  characters: CHARACTERS, campaign: CAMPAIGN, codex: CODEX, rivals: RIVALS, chainTemplates: CHAIN_TEMPLATES, boarding: BOARDING, jobs: JOBS,
  shipClasses: [...SHIP_CLASSES], hullClasses: HULL_CLASS, designLanguages: [...DESIGN_LANGUAGES],
};

/** BASE_PACK plus the seeded yard variants and manufacturer modules the game registers at runtime (minor groups excluded: per system). */
export const RUNTIME_PACK: ContentPack = { ...BASE_PACK, hulls: [...SHIPS, ...YARD_VARIANTS], modules: [...MODULES, ...MAKER_MODULES] };
