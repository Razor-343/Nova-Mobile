import type { ShipDef } from '../schema';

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

// Stock loadouts (validated: modules exist, fit the slot counts and size, power budget stays >= 0).
const STOCK: Record<string, string[]> = {
  skiff: ['pulse1', 'shield1', 'reactor1', 'thruster1', 'cargo1', 'scanner1'],
  gnat: ['pulse1', 'auto1', 'shield1', 'reactor1', 'thruster1', 'cargo1'],
  stiletto: ['wm-pdc127', 'wm-ac25', 'wm-rkt57', 'shield1', 'reactor1', 'reactor1', 'thruster1'],
  halberd: ['wm-ac30', 'wm-coil20', 'wm-rkt70', 'wm-msl70', 'shield1', 'armor1', 'reactor1', 'reactor1', 'thruster1', 'cargo1'],
  bulwark: ['wm-ac40', 'wm-rail40', 'wm-rkt127', 'tm-pdc25', 'tm-pdc35', 'shield2', 'shield1', 'armor1', 'reactor2', 'reactor1', 'thruster1', 'cargo1'],
  tribune: ['wm-rail60', 'wm-ac76', 'wm-rkt220', 'wm-torp400', 'tm-pdc35', 'tm-pdc40', 'tm-pdc35', 'shield3', 'shield2', 'armor2', 'reactor3', 'reactor3', 'reactor2', 'thruster2'],
  sovereign: ['wm-rail800', 'wm-las1000', 'wm-rail200', 'wm-msl520', 'wm-torp650', 'wm-rkt300', 'tm-pdc35', 'tm-pdc40', 'tm-pdc35', 'tm-pdc40', 'shield3', 'shield3', 'armor3', 'recharger2',
    'reactor3', 'reactor3', 'reactor3', 'reactor3', 'reactor3', 'thruster3', 'capacitor3'],
};
for (const s of SHIPS) if (STOCK[s.id]) s.stdModules = STOCK[s.id];

export const SHIP: Record<string, ShipDef> = Object.fromEntries(SHIPS.map(s => [s.id, s]));
