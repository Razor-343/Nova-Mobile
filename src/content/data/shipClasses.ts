// Ship classes at real sizes (ISL-146, addendum E9). Every authored hull belongs to one of eighteen real-world classes; the class
// carries the real bands (length, mass, crew, armament, drive, cargo) from docs/research/ship-classes.md. The hull ids and the
// hull-point size classes are untouched: this is a map on top of them, so saves and research entries keep working.
// hullLengthM is the hull's physical length: the sim sizes, collides and hits ships at it (shipLength, ISL-147) and the renderer draws it,
// magnifying only a hull that would be under a few pixels on screen (scaling.md).
import type { ShipClassDef, ShipClassId, ShipDef, SizeClass } from '../schema';
import { SIZE_CLASS_HULL } from '../schema';

const DOC = 'docs/research/ship-classes.md';
const C = (id: ShipClassId, name: string, group: ShipClassDef['group'], lengthM: [number, number], massT: [number, number], crew: [number, number], cargoT: [number, number],
  sizeClasses: [SizeClass, SizeClass], roles: ShipDef['role'][], armament: string, drive: string, cargo: string, analogue: string): ShipClassDef =>
  ({ id, name, group, lengthM, massT, crew, cargoT, sizeClasses, roles, armament, drive, cargo, ref: { analogue, researchDoc: DOC } });

