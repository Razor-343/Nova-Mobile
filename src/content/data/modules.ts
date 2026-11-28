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
fam('probes', 'Probe Launcher', 'U', 5200, 4, -2, 2, 'Surface probes: richer survey data and safer expeditions.', (k, m) => ({ s: { probes: m } }), [1, 2]);
fam('salvage', 'Salvage Rig', 'U', 4000, 5, -2, 1, 'Cutters and grapples. More from wrecks and derelicts.', (k, m) => ({ s: { salvage: m } }), [1, 2]);
fam('drill', 'Core Drill', 'U', 5600, 9, -5, 2, 'Deep-core drilling when anchored to a large asteroid or landed at a dig site.', (k, m) => ({ s: { drill: m } }), [1, 2, 3]);
fam('grav', 'Lift Compensator', 'U', 4800, 5, -4, 2, 'Allows landing on high-gravity worlds.', (k, m) => ({ s: { grav: m } }), [1]);

MODULES.push(...weaponModules());

export const MODULE: Record<string, ModuleDef> = Object.fromEntries(MODULES.map(m => [m.id, m]));
