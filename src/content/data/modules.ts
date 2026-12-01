import type { Slot, WeaponDef, ModuleDef, Ref } from '../schema';
import { weaponModules } from './weaponModules';

export const SLOT_NAME: Record<Slot, string> = { W: 'Weapon', T: 'Turret', D: 'Defence', C: 'Core', U: 'Utility' };

export const MODULES: ModuleDef[] = [];
const DRIVE_REF: Ref = { analogue: 'Chemical/ion thruster performance envelope (RS-25 class main engines; NSTAR ion drive for efficiency)', researchDoc: 'docs/research/drives.md' };
const ARMOUR_REF: Ref = { analogue: 'Composite and reactive naval/armour plating (ceramic-steel laminates; explosive reactive armour)', researchDoc: 'docs/research/armour.md' };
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
      power: Math.round(power * POWM[i]), tech: Math.min(5, tech + i), desc, fam: id, w: made.w, s: made.s || {}, core: true, ...extra,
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
fam('armor', 'Composite Armour', 'D', 2000, 14, 0, 1, 'Extra hull strength. Heavy.', k => ({ s: { hull: 110 * k } }), [1, 2, 3], { kind: 'armour', ref: ARMOUR_REF });
fam('reactive', 'Reactive Plating', 'D', 5500, 9, -2, 3, 'Reduces every hit that reaches the hull.', (k, m) => ({ s: { resist: 0.08 + 0.05 * m, hull: 30 * k } }), [1, 2, 3], { kind: 'armour', ref: ARMOUR_REF });
fam('pd', 'Point-Defence Grid', 'D', 4800, 4, -6, 3, 'Shoots down incoming missiles.', (k, m) => ({ s: { pd: m * 2 } }));
// Core
fam('reactor', 'Fusion Reactor', 'C', 3500, 8, 26, 1, 'More power for systems, and faster weapon energy recovery.', k => ({ s: { eregen: 7 * k } }));
fam('capacitor', 'Capacitor Bank', 'C', 2200, 4, -1, 1, 'Stores more weapon energy.', k => ({ s: { ecap: 90 * k } }));
fam('thruster', 'Main Thruster', 'C', 3200, 6, -6, 1, 'Better acceleration.', (k, m) => ({ s: { thrust: 0.14 + 0.1 * m } }), [1, 2, 3], { kind: 'drive', ref: DRIVE_REF });
fam('gyro', 'Manoeuvring Jets', 'C', 2400, 3, -4, 1, 'Faster turning.', (k, m) => ({ s: { turn: 0.14 + 0.1 * m } }));
fam('overdrive', 'Engine Overdrive', 'C', 5000, 5, -8, 2, 'Raises top speed.', (k, m) => ({ s: { speed: 0.08 + 0.06 * m } }), [1, 2, 3], { kind: 'drive', ref: DRIVE_REF });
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
// Hidden compartment (8.5): capacity in tonnes lives in content/data/world.ts LAW.compartments; scans miss what it holds.
fam('compartment', 'Hidden Compartment', 'U', 5500, 2, 0, 2, 'A false bulkhead that keeps a few tonnes of cargo out of customs scans.', () => ({ s: {} }), [1, 2], { pirateOnly: true });
fam('probes', 'Probe Launcher', 'U', 5200, 4, -2, 2, 'Surface probes: richer survey data and safer expeditions.', (k, m) => ({ s: { probes: m } }), [1, 2]);
fam('salvage', 'Salvage Rig', 'U', 4000, 5, -2, 1, 'Cutters and grapples. More from wrecks and derelicts.', (k, m) => ({ s: { salvage: m } }), [1, 2]);
fam('drill', 'Core Drill', 'U', 5600, 9, -5, 2, 'Deep-core drilling when anchored to a large asteroid or landed at a dig site.', (k, m) => ({ s: { drill: m } }), [1, 2, 3]);
fam('grav', 'Lift Compensator', 'U', 4800, 5, -4, 2, 'Allows landing on high-gravity worlds.', (k, m) => ({ s: { grav: m } }), [1]);

// ---- Expansion families (ISL-22). Table-driven: stats are per-mark arrays, or one number scaled by STATM (1, 1.9, 3.5).
// Only STAT_KEYS appear in `s`. Real analogues live in `ref` and in docs/research/modules-*.md (one section per family).
type StatSpec = Record<string, number | number[]>;
const nf = (doc: string, analogue: string, id: string, name: string, slot: Slot, cost: number, mass: number, power: number, tech: number, desc: string,
  st: StatSpec, extra: Partial<ModuleDef> = {}) =>
  fam(id, name, slot, cost, mass, power, tech, desc,
    (k, m) => ({ s: Object.fromEntries(Object.entries(st).map(([key, v]) => [key, Array.isArray(v) ? v[m - 1] : +(v * k).toFixed(3)])) }),
    [1, 2, 3], { ref: { analogue, researchDoc: `docs/research/modules-${doc}.md` }, ...extra });
const DRV: Partial<ModuleDef> = { kind: 'drive' };
const ARM: Partial<ModuleDef> = { kind: 'armour' };

