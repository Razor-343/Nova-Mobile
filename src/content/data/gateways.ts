// Player-built gateways (ISL-67, Addendum D4). Data only: no sim, no DOM. A gate is a station module (ISL-27), so its
// construction numbers are BaseModuleDefs built from GATE_SIZES in content/data/bases.ts. The gate is fiction: its research
// note (docs/research/gateways.md) cites Morris & Thorne (1988) on traversable wormholes as speculative.

export type GateSizeId = 'gate_s' | 'gate_m' | 'gate_l';

export interface GateSizeDef {
  id: GateSizeId; name: string; desc: string;
  /** Largest hull size class (1 fighter .. 6 capital) that fits through the ring. */
  maxSizeClass: number;
  /** Mass (the hull's `mass`, plus fit and cargo) one jump may carry, and all the jumps of one galaxy day together. */
  perJump: number; perDay: number;
  /** Construction: credits, hauled materials (Antecedent exotic parts are `relics`), days of work, power draw. */
  cost: number; materials: Record<string, number>; days: number; power: number;
}

export const GATE_SIZES: readonly GateSizeDef[] = [
  { id: 'gate_s', name: 'Small gate', desc: 'A ring for shuttles, couriers and light freighters. Hulls up to size class 2.', maxSizeClass: 2, perJump: 600, perDay: 6000,
    cost: 150000, materials: { alloys: 80, machinery: 40, electronics: 30, relics: 4 }, days: 14, power: -8 },
  { id: 'gate_m', name: 'Medium gate', desc: 'A ring for freighters and frigates. Hulls up to size class 4.', maxSizeClass: 4, perJump: 2500, perDay: 25000,
    cost: 400000, materials: { alloys: 200, machinery: 100, electronics: 70, relics: 10 }, days: 24, power: -12 },
  { id: 'gate_l', name: 'Large gate', desc: 'A ring for capital ships and convoys. Any hull.', maxSizeClass: 6, perJump: 9000, perDay: 90000,
    cost: 1200000, materials: { alloys: 500, machinery: 260, electronics: 180, relics: 24 }, days: 40, power: -18 },
];
export const GATE_SIZE: Record<string, GateSizeDef> = Object.fromEntries(GATE_SIZES.map(s => [s.id, s]));
export const isGateModule = (id: string): id is GateSizeId => id in GATE_SIZE;

export const GATE = {
  /** The longest link between two gates (ly), per Addendum D4. */
  maxLinkLy: 15,
  /** Nearest siting, in AU per solar mass of the system's stars (a deep well and its flares are worth keeping away from). */
  minAuPerMass: 2,
  /** Legacy-layout systems are schematic: one AU is this many game units of orbit radius (real systems use true AU). */
  legacyGuPerAu: 20000,
  /** Helium-3 burnt per tonne of ship per light-year, taken from the entry gate's store (antimatter is not a commodity yet). */
  powerPerTonLy: 0.0025,
  /** Helium-3 a linked, online gate burns each day just keeping the throat open. Without it the gate goes dark. */
  standbyT: 1,
  /** Real minutes before the same ship may use a gate again. */
  cooldownMs: 10 * 60_000,
  /** Credits a gate may charge per jump. */
  maxToll: 100000,
  /** Time windows count days of a galaxy week (day % 7). */
  weekDays: 7,
  /** Unlicensed in faction space: raid chance multiplier, standing lost with the owner of the system once the link opens, and the licence fee. */
  unlicensedRaid: 3, unlicensedRep: 12, licenseFee: 120000, licensedRep: 4,
  /** Traffic: most ships a day that try an open gate in a system of danger 0..1 (fewer ply a risky gate), and their mass range. */
  trafficMax: 6, trafficMass: [120, 1800] as [number, number],
  /** Chance a trader tries to pass contraband. */
  smuggleChance: 0.15,
};

/** Star mass (solar masses) by class on the legacy layout, which has no real stars: schematic, like the layout itself. */
export const LEGACY_STAR_MASS: Record<string, number> = {
  'Red dwarf': 0.3, 'Orange star': 0.7, 'Yellow star': 1, 'White star': 1.7, 'Blue giant': 8, 'Red giant': 1.2, 'White dwarf': 0.6, 'Neutron star': 1.4,
};

/** Content checks; returns a list of problems (empty = valid). */
export function validateGateways(commodities: readonly string[]): string[] {
  const e: string[] = [], com = new Set(commodities);
  let prev: GateSizeDef | null = null;
  for (const s of GATE_SIZES) {
    const p = `gate[${s.id}]`;
    if (!s.name || !s.desc) e.push(`${p}: needs a name and a description`);
    if (!(s.maxSizeClass >= 1 && s.maxSizeClass <= 6)) e.push(`${p}: maxSizeClass 1..6`);
    if (!(s.perJump > 0 && s.perDay >= s.perJump)) e.push(`${p}: the day's mass must cover at least one jump`);
    if (!(s.cost > 0 && s.days >= 1 && s.power < 0)) e.push(`${p}: needs a cost, days and a power draw`);
    if (!s.materials.relics) e.push(`${p}: needs Antecedent exotic parts (relics)`);
    for (const k in s.materials) if (!com.has(k) || !(s.materials[k] > 0)) e.push(`${p}: bad material '${k}'`);
    if (prev && !(s.maxSizeClass > prev.maxSizeClass && s.perJump > prev.perJump && s.cost > prev.cost)) e.push(`${p}: must be larger than the size before it`);
    prev = s;
  }
  if (!(GATE.maxLinkLy > 0 && GATE.standbyT > 0 && GATE.powerPerTonLy > 0 && GATE.cooldownMs > 0)) e.push('gate rules need positive numbers');
  return e;
}
