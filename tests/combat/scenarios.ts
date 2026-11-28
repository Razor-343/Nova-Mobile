// Headless arena scenarios shared by the integration, A7 and A5 tests: a loaded system with ambient traffic off, the
// player parked far from the action, and helpers to spawn warships with explicit weapon fits.
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, ArenaBudgets, SimShip } from '../../src/sim/game/arena';
import { mountDef, MountDef } from '../../src/sim/game/arenaCombat';
import { SHIP } from '../../src/content/tables';
import { SIM_DT } from '../../src/sim/units';

(globalThis as { localStorage?: unknown }).localStorage ??= { getItem: () => null, setItem() { }, removeItem() { } };

/** Where scripted fights happen (clear of the star) and where the player waits. */
export const FIELD = { x: -9000, z: 9000 };
export const PARKED = { x: 40000, z: 40000 };

/** A loaded arena with no NPCs and no ambient traffic; the player is parked out of the way. Seeded by `seed`. */
export function quietArena(seed = 1, budgets: ArenaBudgets = DEFAULT_BUDGETS): Arena {
  newPlayer('Tester', 0); P.clock = 100 + seed; P.pos = { ...PARKED }; P.hull = 1e9;
  const a = new Arena(budgets); a.load(P.sys, -1); a.ambient = false;
  for (const s of a.ships) if (!s.isPlayer) s.dead = true;
  a.step(SIM_DT);
  a.player.x = PARKED.x; a.player.z = PARKED.z; a.player.vx = a.player.vz = 0;
  return a;
}

export const run = (a: Arena, steps: number, each?: (i: number) => void): Arena => {
  for (let i = 0; i < steps; i++) { a.step(SIM_DT); each?.(i); }
  return a;
};

/** Mount helper: weapon id, optional ammo id, turret flag. */
export const M = (id: string, ammo?: string, turret?: boolean): MountDef => mountDef(id, ammo, { turret });

/** The A5 fleets: line ships with railguns, torpedoes, launchers, rocket pods, autocannon turrets and PDCs. */
export const LINE_FIT = (): MountDef[] => [
  M('rail40'), M('torp533'), M('torp533'), M('msl70'), M('rkt70'), M('ac40', undefined, true), M('pdc20'), M('pdc20'), M('pdc25'),
];
export const ESCORT_FIT = (): MountDef[] => [
  M('rail25'), M('torp400'), M('msl70'), M('rkt70'), M('ac30', undefined, true), M('pdc20'), M('pdc20'),
];

export interface Fleets { blue: SimShip[]; red: SimShip[] }

/** Two two-ship groups (Hegemony vs Free Holds, mutual enemies) `gap` apart, noses toward each other. */
export function a5Fleets(a: Arena, gap = 4400): Fleets {
  const half = gap / 2, { x, z } = FIELD;
  const mk = (faction: string, hull: string, dx: number, dz: number, rot: number, fit: MountDef[]) =>
    a.spawnCombatant({ def: SHIP[hull], faction, x: x + dx, z: z + dz, rot, mounts: fit, mods: ['armor2', 'shield2'] });
  const blue = [mk('hegemony', 'warden', -half, 0, 0, LINE_FIT()), mk('hegemony', 'sentinel', -half - 120, 160, 0, ESCORT_FIT())];
  const red = [mk('freehold', 'warden', half, 0, Math.PI, LINE_FIT()), mk('freehold', 'sentinel', half + 120, -160, Math.PI, ESCORT_FIT())];
  return { blue, red };
}

export const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
