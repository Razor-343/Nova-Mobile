import type { ShipDef } from '../schema';
import { sizeClassOfHull } from '../schema';

export const SHIPS: ShipDef[] = [];
// Warships are documented per size class; civil, trade, mining and survey hulls share hulls-civil.md.
const SIZE_DOC = { 1: 'fighter', 2: 'corvette', 3: 'frigate', 4: 'cruiser', 5: 'battleship', 6: 'capital' } as const;
function ship(id: string, name: string, cls: string, size: number, faction: string | undefined, cost: number, hull: number, mass: number,
  cargo: number, fuel: number, slots: string, accel: number, turn: number, speed: number, shape: string, tech: number, role: ShipDef['role'], desc: string, analogue: string) {
  const [w, t, d, c, u] = slots.split('/').map(Number);
  SHIPS.push({ id, name, cls, size, faction, cost, hull, mass, cargo, fuel, slots: { W: w, T: t, D: d, C: c, U: u }, accel, turn, speed,
    power: 14 + size * 10, shape, tech, role, desc,
    sizeClass: sizeClassOfHull(hull), ref: { analogue, researchDoc: `docs/research/hulls-${role === 'war' ? SIZE_DOC[sizeClassOfHull(hull)] : 'civil'}.md` } });
}
//    id            name            class             sz faction      cost     hull  mass cargo fuel W/T/D/C/U   acc  turn spd  shape    tech role
ship('skiff', 'Skiff', 'Shuttle', 1, undefined, 9000, 90, 30, 14, 4, '1/0/1/2/2', 190, 2.6, 300, 'box', 1, 'civ', 'A cheap runabout. Everyone starts somewhere.', 'Cessna 172 Skyhawk light aircraft');
ship('tern', 'Tern', 'Courier', 1, undefined, 42000, 120, 34, 22, 7, '1/0/2/3/2', 280, 3.0, 420, 'dart', 1, 'trade', 'Fast, long-legged, and nearly unarmed. Outruns what it cannot fight.', 'Learjet 45 light business jet');
ship('mule', 'Mule', 'Light Freighter', 1, undefined, 58000, 190, 70, 70, 5, '1/1/2/2/3', 130, 1.7, 250, 'box', 1, 'trade', 'The workhorse of every backwater route.', 'de Havilland Canada DHC-6 Twin Otter');
ship('drover', 'Drover', 'Freighter', 2, undefined, 210000, 420, 190, 220, 6, '1/2/3/3/5', 85, 1.1, 215, 'box', 2, 'trade', 'A serious hauler with room for turrets and a real hold.', 'Handysize bulk carrier');
ship('colossus', 'Colossus', 'Bulk Hauler', 3, undefined, 780000, 950, 520, 720, 7, '0/4/4/4/7', 48, 0.6, 175, 'spine', 3, 'trade', 'A kilometre of containers. Slow enough to be a landmark.', 'Capesize bulk carrier');
ship('pickaxe', 'Pickaxe', 'Mining Skiff', 1, undefined, 36000, 170, 55, 40, 4, '2/0/2/2/3', 150, 2.1, 270, 'twin', 1, 'mine', 'A two-beam rock breaker that pays for itself in a few belts.', 'Caterpillar 797 mining haul truck');
ship('deepcore', 'Deepcore', 'Mining Barge', 2, undefined, 260000, 520, 230, 260, 5, '3/1/3/3/6', 75, 1.0, 200, 'twin', 2, 'mine', 'Built around its drill bay. Anchors well, flies badly.', 'Bagger 288 bucket-wheel excavator');
ship('wayfinder', 'Wayfinder', 'Scout', 1, undefined, 74000, 140, 40, 26, 12, '1/0/2/3/4', 240, 2.7, 390, 'wedge', 2, 'explore', 'Huge fuel reserve and a clean sensor mast. Made for the unmapped edge.', 'Lockheed U-2 high-altitude reconnaissance aircraft');
ship('horizon', 'Horizon', 'Survey Vessel', 2, undefined, 340000, 380, 150, 110, 14, '1/1/3/4/7', 120, 1.5, 290, 'ring', 3, 'explore', 'A flying laboratory with berths for a full expedition team.', 'NOAA Ship Ronald H. Brown research vessel');
ship('solace', 'Solace', 'Yacht', 1, undefined, 120000, 150, 45, 20, 8, '1/0/2/3/3', 230, 2.5, 380, 'saucer', 2, 'civ', 'Fast and pretty. The cabins cost more than the engines.', 'Motor superyacht (60-80 m class)');
ship('grandtour', 'Grand Tour', 'Liner', 2, undefined, 420000, 460, 210, 90, 9, '0/2/3/3/8', 90, 1.0, 250, 'saucer', 3, 'civ', 'Passenger liner. Fill the utility bays with cabins and fly the long routes.', 'Boeing 747-400 airliner');
ship('gnat', 'Gnat', 'Light Fighter', 1, undefined, 30000, 100, 22, 6, 3, '2/0/1/2/1', 330, 3.6, 470, 'dart', 1, 'war', 'Two guns and an engine. Cheap, twitchy, fragile.', 'Folland Gnat lightweight fighter');
ship('stiletto', 'Stiletto', 'Interceptor', 1, undefined, 88000, 150, 28, 8, 4, '3/0/2/3/1', 360, 3.8, 520, 'dart', 2, 'war', 'The fastest hull money can buy without a military licence.', 'English Electric Lightning interceptor');
ship('halberd', 'Halberd', 'Heavy Fighter', 1, undefined, 135000, 260, 48, 14, 4, '4/0/3/3/2', 250, 2.9, 420, 'wedge', 2, 'war', 'Four hardpoints and enough plating to stay in the fight.', 'Fairchild Republic A-10 Thunderbolt II');
ship('bulwark', 'Bulwark', 'Gunship', 2, undefined, 310000, 520, 120, 40, 5, '3/2/4/4/3', 150, 1.9, 330, 'wedge', 3, 'war', 'A brawler. Turrets cover the arcs its forward guns cannot.', 'Lockheed AC-130 gunship');
ship('sentinel', 'Sentinel', 'Corvette', 2, undefined, 480000, 700, 170, 60, 6, '3/3/4/4/3', 130, 1.6, 320, 'wedge', 3, 'war', 'The smallest hull that counts as a warship.', 'Visby-class corvette');
ship('warden', 'Warden', 'Frigate', 2, undefined, 820000, 1050, 260, 90, 6, '4/4/5/5/4', 105, 1.2, 290, 'spine', 4, 'war', 'Escort frigate. Holds a line against anything short of a capital ship.', 'Type 23 frigate');
ship('tribune', 'Tribune', 'Destroyer', 3, undefined, 1900000, 1900, 480, 140, 7, '4/6/6/6/4', 80, 0.85, 260, 'spine', 4, 'war', 'A fleet destroyer with size-three mounts throughout.', 'Type 45 destroyer');
ship('sovereign', 'Sovereign', 'Battlecruiser', 3, undefined, 4200000, 3400, 820, 220, 8, '6/8/8/7/5', 62, 0.6, 235, 'spine', 5, 'war', 'More guns than most stations. Owning one is a political statement.', 'HMS Hood battlecruiser');
// Faction hulls
ship('aegis', 'Aegis', 'Patrol Cutter', 2, 'concord', 390000, 620, 130, 50, 7, '3/2/5/4/3', 160, 2.0, 350, 'wedge', 3, 'war', 'Concord patrol cutter. Tough shields, long patrol range.', 'US Coast Guard Legend-class cutter');
ship('lawgiver', 'Lawgiver', 'Cruiser', 3, 'concord', 2600000, 2500, 600, 180, 9, '4/7/8/6/5', 72, 0.75, 250, 'wedge', 5, 'war', 'The Concord\'s answer to any argument.', 'Ticonderoga-class cruiser');
ship('talon', 'Talon', 'Strike Fighter', 1, 'hegemony', 110000, 210, 36, 6, 3, '4/0/2/3/1', 320, 3.3, 480, 'spine', 2, 'war', 'Hegemony line fighter. All teeth.', 'McDonnell Douglas F-15E Strike Eagle');
ship('praetor', 'Praetor', 'Assault Frigate', 2, 'hegemony', 900000, 1250, 290, 70, 5, '5/4/5/5/3', 100, 1.15, 285, 'spine', 4, 'war', 'Built to break blockades. Armoured prow, heavy forward battery.', 'Gorshkov-class frigate');
ship('imperator', 'Imperator', 'Dreadnought', 3, 'hegemony', 5200000, 4400, 1050, 200, 7, '8/8/9/7/4', 50, 0.5, 215, 'spine', 5, 'war', 'A Hegemony flagship. Systems surrender when one arrives.', 'Yamato-class battleship');
ship('dividend', 'Dividend', 'Escort', 1, 'combine', 125000, 230, 44, 18, 5, '3/1/3/3/2', 260, 2.8, 420, 'box', 2, 'war', 'Combine convoy escort. Cheap to insure.', 'Flower-class corvette (WWII convoy escort)');
ship('ledger', 'Ledger', 'Armed Freighter', 2, 'combine', 360000, 620, 220, 300, 6, '2/3/4/3/6', 82, 1.05, 220, 'box', 3, 'trade', 'A freighter that shoots back. Combine routes are long and lonely.', 'Q-ship (decoy armed merchantman)');
ship('minuteman', 'Minuteman', 'Militia Fighter', 1, 'freehold', 64000, 200, 38, 16, 5, '3/0/2/2/2', 270, 3.0, 410, 'twin', 1, 'war', 'A farm-built fighter. Ugly, simple, easy to fix.', 'Curtiss P-40 Warhawk');
ship('homesteader', 'Homesteader', 'Frontier Hauler', 2, 'freehold', 250000, 580, 200, 240, 8, '2/2/4/3/6', 90, 1.15, 230, 'twin', 2, 'trade', 'Carries a whole settlement\'s supplies and can land almost anywhere.', 'Antonov An-2 utility biplane');
ship('seraph', 'Seraph', 'Beam Fighter', 1, 'covenant', 170000, 180, 32, 8, 6, '3/0/3/4/2', 300, 3.2, 450, 'ring', 4, 'war', 'A Covenant escort with reactor capacity far beyond its size.', 'Lockheed Martin F-22 Raptor');
ship('lantern', 'Lantern', 'Archive Ship', 2, 'covenant', 560000, 480, 160, 120, 16, '2/2/5/5/8', 115, 1.4, 300, 'ring', 4, 'explore', 'Part monastery, part observatory. Unmatched range and utility space.', 'Hubble Space Telescope');
ship('windjammer', 'Windjammer', 'Clan Runner', 1, 'drift', 96000, 170, 36, 34, 10, '2/0/2/4/3', 290, 3.1, 440, 'saucer', 2, 'trade', 'A Driftborn family ship. Quick, roomy and never quite legal.', 'Cutty Sark tea clipper');
ship('nomad', 'Nomad', 'Clan Hauler', 2, 'drift', 330000, 560, 210, 280, 12, '2/2/3/4/7', 95, 1.2, 240, 'saucer', 3, 'mine', 'A home, a mine and a market in one hull.', 'Factory trawler (floating processing ship)');
ship('cutthroat', 'Cutthroat', 'Raider', 1, 'redwake', 70000, 160, 30, 20, 4, '3/0/2/2/2', 310, 3.3, 460, 'dart', 1, 'war', 'A stripped-down raider. Sold only where nobody asks.', 'Schnellboot (German S-boat) fast attack craft');
ship('marauder', 'Marauder', 'Pirate Gunship', 2, 'redwake', 380000, 640, 150, 110, 5, '4/2/4/4/4', 140, 1.7, 330, 'dart', 3, 'war', 'Fast enough to catch freighters, strong enough to keep them.', 'Pegasus-class hydrofoil (US Navy)');
ship('dreadwake', 'Dreadwake', 'Pirate Cruiser', 3, 'redwake', 2400000, 2300, 620, 320, 6, '5/6/6/5/5', 70, 0.7, 245, 'dart', 4, 'war', 'A warlord\'s flagship, welded together from three navies.', 'Admiral Hipper-class heavy cruiser');
ship('revenant', 'Revenant', 'Ashen Hunter', 2, 'ashen', 600000, 900, 180, 40, 6, '4/3/5/5/2', 150, 1.8, 350, 'spine', 4, 'war', 'A salvaged warship flown by people who do not expect to return.', 'Fletcher-class destroyer');