// Power and energy storage (C)
nf('power', 'SNAP-10A, TOPAZ-II and Kilopower (KRUSTY) space fission reactors', 'fission', 'Fission Pile', 'C', 2400, 12, 18, 2, 'A compact fission pile behind heavy shielding. Cheap power, slow energy recovery.', { eregen: 4 });
nf('power', 'Multi-Mission RTG (MMRTG) and GPHS-RTG radioisotope generators', 'rtg', 'Isotope Battery', 'C', 5200, 3, 6, 2, 'Decay-heat thermoelectrics: tiny, silent and expensive per watt.', { eregen: 1 });
nf('power', 'ITER-class tokamak; JET fusion experiments', 'tokamak', 'Tokamak Core', 'C', 6800, 14, 36, 3, 'Magnetic-confinement fusion with big output and fast energy recovery. Heavy.', { eregen: 10 });
nf('power', 'Wendelstein 7-X stellarator (Max Planck IPP)', 'stellarator', 'Stellarator Core', 'C', 7600, 16, 44, 3, 'Steady-state fusion: the most power per core, gentle energy recovery.', { eregen: 6 });
nf('power', 'ISS photovoltaic arrays; Orion and Juno solar wings', 'solar', 'Solar Array', 'C', 1400, 2, 8, 1, 'Deployable panels. Weak, but weightless and cheap.', { eregen: 1 });
nf('power', 'Beacon Power flywheel energy storage; NASA G2 flywheel', 'flywheel', 'Flywheel Store', 'C', 2400, 6, -1, 2, 'Spinning-mass energy store: moderate capacity, quick release.', { ecap: 60, eregen: 3 });
nf('power', 'Electric double-layer supercapacitors (Maxwell BCAP3000 class)', 'supercap', 'Supercapacitor Stack', 'C', 2800, 3, -2, 2, 'A small store that recovers weapon energy very quickly.', { ecap: 70, eregen: 5 });
nf('power', 'Lithium-ion 18650 cell packs (Panasonic NCR18650B class)', 'liion', 'Lithium Cell Bank', 'C', 1600, 6, 0, 1, 'Cheap, dense energy store. Slow to recover but deep.', { ecap: 130 });
nf('power', 'Solid-state lithium-metal cells (QuantumScape and Toyota programmes)', 'solidstate', 'Solid-State Cell Bank', 'C', 4400, 4, 0, 3, 'Next-generation cells: deeper and lighter than lithium.', { ecap: 170 });
nf('power', 'U-25 MHD plant (Moscow, 1971) and combined-cycle MHD topping studies', 'mhd', 'MHD Topping Cycle', 'C', 6000, 10, 30, 3, 'A magnetohydrodynamic channel on a hot core. Big output, fast recovery.', { eregen: 8 });
nf('power', 'National Ignition Facility inertial-confinement fusion (3.15 MJ yield, 2022)', 'icf', 'Inertial Fusion Core', 'C', 9000, 12, 40, 4, 'Pulsed fusion: a large store and brisk recovery.', { eregen: 12, ecap: 40 });

// Shields (D)
nf('shields', 'Ablative heat shields: PICA (Stardust, Mars Science Laboratory) and Avcoat (Apollo, Orion)', 'ablative', 'Ablative Screen', 'D', 2400, 4, -5, 1, 'A sacrificial layer that regrows fast but never holds much.', { shield: 40, regen: 6 });
nf('shields', 'Mini-magnetosphere plasma shield (Bamford et al., Rutherford Appleton Laboratory, 2008; Winglee M2P2, 2000)', 'magshield', 'Magnetic Deflector', 'D', 4400, 7, -11, 2, 'A mini-magnetosphere: a deep barrier that regenerates slowly.', { shield: 115, regen: 2 });
nf('shields', 'Plasma-sheet barrier (Hershcovitch, Brookhaven National Laboratory, 1995)', 'plasmawall', 'Plasma Sheet', 'D', 5600, 8, -14, 3, 'A confined plasma sheet: the deepest barrier, the slowest to rebuild.', { shield: 135, regen: 1 });
nf('shields', 'SR2S superconducting space radiation shield (EU FP7, MgB2 coils)', 'srs', 'Superconducting Radiation Shield', 'D', 4800, 9, -10, 2, 'Strong field coils: a balanced barrier that also shrugs off part of every hit.', { shield: 95, regen: 4, resist: 0.02 });
nf('shields', 'Electrostatic radiation shielding studies (NASA Innovative Advanced Concepts)', 'electrostatic', 'Electrostatic Screen', 'D', 2200, 3, -4, 1, 'A light charged mesh: modest barrier, almost no power.', { shield: 55, regen: 3 });

