// Interstellar space (ISL-64, Addendum C3 + D2). Data only: no sim, no DOM. Every number is explained in
// docs/research/interstellar.md and docs/research/astro-galaxy.md; gameplay-scaled values are marked there.
import type { ChainChoice } from '../schema';

/** The light-year scale. The sector generator keeps a fixed number of systems per map area (a sector is 100 systems in
 *  1600 x 1600 units at every galaxy size), so one constant scales all four sizes. 0.06 ly per unit puts the median nearest
 *  neighbour at 5-6 ly (the Sun's is Proxima, 4.2 ly; the 10 pc sample has a median near 5 ly). */
export const LY = { perUnit: 0.06 };

/** Dark systems (unclaimed, lane-less, richer, more dangerous). A cell of the grid holds up to `perCell`. */
export const DARK = {
  /** Cell side in map units (36 ly) and the chance each of a cell's slots holds a dark system. */
  cell: 600, chance: 0.7,
  /** Ids from `idBase` up: idBase + (cx + idOffset) * idStride + (cy + idOffset). Above every lane id of every galaxy size (a 1,000,000-system real-shaped galaxy numbers sectors by grid cell, so its ids run past 1,000,000).
   *  This is slot 0 of the cells within +-idOffset: the ids saves from before ISL-141 hold, kept so those saves name the same stars. */
  idBase: 100_000_000, idStride: 256, idOffset: 100,
  /**
   * Slots per cell (ISL-141): slot 0 is the original dark system (same id, same place); slots 1+ each roll `chance` again, in their own
   * stream. With the lane-separation rule that is about one gate-less star for every five lane stars (docs/research/interstellar.md).
   */
  perCell: 4,
  /** Ids of slots 1+ everywhere, and of every slot of a cell outside the +-idOffset window:
   *  extBase + ((cx + extOffset) * extStride + (cy + extOffset)) * perCell + slot. The window holds the 1,000,000-system galaxy (176 cells from the centre). */
  extBase: 200_000_000, extStride: 1024, extOffset: 512,
  /** A dark system keeps at least this many map units from every lane system (the sector generator's minimum is 62). */
  minSeparation: 62,
  danger: [0.7, 1] as [number, number],
  /** Multiplier on ore richness of every body, capped at 1. */
  richness: 1.6,
  /** Interstellar range (ly): every dark system this close to the pilot is on the map as an unlit star and in the planner's
   *  destination list (the planner's reach); charting shows the rest by name. */
  sightLy: 45,
  suffix: ['Deep', 'Reach', 'Void', 'Drift', 'Shoal', 'Dark'],
};

/** Interstellar supercruise (Addendum D2). */
export const SUPERCRUISE = {
  /** The longest single leg (the drive's range, ly) and the nearest-neighbour distance that takes the shortest leg. */
  maxLegLy: 15, nearestLy: 3.9,
  /** Real minutes of a leg: 30 at the nearest neighbour, 60 at the maximum range. */
  minutes: [30, 60] as [number, number],
  /** Fuel per ly (the lane jump costs 1). A full 15 ly leg costs 6 fuel. */
  fuelPerLy: 0.4,
  /** Chance that a leg is interrupted by a contact (before sensor detection); "a small chance per leg". */
  dropChance: 0.12,
};

/** Sub-light long haul. */
export const HAUL = {
  /** Best acceleration the game allows a ship (g). */
  maxG: 3,
  /** Rations (Provisions) a person eats in a year when the life support has run out, tonnes. */
  rationT: 0.45,
  /** A person on the payroll aged more than this retires on arrival. */
  retireAge: 67,
  /** Crew start ages by hash of id. */
  startAge: [24, 48] as [number, number],
  /** Days in a year, for wages and ageing. */
  yearDays: 365.25,
  /** Real-minute floor of any trip (a sub-light hop of a few light-days still takes this long). */
  minMs: 5 * 60_000,
};

/** Survey probes (Breakthrough Starshot style, gameplay-scaled). */
export const PROBE = {
  cost: 3000,
  /** Cruise speed as a fraction of c. Starshot's design goal is 0.2 c; the game flies them faster so a nearby dark system is charted in months, not years of real time. */
  beta: 0.9,
  /** A probe cannot be sent further than this (ly). */
  maxLy: 30,
  /** Survey value paid on collection, per body, in data. */
  dataPerBody: 3,
  /** Launched probes held at once. */
  maxActive: 4,
};

/** Sensor reach on deep-space contacts: ly from the track at which a signature-1 contact is seen with a bare hull. */
export const DEEP_SENSE = { baseLy: 0.25, corridorLy: 1.0, oortLy: 1.6 };

