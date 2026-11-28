// Static game content: factions, commodities, economies, modules and ship hulls.
// Everything here is plain data so new content can be added without touching game logic.

export interface Faction {
  id: string; name: string; short: string; color: number; desc: string;
  pirate?: boolean; enemies: string[]; style: string; startRep: number;
}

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

// ---------------------------------------------------------------- commodities

export interface Commodity { id: string; name: string; base: number; illegal?: boolean; ore?: boolean; }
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

/** What each kind of settlement makes cheaply (out) and pays extra for (in). */
export const ECON: Record<string, { name: string; out: string[]; in: string[] }> = {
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

// ---------------------------------------------------------------- modules

export type Slot = 'W' | 'T' | 'D' | 'C' | 'U';
export const SLOT_NAME: Record<Slot, string> = { W: 'Weapon', T: 'Turret', D: 'Defence', C: 'Core', U: 'Utility' };

export interface WeaponDef {
  kind: 'bolt' | 'beam' | 'missile';
  dmg: number;      // per shot (bolt/missile) or per second (beam)
  shield: number;   // multiplier against shields
  hull: number;     // multiplier against hull
  rate: number;     // shots per second (ignored for beams)
  speed: number; range: number;
  energy: number;   // per shot, or per second for beams
  color: number;
  mining?: number;  // multiplier against asteroids (default 0.15)
  homing?: number;  // turn rate for missiles
}

export interface ModuleDef {
  id: string; name: string; slot: Slot; size: number; cost: number; mass: number;
  power: number;    // + generates, - draws
  tech: number; desc: string; fam: string;
  w?: WeaponDef;
  s: Record<string, number>; // stat bonuses, see computeStats in state.ts
  faction?: string; pirateOnly?: boolean;
}

export const MODULES: ModuleDef[] = [];
const MK = ['I', 'II', 'III'];
const COSTM = [1, 3.4, 10];
const MASSM = [1, 2.2, 4.5];
const POWM = [1, 1.9, 3.4];
const STATM = [1, 1.9, 3.5];

function fam(id: string, name: string, slot: Slot, cost: number, mass: number, power: number, tech: number, desc: string,
  make: (k: number, mk: number) => { w?: WeaponDef; s?: Record<string, number> }, marks = [1, 2, 3], extra: Partial<ModuleDef> = {}) {
  for (const m of marks) {
    const i = m - 1;
    const made = make(STATM[i], m);
    MODULES.push({
      id: `${id}${m}`, name: `${name} ${MK[i]}`, slot, size: m, cost: Math.round(cost * COSTM[i] / 50) * 50, mass: Math.round(mass * MASSM[i]),
      power: Math.round(power * POWM[i]), tech: Math.min(5, tech + i), desc, fam: id, w: made.w, s: made.s || {}, ...extra,
    });
  }
}
const W = (kind: WeaponDef['kind'], dmg: number, shield: number, hull: number, rate: number, speed: number, range: number, energy: number, color: number, more: Partial<WeaponDef> = {}) =>
  (k: number) => ({ w: { kind, dmg: dmg * k, shield, hull, rate, speed, range: range * (0.85 + 0.15 * k), energy: energy * k, color, ...more } as WeaponDef });

// Fixed weapons (fire forward)
fam('pulse', 'Pulse Cannon', 'W', 1800, 3, -4, 1, 'Reliable energy bolts. Balanced against shields and hull.', W('bolt', 9, 1, 1, 4, 950, 700, 3, 0x7fd0ff));
fam('auto', 'Autocannon', 'W', 1400, 5, -1, 1, 'Fast kinetic rounds. Shreds hull, struggles against shields.', W('bolt', 6.5, 0.55, 1.5, 7.5, 850, 560, 0.8, 0xffd27a));
fam('ion', 'Ion Disruptor', 'W', 2600, 4, -6, 2, 'Collapses shields quickly but barely scratches plating.', W('bolt', 15, 2.3, 0.3, 3, 1000, 640, 5, 0x9f7bff));
fam('plasma', 'Plasma Caster', 'W', 4200, 7, -9, 2, 'Slow, heavy bolts for knife-fighting range.', W('bolt', 36, 1.2, 1.25, 1.5, 620, 480, 12, 0x6dff9a));
fam('rail', 'Railgun', 'W', 6500, 10, -10, 3, 'A long-range slug that punishes anything flying straight.', W('bolt', 62, 0.8, 1.35, 0.7, 1900, 1500, 15, 0xffffff));
fam('beam', 'Beam Laser', 'W', 5200, 6, -12, 2, 'A continuous beam. Never misses, drinks energy.', W('beam', 30, 1, 1, 0, 0, 600, 14, 0xff5a5a));
fam('mlaser', 'Mining Laser', 'W', 2200, 5, -6, 1, 'Tuned to fracture rock. Poor weapon, excellent drill.', W('beam', 9, 0.6, 0.6, 0, 0, 380, 7, 0xffa040, { mining: 7 }));
fam('seeker', 'Seeker Rack', 'W', 3800, 6, -3, 2, 'Homing missiles. Needs a locked target.', W('missile', 70, 0.9, 1.2, 0.5, 520, 2400, 9, 0xffb060, { homing: 2.4 }));
fam('torpedo', 'Torpedo Tube', 'W', 9000, 14, -5, 3, 'A slow warhead that cripples capital ships.', W('missile', 280, 1, 1.4, 0.16, 360, 3200, 28, 0xff7040, { homing: 0.9 }), [2, 3]);
// Turrets (track the locked target on their own)
fam('pturret', 'Pulse Turret', 'T', 3600, 6, -6, 2, 'A pulse cannon on a tracking mount.', W('bolt', 8, 1, 1, 3.2, 950, 650, 3, 0x7fd0ff));
fam('flak', 'Flak Turret', 'T', 3000, 8, -3, 2, 'Short-range burst fire. Also swats incoming missiles.', W('bolt', 5, 0.7, 1.3, 8, 800, 380, 1, 0xffe08a), [1, 2, 3], { s: {} });
fam('bturret', 'Beam Turret', 'T', 9500, 9, -15, 3, 'A tracking beam emitter for ships with power to spare.', W('beam', 24, 1, 1, 0, 0, 560, 13, 0xff5a5a));
fam('iturret', 'Ion Turret', 'T', 5200, 7, -8, 3, 'Tracking ion fire that keeps a target\'s shields down.', W('bolt', 13, 2.3, 0.3, 2.6, 1000, 620, 5, 0x9f7bff));
for (const m of MODULES) if (m.fam === 'flak') m.s = { pd: m.size };

// Defence
fam('shield', 'Shield Generator', 'D', 3000, 5, -8, 1, 'Projects a regenerating barrier.', k => ({ s: { shield: 90 * k, regen: 3 * k } }));
fam('recharger', 'Shield Recharger', 'D', 2600, 3, -7, 2, 'Rebuilds a collapsed shield much faster.', k => ({ s: { regen: 8 * k, shield: 20 * k } }));
fam('armor', 'Composite Armour', 'D', 2000, 14, 0, 1, 'Extra hull strength. Heavy.', k => ({ s: { hull: 110 * k } }));
fam('reactive', 'Reactive Plating', 'D', 5500, 9, -2, 3, 'Reduces every hit that reaches the hull.', (k, m) => ({ s: { resist: 0.08 + 0.05 * m, hull: 30 * k } }));
fam('pd', 'Point-Defence Grid', 'D', 4800, 4, -6, 3, 'Shoots down incoming missiles.', (k, m) => ({ s: { pd: m * 2 } }));
// Core
fam('reactor', 'Fusion Reactor', 'C', 3500, 8, 26, 1, 'More power for systems, and faster weapon energy recovery.', k => ({ s: { eregen: 7 * k } }));
fam('capacitor', 'Capacitor Bank', 'C', 2200, 4, -1, 1, 'Stores more weapon energy.', k => ({ s: { ecap: 90 * k } }));
fam('thruster', 'Main Thruster', 'C', 3200, 6, -6, 1, 'Better acceleration.', (k, m) => ({ s: { thrust: 0.14 + 0.1 * m } }));
fam('gyro', 'Manoeuvring Jets', 'C', 2400, 3, -4, 1, 'Faster turning.', (k, m) => ({ s: { turn: 0.14 + 0.1 * m } }));
fam('overdrive', 'Engine Overdrive', 'C', 5000, 5, -8, 2, 'Raises top speed.', (k, m) => ({ s: { speed: 0.08 + 0.06 * m } }));
fam('jumptuner', 'Jump Coil', 'C', 6000, 5, -5, 2, 'Each hyperjump burns less fuel and charges faster.', (k, m) => ({ s: { jump: 0.12 + 0.1 * m } }));
fam('tank', 'Fuel Cell', 'C', 1500, 4, 0, 1, 'Extra jump fuel.', (k, m) => ({ s: { fuel: 2 * m + 1 } }));
fam('cruise', 'Cruise Stabiliser', 'C', 4500, 4, -4, 2, 'Higher in-system cruise speed.', (k, m) => ({ s: { cruise: 0.2 + 0.15 * m } }));
// Utility
fam('cargo', 'Cargo Pod', 'U', 1200, 2, 0, 1, 'More hold space.', (k, m) => ({ s: { cargo: [15, 40, 110][m - 1] } }));
fam('scanner', 'Survey Scanner', 'U', 2800, 2, -3, 1, 'Scans bodies from orbit. Better scanners find more.', (k, m) => ({ s: { scan: m } }));
fam('scoop', 'Fuel Scoop', 'U', 4200, 4, -3, 2, 'Skims fuel and helium-3 from gas giants.', (k, m) => ({ s: { scoop: m } }), [1, 2]);
fam('tractor', 'Tractor Beam', 'U', 2600, 3, -4, 1, 'Pulls in ore and cargo pods from a distance.', (k, m) => ({ s: { tractor: 200 + 220 * m } }), [1, 2]);
fam('refinery', 'Ore Refinery', 'U', 9000, 12, -8, 2, 'Converts raw ore into alloys while you fly.', (k, m) => ({ s: { refine: m - 1 } }), [2, 3]);
fam('cabins', 'Passenger Cabins', 'U', 3000, 5, -1, 1, 'Berths for paying passengers.', (k, m) => ({ s: { cabins: [4, 10, 24][m - 1] } }));
fam('thermal', 'Thermal Plating', 'U', 5200, 6, 0, 2, 'Allows landing on scorched and toxic worlds, and close star passes.', (k, m) => ({ s: { heat: m } }), [1, 2]);
fam('drones', 'Repair Drones', 'U', 6200, 4, -5, 2, 'Slowly repair the hull in flight.', (k, m) => ({ s: { repair: 1.5 * k } }));
fam('smuggler', 'Shielded Hold', 'U', 7000, 3, -1, 2, 'Hides illegal cargo from customs scans.', (k, m) => ({ s: { stealth: 0.35 * m } }), [1, 2], { pirateOnly: true });
fam('probes', 'Probe Launcher', 'U', 5200, 4, -2, 2, 'Surface probes: richer survey data and safer expeditions.', (k, m) => ({ s: { probes: m } }), [1, 2]);
fam('salvage', 'Salvage Rig', 'U', 4000, 5, -2, 1, 'Cutters and grapples. More from wrecks and derelicts.', (k, m) => ({ s: { salvage: m } }), [1, 2]);
fam('drill', 'Core Drill', 'U', 5600, 9, -5, 2, 'Deep-core drilling when anchored to a large asteroid or landed at a dig site.', (k, m) => ({ s: { drill: m } }), [1, 2, 3]);
fam('grav', 'Lift Compensator', 'U', 4800, 5, -4, 2, 'Allows landing on high-gravity worlds.', (k, m) => ({ s: { grav: m } }), [1]);

export const MODULE: Record<string, ModuleDef> = Object.fromEntries(MODULES.map(m => [m.id, m]));

// ---------------------------------------------------------------- ships

export interface ShipDef {
  id: string; name: string; cls: string; size: number; faction?: string; cost: number;
  hull: number; mass: number; cargo: number; fuel: number;
  slots: Record<Slot, number>;
  accel: number; turn: number; speed: number; power: number;
  shape: string; tech: number; desc: string; role: 'civ' | 'trade' | 'mine' | 'war' | 'explore';
}

export const SHIPS: ShipDef[] = [];
function ship(id: string, name: string, cls: string, size: number, faction: string | undefined, cost: number, hull: number, mass: number,
  cargo: number, fuel: number, slots: string, accel: number, turn: number, speed: number, shape: string, tech: number, role: ShipDef['role'], desc: string) {
  const [w, t, d, c, u] = slots.split('/').map(Number);
  SHIPS.push({ id, name, cls, size, faction, cost, hull, mass, cargo, fuel, slots: { W: w, T: t, D: d, C: c, U: u }, accel, turn, speed,
    power: 14 + size * 10, shape, tech, role, desc });
}
//    id            name            class             sz faction      cost     hull  mass cargo fuel W/T/D/C/U   acc  turn spd  shape    tech role
ship('skiff', 'Skiff', 'Shuttle', 1, undefined, 9000, 90, 30, 14, 4, '1/0/1/2/2', 190, 2.6, 300, 'box', 1, 'civ', 'A cheap runabout. Everyone starts somewhere.');
ship('tern', 'Tern', 'Courier', 1, undefined, 42000, 120, 34, 22, 7, '1/0/2/3/2', 280, 3.0, 420, 'dart', 1, 'trade', 'Fast, long-legged, and nearly unarmed. Outruns what it cannot fight.');
ship('mule', 'Mule', 'Light Freighter', 1, undefined, 58000, 190, 70, 70, 5, '1/1/2/2/3', 130, 1.7, 250, 'box', 1, 'trade', 'The workhorse of every backwater route.');
ship('drover', 'Drover', 'Freighter', 2, undefined, 210000, 420, 190, 220, 6, '1/2/3/3/5', 85, 1.1, 215, 'box', 2, 'trade', 'A serious hauler with room for turrets and a real hold.');
ship('colossus', 'Colossus', 'Bulk Hauler', 3, undefined, 780000, 950, 520, 720, 7, '0/4/4/4/7', 48, 0.6, 175, 'spine', 3, 'trade', 'A kilometre of containers. Slow enough to be a landmark.');
ship('pickaxe', 'Pickaxe', 'Mining Skiff', 1, undefined, 36000, 170, 55, 40, 4, '2/0/2/2/3', 150, 2.1, 270, 'twin', 1, 'mine', 'A two-beam rock breaker that pays for itself in a few belts.');
ship('deepcore', 'Deepcore', 'Mining Barge', 2, undefined, 260000, 520, 230, 260, 5, '3/1/3/3/6', 75, 1.0, 200, 'twin', 2, 'mine', 'Built around its drill bay. Anchors well, flies badly.');
ship('wayfinder', 'Wayfinder', 'Scout', 1, undefined, 74000, 140, 40, 26, 12, '1/0/2/3/4', 240, 2.7, 390, 'wedge', 2, 'explore', 'Huge fuel reserve and a clean sensor mast. Made for the unmapped edge.');
ship('horizon', 'Horizon', 'Survey Vessel', 2, undefined, 340000, 380, 150, 110, 14, '1/1/3/4/7', 120, 1.5, 290, 'ring', 3, 'explore', 'A flying laboratory with berths for a full expedition team.');
ship('solace', 'Solace', 'Yacht', 1, undefined, 120000, 150, 45, 20, 8, '1/0/2/3/3', 230, 2.5, 380, 'saucer', 2, 'civ', 'Fast and pretty. The cabins cost more than the engines.');
ship('grandtour', 'Grand Tour', 'Liner', 2, undefined, 420000, 460, 210, 90, 9, '0/2/3/3/8', 90, 1.0, 250, 'saucer', 3, 'civ', 'Passenger liner. Fill the utility bays with cabins and fly the long routes.');
ship('gnat', 'Gnat', 'Light Fighter', 1, undefined, 30000, 100, 22, 6, 3, '2/0/1/2/1', 330, 3.6, 470, 'dart', 1, 'war', 'Two guns and an engine. Cheap, twitchy, fragile.');
ship('stiletto', 'Stiletto', 'Interceptor', 1, undefined, 88000, 150, 28, 8, 4, '3/0/2/3/1', 360, 3.8, 520, 'dart', 2, 'war', 'The fastest hull money can buy without a military licence.');
ship('halberd', 'Halberd', 'Heavy Fighter', 1, undefined, 135000, 260, 48, 14, 4, '4/0/3/3/2', 250, 2.9, 420, 'wedge', 2, 'war', 'Four hardpoints and enough plating to stay in the fight.');
ship('bulwark', 'Bulwark', 'Gunship', 2, undefined, 310000, 520, 120, 40, 5, '3/2/4/4/3', 150, 1.9, 330, 'wedge', 3, 'war', 'A brawler. Turrets cover the arcs its forward guns cannot.');
ship('sentinel', 'Sentinel', 'Corvette', 2, undefined, 480000, 700, 170, 60, 6, '3/3/4/4/3', 130, 1.6, 320, 'wedge', 3, 'war', 'The smallest hull that counts as a warship.');
ship('warden', 'Warden', 'Frigate', 2, undefined, 820000, 1050, 260, 90, 6, '4/4/5/5/4', 105, 1.2, 290, 'spine', 4, 'war', 'Escort frigate. Holds a line against anything short of a capital ship.');
ship('tribune', 'Tribune', 'Destroyer', 3, undefined, 1900000, 1900, 480, 140, 7, '4/6/6/6/4', 80, 0.85, 260, 'spine', 4, 'war', 'A fleet destroyer with size-three mounts throughout.');
ship('sovereign', 'Sovereign', 'Battlecruiser', 3, undefined, 4200000, 3400, 820, 220, 8, '6/8/8/7/5', 62, 0.6, 235, 'spine', 5, 'war', 'More guns than most stations. Owning one is a political statement.');
// Faction hulls
ship('aegis', 'Aegis', 'Patrol Cutter', 2, 'concord', 390000, 620, 130, 50, 7, '3/2/5/4/3', 160, 2.0, 350, 'wedge', 3, 'war', 'Concord patrol cutter. Tough shields, long patrol range.');
ship('lawgiver', 'Lawgiver', 'Cruiser', 3, 'concord', 2600000, 2500, 600, 180, 9, '4/7/8/6/5', 72, 0.75, 250, 'wedge', 5, 'war', 'The Concord\'s answer to any argument.');
ship('talon', 'Talon', 'Strike Fighter', 1, 'hegemony', 110000, 210, 36, 6, 3, '4/0/2/3/1', 320, 3.3, 480, 'spine', 2, 'war', 'Hegemony line fighter. All teeth.');
ship('praetor', 'Praetor', 'Assault Frigate', 2, 'hegemony', 900000, 1250, 290, 70, 5, '5/4/5/5/3', 100, 1.15, 285, 'spine', 4, 'war', 'Built to break blockades. Armoured prow, heavy forward battery.');
ship('imperator', 'Imperator', 'Dreadnought', 3, 'hegemony', 5200000, 4400, 1050, 200, 7, '8/8/9/7/4', 50, 0.5, 215, 'spine', 5, 'war', 'A Hegemony flagship. Systems surrender when one arrives.');
ship('dividend', 'Dividend', 'Escort', 1, 'combine', 125000, 230, 44, 18, 5, '3/1/3/3/2', 260, 2.8, 420, 'box', 2, 'war', 'Combine convoy escort. Cheap to insure.');
ship('ledger', 'Ledger', 'Armed Freighter', 2, 'combine', 360000, 620, 220, 300, 6, '2/3/4/3/6', 82, 1.05, 220, 'box', 3, 'trade', 'A freighter that shoots back. Combine routes are long and lonely.');
ship('minuteman', 'Minuteman', 'Militia Fighter', 1, 'freehold', 64000, 200, 38, 16, 5, '3/0/2/2/2', 270, 3.0, 410, 'twin', 1, 'war', 'A farm-built fighter. Ugly, simple, easy to fix.');
ship('homesteader', 'Homesteader', 'Frontier Hauler', 2, 'freehold', 250000, 580, 200, 240, 8, '2/2/4/3/6', 90, 1.15, 230, 'twin', 2, 'trade', 'Carries a whole settlement\'s supplies and can land almost anywhere.');
ship('seraph', 'Seraph', 'Beam Fighter', 1, 'covenant', 170000, 180, 32, 8, 6, '3/0/3/4/2', 300, 3.2, 450, 'ring', 4, 'war', 'A Covenant escort with reactor capacity far beyond its size.');
ship('lantern', 'Lantern', 'Archive Ship', 2, 'covenant', 560000, 480, 160, 120, 16, '2/2/5/5/8', 115, 1.4, 300, 'ring', 4, 'explore', 'Part monastery, part observatory. Unmatched range and utility space.');
ship('windjammer', 'Windjammer', 'Clan Runner', 1, 'drift', 96000, 170, 36, 34, 10, '2/0/2/4/3', 290, 3.1, 440, 'saucer', 2, 'trade', 'A Driftborn family ship. Quick, roomy and never quite legal.');
ship('nomad', 'Nomad', 'Clan Hauler', 2, 'drift', 330000, 560, 210, 280, 12, '2/2/3/4/7', 95, 1.2, 240, 'saucer', 3, 'mine', 'A home, a mine and a market in one hull.');
ship('cutthroat', 'Cutthroat', 'Raider', 1, 'redwake', 70000, 160, 30, 20, 4, '3/0/2/2/2', 310, 3.3, 460, 'dart', 1, 'war', 'A stripped-down raider. Sold only where nobody asks.');
ship('marauder', 'Marauder', 'Pirate Gunship', 2, 'redwake', 380000, 640, 150, 110, 5, '4/2/4/4/4', 140, 1.7, 330, 'dart', 3, 'war', 'Fast enough to catch freighters, strong enough to keep them.');
ship('dreadwake', 'Dreadwake', 'Pirate Cruiser', 3, 'redwake', 2400000, 2300, 620, 320, 6, '5/6/6/5/5', 70, 0.7, 245, 'dart', 4, 'war', 'A warlord\'s flagship, welded together from three navies.');
ship('revenant', 'Revenant', 'Ashen Hunter', 2, 'ashen', 600000, 900, 180, 40, 6, '4/3/5/5/2', 150, 1.8, 350, 'spine', 4, 'war', 'A salvaged warship flown by people who do not expect to return.');

export const SHIP: Record<string, ShipDef> = Object.fromEntries(SHIPS.map(s => [s.id, s]));

/** Fit a hull automatically. Used for stock loadouts and for every NPC. */
export function autoFit(def: ShipDef, tech: number, seed = 1): string[] {
  const out: string[] = [];
  let n = seed >>> 0;
  const rnd = () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
  let power = def.power;
  const tryAdd = (fams: string[], count: number, opts: { cheap?: boolean } = {}) => {
    for (let i = 0; i < count; i++) {
      const f = fams[Math.floor(rnd() * fams.length)];
      const maxSize = opts.cheap ? Math.max(1, def.size - 1) : def.size;
      const cands = MODULES.filter(m => m.fam === f && m.size <= maxSize && m.tech <= tech + 1).sort((a, b) => b.size - a.size);
      const pick = cands.find(m => power + m.power >= 0);
      if (pick) { out.push(pick.id); power += pick.power; }
    }
  };
  // Reactors first so everything else has power to draw on.
  const coreReactors = Math.max(1, Math.ceil(def.slots.C * 0.45));
  tryAdd(['reactor'], coreReactors);
  const war = def.role === 'war';
  const wf = def.role === 'mine' ? ['mlaser'] : war ? ['pulse', 'auto', 'ion', 'plasma', 'beam', 'seeker', 'rail'] : ['pulse', 'auto'];
  tryAdd(wf, def.slots.W);
  tryAdd(war ? ['pturret', 'flak', 'iturret', 'bturret'] : ['pturret', 'flak'], def.slots.T, { cheap: !war });
  tryAdd(['shield', 'shield', 'armor', 'recharger'], def.slots.D);
  tryAdd(['thruster', 'gyro', 'capacitor', 'tank'], def.slots.C - coreReactors);
  const uf = def.role === 'mine' ? ['cargo', 'tractor', 'scanner', 'drill'] : def.role === 'explore' ? ['scanner', 'scoop', 'probes', 'cargo'] :
    def.cls === 'Liner' || def.cls === 'Yacht' ? ['cabins'] : war ? ['drones', 'cargo'] : ['cargo'];
  tryAdd(uf, def.slots.U);
  return out;
}

export const RANKS = ['Harmless', 'Green', 'Competent', 'Seasoned', 'Dangerous', 'Deadly', 'Notorious', 'Legendary'];