// Added in ISL-22 (A1 content expansion): hulls of the new factions plus neutral civil and industrial hulls.
ship('pigeon', 'Pigeon', 'Mail Runner', 1, undefined, 46000, 130, 32, 24, 6, '1/0/2/3/2', 260, 2.9, 400, 'dart', 1, 'trade', 'Sealed bags and a tight schedule. Nobody has ever caught one.', 'Pilatus PC-12 single-turboprop utility aircraft');
ship('pallet', 'Pallet', 'Cargo Tug', 1, undefined, 52000, 200, 80, 90, 4, '0/1/2/2/3', 120, 1.5, 230, 'box', 1, 'trade', 'Mostly hold, barely engine. It earns by the tonne.', 'Cessna 208 Caravan utility turboprop');
ship('rivet', 'Rivet', 'Repair Tender', 1, undefined, 70000, 220, 60, 30, 4, '1/0/2/3/4', 160, 1.9, 260, 'box', 1, 'civ', 'A flying workshop that patches hulls and bills by the weld.', 'Sikorsky S-64 Skycrane heavy-lift helicopter');
ship('drillbit', 'Drillbit', 'Core Sampler', 1, undefined, 44000, 190, 55, 30, 3, '2/0/2/2/3', 150, 2.0, 250, 'twin', 1, 'mine', 'Samples a rock, then eats it. Prospectors swear by it.', 'Underground continuous miner (Joy-type coal-cutting machine)');
ship('shrike', 'Shrike', 'Air-Superiority Fighter', 1, 'kestrel', 150000, 240, 40, 6, 3, '4/0/2/3/1', 330, 3.4, 500, 'wedge', 3, 'war', 'Kestrel\'s cheapest way to own the sky above a convoy.', 'General Dynamics F-16 Fighting Falcon');
ship('wasp', 'Wasp', 'Skirmisher', 1, 'sable', 52000, 120, 24, 8, 3, '2/0/1/2/1', 340, 3.7, 480, 'dart', 1, 'war', 'Flies in swarms and stings the straggler.', 'Messerschmitt Bf 109 fighter');
ship('kite', 'Kite', 'Recon Glider', 1, 'vesper', 80000, 110, 26, 10, 14, '0/0/2/3/5', 250, 2.8, 400, 'wedge', 3, 'explore', 'Long wings, longer endurance, and a lens bigger than the cockpit.', 'Northrop Grumman RQ-4 Global Hawk reconnaissance drone');
ship('canticle', 'Canticle', 'Pilgrim Shuttle', 1, 'orison', 60000, 150, 40, 34, 6, '0/0/2/3/4', 200, 2.4, 340, 'ring', 2, 'civ', 'Carries the faithful and their luggage to wherever the Orison points.', 'Bell 412 utility helicopter');
ship('mantis', 'Mantis', 'Boarding Skiff', 1, 'gravewind', 95000, 230, 44, 20, 3, '3/0/2/3/2', 280, 3.1, 430, 'spine', 2, 'war', 'Grapples a hull and spills raiders through the breach.', 'Mil Mi-24 Hind gunship and troop transport');
ship('clipper', 'Clipper', 'Packet Liner', 2, 'aurelian', 300000, 420, 150, 100, 9, '1/1/3/3/6', 100, 1.3, 250, 'saucer', 2, 'trade', 'Fast mail and fast passengers for the Aurelian trade lanes.', 'Fast ferry catamaran (Incat 98 m class)');
ship('bastion', 'Bastion', 'Armoured Monitor', 2, 'korvane', 410000, 800, 190, 40, 5, '4/2/5/4/3', 125, 1.5, 300, 'box', 3, 'war', 'Low, thick, and slow. The Directorate parks it where it wants an argument won.', 'USS Monitor ironclad (1862)');
ship('picket', 'Picket', 'Radar Picket', 2, 'kestrel', 520000, 620, 140, 60, 6, '2/2/4/5/4', 130, 1.6, 310, 'wedge', 3, 'explore', 'Sees the threat before the threat sees the fleet.', 'Grumman E-2 Hawkeye airborne early-warning aircraft');
ship('laker', 'Laker', 'Ore Carrier', 2, undefined, 280000, 640, 280, 400, 4, '0/1/3/2/5', 70, 0.9, 190, 'box', 2, 'mine', 'One long hold, one speed, no opinions.', 'Great Lakes thousand-footer ore carrier');
ship('tidecaller', 'Tidecaller', 'Blockade Runner', 2, 'thalassa', 440000, 560, 150, 140, 7, '2/2/4/4/4', 150, 1.8, 330, 'twin', 3, 'trade', 'Low profile, fast engines, and a captain who knows the patrol schedule.', 'Confederate blockade runner (American Civil War paddle steamers)');
ship('lamplighter', 'Lamplighter', 'Hospital Ship', 2, 'helix', 380000, 480, 170, 60, 8, '0/1/3/4/8', 110, 1.3, 260, 'ring', 2, 'civ', 'Everyone in range of its beacon counts as a patient.', 'USNS Mercy hospital ship');
ship('caravel', 'Caravel', 'Pathfinder', 2, undefined, 330000, 360, 110, 90, 14, '1/1/3/3/6', 120, 1.6, 280, 'wedge', 2, 'explore', 'Light, thrifty and happy to go where the charts stop.', 'Portuguese caravel (15th century exploration ship)');
ship('gantry', 'Gantry', 'Salvage Tug', 2, undefined, 350000, 560, 240, 260, 5, '1/2/3/3/5', 85, 1.0, 210, 'box', 2, 'trade', 'Hooks onto anything that floats badly and drags it home.', 'Ocean salvage tug (Smit-type)');
ship('ember', 'Ember', 'Insurgent Raider', 2, 'cinder', 410000, 540, 130, 80, 5, '3/2/4/4/3', 160, 2.0, 340, 'spine', 2, 'war', 'A cutdown patrol ship that answers to a cause, not a flag.', 'Dvora Mk I fast patrol boat');
ship('abbot', 'Abbot', 'Reliquary Cutter', 2, 'orison', 440000, 500, 160, 90, 12, '2/2/5/4/6', 115, 1.4, 290, 'ring', 4, 'explore', 'Part chapel, part survey ship, entirely unhurried.', 'RV Polarstern icebreaking research vessel');
ship('dredge', 'Dredge', 'Dredge Master', 2, undefined, 300000, 580, 250, 200, 4, '3/1/3/3/5', 70, 0.9, 190, 'twin', 2, 'mine', 'Sucks up a seabed and sorts out the valuable bits.', 'Trailing suction hopper dredger');
ship('spearhead', 'Spearhead', 'Missile Boat', 2, 'stellan', 520000, 600, 150, 40, 5, '4/2/4/4/3', 145, 1.8, 340, 'spine', 3, 'war', 'Small hull, big stinger. Border houses love it.', 'Osa-class missile boat');
ship('argosy', 'Argosy', 'Container Ship', 2, undefined, 900000, 1100, 520, 600, 6, '1/3/4/3/7', 70, 0.8, 195, 'box', 3, 'trade', 'Stacks of identical boxes, endlessly shuffled between ports.', 'Panamax container ship');
ship('bannerman', 'Bannerman', 'Missile Frigate', 2, 'korvane', 1000000, 1400, 330, 90, 6, '4/4/5/5/4', 100, 1.15, 285, 'wedge', 4, 'war', 'The Directorate\'s standard escort. Plain, reliable, everywhere.', 'Oliver Hazard Perry-class frigate');
ship('tempest', 'Tempest', 'Torpedo Frigate', 2, 'thalassa', 1100000, 1300, 300, 80, 6, '3/5/5/5/4', 105, 1.2, 295, 'twin', 4, 'war', 'Hunts big ships from underneath with heavy torpedoes.', 'Fridtjof Nansen-class frigate');
ship('ravager', 'Ravager', 'Corsair Frigate', 3, 'gravewind', 950000, 1150, 280, 140, 5, '5/3/4/4/4', 115, 1.4, 310, 'dart', 3, 'war', 'A corsair that boards what it cannot sink.', 'Barbary xebec corsair');
ship('oracle', 'Oracle', 'Survey Frigate', 2, 'vesper', 1500000, 1500, 360, 160, 18, '2/3/5/6/8', 95, 1.1, 275, 'ring', 4, 'explore', 'A seagoing observatory with a hold full of instruments.', 'HMS Challenger (1872-76 oceanographic expedition)');
ship('smelter', 'Smelter', 'Ore Processor', 3, 'ironvein', 1300000, 1800, 700, 700, 5, '2/4/6/4/8', 55, 0.7, 180, 'box', 3, 'mine', 'Takes rock in one end and sells ingots out the other.', 'Floating production storage and offloading (FPSO) vessel');
ship('sundowner', 'Sundowner', 'Cruise Ship', 3, undefined, 1500000, 1700, 640, 120, 8, '0/3/5/5/10', 60, 0.7, 200, 'saucer', 3, 'civ', 'Twelve restaurants, a casino, and exactly enough lifeboats.', 'Large modern cruise ship');
ship('regulator', 'Regulator', 'Customs Cutter', 2, 'quorum', 900000, 1200, 280, 70, 7, '3/4/5/5/4', 110, 1.3, 290, 'wedge', 3, 'war', 'Boards first and reads the manifest afterwards.', 'River-class offshore patrol vessel (UK)');
ship('dynamo', 'Dynamo', 'Power Tender', 3, 'kestrel', 1400000, 1600, 600, 200, 5, '0/3/6/5/10', 55, 0.7, 190, 'box', 3, 'civ', 'A floating power plant leased to any dock with a cable.', 'Floating power plant ship (Karpowership class)');
ship('brimful', 'Brimful', 'Tanker', 3, undefined, 1200000, 1500, 680, 800, 5, '0/3/5/4/6', 52, 0.65, 185, 'box', 3, 'trade', 'Eight hundred tonnes of volatile and a very careful pilot.', 'Aframax crude oil tanker');
ship('lancer', 'Lancer', 'Missile Destroyer', 3, 'hegemony', 1750000, 1900, 470, 110, 6, '5/5/6/5/4', 82, 0.9, 265, 'spine', 4, 'war', 'Hegemony\'s long arm, fitted with a heavy anti-ship battery.', 'Sovremenny-class destroyer');
ship('arbiter', 'Arbiter', 'Convoy Frigate', 2, 'concord', 1300000, 1350, 310, 120, 8, '4/4/6/5/5', 105, 1.2, 290, 'wedge', 4, 'war', 'Concord\'s judge at sea. Seldom raises its voice.', 'Horizon-class frigate (France/Italy)');
ship('underwriter', 'Underwriter', 'Armed Indiaman', 2, 'combine', 1050000, 1450, 520, 450, 7, '3/3/4/4/7', 68, 0.8, 200, 'box', 3, 'trade', 'A freighter with guns, a contract, and an insurance clause.', 'East Indiaman (armed merchant ship of the chartered companies)');
ship('harrow', 'Harrow', 'Border Frigate', 2, 'freehold', 920000, 1050, 270, 80, 7, '4/3/5/4/4', 108, 1.2, 285, 'twin', 2, 'war', 'A militia frigate built to be repaired in a farmyard.', 'Koni-class frigate');
ship('stormcrow', 'Stormcrow', 'Light Cruiser', 3, 'stellan', 3300000, 2200, 520, 160, 7, '5/6/7/6/5', 78, 0.8, 250, 'spine', 4, 'war', 'Fast and ugly, flown by border lords with something to prove.', 'Town-class light cruiser (Royal Navy)');
ship('rampart', 'Rampart', 'Fire-Support Cruiser', 3, 'korvane', 3900000, 2600, 620, 180, 7, '6/6/7/6/5', 70, 0.75, 245, 'box', 4, 'war', 'Parks on the horizon and flattens whatever the fleet points at.', 'Baltimore-class heavy cruiser');
ship('carrack', 'Carrack', 'Armed Merchantman', 3, 'aurelian', 2600000, 2400, 840, 700, 8, '3/5/6/5/8', 55, 0.65, 205, 'saucer', 4, 'trade', 'The Company\'s gold hauler, with cannon in case anyone asks.', 'Manila galleon (Spanish trans-Pacific merchant ship)');
ship('leviathan', 'Leviathan', 'Ore Titan', 3, undefined, 2900000, 3200, 1300, 1600, 5, '0/5/7/5/9', 38, 0.5, 170, 'box', 4, 'mine', 'Fills a spaceport\'s worth of silos in one trip.', 'Very large ore carrier (Valemax class)');
ship('condor', 'Condor', 'Gunship Cruiser', 3, 'kestrel', 3600000, 3000, 700, 160, 6, '7/6/7/6/4', 66, 0.65, 240, 'wedge', 5, 'war', 'Missile racks from stem to stern and a drydock bill to match.', 'Slava-class cruiser');
ship('sanctuary', 'Sanctuary', 'Hospital Cruiser', 3, 'helix', 2800000, 2800, 820, 240, 10, '1/4/7/7/12', 52, 0.6, 215, 'ring', 4, 'civ', 'Neutral by charter. It still carries more point defence than a freighter.', 'HMHS Britannic hospital ship (1915)');
ship('processional', 'Processional', 'Cathedral Ship', 3, 'orison', 3500000, 3300, 860, 260, 12, '5/6/7/7/8', 50, 0.55, 220, 'ring', 5, 'war', 'The Orison\'s slow march, bells ringing, guns loaded.', 'Armoured cruiser (c. 1900, Dupuy de Lome type)');
ship('foundry', 'Foundry', 'Factory Ship', 3, 'brandt', 3000000, 2900, 1100, 1100, 6, '2/5/7/6/10', 42, 0.55, 175, 'box', 4, 'mine', 'Refines, casts and ships out in a single hull.', 'Whale factory ship (e.g. Kosmos III)');
ship('mourner', 'Mourner', 'Ashen Cruiser', 3, 'ashen', 3300000, 3100, 700, 150, 6, '6/6/6/6/4', 70, 0.7, 245, 'spine', 4, 'war', 'Rises out of the dead systems and is rarely seen to return.', 'Deutschland-class panzerschiff (pocket battleship)');
ship('warlord', 'Warlord', 'Heavy Cruiser', 3, 'hegemony', 3800000, 3300, 760, 170, 7, '7/6/7/6/4', 66, 0.65, 240, 'spine', 5, 'war', 'The Hegemony\'s second opinion, delivered at long range.', 'Takao-class heavy cruiser');
ship('magistrate', 'Magistrate', 'Guided-Missile Cruiser', 3, 'concord', 3500000, 2900, 690, 190, 9, '5/7/8/6/5', 74, 0.75, 250, 'wedge', 5, 'war', 'Concord\'s law, delivered vertically.', 'Type 055 guided-missile destroyer/cruiser');
ship('scourge', 'Scourge', 'Commerce Raider', 3, 'redwake', 2700000, 2900, 640, 340, 8, '5/5/6/5/6', 66, 0.7, 235, 'dart', 4, 'war', 'A freighter outside, a warship inside, and a very hungry crew.', 'Auxiliary cruiser Atlantis (German commerce raider, WWII)');
ship('pyre', 'Pyre', 'Armed Liner', 3, 'cinder', 2500000, 2300, 760, 400, 7, '4/5/6/5/7', 60, 0.65, 215, 'box', 3, 'war', 'A liner with the paint stripped and a flag nobody recognises.', 'Armed merchant cruiser (WWI/WWII, e.g. HMS Rawalpindi)');
ship('lattice', 'Lattice', 'Cable Layer', 3, 'tessera', 2700000, 2600, 900, 500, 12, '2/4/6/7/10', 45, 0.55, 190, 'ring', 4, 'explore', 'Pays out a cable across half a sector and wires it to the dark.', 'SS Great Eastern (cable-laying steamship)');
ship('consul', 'Consul', 'Fleet Cruiser', 3, 'quorum', 3200000, 2700, 640, 150, 8, '6/6/7/6/5', 74, 0.75, 250, 'wedge', 4, 'war', 'The Quorum votes, and then it fires.', 'Atlanta-class light cruiser');
ship('marcher', 'Marcher', 'Frontier Cruiser', 3, 'rimward', 2400000, 2100, 520, 130, 9, '5/5/6/5/5', 80, 0.85, 260, 'wedge', 3, 'war', 'Light cruiser for light-handed frontier governments.', 'HMS Arethusa-class light cruiser');
ship('ironwall', 'Ironwall', 'Battleship', 3, 'korvane', 5600000, 5200, 1200, 260, 7, '8/8/8/7/5', 52, 0.5, 215, 'box', 5, 'war', 'The Directorate\'s trump card. Heavy, slow and unarguable.', 'Iowa-class battleship');
ship('monolith', 'Monolith', 'Siege Battleship', 3, 'hegemony', 6000000, 5800, 1320, 240, 7, '9/8/9/7/4', 48, 0.45, 205, 'spine', 5, 'war', 'Built to crack a planetary government\'s front door.', 'Bismarck-class battleship');
ship('bonanza', 'Bonanza', 'Mega Container Ship', 3, 'aurelian', 4500000, 4200, 1500, 2200, 7, '0/6/8/6/10', 32, 0.4, 165, 'box', 4, 'trade', 'Twenty thousand identical boxes and a profit margin measured in days.', 'Ultra-large container vessel (about 20,000 TEU)');
ship('basilica', 'Basilica', 'Dread Chapel', 3, 'orison', 5000000, 5500, 1250, 300, 12, '8/7/8/7/8', 46, 0.45, 210, 'ring', 5, 'war', 'A Covenant of one: the Orison goes to war in its cathedral.', 'HMS Dreadnought (1906)');
ship('riptide', 'Riptide', 'Missile Battlecruiser', 3, 'thalassa', 4700000, 4600, 1000, 220, 7, '7/8/8/7/5', 56, 0.5, 230, 'twin', 5, 'war', 'Fires from the horizon and is gone before the reply arrives.', 'Kirov-class battlecruiser');
ship('motherlode', 'Motherlode', 'Mining Platform', 3, 'ironvein', 4000000, 4800, 1700, 1800, 6, '3/6/8/6/12', 28, 0.35, 150, 'twin', 4, 'mine', 'A moving mountain range that goes where the ore is.', 'Deepwater drillship');
ship('emigrant', 'Emigrant', 'Colony Liner', 3, 'freehold', 3800000, 4800, 1600, 1200, 9, '0/6/7/6/14', 30, 0.35, 170, 'twin', 3, 'civ', 'Carries three thousand strangers to a place that does not exist yet.', 'RMS Queen Mary ocean liner');
ship('liege', 'Liege', 'Border Battleship', 3, 'stellan', 4800000, 4100, 980, 220, 7, '8/7/8/6/5', 54, 0.5, 215, 'spine', 5, 'war', 'The sovereign house of the border marches goes to war in this.', 'Scharnhorst-class battleship');
ship('gullet', 'Gullet', 'Raider Battlecruiser', 3, 'gravewind', 4300000, 3900, 900, 340, 6, '7/7/7/6/5', 58, 0.55, 225, 'dart', 4, 'war', 'Swallows convoys whole and spits out the cargo ships\' crews.', 'SMS Goeben battlecruiser');
ship('gauntlet', 'Gauntlet', 'Large Cruiser', 3, 'kestrel', 5400000, 5000, 1150, 240, 7, '8/8/8/7/5', 54, 0.5, 220, 'wedge', 5, 'war', 'Neither cruiser nor battleship. It beats the one and flees the other.', 'Alaska-class large cruiser');
ship('assembly', 'Assembly', 'Forward Battleship', 3, 'quorum', 5200000, 4300, 1000, 220, 7, '8/8/8/7/5', 52, 0.5, 215, 'box', 5, 'war', 'All guns forward, all consensus ahead.', 'Nelson-class battleship');
ship('nightbloom', 'Nightbloom', 'Auxiliary Raider', 3, 'sable', 3500000, 3600, 900, 420, 7, '6/6/7/6/7', 55, 0.5, 210, 'dart', 4, 'war', 'The Sable Hand\'s flagship, flying as a tramp until the guns bloom.', 'WWII German auxiliary cruiser (commerce raider)');
ship('greateye', 'Great Eye', 'Orbital Observatory', 3, 'vesper', 4400000, 4500, 1100, 400, 20, '2/6/9/8/12', 34, 0.4, 160, 'ring', 5, 'explore', 'Its mirrors catch light that left before the stars were named.', 'International Space Station');
ship('slipway', 'Slipway', 'Floating Drydock', 3, 'brandt', 4900000, 5400, 1900, 900, 5, '2/6/9/8/12', 26, 0.35, 140, 'box', 4, 'civ', 'A drydock that flies itself to the customer.', 'Large floating dry dock');
ship('brimstone', 'Brimstone', 'Supertanker', 3, undefined, 4600000, 5500, 2000, 3000, 6, '0/6/8/6/9', 22, 0.3, 140, 'box', 4, 'trade', 'Three thousand tonnes of fuel and a prayer.', 'Very large crude carrier (VLCC)');
ship('paramount', 'Paramount', 'Fleet Carrier', 3, 'korvane', 14000000, 12000, 2800, 1000, 9, '10/10/9/9/8', 38, 0.28, 185, 'box', 6, 'war', 'A flat-topped city that projects the Directorate\'s will.', 'Nimitz-class aircraft carrier');
ship('tyrant', 'Tyrant', 'Super-Dreadnought', 3, 'hegemony', 18000000, 15000, 3500, 800, 8, '14/10/10/8/6', 28, 0.22, 165, 'spine', 6, 'war', 'Eighteen guns\' worth of subtlety.', 'Montana-class battleship (design, never built)');
ship('providence', 'Providence', 'Command Carrier', 3, 'concord', 12000000, 11000, 2600, 1200, 12, '8/10/10/10/10', 36, 0.28, 185, 'wedge', 6, 'war', 'Flagship of the Concord, equal parts command post and fighter base.', 'Admiral Kuznetsov aircraft carrier');
ship('countinghouse', 'Counting House', 'Floating Exchange', 3, 'combine', 9000000, 9000, 3000, 4000, 6, '0/8/8/8/12', 18, 0.2, 130, 'box', 5, 'trade', 'A bank, a warehouse and a market in one hull.', 'Prelude floating liquefied natural gas facility');
ship('longhall', 'Longhall', 'Settler Liner', 3, 'freehold', 7500000, 10000, 2800, 2000, 10, '0/8/8/8/12', 20, 0.2, 140, 'twin', 4, 'civ', 'Two thousand families, a small town\'s gardens, and no escort.', 'RMS Queen Mary 2 ocean liner');
ship('reliquary', 'Reliquary', 'Vault Ship', 3, 'covenant', 7000000, 8000, 2000, 1200, 24, '4/8/10/10/12', 24, 0.25, 160, 'ring', 5, 'explore', 'A library that is also a lifeboat for knowledge.', 'Mir space station');
ship('hearthwheel', 'Hearthwheel', 'Wheel Habitat', 3, 'drift', 8000000, 9000, 2400, 2600, 12, '2/8/10/12/12', 14, 0.15, 110, 'ring', 5, 'civ', 'A whole clan lives on the rim, and spin makes the floor.', 'Stanford torus (1975 NASA/Ames summer study)');
ship('bonebreaker', 'Bonebreaker', 'Raider Carrier', 3, 'redwake', 13000000, 9500, 2400, 600, 7, '10/9/9/8/8', 40, 0.3, 190, 'dart', 5, 'war', 'Launches wings of raiders, and the scrap-built decks never quite hold.', 'IJN Shinano (converted Yamato-class carrier)');
ship('pallbearer', 'Pallbearer', 'Ashen Dreadnought', 3, 'ashen', 10000000, 8500, 2100, 500, 7, '12/9/10/8/6', 36, 0.28, 180, 'spine', 5, 'war', 'The Court\'s last argument, carried to its final audience.', 'HMS Vanguard battleship');
ship('rockeater', 'Rockeater', 'Excavator Barge', 3, 'ironvein', 15000000, 14000, 4600, 4500, 5, '6/10/10/8/12', 12, 0.15, 100, 'twin', 5, 'mine', 'Chews through mountains. It leaves a flat horizon.', 'Bagger 293 bucket-wheel excavator');
ship('panacea', 'Panacea', 'Research Hulk', 3, 'helix', 8000000, 7500, 2000, 800, 20, '2/8/9/10/12', 30, 0.3, 165, 'ring', 5, 'explore', 'The Helix Biosciences\' answer to everything that can hurt a person.', 'Hughes Glomar Explorer deep-sea platform ship');
ship('grandcharter', 'Grand Charter', 'Super Hauler', 3, 'aurelian', 12000000, 8200, 3200, 5200, 7, '2/8/9/8/12', 14, 0.15, 110, 'saucer', 5, 'trade', 'The Company\'s pride. It could carry a province.', 'Seawise Giant (Knock Nevis) supertanker');
ship('tidemother', 'Tidemother', 'Fleet Carrier', 3, 'thalassa', 15000000, 13000, 3000, 1200, 9, '10/10/10/9/8', 36, 0.26, 190, 'twin', 6, 'war', 'The League\'s floating capital. It never reaches port, port comes to it.', 'Gerald R. Ford-class aircraft carrier');
ship('stormfront', 'Stormfront', 'Arsenal Ship', 3, 'kestrel', 16000000, 11000, 2400, 600, 6, '14/10/9/8/6', 30, 0.22, 170, 'box', 6, 'war', 'One hull, five hundred launch tubes, one question: where?', 'Arsenal ship (1990s US Navy concept)');
ship('pilgrimark', 'Pilgrim Ark', 'Pilgrim Liner', 3, 'orison', 7000000, 10000, 2600, 1800, 12, '0/6/8/10/12', 22, 0.2, 150, 'ring', 4, 'civ', 'Ten thousand pilgrims, one itinerary.', 'RMS Titanic ocean liner');
ship('longsight', 'Longsight', 'Telescope Array', 3, 'vesper', 6500000, 6500, 1400, 500, 24, '2/6/9/10/12', 26, 0.28, 150, 'ring', 6, 'explore', 'A segmented mirror the size of a small moon.', 'James Webb Space Telescope');
ship('mainframe', 'Mainframe', 'Compute Platform', 3, 'tessera', 8500000, 7000, 2600, 1600, 8, '0/8/8/10/12', 18, 0.2, 120, 'box', 6, 'civ', 'Runs the numbers for half a sector. Do not interrupt it.', 'Troll A offshore gas platform');
ship('roadtrain', 'Roadtrain', 'Convoy Barge', 3, 'longhaul', 9500000, 9000, 3500, 5000, 6, '2/8/8/8/12', 14, 0.15, 110, 'box', 4, 'trade', 'Fifteen barges lashed together and one prayer for the tug.', 'Mississippi River barge tow');
ship('castellan', 'Castellan', 'Keep Battleship', 3, 'stellan', 12000000, 14000, 3300, 800, 8, '12/10/10/8/6', 24, 0.18, 160, 'box', 6, 'war', 'A fortress that sails, built for the house that never retreats.', 'Littorio-class battleship');
ship('waymaker', 'Waymaker', 'Frontier Tender', 3, 'rimward', 7500000, 8000, 2400, 1000, 14, '2/8/9/10/12', 20, 0.2, 140, 'twin', 4, 'civ', 'Builds the next port before anyone asks for one.', 'Repair ship / depot tender (e.g. USS Vestal class)');
ship('blackledger', 'Black Ledger', 'Smuggler Mothership', 3, 'sable', 8000000, 7500, 2300, 2500, 8, '4/8/8/8/10', 20, 0.2, 130, 'dart', 5, 'trade', 'Every vault has a false bottom, every manifest a second page.', 'WWII German supply ship Altmark');
ship('wildfire', 'Wildfire', 'Insurgent Hulk', 3, 'cinder', 9000000, 8000, 2200, 1600, 7, '10/8/8/8/8', 28, 0.25, 170, 'spine', 5, 'war', 'Wherever it appears, someone\'s flag comes down.', 'SMS Kaiser Wilhelm der Grosse (converted liner raider)');
ship('reaverstorm', 'Reaverstorm', 'Pirate Carrier', 3, 'gravewind', 12000000, 12000, 2700, 800, 7, '10/9/9/8/8', 38, 0.28, 185, 'dart', 5, 'war', 'A storm front with its own wings and no flag to speak of.', 'Graf Zeppelin aircraft carrier (unfinished, WWII Germany)');
ship('dockmaster', 'Dockmaster', 'Heavy Lift Ship', 3, 'brandt', 11000000, 18000, 4800, 6000, 5, '0/10/9/10/12', 10, 0.12, 95, 'box', 5, 'civ', 'Carries an entire hull of another ship as ordinary freight.', 'Blue Marlin semi-submersible heavy-lift ship');
ship('quietthrone', 'Quiet Throne', 'Strategic Hull', 3, 'quorum', 15000000, 9000, 2400, 400, 10, '14/10/8/8/6', 32, 0.3, 190, 'wedge', 6, 'war', 'Never seen, always counted. The Quorum\'s silent vote.', 'Ohio-class ballistic missile submarine');
ship('anchorage', 'Anchorage', 'Free Port Barge', 3, undefined, 20000000, 20000, 5000, 6000, 8, '2/10/10/12/12', 8, 0.1, 90, 'box', 5, 'trade', 'A trade fair that never leaves. Neutral by being too big to argue with.', 'Hibernia offshore gravity-base oil platform');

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

const HULLS: Record<string, ShipDef> = Object.fromEntries(SHIPS.map(s => [s.id, s]));
let resolver: ((id: string) => ShipDef | undefined) | null = null;
/**
 * Lookup by hull id. Authored hulls and the registered yard variants are plain entries; any other id is handed to the resolver
 * (expand.ts installs shipMakers.ts resolveMakerHull), so a manufacturer build bought and saved under its generated id loads
 * again from the id alone. Enumerating SHIP still lists only the registered hulls.
 */
export const SHIP: Record<string, ShipDef> = new Proxy(HULLS, {
  get: (t, k) => (typeof k === 'string' ? t[k] ?? resolver?.(k) : undefined),
  has: (t, k) => (typeof k === 'string' && (k in t || !!resolver?.(k))),
});
/** Installs the fallback for ids not registered in SHIP (ISL-146). Returns the previous one. */
export function setHullResolver(fn: ((id: string) => ShipDef | undefined) | null): ((id: string) => ShipDef | undefined) | null { const old = resolver; resolver = fn; return old; }