// Armour, damage control and countermeasures (D)
nf('defence', 'Whipple shield (Whipple, 1946); ISS aluminium debris bumpers', 'whipple', 'Whipple Bumper', 'D', 2600, 10, 0, 1, 'A spaced sacrificial skin that breaks up hits before they reach the hull.', { hull: 60, resist: 0.03 }, ARM);
nf('defence', 'Boron carbide and silicon carbide ceramic tile armour', 'ceramic', 'Ceramic Tile Plate', 'D', 3800, 20, 0, 2, 'Hard tiles shatter small penetrators. Very heavy.', { hull: 90, resist: 0.03 }, ARM);
nf('defence', 'Chobham armour (FV 4030/4 Challenger 1, M1 Abrams)', 'chobham', 'Spaced Composite Plate', 'D', 5200, 18, 0, 3, 'Ceramic in a metal matrix: more hull per tonne than plain plate.', { hull: 150, resist: 0.02 }, ARM);
nf('defence', 'Non-explosive reactive armour (NERA), steel-elastomer-steel sandwiches', 'nera', 'Elastomer Sandwich Plate', 'D', 3400, 12, 0, 2, 'Rubber between steel plates blunts hits without any explosive tiles.', { hull: 40, resist: 0.04 }, ARM);
nf('defence', 'Slat armour (Stryker SLAT cages against RPG-7)', 'slat', 'Slat Cage', 'D', 900, 4, 0, 1, 'Light standoff bars. Cheap, thin protection.', { hull: 15, resist: 0.015 }, ARM);
nf('defence', 'Rolled homogeneous armour (RHA, MIL-DTL-12560)', 'rha', 'Rolled Steel Plate', 'D', 900, 17, 0, 1, 'Plain armour steel. Heavy and cheap.', { hull: 85 }, ARM);
nf('defence', 'Ti-6Al-4V titanium plate; Project 705 Lira and Project 685 Komsomolets titanium hulls', 'titanium', 'Titanium Plate', 'D', 4200, 9, 0, 2, 'Light for its strength; expensive to buy.', { hull: 100 }, ARM);
nf('defence', 'Carbon-nanotube yarn composites (laboratory tensile strength 60-100 GPa)', 'cnt', 'Nanotube Weave', 'D', 9000, 6, 0, 3, 'Woven nanotube sheet: very light, very costly.', { hull: 125, resist: 0.02 }, ARM);
nf('defence', 'Water and polyethylene radiation shielding (ISS crew quarters, Orion storm shelter)', 'waterwall', 'Water Wall', 'D', 1100, 10, 0, 1, 'Water jackets double as shielding. Cheap and bulky.', { hull: 45, resist: 0.025 }, ARM);
nf('defence', 'US Navy damage-control repair lockers and parties', 'dcteam', 'Damage-Control Lockers', 'D', 3200, 5, -1, 2, 'Sealed lockers of patches, pumps and crew. Slow hull repair in flight.', { repair: 0.8 });
nf('defence', 'Iron Beam laser counter-rocket system (Rafael), 100 kW class', 'pdlaser', 'Laser Point-Defence', 'D', 8200, 5, -16, 3, 'Beam turrets that burn missiles. No ammunition; heavy on power.', { pd: [3, 6, 9] });
nf('defence', 'Mk 36 SRBOC chaff and flare launcher (US Navy)', 'chaff', 'Chaff Dispenser', 'D', 1800, 2, 0, 1, 'Rocket-launched chaff clouds confuse radar seekers.', { pd: [1, 2, 3] });
nf('defence', 'AN/SLQ-32 electronic warfare suite (US Navy)', 'ecm', 'Jamming Suite', 'D', 4000, 3, -6, 2, 'Jams seekers and trims the ship\'s radar signature.', { pd: [1.5, 3, 4.5], stealth: [0.04, 0.07, 0.1] });
nf('defence', 'AN/SLQ-25 Nixie towed torpedo decoy; BriteCloud expendable active decoy', 'decoy', 'Towed Decoys', 'D', 2600, 3, -2, 1, 'Towed and expendable decoys draw missiles away.', { pd: [2, 3.5, 5] });
nf('defence', 'AN/SPY-1 phased-array radar (Aegis)', 'phased', 'Fire-Control Array', 'D', 6400, 6, -9, 3, 'A flat-panel array that cues point defence and doubles as a sensor.', { pd: [2, 3.5, 5], scan: [1, 1, 2] });
nf('defence', 'Warship infrared suppression funnels (IRSS) that cool exhaust plumes', 'irsup', 'Infrared Suppression Funnels', 'D', 3400, 4, -1, 2, 'Mixes exhaust with cold gas to hide the ship from heat seekers.', { stealth: [0.06, 0.11, 0.16] });

