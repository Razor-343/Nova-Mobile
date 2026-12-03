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
  // ISL-22 (A1): extra major factions. Placed on the map by galaxy.ts (small holdings); they
  // also appear in hull records, rep tables and the validator. Enemies point at existing ids (one-directional).
  { id: 'korvane', name: 'Korvane Directorate', short: 'Korvane', color: 0x2a6f97, style: 'box', startRep: 0, enemies: ['redwake', 'ashen', 'sable', 'gravewind'],
    desc: 'A technocratic state run by engineers and auditors. Efficient, humourless, always on schedule.' },
  { id: 'helix', name: 'Helix Biosciences', short: 'Helix', color: 0x7ee08f, style: 'ring', startRep: 8, enemies: ['redwake', 'ashen', 'cinder'],
    desc: 'A medical and agricultural corporation with its own fleet and a very strict idea of neutrality.' },
  { id: 'ironvein', name: "Ironvein Miners' Union", short: 'Ironvein', color: 0xb5651d, style: 'twin', startRep: 5, enemies: ['redwake', 'ashen', 'sable'],
    desc: 'A mining union that owns its rigs, its ports and, increasingly, its own laws.' },
  { id: 'aurelian', name: 'Aurelian Chartered Company', short: 'Aurelian', color: 0xe6b422, style: 'saucer', startRep: 5, enemies: ['redwake', 'ashen', 'sable'],
    desc: 'A chartered trading company with a monopoly on three lanes and a private navy to defend it.' },
  { id: 'thalassa', name: 'Thalassan League', short: 'Thalassa', color: 0x1fa3c7, style: 'twin', startRep: 5, enemies: ['redwake', 'ashen', 'gravewind'],
    desc: 'A maritime league of ocean-world cities. Their carriers are cities too.' },
  { id: 'orison', name: 'Order of the Orison', short: 'Orison', color: 0xe8d9a6, style: 'ring', startRep: 5, enemies: ['ashen', 'cinder'],
    desc: 'A religious order that sails in slow pilgrim fleets and does not fight unless the fleet is threatened.' },
  { id: 'vesper', name: 'Vesper Observatory', short: 'Vesper', color: 0x6a5acd, style: 'wedge', startRep: 10, enemies: ['ashen'],
    desc: 'A scientific body of astronomers and surveyors funded by half the sector and answerable to none.' },
  { id: 'kestrel', name: 'Kestrel Aerospace Group', short: 'Kestrel', color: 0xc0c7d1, style: 'wedge', startRep: 0, enemies: ['redwake', 'ashen', 'sable', 'cinder'],
    desc: 'A defence contractor that sells warships to anyone with a contract and a clean ledger.' },
  { id: 'brandt', name: 'Brandt-Okoye Shipwrights', short: 'Brandt', color: 0xd9822b, style: 'box', startRep: 5, enemies: ['redwake', 'ashen'],
    desc: 'An industrial guild of yards and foundries. Every fleet in the sector has a Brandt hull somewhere.' },
  { id: 'quorum', name: 'Quorum of Eleven', short: 'Quorum', color: 0x8fb8de, style: 'wedge', startRep: 5, enemies: ['redwake', 'ashen', 'gravewind'],
    desc: 'An oligarchic republic governed by eleven standing delegates. Decisions are slow, enforcement is not.' },
  { id: 'stellan', name: 'Stellan Marches', short: 'Stellan', color: 0xa23b72, style: 'spine', startRep: -5, enemies: ['freehold', 'redwake', 'ashen'],
    desc: 'Feudal border houses who pay dues to a distant crown and fight each other when it is convenient.' },
  { id: 'tessera', name: 'Tessera Data Collective', short: 'Tessera', color: 0x39d0b0, style: 'ring', startRep: 5, enemies: ['ashen'],
    desc: 'A cooperative of network engineers and archivists. They lay the cables everyone else relies on.' },
  { id: 'longhaul', name: "Longhaul Teamsters' Guild", short: 'Longhaul', color: 0x9a7b4f, style: 'box', startRep: 5, enemies: ['redwake', 'sable', 'gravewind'],
    desc: 'A haulers\' guild that sets the freight rate, the route and the strike calendar.' },
  { id: 'rimward', name: 'Rimward Compact', short: 'Rimward', color: 0x3f9e5a, style: 'wedge', startRep: 10, enemies: ['redwake', 'ashen', 'cinder'],
    desc: 'A frontier alliance of small colonies sharing a coast guard and a customs union.' },
  { id: 'sable', name: 'Sable Hand', short: 'Sable', color: 0x2d2d3a, style: 'dart', startRep: -50, pirate: true, enemies: ['concord', 'combine', 'covenant', 'drift', 'independent', 'ashen'],
    desc: 'A smuggling syndicate that prefers bribery to boarding, and boards anyway when the bribe fails.' },
  { id: 'cinder', name: 'Cinder Front', short: 'Cinder', color: 0xff8c1a, style: 'spine', startRep: -40, pirate: true, enemies: ['concord', 'hegemony', 'combine', 'covenant', 'independent'],
    desc: 'Insurgents who burn a government\'s ships and then claim they were freeing them.' },
  { id: 'gravewind', name: 'Gravewind Reavers', short: 'Gravewind', color: 0x6b1f3a, style: 'dart', startRep: -55, pirate: true, enemies: ['concord', 'hegemony', 'freehold', 'drift', 'independent', 'redwake'],
    desc: 'Corsair crews who fly from storm-wracked belts and board whatever passes the edge.' },
];
/**
 * Generated minor groups are registered here per system (expand.ts) and dropped again when their sector leaves the cache, so a long trip
 * does not grow the table without bound (ISL-145). A lookup that misses goes to the prototype, which asks `minorResolver` to regenerate
 * the group's system; hits never leave the object, so the common path costs nothing.
 */
let minorResolver: ((id: string) => void) | null = null;
export function setMinorResolver(f: (id: string) => void): void { minorResolver = f; }
const resolving = new Set<string>();
const onMiss = new Proxy({} as Record<string, Faction>, {
  get(t, k, recv) {
    const own = Reflect.get(t, k, recv); if (own !== undefined || typeof k !== 'string' || !minorResolver || resolving.has(k)) return own;
    const c = k.charCodeAt(0), d = k.charCodeAt(1); if (c !== 109 || d < 48 || d > 57) return undefined;   // minor ids are m<system>-<n>-<kind>
    resolving.add(k); try { minorResolver(k); } finally { resolving.delete(k); }
    return Object.prototype.hasOwnProperty.call(recv, k) ? (recv as Record<string, Faction>)[k] : undefined;
  },
});
export const FACTION: Record<string, Faction> = Object.setPrototypeOf(Object.fromEntries(FACTIONS.map(f => [f.id, f])), onMiss);
