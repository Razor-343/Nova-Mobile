import { describe, expect, it } from 'vitest';
import { ProjectilePool } from '../../src/sim/projectiles';
import { SpatialHash } from '../../src/sim/spatialhash';
import { Body } from '../../src/sim/body';
import { SimWorld } from '../../src/sim/world';
import { runScenario, THR } from './helpers';

describe('projectile pool', () => {
  it('respects capacity, counts rejections, reuses slots', () => {
    const p = new ProjectilePool(5);
    for (let i = 0; i < 5; i++) expect(p.spawn(i, 0, 0, 0, 1, 1, 1, 0, 0)).toBe(i);
    expect(p.spawn(0, 0, 0, 0, 1, 1, 1, 0, 0)).toBe(-1); expect(p.rejected).toBe(1); expect(p.count).toBe(5);
    p.despawn(1); expect(p.count).toBe(4); expect(p.x[1]).toBe(4); // last moved into slot
    expect(p.spawn(9, 0, 0, 0, 1, 1, 1, 0, 0)).toBe(4);
    expect(new ProjectilePool().capacity).toBe(1500);
  });
  it('no allocation growth: backing buffers never change and heap stays flat over 20k spawn/step cycles', () => {
    const p = new ProjectilePool(1500); const hash = new SpatialHash(32); const bodies: Body[] = [];
    const bufs = [p.x.buffer, p.y.buffer, p.vx.buffer, p.life.buffer, p.family.buffer];
    const sizes = bufs.map((b) => b.byteLength);
    const cycle = (n: number) => { for (let s = 0; s < n; s++) { for (let k = 0; k < 20; k++) p.spawn(k, k, 10, 5, 1, 1, 0.2, 1, 0); p.step(1 / 60, bodies, hash); } };
    cycle(2000); // warm up
    const before = process.memoryUsage().heapUsed;
    cycle(20000);
    const grew = process.memoryUsage().heapUsed - before;
    expect([p.x.buffer, p.y.buffer, p.vx.buffer, p.life.buffer, p.family.buffer]).toEqual(bufs);
    expect(bufs.map((b) => b.byteLength)).toEqual(sizes);
    expect(p.count).toBeLessThanOrEqual(1500);
    expect(grew).toBeLessThan(8 * 1024 * 1024); // 400k spawns; allocating per shot would be far beyond this
  });
  it('world never exceeds pool capacity under sustained fire', () => {
    const w = new SimWorld({ projectileCapacity: 50 });
    w.addBody(new Body({ id: 1, ammoMass: 1e6, hullMass: 1e6, thrusters: THR }));
    for (let i = 0; i < 300; i++) { for (let k = 0; k < 5; k++) w.fire(0, { family: 0, projectileMass: 0.01, muzzleSpeed: 100, radius: 0.1, life: 5, spread: 0 }); w.step(); expect(w.projectiles.count).toBeLessThanOrEqual(50); }
    expect(w.projectiles.count).toBe(50);
  });
});

describe('sim step performance', () => {
  it('1500 projectiles + 40 bodies', () => {
    const w = new SimWorld({ seed: 5 });
    for (let i = 0; i < 40; i++) w.addBody(new Body({ id: i + 1, x: (i % 8) * 60 - 240, y: Math.floor(i / 8) * 60 - 120, radius: 6, hullMass: 500, ammoMass: 1e9, thrusters: THR }));
    const keepFull = () => { let i = 0; while (w.projectiles.count < 1500) w.fire(i++ % 40, { family: i % 4, projectileMass: 0.01, muzzleSpeed: 400 + (i % 1100), radius: 0.4, life: 2, spread: 3 }); };
    for (let i = 0; i < 120; i++) { keepFull(); w.step(); }
    const N = 300, times: number[] = [];
    for (let i = 0; i < N; i++) { keepFull(); const t0 = performance.now(); w.step(); times.push(performance.now() - t0); }
    times.sort((a, b) => a - b);
    const mean = times.reduce((a, b) => a + b, 0) / N;
    console.log(`sim step @1500 projectiles/40 bodies: mean ${mean.toFixed(3)} ms, p95 ${times[Math.floor(N * 0.95)].toFixed(3)} ms, max ${times[N - 1].toFixed(3)} ms (budget 4 ms)`);
    expect(w.projectiles.count).toBeGreaterThan(1400);
    expect(mean).toBeLessThan(16); // generous: CI machines vary; the budget is 4 ms on a mid-range phone
  });
  it('scenario helper sanity', () => { expect(runScenario(1, 10).tick).toBe(10); });
});