// Propulsion, steering and jump (C)
nf('propulsion', 'SPT-100 and BHT-1500 Hall-effect thrusters', 'hall', 'Hall Thruster', 'C', 3000, 4, -5, 2, 'Efficient low-thrust drive. Stretches the in-system cruise and saves fuel.', { cruise: [0.3, 0.45, 0.6], fuel: [1, 2, 3] }, DRV);
nf('propulsion', 'NASA NEXT gridded ion thruster (6.9 kW, 236 mN)', 'ionarray', 'Gridded Ion Array', 'C', 4200, 5, -9, 2, 'Very efficient ion engines: the best cruise, almost no push.', { cruise: [0.45, 0.65, 0.85], fuel: [1, 1, 2] }, DRV);
nf('propulsion', 'VASIMR VX-200 (Ad Astra Rocket Company)', 'vasimr', 'Variable-Impulse Plasma Drive', 'C', 9000, 9, -22, 4, 'Throttles between thrust and efficiency. Fast and thirsty for power.', { speed: [0.1, 0.17, 0.24], cruise: [0.3, 0.45, 0.6] }, DRV);
nf('propulsion', 'MPD arcjet thrusters (Space Flyer Unit, 1995)', 'mpd', 'Magnetoplasma Thruster', 'C', 5400, 6, -14, 3, 'High-power plasma thruster: moderate push and top speed.', { thrust: [0.16, 0.24, 0.32], speed: [0.05, 0.08, 0.11] }, DRV);
nf('propulsion', 'NERVA NRX-A6 nuclear thermal rocket (1967)', 'nerva', 'Nuclear Thermal Rocket', 'C', 7000, 16, -3, 3, 'Hot hydrogen from a reactor core: huge thrust, very heavy.', { thrust: [0.3, 0.42, 0.55] }, DRV);
nf('propulsion', 'Project Orion nuclear pulse propulsion (General Atomics, 1958-65)', 'orion', 'Nuclear Pulse Drive', 'C', 12000, 30, -6, 4, 'Charges detonated behind a pusher plate. Enormous thrust, enormous mass.', { thrust: [0.55, 0.75, 0.95] }, DRV);
nf('propulsion', 'Space Shuttle solid rocket booster (SRB)', 'srm', 'Solid Booster', 'C', 2000, 12, 0, 1, 'Cheap, unthrottleable solid rockets. Great push per credit.', { thrust: [0.28, 0.4, 0.52] }, DRV);
nf('propulsion', 'SpaceX Merlin 1D kerolox engine', 'kerolox', 'Kerolox Engine', 'C', 2200, 5, -3, 1, 'Plain kerosene engine: dependable and cheap.', { thrust: [0.2, 0.3, 0.38] }, DRV);
nf('propulsion', 'SpaceX Raptor full-flow methalox engine', 'raptor', 'Methalox Engine', 'C', 4200, 6, -5, 3, 'High-pressure methane engine: strong and compact.', { thrust: [0.28, 0.4, 0.52] }, DRV);
nf('propulsion', 'Aerojet Rocketdyne RL10 hydrolox upper-stage engine', 'rl10', 'Hydrolox Upper-Stage Engine', 'C', 3600, 4, -4, 2, 'Gentle but thrifty: modest thrust and a longer reach on the same fuel.', { thrust: [0.12, 0.2, 0.28], fuel: [1, 2, 3] }, DRV);
nf('propulsion', 'IKAROS (JAXA, 2010) and LightSail 2 solar sails', 'solarsail', 'Solar Sail', 'C', 1600, 1, 0, 1, 'A thin reflective sail. Free push in sunlight, nothing in the dark.', { cruise: [0.2, 0.3, 0.45] }, DRV);
nf('propulsion', 'Magsail (Zubrin and Andrews, 1991)', 'magsail', 'Magnetic Sail', 'C', 3800, 4, -4, 2, 'A superconducting loop that pushes against the solar wind.', { cruise: [0.3, 0.45, 0.65] }, DRV);
nf('propulsion', 'Space Shuttle primary reaction control system (870 lbf thrusters)', 'hypergol', 'Hypergolic Thruster Quads', 'C', 2000, 3, -3, 1, 'Instant-start storable thrusters. Strong turning, burns propellant.', { turn: [0.2, 0.3, 0.4] });
nf('propulsion', 'ISS control moment gyroscopes (CMGs)', 'cmg', 'Control-Moment Gyros', 'C', 3600, 7, -5, 2, 'Spinning flywheels that turn the ship without propellant. Heavy.', { turn: [0.3, 0.45, 0.6] });
nf('propulsion', 'F-22 F119 two-dimensional thrust-vectoring nozzle; X-31', 'vector', 'Thrust-Vectoring Nozzles', 'C', 4600, 5, -4, 2, 'Steerable nozzles add agility and a little push.', { turn: [0.2, 0.3, 0.4], thrust: [0.05, 0.08, 0.11] });
nf('propulsion', 'Project Daedalus (British Interplanetary Society, 1973-78) fusion rocket', 'fusiondrive', 'Pulsed Fusion Drive', 'C', 14000, 20, -12, 4, 'Pellets of fusion fuel burned in a magnetic nozzle: strong push and top speed.', { thrust: [0.4, 0.55, 0.7], speed: [0.12, 0.18, 0.24] }, DRV);
nf('propulsion', 'Alcubierre metric (1994) and the White toroidal warp-ring variant (NASA, 2011)', 'warpring', 'Warp Ring', 'C', 12000, 8, -18, 4, 'A toroid that bends space around the hull. Each jump costs less fuel.', { jump: [0.2, 0.3, 0.4] });
nf('propulsion', 'Krasnikov tube (1995)', 'krasnikov', 'Subspace Tunnel Coil', 'C', 9000, 6, -10, 3, 'Builds a flat shortcut behind the ship. Cheaper jumps, small gain.', { jump: [0.16, 0.26, 0.36] });
nf('propulsion', 'Morris-Thorne traversable wormhole (1988)', 'wormhole', 'Throat Stabiliser', 'C', 16000, 10, -20, 4, 'Holds a throat open with exotic matter. Cheaper jumps and a larger tank.', { jump: [0.25, 0.35, 0.45], fuel: [1, 1, 2] });