/** The eighteen classes. Figures are real-world bands ("about"); see the research note for the vessels behind each band. */
export const SHIP_CLASSES: readonly ShipClassDef[] = [
  // ---- warships
  C('fighter', 'Fighter', 'warship', [15, 25], [10, 35], [1, 2], [0, 0], [1, 1], ['war'],
    'One cannon and 6-10 missiles on wing and belly stations', 'Two afterburning turbofans; here, two main nozzles and no hab', 'None: ammunition and fuel only',
    'F-15 Eagle, Su-27, F/A-18 Hornet: 19-22 m, 20-33 t max take-off, crew 1-2'),
  C('corvette', 'Corvette', 'warship', [45, 90], [300, 2000], [20, 65], [0, 20], [2, 2], ['war'],
    'One 57-76 mm gun, 4-8 anti-ship missiles, a point-defence mount', 'Diesels or gas turbines, 30-40 kn; here, a twin or triple drive', 'Stores for 2-3 weeks; a boat bay on patrol types',
    'Visby class (72 m, 640 t, crew 43), Braunschweig class (89 m, 1,840 t, crew 65), Hamina class (51 m, 250 t, crew 26)'),
  C('frigate', 'Frigate', 'warship', [100, 140], [3000, 7000], [120, 200], [0, 60], [3, 3], ['war'],
    'One 76-127 mm gun, 16-32 vertical cells, torpedoes, a helicopter', 'Combined diesel-electric and gas turbine, 28-30 kn', 'Stores for 30-45 days, a hangar and flight deck aft',
    'Type 23 (133 m, 4,900 t, crew 185), Oliver Hazard Perry (138 m, 4,100 t, crew 176), Fridtjof Nansen (134 m, 5,100 t, crew 120)'),
  C('destroyer', 'Destroyer', 'warship', [150, 180], [7000, 10000], [150, 330], [0, 80], [3, 4], ['war'],
    'One or two 127 mm guns, 48-96 vertical cells, point defence, torpedoes', 'Four gas turbines (100,000 shp), 30+ kn', 'Stores for 45 days, two helicopters',
    'Arleigh Burke (155 m, 9,200 t, crew 300), Type 45 (152 m, 8,000 t, crew 190), Sovremenny (156 m, 8,000 t, crew 350)'),
  C('cruiser', 'Cruiser', 'warship', [170, 250], [9000, 28000], [300, 750], [0, 150], [4, 5], ['war'],
    '122 vertical cells and two 127 mm guns, or heavy anti-ship missiles with a large point-defence fit', 'Gas turbines or nuclear steam; 30+ kn', 'Stores for 60 days, two helicopters, a flag staff',
    'Ticonderoga (173 m, 9,800 t, crew 330), Kirov (252 m, 28,000 t, crew 710), Slava (186 m, 11,500 t, crew 480)'),
  C('battlecruiser', 'Battlecruiser', 'warship', [240, 270], [28000, 47000], [1300, 1500], [0, 200], [4, 6], ['war'],
    'Eight to nine 305-381 mm guns in three or four turrets, a secondary battery, light armour for the size', 'Steam turbines, 28-33 kn: battleship guns at cruiser speed', 'Stores and magazines for a long cruise; 9,000 t of oil fuel',
    'HMS Hood (262 m, 47,000 t, crew 1,400), Alaska class (246 m, 34,000 t, crew 1,500), Scharnhorst (235 m, 38,000 t, crew 1,700)'),
  C('battleship', 'Battleship', 'warship', [220, 270], [35000, 72000], [1500, 2800], [0, 300], [5, 6], ['war'],
    'Eight or nine 380-460 mm main guns, 12-20 secondary guns, a hundred light anti-air barrels, 300-400 mm belt armour', 'Steam turbines, 150,000-212,000 shp, 27-33 kn', 'Magazines for 1,000+ heavy shells and 2 months of stores',
    'Iowa class (270 m, 57,000 t, crew 2,700), Yamato (263 m, 72,000 t, crew 2,500), Bismarck (251 m, 50,000 t, crew 2,100)'),
  C('carrier', 'Carrier', 'warship', [250, 340], [40000, 100000], [1600, 5500], [0, 500], [5, 6], ['war'],
    'Self-defence missiles and point defence only; the air wing of 40-90 aircraft is the armament', 'Nuclear steam or gas turbines, 25-30+ kn', 'Aviation fuel for the wing, ordnance magazines, 3 months of stores',
    'Nimitz class (333 m, 100,000 t, crew 5,000+), Queen Elizabeth class (284 m, 65,000 t, crew 1,600), Charles de Gaulle (262 m, 42,000 t, crew 1,950)'),
  // ---- haulers
  C('bulk', 'Bulk hauler', 'hauler', [100, 300], [5000, 200000], [12, 25], [5000, 200000], [2, 6], ['trade'],
    'None', 'One slow-speed two-stroke diesel on one screw, 12-15 kn', 'Dry bulk in 5-9 open holds: ore, grain, coal, aggregates',
    'Handysize (150-200 m, 28,000-40,000 dwt, crew 20), Capesize (290 m, 180,000 dwt, crew 22)'),
  C('container', 'Container ship', 'hauler', [130, 400], [10000, 230000], [13, 25], [10000, 230000], [1, 6], ['trade'],
    'None (some armed merchantmen carried a light gun battery)', 'One or two slow-speed diesels, 18-25 kn', 'Standard boxes in cells below and stacked on deck: 1,000-24,000 TEU',
    'Feeder (130-200 m, 1,000-3,000 TEU, crew 15), ULCV (400 m, 24,000 TEU, 230,000 dwt, crew 25)'),
  C('tanker', 'Tanker', 'hauler', [180, 380], [50000, 320000], [20, 30], [50000, 320000], [2, 6], ['trade'],
    'None', 'One slow-speed diesel, 14-16 kn', 'Crude or product liquids in 12-18 segregated tanks with inert-gas blanketing',
    'Handymax product tanker (180 m, 50,000 dwt, crew 22), VLCC (330 m, 300,000 dwt, crew 28)'),
  C('ore', 'Ore carrier', 'hauler', [180, 362], [30000, 400000], [20, 32], [30000, 400000], [2, 6], ['mine', 'trade'],
    'None', 'One slow-speed diesel, 14-15 kn; lakers add bow and stern thrusters for locks', 'Dense ore in short deep holds; lakers self-unload by boom',
    'Valemax (362 m, 400,000 dwt, crew 30), Great Lakes 1000-footers (305 m, 70,000 t, crew 25)'),
  C('liner', 'Liner', 'hauler', [20, 350], [100, 150000], [2, 1300], [100, 2500], [1, 6], ['civ', 'trade'],
    'None (converted liners took 150 mm guns as auxiliary cruisers)', 'Diesel-electric with podded drives, 22-30 kn; small craft one or two turbofans', 'People and their baggage: 4 to 2,600 passengers, mail and parcels',
    'Queen Mary 2 (345 m, 149,000 GT, crew 1,250, 2,600 passengers), expedition ship (120 m, 10,000 GT, crew 100), Cessna 172 (8 m, 1 t, 4 seats)'),
  C('tug', 'Tug', 'hauler', [25, 90], [300, 5000], [4, 25], [0, 2000], [1, 3], ['trade'],
    'None', 'Two diesels on azimuth thrusters: 60-200 t bollard pull, 12-15 kn', 'Towed or pushed: barges and casualties; deck cargo on anchor handlers',
    'Harbour tug (30 m, 500 t, crew 6, 70 t bollard pull), ocean tug (75 m, 4,000 t, crew 20, 200 t bollard pull)'),
  // ---- industrial and auxiliary
  C('mining', 'Mining ship', 'industrial', [15, 230], [300, 60000], [1, 120], [300, 60000], [1, 6], ['mine'],
    'None', 'Diesel-electric with dynamic positioning; here, drills and processing stacks on the hull', 'Ore and concentrate in hoppers; processing plant aboard the large ones',
    'Hidden Gem deep-sea mining vessel (228 m, 36,000 GT, crew 90), trailing suction hopper dredger (130 m, 15,000 t, crew 30), Caterpillar 797 haul truck (15 m, 600 t, crew 1)'),
  C('survey', 'Survey ship', 'industrial', [15, 130], [10, 15000], [1, 90], [50, 1500], [1, 4], ['explore'],
    'None', 'Diesel-electric, quiet running, 12-15 kn; aircraft types fly high and far', 'Instruments, sample stores, a moon pool and boat bays',
    'RRS Sir David Attenborough (129 m, 15,000 t, crew 30 + 60 scientists), coastal survey vessel (45 m, 800 t, crew 12), U-2 and Global Hawk (20-40 m span, crew 0-1)'),
  C('salvage', 'Salvage and lift ship', 'industrial', [30, 275], [500, 120000], [10, 60], [500, 120000], [1, 6], ['trade', 'civ'],
    'None', 'Diesel-electric with dynamic positioning and ballast pumps; 12-14 kn', 'Casualties and other ships on a submersible deck, or a floating dock',
    'Salvage tug (70 m, 3,000 t, crew 25), Dockwise Vanguard semi-submersible (275 m, 117,000 dwt, crew 40), floating dry dock (200 m, 60,000 t lift)'),
  C('support', 'Support ship', 'industrial', [40, 280], [1000, 70000], [20, 1300], [500, 30000], [1, 6], ['civ', 'explore', 'trade'],
    'Self-defence point defence at most', 'Diesels or diesel-electric, 15-20 kn', 'Fuel, stores, hospital beds, workshops, cable or instruments: whatever the fleet needs',
    'USNS Mercy hospital ship (272 m, 69,000 t, crew 1,200), fleet replenishment oiler (200 m, 40,000 t, crew 150), cable layer (140 m, 12,000 t, crew 60)'),
];
export const SHIP_CLASS: Record<string, ShipClassDef> = Object.fromEntries(SHIP_CLASSES.map(c => [c.id, c]));

