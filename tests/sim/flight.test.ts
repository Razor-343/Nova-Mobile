import { describe, expect, it } from 'vitest';
import { Body, newInput } from '../../src/sim/body';
import { applyRecoil, bodyDeltaV, deltaV, integrate, momentumX, momentumY, stepFlight } from '../../src/sim/flight';
import { SimWorld } from '../../src/sim/world';
import { THR } from './helpers';

const ship = (o: Partial<ConstructorParameters<typeof Body>[0]> = {}) => new Body({ hullMass: 80, moduleMass: 10, cargoMass: 5, ammoMass: 5, reactionMass: 50, radius: 3, thrusters: THR, ...o });
const run = (b: Body, steps: number, dt = 1 / 60) => { for (let i = 0; i < steps; i++) { stepFlight(b, dt); integrate(b, dt); } };

describe('flight', () => {
  it('mass is hull+modules+cargo+ammo+reaction', () => {
    const b = ship(); expect(b.mass).toBe(150); expect(b.dryMass).toBe(100);
    expect(b.inertia).toBeCloseTo(0.5 * 150 * 9, 9);
  });
  it('thrust accelerates at F/m; heavier ships accelerate slower', () => {
    const l = ship({ cargoMass: 0, ammoMass: 0, reactionMass: 1 }), h = ship({ cargoMass: 100, reactionMass: 1 });
    l.thrusters = h.thrusters = { ...THR, exhaustVelocity: 1e9 }; // negligible fuel burn
    l.input.assist = h.input.assist = false; l.input.throttle = h.input.throttle = 1;
    const al = l.mass, ah = h.mass; run(l, 1); run(h, 1);
    expect(l.vx).toBeCloseTo(4000 / al / 60, 3); expect(h.vx).toBeCloseTo(4000 / ah / 60, 3);
    expect(l.vx).toBeGreaterThan(h.vx);
  });
  it('assist off: pure Newtonian - momentum conserved with drive off, drifts forever', () => {
    const b = ship({ vx: 12, vy: -7, angVel: 0.3 }); b.input.assist = false;
    const px = momentumX(b), py = momentumY(b), m = b.mass;
    run(b, 600);
    expect(momentumX(b)).toBeCloseTo(px, 9); expect(momentumY(b)).toBeCloseTo(py, 9);
    expect(b.mass).toBe(m); expect(b.vx).toBe(12); expect(b.angVel).toBe(0.3);
    expect(b.x).toBeCloseTo(12 * 10, 6);
  });
  it('flip-and-burn: with assist off, reversing the burn cancels velocity', () => {
    const b = ship(); b.input.assist = false; b.input.throttle = 1; run(b, 120);
    const v = b.vx; expect(v).toBeGreaterThan(10);
    b.angle = Math.PI; b.input.throttle = 0; run(b, 60); expect(b.vx).toBeCloseTo(v, 9);
  });
  it('delta-v matches Tsiolkovsky for a full burn', () => {
    const b = ship({ reactionMass: 50 }); b.input.assist = false; b.input.throttle = 1;
    const expected = deltaV(b.dryMass, 50, THR.exhaustVelocity);
    expect(bodyDeltaV(b)).toBeCloseTo(expected, 9);
    run(b, 60 * 60); // burns until empty
    expect(b.reactionMass).toBeCloseTo(0, 9);
    expect(b.vx).toBeCloseTo(expected, 6);
    expect(bodyDeltaV(b)).toBeCloseTo(0, 9);
    const v = b.vx; run(b, 60); expect(b.vx).toBe(v); // no fuel -> no thrust
  });
  it('delta-v edge cases', () => {
    expect(deltaV(0, 10, 100)).toBe(Infinity); expect(deltaV(10, -5, 100)).toBe(0);
    expect(bodyDeltaV(new Body({ reactionMass: 5 }))).toBe(0);
  });
  it('recoil conserves momentum between ship and projectile', () => {
    const b = ship({ vx: 5, vy: 2 }); const out = new Float64Array(2);
    const M = b.mass, m = 0.5, ux = 800, uy = 100;
    const before = [M * b.vx, M * b.vy];
    expect(applyRecoil(b, m, ux, uy, out)).toBe(true);
    expect(b.mass).toBeCloseTo(M - m, 12);
    expect(b.mass * b.vx + m * out[0]).toBeCloseTo(before[0], 9);
    expect(b.mass * b.vy + m * out[1]).toBeCloseTo(before[1], 9);
    expect(b.vx).toBeLessThan(5);
    expect(applyRecoil(b, 1000, 1, 1, out)).toBe(false);
  });
  it('recoil through SimWorld.fire conserves total momentum (including the hit target)', () => {
    const w = new SimWorld({ seed: 3 });
    const a = new Body({ id: 1, hullMass: 100, ammoMass: 10, radius: 3, vx: 3 }), t = new Body({ id: 2, x: 60, hullMass: 100, radius: 3 });
    w.addBody(a); w.addBody(t);
    const p0 = a.mass * a.vx;
    expect(w.fire(0, { family: 0, projectileMass: 1, muzzleSpeed: 900, radius: 0.5, life: 2, spread: 0 })).toBe(true);
    const pool = w.projectiles; const pp = pool.mass[0] * pool.vx[0];
    expect(a.mass * a.vx + pp).toBeCloseTo(p0, 9);
    for (let i = 0; i < 30; i++) w.step();
    expect(w.hitCount).toBe(1);
    expect(t.vx).toBeGreaterThan(0); expect(t.damage).toBeGreaterThan(0);
  });
  it('fire refuses with no ammo or a full pool', () => {
    const w = new SimWorld({ projectileCapacity: 1 });
    w.addBody(new Body({ id: 1, ammoMass: 1 })); w.addBody(new Body({ id: 2 }));
    const gun = { family: 0, projectileMass: 0.5, muzzleSpeed: 10, radius: 0.1, life: 1, spread: 0 };
    expect(w.fire(1, gun)).toBe(false); expect(w.fire(0, gun)).toBe(true); expect(w.fire(0, gun)).toBe(false); expect(w.fire(5, gun)).toBe(false);
  });
  it('assist converges velocity and spin to the commanded values', () => {
    const b = ship({ vx: 40, vy: -25, angVel: 1.2 }); run(b, 60 * 20);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThan(1e-3); expect(Math.abs(b.angVel)).toBeLessThan(1e-3);
    const c = ship({ vx: 40, vy: 0 }); c.input.targetVx = -10; c.input.targetVy = 5; run(c, 60 * 20);
    expect(c.vx).toBeCloseTo(-10, 2); expect(c.vy).toBeCloseTo(5, 2);
    expect(c.reactionMass).toBeLessThan(50); // assist burns reaction mass
  });
  it('assist respects RCS limits, speed cap and lateral damping while thrusting', () => {
    const b = ship({ vx: 1000 }); stepFlight(b, 1 / 60);
    expect(1000 - b.vx).toBeLessThan(800 / 150 / 60 * 1.01); // limited by rcs/m
    const c = ship({ vy: 30, thrusters: { ...THR, assistSpeedLimit: 20 } }); c.input.throttle = 1; run(c, 600);
    expect(c.vx).toBeLessThan(21); expect(Math.abs(c.vy)).toBeLessThan(0.01);
  });
  it('turning with RCS accelerates spin; strafe and reverse thrust work', () => {
    const b = ship(); b.input.assist = false; b.input.turn = 1; run(b, 30); expect(b.angVel).toBeGreaterThan(0);
    const c = ship(); c.input.assist = false; c.input.strafe = 1; c.input.throttle = -1; run(c, 30);
    expect(c.vy).toBeGreaterThan(0); expect(c.vx).toBeLessThan(0);
    const d = new Body({ vx: 1 }); stepFlight(d, 1 / 60); expect(d.vx).toBe(1);
    expect(newInput().assist).toBe(true);
  });
  it('fuel-starved engines scale output rather than going negative', () => {
    const b = ship({ reactionMass: 0.001 }); b.input.assist = false; b.input.throttle = 1; run(b, 5);
    expect(b.reactionMass).toBeCloseTo(0, 12); expect(b.vx).toBeGreaterThan(0);
  });
});