// Hold, crew, tools, tanks and utility (U, with tanks in C)
nf('hold-and-utility', 'Valemax dry-bulk carriers (about 400,000 dwt)', 'bulkpod', 'Bulk Hold', 'U', 900, 4, 0, 1, 'A bare hopper. A lot of hold for the price, and heavy.', { cargo: [25, 70, 190] });
nf('hold-and-utility', 'ISO 20-foot container (TEU)', 'container', 'Container Rack', 'U', 1400, 3, 0, 1, 'Stacked standard boxes. Quick to load and swap.', { cargo: [20, 55, 150] });
nf('hold-and-utility', 'ISS environmental control and life support (oxygen generation, Sabatier, water recovery)', 'ecls', 'Closed-Loop Life Support', 'U', 3200, 4, -4, 2, 'Recycles air and water for a lot of berths.', { cabins: [5, 12, 28] });
nf('hold-and-utility', 'BIOS-3 (Krasnoyarsk, 1972) and ESA MELiSSA closed ecosystems', 'bios', 'Bioregenerative Garden', 'U', 3800, 6, -3, 2, 'A closed garden: some berths and a little extra hold.', { cabins: [3, 8, 18], cargo: [3, 6, 10] });
nf('hold-and-utility', 'Capsule hotels (Nakagin Capsule Tower, Tokyo, 1972)', 'sleeper', 'Sleeper Pods', 'U', 2200, 3, -1, 1, 'Stacked sleeping capsules. Many berths, little comfort.', { cabins: [6, 16, 36] });
nf('hold-and-utility', 'Troop berthing on amphibious assault ships (Wasp class, about 1,700 troops)', 'troop', 'Troop Berths', 'U', 1800, 4, -1, 1, 'Bunks stacked to the deckhead. The most berths per credit.', { cabins: [8, 20, 48] });
nf('hold-and-utility', 'Hospital ship USNS Mercy (1,000 beds)', 'sickbay', 'Medical Bay', 'U', 4600, 6, -3, 2, 'Treatment rooms: a few berths and some hull repair.', { cabins: [2, 5, 10], repair: [0.5, 0.9, 1.5] });
nf('hold-and-utility', 'Canadarm2 (ISS, 17.6 m, handles up to 116 t)', 'arm', 'Manipulator Arm', 'U', 3400, 4, -3, 1, 'A jointed arm for grabbing wrecks and cargo.', { salvage: [1, 2, 3], tractor: [80, 150, 260] });
nf('hold-and-utility', 'RemoveDEBRIS harpoon (2019) and Rosetta lander anchors', 'harpoon', 'Harpoon Tether', 'U', 2600, 3, -1, 1, 'A fired tether reels in cargo pods from a distance.', { tractor: [300, 420, 560] });
nf('hold-and-utility', 'Curiosity rotary-percussive drill (2012)', 'rotary', 'Rotary-Percussive Drill', 'U', 3800, 5, -3, 1, 'A light drill for small outcrops. Weaker than a core drill.', { drill: [1, 1.6, 2.4] });
nf('hold-and-utility', 'Electric arc furnaces (steelmaking, about 100 t heats)', 'smelter', 'Arc Furnace', 'U', 7800, 10, -10, 2, 'Melts ore into alloy while you fly. Hungry for power.', { refine: [1, 2, 3] });
nf('hold-and-utility', 'ESA air-breathing electric propulsion (DISCOVERER, RAM-EP) and atmospheric mining studies (NASA Glenn)', 'abep', 'Air-Breathing Scoop', 'U', 4800, 4, -4, 2, 'Collects thin gas for fuel. Better than a plain scoop.', { scoop: [1, 2, 3] });
nf('hold-and-utility', 'Avcoat (Apollo, Orion) and PICA-X (Dragon) ablative heat shields', 'heatshield', 'Ablative Heat Shield', 'U', 4600, 7, 0, 2, 'A burn-away shield for scorched worlds and star passes.', { heat: [1, 2, 3] });
nf('hold-and-utility', 'NASA liquid droplet radiator studies', 'droplet', 'Droplet Radiator', 'U', 6000, 3, -2, 3, 'A spray of cooling droplets. Handles heat and speeds energy recovery.', { heat: [1, 2, 3], eregen: [1, 2, 3] });
nf('hold-and-utility', 'Ingenuity Mars helicopter (2021)', 'rotorcraft', 'Rotorcraft Scout', 'U', 4400, 3, -2, 2, 'Small flying scouts for surveys.', { probes: [1, 2, 3] });
nf('hold-and-utility', 'Deep Space 2 penetrator microprobes (1999)', 'penetrator', 'Penetrator Darts', 'U', 3600, 3, -1, 1, 'Cheap darts that drive into the ground and report.', { probes: [1, 2, 2.5] });
nf('hold-and-utility', 'Apollo Lunar Module landing gear; Falcon 9 landing legs', 'legs', 'Landing Legs', 'U', 2000, 5, 0, 1, 'Crushable legs for heavy-gravity landings.', { grav: [1, 1.5, 2] });
nf('hold-and-utility', 'Collapsible military fuel bladders (blivets)', 'bladder', 'Fuel Bladder', 'C', 1100, 7, 0, 1, 'A soft tank in a frame. A lot of fuel for the price.', { fuel: [4, 8, 13] });
nf('hold-and-utility', 'Space Shuttle External Tank liquid-hydrogen tank', 'cryotank', 'Cryogenic Tank', 'C', 2600, 5, -1, 2, 'Insulated tank for very cold propellant. Big and light.', { fuel: [5, 9, 14] });
nf('hold-and-utility', 'Dawn spacecraft xenon tank (425 kg of xenon)', 'xenon', 'Xenon Pressure Tank', 'C', 2800, 2, 0, 2, 'A small high-pressure tank. Compact, little fuel.', { fuel: [2, 3.5, 5.5] });