/**
 * Which class each authored hull is. Hand-mapped from the hull's research analogue; a hull's own id and stats never change.
 * The validator checks every hull is here and that its hull-point size class lies in the class's band.
 */
export const HULL_CLASS: Record<string, ShipClassId> = {
  // fighters (size class 1 warships)
  gnat: 'fighter', stiletto: 'fighter', halberd: 'fighter', talon: 'fighter', dividend: 'fighter', minuteman: 'fighter', seraph: 'fighter', cutthroat: 'fighter', shrike: 'fighter', wasp: 'fighter', mantis: 'fighter',
  // corvettes
  bulwark: 'corvette', sentinel: 'corvette', aegis: 'corvette', marauder: 'corvette', bastion: 'corvette', ember: 'corvette', spearhead: 'corvette',
  // frigates and destroyers
  warden: 'frigate', praetor: 'frigate', bannerman: 'frigate', tempest: 'frigate', ravager: 'frigate', regulator: 'frigate', arbiter: 'frigate', harrow: 'frigate',
  revenant: 'destroyer', tribune: 'destroyer', lancer: 'destroyer',
  // cruisers and battlecruisers
  lawgiver: 'cruiser', dreadwake: 'cruiser', stormcrow: 'cruiser', rampart: 'cruiser', condor: 'cruiser', processional: 'cruiser', mourner: 'cruiser', warlord: 'cruiser', magistrate: 'cruiser',
  scourge: 'cruiser', pyre: 'cruiser', consul: 'cruiser', marcher: 'cruiser', nightbloom: 'cruiser',
  sovereign: 'battlecruiser', riptide: 'battlecruiser', gullet: 'battlecruiser', gauntlet: 'battlecruiser', wildfire: 'battlecruiser',
  // battleships and carriers
  imperator: 'battleship', ironwall: 'battleship', monolith: 'battleship', basilica: 'battleship', liege: 'battleship', assembly: 'battleship', tyrant: 'battleship', pallbearer: 'battleship',
  stormfront: 'battleship', castellan: 'battleship', quietthrone: 'battleship',
  paramount: 'carrier', providence: 'carrier', bonebreaker: 'carrier', tidemother: 'carrier', reaverstorm: 'carrier',
  // haulers
  colossus: 'bulk',
  tern: 'container', pigeon: 'container', mule: 'container', drover: 'container', argosy: 'container', bonanza: 'container', ledger: 'container', homesteader: 'container', underwriter: 'container',
  carrack: 'container', roadtrain: 'container', grandcharter: 'container', windjammer: 'container', tidecaller: 'container', blackledger: 'container',
  brimful: 'tanker', brimstone: 'tanker',
  laker: 'ore', nomad: 'ore', leviathan: 'ore',
  skiff: 'liner', solace: 'liner', grandtour: 'liner', canticle: 'liner', sundowner: 'liner', clipper: 'liner', emigrant: 'liner', longhall: 'liner', pilgrimark: 'liner',
  pallet: 'tug',
  // industrial and auxiliary
  pickaxe: 'mining', deepcore: 'mining', drillbit: 'mining', dredge: 'mining', smelter: 'mining', motherlode: 'mining', rockeater: 'mining', foundry: 'mining',
  wayfinder: 'survey', horizon: 'survey', lantern: 'survey', kite: 'survey', picket: 'survey', caravel: 'survey', abbot: 'survey', oracle: 'survey',
  gantry: 'salvage', slipway: 'salvage', dockmaster: 'salvage',
  rivet: 'support', lamplighter: 'support', dynamo: 'support', sanctuary: 'support', hearthwheel: 'support', mainframe: 'support', waymaker: 'support', countinghouse: 'support', anchorage: 'support',
  lattice: 'support', greateye: 'support', reliquary: 'support', panacea: 'support', longsight: 'support',
};

