import type { Faction } from '../schema';

export const FACTIONS: Faction[] = [
  { id: 'concord', name: 'Meridian Concord', short: 'Concord', color: 0x4f8cff, style: 'wedge', startRep: 10, enemies: ['redwake', 'ashen'],
    desc: 'A federation of old core worlds. Bureaucratic, wealthy, and well patrolled.' },
  { id: 'hegemony', name: 'Vantar Hegemony', short: 'Hegemony', color: 0xff5a4f, style: 'spine', startRep: 0, enemies: ['freehold', 'redwake', 'ashen'],
    desc: 'A militarist state that expands by annexation. Order at gunpoint.' },
  { id: 'combine', name: 'Ostrava Combine', short: 'Combine', color: 0xffc94a, style: 'box', startRep: 5, enemies: ['redwake', 'ashen'],
    desc: 'A cartel of industrial houses. Everything is for sale, including the law.' },
  { id: 'freehold', name: 'Free Holds League', short: 'Free Holds', color: 0x5fd47a, style: 'twin', startRep: 5, enemies: ['hegemony', 'redwake', 'ashen'],
    desc: 'Frontier settlers who answer to nobody and are at war with the Hegemony to keep it that way.' },
  { id: 'covenant', name: 'Lumen Covenant', short: 'Covenant', color: 0xb07cff, style: 'ring', startRep: 0, enemies: ['ashen', 'redwake'],
    desc: 'An order of scholar-monks who catalogue the ruins of whoever came before.' },
  { id: 'drift', name: 'Driftborn Clans', short: 'Driftborn', color: 0x4fd8d0, style: 'saucer', startRep: 0, enemies: ['ashen'],
    desc: 'Nomads who live aboard their ships and mine the deep belts.' },
  { id: 'redwake', name: 'Red Wake', short: 'Red Wake', color: 0xd0303a, style: 'dart', startRep: -60, pirate: true, enemies: ['concord', 'hegemony', 'combine', 'freehold', 'covenant', 'independent'],
    desc: 'Raiders who prey on shipping lanes. They respect cargo and little else.' },
  { id: 'ashen', name: 'Ashen Court', short: 'Ashen', color: 0x8a8f99, style: 'spine', startRep: -80, pirate: true, enemies: ['concord', 'hegemony', 'combine', 'freehold', 'covenant', 'drift', 'independent', 'redwake'],
    desc: 'A death cult flying salvaged warships out of dead systems. They do not negotiate.' },
  { id: 'independent', name: 'Independent Worlds', short: 'Independent', color: 0xc9d2e0, style: 'wedge', startRep: 5, enemies: ['redwake', 'ashen'],
    desc: 'Unaligned colonies, free ports and company towns.' },
];
export const FACTION: Record<string, Faction> = Object.fromEntries(FACTIONS.map(f => [f.id, f]));