// Sensors and science (U)
nf('sensors', 'Magellan synthetic-aperture radar (Venus, 1990-94); SIR-C/X-SAR', 'sar', 'Synthetic-Aperture Radar', 'U', 3600, 4, -5, 2, 'Maps through cloud and dust. A better survey than a plain scanner.', { scan: [1.5, 2.5, 3.5] });
nf('sensors', 'MOLA laser altimeter (Mars Global Surveyor, 1996)', 'lidar', 'Laser Altimeter', 'U', 2400, 2, -3, 1, 'Light, cheap topography. A modest survey boost.', { scan: [1, 1.5, 2] });
nf('sensors', 'CRISM imaging spectrometer (Mars Reconnaissance Orbiter)', 'spectro', 'Imaging Spectrometer', 'U', 3800, 3, -3, 2, 'Reads minerals from orbit. Helps surveys and probes.', { scan: [1.2, 2.2, 3.2], probes: [0.2, 0.3, 0.5] });
nf('sensors', 'Voyager magnetometer boom (13 m)', 'magnet', 'Magnetometer Boom', 'U', 1800, 1, -1, 1, 'A cheap boom. A small, steady survey bonus.', { scan: [0.7, 1.2, 1.8] });
nf('sensors', 'InSight SEIS seismometer (Mars, over 1,300 marsquakes)', 'seismic', 'Seismic Lander Array', 'U', 3200, 4, -2, 2, 'Listens to the planet. Helps surveys and probes.', { scan: [0.8, 1.6, 2.4], probes: [0.5, 1, 1.5] });
nf('sensors', 'Kepler (0.95 m) and James Webb Space Telescope (6.5 m)', 'telescope', 'Survey Telescope', 'U', 5600, 8, -4, 3, 'A big mirror. The best survey of any sensor, and heavy.', { scan: [2, 3, 4.5] });
nf('sensors', 'Lunar Prospector gamma-ray and neutron spectrometers (1998); Dawn GRaND', 'gamma', 'Gamma-Ray Spectrometer', 'U', 4200, 3, -4, 2, 'Reads composition from gamma and neutron counts.', { scan: [1, 2, 3], probes: [0.3, 0.6, 0.9] });
nf('sensors', 'GRAB signals-intelligence satellite (1960) and Cold War ELINT collection', 'sigint', 'Signals Listening Array', 'U', 3000, 3, -4, 2, 'A passive ear on the bands. Helps surveys and masks the ship slightly.', { scan: [1, 1.8, 2.6], stealth: [0.02, 0.04, 0.06] });
nf('science', 'Hayabusa2 (5.4 g from Ryugu, 2020) and OSIRIS-REx (about 120 g from Bennu, 2023) sample return', 'sampler', 'Sample-Return Capsule', 'U', 3400, 3, -1, 2, 'Returns samples for the labs: richer survey data.', { probes: [1, 2, 3], scan: [0.3, 0.6, 0.9] });
nf('science', 'Destiny and Columbus laboratory modules (ISS)', 'microlab', 'Microgravity Lab', 'U', 4600, 6, -5, 2, 'A racked lab: better survey data and safer expeditions.', { scan: [1, 2, 3], probes: [0.5, 1, 1.5] });
nf('science', 'Viking lander biology experiments (1976)', 'astrobio', 'Astrobiology Lab', 'U', 6200, 6, -6, 3, 'Life-detection instruments: the richest survey data.', { scan: [1.5, 2.5, 3.5], probes: [1, 1.5, 2] });
nf('science', 'NASA Deep Space Network 70 m antennas', 'dsn', 'Deep-Space Dish', 'U', 4200, 6, -4, 2, 'A big dish for faint signals and long-baseline surveys.', { scan: [1.5, 2.5, 3.5] });
nf('science', 'AutoNav (Deep Space 1, 1998; Deep Impact, 2005) autonomous navigation', 'autonav', 'Autonomy Computer', 'U', 3800, 2, -3, 2, 'Navigates itself: a small survey gain and a little cruise speed.', { scan: [0.5, 1, 1.5], cruise: [0.1, 0.2, 0.3] });