/** The authored hull a record derives from: itself, its `variantOf`, or the first segment of a generated id (`warden~maker~m3L`). */
export const baseHullId = (def: Pick<ShipDef, 'id' | 'variantOf'>): string => def.variantOf ?? def.id.split('~')[0].replace(/-(ar|tu|hl|gb)$/, '');

/** A hull's class. Unknown hulls fall back on role and size class so a mod's hull still gets a class. */
export function shipClassOf(def: Pick<ShipDef, 'id' | 'variantOf' | 'role' | 'sizeClass'>): ShipClassDef {
  const id = HULL_CLASS[baseHullId(def)];
  if (id) return SHIP_CLASS[id];
  const sc = def.sizeClass;
  const fallback: ShipClassId = def.role === 'war' ? (['fighter', 'fighter', 'corvette', 'frigate', 'cruiser', 'battleship', 'carrier'] as ShipClassId[])[sc]
    : def.role === 'mine' ? 'mining' : def.role === 'explore' ? (sc <= 4 ? 'survey' : 'support') : def.role === 'civ' ? 'liner' : 'container';
  return SHIP_CLASS[fallback];
}

const CAP_HULL = 12000; // hull points the top of the capital band is read as (the band itself is open-ended)
/** Where a hull sits in its class's hull-point band, 0..1. */
function bandT(def: Pick<ShipDef, 'hull'>, cls: ShipClassDef): number {
  const lo = SIZE_CLASS_HULL[cls.sizeClasses[0]][0], hiRaw = SIZE_CLASS_HULL[cls.sizeClasses[1]][1], hi = Number.isFinite(hiRaw) ? hiRaw : CAP_HULL;
  return Math.min(1, Math.max(0, (def.hull - lo) / Math.max(1, hi - lo)));
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Real overall length (metres) the hull stands for: its class band, read at the hull's position in that band. */
export function hullLengthM(def: Pick<ShipDef, 'id' | 'variantOf' | 'role' | 'sizeClass' | 'hull'>): number {
  const cls = shipClassOf(def), t = bandT(def, cls);
  return Math.round(lerp(cls.lengthM[0], cls.lengthM[1], Math.sqrt(t)));
}
/** Real crew the hull stands for (people). */
export function hullCrew(def: Pick<ShipDef, 'id' | 'variantOf' | 'role' | 'sizeClass' | 'hull'>): number {
  const cls = shipClassOf(def), t = bandT(def, cls);
  const n = lerp(cls.crew[0], cls.crew[1], t);
  return n >= 100 ? Math.round(n / 10) * 10 : Math.round(n);
}
/** Real mass the hull stands for (tonnes, full load). */
export function hullMassT(def: Pick<ShipDef, 'id' | 'variantOf' | 'role' | 'sizeClass' | 'hull'>): number {
  const cls = shipClassOf(def), t = bandT(def, cls);
  const n = lerp(cls.massT[0], cls.massT[1], t * t);
  return n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n);
}