export type ContactKind = 'comet' | 'rogue' | 'browndwarf' | 'beacon' | 'derelict' | 'antecedent' | 'hideout' | 'signal';
export interface ContactDef {
  kind: ContactKind; name: string;
  /** Expected contacts per square light-year of space (the route's corridor is one ly wide, so this is also per ly flown). */
  density: number;
  /** Signature on the ISL-62 channels: heat (ir), emission, radar, metal (mag), radiation (gamma). */
  sig: { heat: number; emission: number; radar: number; metal: number; rad: number };
  /** Difficulty: sensor reach needed is multiplied by this. */
  hard: number;
  /** What the sensors report before the pilot decides. */
  blurb: string;
  names: string[];
}
export const CONTACTS: ContactDef[] = [
  { kind: 'comet', name: 'Comet', density: 0.10, sig: { heat: 0.3, emission: 0, radar: 0.6, metal: 0.2, rad: 0 }, hard: 1.2, blurb: 'A loose icy body on a long orbit around the nearest star. Volatiles to scoop.',
    names: ['Long-period comet', 'Oort comet', 'Icy nucleus', 'Frozen drifter'] },
  { kind: 'rogue', name: 'Rogue planet', density: 0.08, sig: { heat: 0.1, emission: 0, radar: 1.4, metal: 0.8, rad: 0.05 }, hard: 1.1, blurb: 'A planet with no star, kept barely warm by its own radioactive heat.',
    names: ['Rogue world', 'Starless planet', 'Wandering planet', 'Dark world'] },
  { kind: 'browndwarf', name: 'Brown dwarf', density: 0.06, sig: { heat: 1.6, emission: 0.2, radar: 1.8, metal: 0.4, rad: 0.2 }, hard: 0.7, blurb: 'A failed star glowing dull red in the infra-red. Helium to skim.',
    names: ['T dwarf', 'L dwarf', 'Brown dwarf', 'Methane dwarf'] },
  { kind: 'beacon', name: 'Relay beacon', density: 0, sig: { heat: 0.3, emission: 4, radar: 0.4, metal: 0.6, rad: 0.1 }, hard: 0.4, blurb: 'A powered relay with a refuelling tether. Loud on every band.',
    names: ['Relay beacon', 'Refuelling relay', 'Waymark', 'Lighthouse'] },
  { kind: 'derelict', name: 'Derelict ark', density: 0.035, sig: { heat: 0.04, emission: 0.05, radar: 3, metal: 3.2, rad: 0.3 }, hard: 1.4, blurb: 'A dead generation ship or sleeper ark, a long hull drifting at cruise speed.',
    names: ['Generation ship', 'Sleeper ark', 'Seed ship', 'Lost colony ship'] },
  { kind: 'antecedent', name: 'Antecedent relic', density: 0.025, sig: { heat: 0.05, emission: 0.3, radar: 0.5, metal: 0.4, rad: 1.8 }, hard: 1.6, blurb: 'A machine older than any living culture, still warm in gamma.',
    names: ['Antecedent probe', 'Antecedent ruin', 'Silent engine', 'Old machine'] },
  { kind: 'hideout', name: 'Pirate hideout', density: 0.016, sig: { heat: 0.5, emission: 0.6, radar: 1.4, metal: 1.4, rad: 0.15 }, hard: 1.0, blurb: 'A hidden hab dug into a rogue world. Someone is running a reactor in there.',
    names: ['Smugglers\' hold', 'Free harbour', 'Outlaw hab', 'Black dock'] },
  { kind: 'signal', name: 'Strange signal', density: 0.025, sig: { heat: 0.02, emission: 2.4, radar: 0.1, metal: 0, rad: 0.2 }, hard: 0.8, blurb: 'A structured signal from nothing the charts show.',
    names: ['Repeating signal', 'Distress burst', 'Coded pulse', 'Whisper'] },
];
export const CONTACT: Record<ContactKind, ContactDef> = Object.fromEntries(CONTACTS.map(c => [c.kind, c])) as Record<ContactKind, ContactDef>;

/** Relay beacons stand along well-used routes: between two inhabited systems, every `spacingLy` ly. */
export const BEACON = { spacingLy: 3.2, endClearLy: 1.5, refuelFee: 40, refuelFeeFree: 0 };

/** Content records for the long-haul parts (modules): the research notes live in docs/research/modules-longhaul.md. Stat keys:
 *  lhAccel (g), lhBeta (top speed, fraction of c), lhFlow (fuel per ship-year under thrust), lhBrake (share of the braking burn saved),
 *  lhCryo (berths), lhLife (person-years of closed-loop life support); `fuel` adds reaction-mass tank. */