// Refs for the original families (stats unchanged). Drive and armour families already carry theirs.
const LEGACY_REFS: Record<string, [string, string]> = {
  shield: ['Magnetic and plasma shielding research: mini-magnetosphere (RAL, 2008), M2P2, SR2S superconducting shield', 'shields'],
  recharger: ['Pulse-power recharging: EMALS disc alternators (about 122 MJ per launch, recharged between launches)', 'shields'],
  pd: ['Layered close-in weapon systems: Phalanx CIWS with RIM-116 RAM (Block 1B era)', 'defence'],
  reactor: ['ITER-class tokamak fusion reactor; JET and Wendelstein 7-X as stepping stones', 'power'],
  capacitor: ['Pulse-power capacitor banks: NIF (about 400 MJ stored) and the Sandia Z machine (about 22 MJ)', 'power'],
  gyro: ['Apollo CSM reaction-control quads (R-4D, about 445 N each)', 'propulsion'],
  jumptuner: ['Alcubierre warp metric (1994), a speculative field-tuning analogue', 'propulsion'],
  cruise: ['Dawn spacecraft ion cruise: three NSTAR engines, about 11 km/s total delta-v', 'propulsion'],
  tank: ['Apollo Service Module propellant tanks (about 18 t of Aerozine-50 and N2O4)', 'hold-and-utility'],
  cargo: ['ISS Multi-Purpose Logistics Module Leonardo (about 9 t of cargo)', 'hold-and-utility'],
  scoop: ['Atmospheric mining studies for Uranus and Saturn helium-3 (NASA Glenn, Palaszewski)', 'hold-and-utility'],
  tractor: ['Gravity tractor concept (Lu and Love, 2005) and optical and acoustic tweezers', 'hold-and-utility'],
  refinery: ['Molten regolith electrolysis (ESA and Metalysis lunar oxygen and metal, 2022-23)', 'hold-and-utility'],
  cabins: ['ISS crew quarters (about 2 cubic metres per astronaut)', 'hold-and-utility'],
  thermal: ['Space Shuttle thermal protection: LI-900 silica tiles (about 1,260 C) and RCC (about 1,650 C)', 'hold-and-utility'],
  drones: ['NASA Astrobee free-flying robots (ISS, 2019; 32 cm cubes)', 'hold-and-utility'],
  smuggler: ['Customs gamma and X-ray container scanners (VACIS) and the shielded containers that defeat them', 'hold-and-utility'],
  compartment: ['Concealed smuggling compartments in road and sea freight (false walls, double floors) found by customs X-ray and density checks', 'hold-and-utility'],
  probes: ['Huygens probe (Cassini, 2005; 318 kg, about 2.5 h descent through Titan)', 'hold-and-utility'],
  salvage: ['Shuttle-era on-orbit servicing: Solar Max repair (STS-41-C, 1984) and Hubble servicing missions', 'hold-and-utility'],
  drill: ['Apollo Lunar Surface Drill (cores about 2-3 m deep) and Rosetta SD2 drill', 'hold-and-utility'],
  grav: ['Apollo Lunar Module descent engine (about 45 kN, throttleable about 10-60%)', 'hold-and-utility'],
  scanner: ['MRO HiRISE camera (about 0.3 m per pixel from orbit) and orbital survey instruments', 'sensors'],
};
for (const m of MODULES) { const r = LEGACY_REFS[m.fam]; if (r && !m.ref) m.ref = { analogue: r[0], researchDoc: `docs/research/modules-${r[1]}.md` }; }

