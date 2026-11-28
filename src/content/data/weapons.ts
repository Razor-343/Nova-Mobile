import type { WeaponRecord } from '../schema';

// Seed weapon records (addendum A3). In-game names are original; real analogues appear only in `ref`
// and docs/research. These are data-only for now: the combat sim (later milestone) consumes them, the
// prototype's WeaponDef modules in modules.ts keep driving today's gameplay.
export const WEAPONS: WeaponRecord[] = [
  { id: 'pdc20', name: 'Hail-20 Point-Defence Cannon', desc: 'Rotary 20 mm screen gun. Shreds missiles and fighters at close range; runs through ammunition fast.',
    family: 'pdc', hardpoint: 'XS', calibreMm: 20, mass: 0.2, powerDraw: 3, rpm: 4500, muzzleVelocity: 1030, rangeM: 1500,
    cost: 4200, tech: 1, defaultAmmo: 'pdc20-api', core: true,
    ref: { analogue: 'M61A1 Vulcan / Phalanx CIWS, 20x102 mm', researchDoc: 'docs/research/weapons-pdc.md' } },
  { id: 'rail40', name: 'Longarm LR-40 Light Railgun', desc: 'Capacitor-fed 40 mm railgun. Long reach and deep penetration, slow to cycle.',
    family: 'railgun', hardpoint: 'M', calibreMm: 40, mass: 6, powerDraw: 14, rpm: 10, muzzleVelocity: 2500, rangeM: 40000,
    cost: 38000, tech: 3, defaultAmmo: 'rail-ferrous', core: true,
    ref: { analogue: 'US Navy/BAE electromagnetic railgun (EMRG) demonstrator, 32 MJ, ~2.5 km/s', researchDoc: 'docs/research/weapons-railgun.md' } },
  { id: 'torp533', name: 'Anvil-533 Torpedo Tube', desc: 'Heavy tube launching a long-burn guided torpedo. A capital-ship killer.',
    family: 'torpedo', hardpoint: 'L', calibreMm: 533, mass: 25, powerDraw: 5, rpm: 2, muzzleVelocity: 30, rangeM: 38000,
    cost: 95000, tech: 3, defaultAmmo: 'torp-blast', core: true,
    ref: { analogue: 'Mk 48 ADCAP heavyweight torpedo, 533 mm', researchDoc: 'docs/research/weapons-torpedo.md' } },
];
