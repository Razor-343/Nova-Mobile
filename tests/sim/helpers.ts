import { Body, ThrusterSpec } from '../../src/sim/body';
import { SimWorld, WeaponSpec } from '../../src/sim/world';
import { Rng } from '../../src/core/rng';

export const THR: ThrusterSpec = { main: 4000, maneuver: 1500, rcs: 800, exhaustVelocity: 300 };
export const GUN: WeaponSpec = { family: 1, projectileMass: 0.05, muzzleSpeed: 900, radius: 0.5, life: 3, spread: 0.05 };

/** Scripted battle: n ships, random inputs and fire commands drawn from an independent seeded script RNG. */
export function runScenario(seed: number, steps: number, ships = 12, scriptSeed = 99): SimWorld {
  const w = new SimWorld({ seed });
  const init = new Rng(scriptSeed);
  for (let i = 0; i < ships; i++) {
    w.addBody(new Body({
      id: i + 1, x: init.range(-300, 300), y: init.range(-300, 300), vx: init.range(-20, 20), vy: init.range(-20, 20),
      angle: init.range(0, 6.28), radius: 4, hullMass: 100, ammoMass: 30, reactionMass: 40, thrusters: THR,
    }));
  }
  const script = new Rng(scriptSeed + 1);
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < ships; i++) {
      const inp = w.bodies[i].input;
      if (s % 30 === 0) { inp.throttle = script.range(-1, 1); inp.turn = script.range(-1, 1); inp.strafe = script.range(-1, 1); inp.assist = script.next() < 0.7; }
      if (script.next() < 0.1) w.fire(i, GUN);
    }
    w.step();
  }
  return w;
}