// Faction modules (design 9.2): sold only to pilots a faction trusts (sim/progression.ts moduleAccess). Each is its own family,
// so autoFit never hands them to NPCs or stock loadouts.
const FACTION_MODULES: [string, string, Slot, number, number, number, string, Record<string, number>, string, ModuleDef['kind']?][] = [
  ['concord', 'Concord Aegis Lattice', 'D', 26000, 8, -14, 'A patrol-grade barrier with fast recovery, issued to trusted couriers.', { shield: 240, regen: 9 }, 'SR2S superconducting active shield study (CERN/EU FP7, 2013-15)'],
  ['hegemony', 'Hegemony Warplate', 'D', 24000, 16, 0, 'Layered armour from Hegemony yards. Heavy, and it shows nothing to a gun.', { hull: 320, resist: 0.08 }, 'Chobham-type ceramic and steel laminate armour', 'armour'],
  ['combine', 'Combine Bonded Hold', 'U', 18000, 5, 0, 'A sealed, bonded cargo frame that holds more than its size suggests.', { cargo: 70 }, 'ISO intermodal container and TIR customs-sealed transport'],
  ['freehold', 'Freehold Long-Burn Cell', 'C', 16000, 6, 0, 'Frontier fuel cells that stretch a tank across the empty systems.', { fuel: 6, jump: 0.06 }, 'Centaur upper-stage balloon tanks (stainless steel, pressure-stabilised)'],
  ['covenant', 'Covenant Reliquary Scanner', 'U', 22000, 3, -4, 'A scholar-monk survey suite that reads ruins and rock in fine detail.', { scan: 3, probes: 1 }, 'Mars Reconnaissance Orbiter SHARAD subsurface radar and CRISM spectrometer'],
  ['drift', 'Driftborn Belt Rig', 'U', 20000, 8, -4, 'A clan mining rig: a drill head and a tractor tuned for loose ore.', { drill: 2, tractor: 80 }, 'OSIRIS-REx TAGSAM sampling head (Bennu, 2020)'],
];
for (const [faction, name, slot, cost, mass, power, desc, s, analogue, kind] of FACTION_MODULES) MODULES.push({
  id: `fac_${faction}`, name, slot, size: 2, cost, mass, power, tech: 3, desc, fam: `fac_${faction}`, s, faction, core: true,
  ...(kind ? { kind } : {}), ref: { analogue, researchDoc: 'docs/research/modules-faction.md' },
});

// Long-haul parts (ISL-64, Addendum C3): sub-light interstellar drives, braking, reaction mass, cryosleep and life support.
// `lhAccel` is the drive's acceleration in g, `lhBeta` its top speed as a fraction of c, `lhFlow` the fuel (reaction mass) a year of
// thrust burns. Research notes: docs/research/modules-longhaul.md. The speeds are gameplay-scaled and said so there.
nf('longhaul', 'Project Orion nuclear pulse propulsion (Dyson 1968; General Atomics 1958-65)', 'orionpulse', 'Pulse-Unit Drive', 'C', 16000, 36, -4, 3, 'Fission pulse units behind a pusher plate: cheap, heavy and slow to reach any speed. The first interstellar drive anyone can afford.', { lhAccel: [0.3, 0.5, 0.7], lhBeta: [0.04, 0.07, 0.1], lhFlow: [9, 8, 7] }, DRV);
nf('longhaul', 'Project Daedalus fusion rocket (British Interplanetary Society, 1973-78)', 'fusiontorch', 'Fusion Torch', 'C', 30000, 28, -10, 4, 'Pellets of fusion fuel burned in a magnetic nozzle: real acceleration and a high top speed. Thirsty.', { lhAccel: [0.4, 0.8, 1.2], lhBeta: [0.12, 0.4, 0.7], lhFlow: [6, 5, 4] }, DRV);
fam('bussard', 'Interstellar Ramscoop', 'C', 6000, 9, -4, 3, 'Scoops the thin hydrogen between the stars and burns it: no reaction mass at all, but only a gentle push. Rare and late.',
  () => ({ s: { lhAccel: 0.3, lhBeta: 0.9, lhFlow: 0 } }), [3], { kind: 'drive', core: true, ref: { analogue: 'Bussard interstellar ramjet (Bussard, 1960, Astronautica Acta 6, 179)', researchDoc: 'docs/research/modules-longhaul.md' } });
nf('longhaul', 'Magnetic sail (Zubrin and Andrews, 1991) and mini-magnetospheric plasma propulsion (Winglee et al., 2000)', 'magbrake', 'Braking Magsail', 'U', 5200, 9, -5, 3, 'A superconducting loop pushed against the interstellar medium: the braking burn needs far less reaction mass.', { lhBrake: [0.3, 0.5, 0.7] });
nf('longhaul', 'Space Shuttle External Tank (about 720 t of propellant) and Centaur stainless balloon tanks', 'rmtank', 'Reaction-Mass Tank', 'U', 2600, 14, 0, 2, 'A large, light tank of reaction mass for the long haul. The only way to carry a torch\'s appetite.', { fuel: [12, 36, 100] });
nf('longhaul', 'SpaceWorks torpor habitat (Bradford, NASA NIAC, 2014); therapeutic hypothermia (Bernard et al., 2002)', 'cryopod', 'Cryosleep Pods', 'U', 6800, 8, -3, 3, 'Induced torpor for the crew: they do not age, eat or draw wages for the trip.', { lhCryo: [2, 6, 16] });
nf('longhaul', 'Biosphere 2 (1991-93) and BIOS-3 (Krasnoyarsk) closed ecosystems; ISS water recovery', 'lifeloop', 'Long-Haul Life Support', 'U', 4000, 10, -4, 2, 'A closed loop of air, water and food that carries a crew for years before the stores run out.', { lhLife: [6, 20, 60] });

MODULES.push(...weaponModules());

export const MODULE: Record<string, ModuleDef> = Object.fromEntries(MODULES.map(m => [m.id, m]));
