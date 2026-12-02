import type { Commodity, Economy } from '../schema';

export const COMMODITIES: Commodity[] = [
  { id: 'food', name: 'Provisions', base: 40 },
  { id: 'water', name: 'Purified Water', base: 22 },
  { id: 'biologics', name: 'Biologics', base: 95 },
  { id: 'textiles', name: 'Textiles', base: 70 },
  { id: 'medicine', name: 'Medicine', base: 210 },
  { id: 'ferrous', name: 'Ferrous Ore', base: 55, ore: true },
  { id: 'rareearth', name: 'Rare Earths', base: 160, ore: true },
  { id: 'ice', name: 'Volatile Ice', base: 35, ore: true },
  { id: 'crystal', name: 'Lattice Crystal', base: 320, ore: true },
  { id: 'alloys', name: 'Refined Alloys', base: 150 },
  { id: 'helium', name: 'Helium-3', base: 120 },
  { id: 'polymers', name: 'Polymers', base: 110 },
  { id: 'machinery', name: 'Machinery', base: 260 },
  { id: 'electronics', name: 'Electronics', base: 380 },
  { id: 'luxuries', name: 'Luxury Goods', base: 520 },
  { id: 'arms', name: 'Small Arms', base: 440 },
  { id: 'relics', name: 'Precursor Relics', base: 1400 },
  { id: 'glint', name: 'Glint', base: 900, illegal: true },
  { id: 'blackice', name: 'Black-ICE Cores', base: 1500, illegal: true },
];
export const COMMODITY: Record<string, Commodity> = Object.fromEntries(COMMODITIES.map(c => [c.id, c]));

/** Price multipliers where a settlement makes a commodity (out) and where it needs it (in): the trade spread (10.2). */
export const ECON_SPREAD = { out: 0.8, in: 1.5 };
/**
 * In-system margin (ISL-145): where one system holds both a market that makes a commodity and one that needs it, local haulers
 * close most of the gap (the markets are hours apart, not jumps), so both ends keep only `share` of their spread. A system without
 * such a pair, including every system with a single market, prices exactly as without it.
 */
export const IN_SYSTEM_MARGIN = { share: 0.6 };

/** What each kind of settlement makes cheaply (out) and pays extra for (in). */
export const ECON: Record<string, Economy> = {
  agri: { name: 'Agricultural', out: ['food', 'water', 'biologics', 'textiles'], in: ['machinery', 'medicine', 'electronics', 'polymers'] },
  mining: { name: 'Mining', out: ['ferrous', 'rareearth', 'ice', 'crystal'], in: ['food', 'water', 'machinery', 'medicine', 'arms'] },
  refinery: { name: 'Refinery', out: ['alloys', 'polymers', 'helium'], in: ['ferrous', 'rareearth', 'ice', 'crystal', 'food'] },
  industrial: { name: 'Industrial', out: ['machinery', 'polymers', 'arms', 'alloys'], in: ['alloys', 'rareearth', 'food', 'helium', 'crystal'] },
  hightech: { name: 'High-tech', out: ['electronics', 'medicine', 'machinery'], in: ['crystal', 'rareearth', 'luxuries', 'biologics', 'relics'] },
  trade: { name: 'Trade hub', out: ['luxuries', 'textiles', 'electronics'], in: ['food', 'helium', 'alloys', 'medicine'] },
  military: { name: 'Military', out: ['arms'], in: ['food', 'helium', 'alloys', 'medicine', 'electronics', 'machinery'] },
  research: { name: 'Research', out: ['medicine', 'electronics'], in: ['relics', 'crystal', 'biologics', 'food'] },
  tourism: { name: 'Resort', out: ['luxuries'], in: ['food', 'water', 'luxuries', 'textiles', 'biologics'] },
  pirate: { name: 'Lawless', out: ['glint', 'blackice', 'arms'], in: ['food', 'medicine', 'luxuries', 'machinery', 'relics'] },
  colony: { name: 'Colony', out: ['water', 'ferrous'], in: ['food', 'machinery', 'medicine', 'textiles', 'electronics', 'polymers'] },
};
