import type { AmmoRecord } from '../schema';

export const AMMO: AmmoRecord[] = [
  { id: 'pdc20-api', name: 'Hail Armour-Piercing Round', desc: 'Hardened-core 20 mm ball. Good against plating and stripped hulls, poor against fast fighters.',
    kind: 'kinetic', families: ['pdc'], calibreMm: [20, 20], massKg: 0.102, velocityFactor: 1, penetration: 1.6, price: 4,
    ref: { analogue: 'PGU-14/B 20x102 mm armour-piercing incendiary', researchDoc: 'docs/research/ammo-kinetic.md' } },
  { id: 'pdc20-heif', name: 'Hail Burst Round', desc: 'Small explosive fill with a delay fuze. Shreds missiles and light craft, weak against armour.',
    kind: 'explosive', families: ['pdc'], calibreMm: [20, 20], massKg: 0.1, velocityFactor: 1.02, penetration: 0.7, price: 6, core: true,
    ref: { analogue: 'PGU-28/B 20x102 mm semi-armour-piercing high-explosive incendiary', researchDoc: 'docs/research/ammo-explosive.md' } },
  { id: 'rail-ferrous', name: 'Solid Ferrous Slug', desc: 'A machined slug. Cheap, hits like a meteor, and tumbles apart against thick armour only reluctantly.',
    kind: 'kinetic', families: ['railgun', 'coilgun'], calibreMm: [20, 120], massKg: 2.5, velocityFactor: 1, penetration: 3, price: 150, core: true,
    ref: { analogue: 'Hypervelocity projectile (HVP) / EMRG guided slug, ~10 kg at 2.5 km/s (scaled to 40 mm)', researchDoc: 'docs/research/ammo-kinetic.md' } },
  { id: 'torp-blast', name: 'Blast-Fragmentation Warhead', desc: 'Large HE warhead. Detonates under the keel for maximum hull damage.',
    kind: 'payload', families: ['torpedo'], calibreMm: [450, 650], massKg: 1675, velocityFactor: 1, penetration: 2, price: 9000, core: true,
    ref: { analogue: 'Mk 48 ADCAP, 292 kg PBXN-103 warhead', researchDoc: 'docs/research/weapons-torpedo.md' } },
];
