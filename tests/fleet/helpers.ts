// Shared fixtures for the wingman tests: a quiet headless arena with a hired fleet.
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, ArenaBudgets, SimShip } from '../../src/sim/game/arena';
import { candidates, hire, Candidate } from '../../src/sim/game/fleet';
import { PARKED } from '../combat/scenarios';
import { SIM_DT } from '../../src/sim/units';

export const SITE = { id: 'test-site', faction: 'concord', tech: 4 };

/** Hire `n` pilots from the test cantina (enough credits and standing for any fleet size). */
export function hireFleet(n: number, site = SITE): Candidate[] {
  const out: Candidate[] = [];
  for (let epoch = 0; out.length < n; epoch++) for (const c of candidates(site, 1 + epoch * 3, 3)) if (out.length < n && hire(c).ok) out.push(c);
  return out;
}

/** Loaded arena, no ambient traffic or NPCs, player parked, `n` wingmen hired beforehand. */
export function fleetArena(n: number, seed = 1, budgets: ArenaBudgets = DEFAULT_BUDGETS): Arena {
  newPlayer('Tester', 0); P.clock = 100 + seed; P.credits = 1e7; P.kills = 100; P.hull = 1e9;
  hireFleet(n);
  P.pos = { ...PARKED };
  const a = new Arena(budgets); a.load(P.sys, -1); a.ambient = false;
  for (const s of a.ships) if (!s.isPlayer && !s.wing) s.dead = true;
  a.step(SIM_DT);
  return a;
}
export const wings = (a: Arena): SimShip[] => a.ships.filter(s => s.wing);
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export function run(a: Arena, steps: number): void { for (let i = 0; i < steps; i++) a.step(SIM_DT); }