export const LONG_HAUL_KEYS = ['lhAccel', 'lhBeta', 'lhFlow', 'lhBrake', 'lhCryo', 'lhLife'] as const;

const PASS: ChainChoice = { label: 'Hold your course', outcomes: [{ p: 1, text: 'You note the contact in the log and keep flying.' }] };
/** What the pilot can do at a contact. Outcomes use the event-chain fields, rolled from the contact's seed and applied by chains.applyOutcome. */
export const CONTACT_CHOICES: Record<ContactKind, ChainChoice[]> = {
  comet: [
    { label: 'Scoop volatiles', outcomes: [
      { p: 0.85, text: 'The scoop fills with clean water ice and the tank drinks the gas.', cargo: ['ice', 4, 10], fuel: 4 },
      { p: 0.15, text: 'A jet of venting gas slams the hull before the scoop seals.', cargo: ['ice', 2, 4], hull: 0.04 }] }, PASS],
  rogue: [
    { label: 'Survey the surface', outcomes: [
      { p: 0.8, text: 'Months of dark have left the crust bare and honest. The survey maps ore seams nobody has priced.', data: [60, 140], cargo: ['ferrous', 3, 8] },
      { p: 0.2, text: 'Seismic stress from the cold cracks a vent as you pass over. The data is partial.', data: [30, 60], hull: 0.05 }] }, PASS],
  browndwarf: [
    { label: 'Skim the atmosphere for helium', outcomes: [
      { p: 0.75, text: 'A shallow dip through the methane bands fills the hold with helium.', cargo: ['helium', 4, 9], fuel: 5 },
      { p: 0.25, text: 'Turbulence at the cloud tops rattles the ship before you pull out.', cargo: ['helium', 2, 4], hull: 0.08 }] }, PASS],
  beacon: [
    { label: 'Dock at the relay and refuel (100 cr)', outcomes: [{ p: 1, text: 'The relay\'s tether tops your tank and the attendant logs your passage. It has been years since anyone did.', fuel: 60, credits: [-100, -100] }] }, PASS],
  derelict: [
    { label: 'Board and salvage', outcomes: [
      { p: 0.5, text: 'Cold decks, sealed vaults and a manifest the shipowners never delivered. You take what the dead cannot use.', credits: [900, 3000], cargo: ['relics', 1, 2], data: [40, 100] },
      { p: 0.3, text: 'The sleepers\' pods are long failed. The ship\'s logs and stores are worth something to someone.', credits: [400, 1200], data: [30, 80] },
      { p: 0.2, text: 'The ship\'s automated defences wake as you enter the hold. You leave with less than you came for.', credits: [200, 600], hull: 0.15 }] },
    { label: 'Scan from a safe distance', outcomes: [{ p: 1, text: 'Hull, reactor and registry all read cleanly. The scan is worth selling.', data: [20, 60] }] }, PASS],
  antecedent: [
    { label: 'Study the machine', outcomes: [
      { p: 0.6, text: 'It does nothing while you watch, then answers when you stop. The readings run to pages.', data: [150, 400], cargo: ['relics', 1, 2] },
      { p: 0.4, text: 'It answers while you watch. The hull rings like a struck bell.', data: [80, 200], hull: 0.2 }] },
    { label: 'Leave it alone', outcomes: [{ p: 1, text: 'You steer wide of the old thing and do not look back at it for a long time.' }] }],
  hideout: [
    { label: 'Pay the toll', outcomes: [{ p: 1, text: 'The harbourmaster takes the credits with grace and tops your tank. "Long way from anywhere," she says.', credits: [-900, -400], fuel: 6 }] },
    { label: 'Run the picket', outcomes: [
      { p: 0.55, text: 'Their boats are slower than they look. You are past before the second salvo.' },
      { p: 0.45, text: 'A lucky shot from a mining laser scores the plating before you clear their range.', hull: 0.22 }] }],
  signal: [
    { label: 'Follow the signal', outcomes: [{ p: 1, text: 'You turn the antennas and the signal sharpens into something with structure. It is not meant for you. It is meant for whoever comes.', data: [40, 90]}] },
    { label: 'Log it and move on', outcomes: [{ p: 1, text: 'You record the burst and file it. Someone at home may know what it is.', data: [10, 25] }] }],
};
/** Event chains a followed signal starts (content/events/chains/deepspace.ts), picked by the contact's seed. */
export const SIGNAL_CHAINS = ['x_deep_carrier', 'x_deep_choir'];
