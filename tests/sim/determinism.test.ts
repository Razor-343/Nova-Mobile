import { describe, expect, it } from 'vitest';
import { runScenario } from './helpers';
import { Rng } from '../../src/core/rng';
import { FixedStep } from '../../src/core/fixedstep';

describe('determinism', () => {
  it('same seed + inputs -> identical hash after 10,000 steps', () => {
    const a = runScenario(1234, 10000), b = runScenario(1234, 10000);
    expect(a.tick).toBe(10000);
    expect(a.snapshotHash()).toBe(b.snapshotHash());
    expect(a.hitCount).toBe(b.hitCount);
  });
  it('different seed -> different hash', () => {
    expect(runScenario(1, 2000).snapshotHash()).not.toBe(runScenario(2, 2000).snapshotHash());
  });
  it('scenario actually exercises projectiles and hits', () => {
    const w = runScenario(7, 3000);
    expect(w.projectiles.serial[0]).toBeGreaterThan(0);
    expect(w.hitCount).toBeGreaterThan(0);
  });
  it('rng state can be saved and restored', () => {
    const r = new Rng(5); r.next(); const s = r.getState();
    const x = [r.next(), r.next(), r.int(10), r.range(1, 2), r.gauss()];
    r.setState(s);
    expect([r.next(), r.next(), r.int(10), r.range(1, 2), r.gauss()]).toEqual(x);
    const u = new Rng(1); for (let i = 0; i < 1000; i++) { const v = u.next(); expect(v >= 0 && v < 1).toBe(true); }
  });
});

describe('fixed step', () => {
  it('runs whole 1/60 steps, carries remainder, exposes alpha', () => {
    const f = new FixedStep(); let n = 0;
    expect(f.advance(0.025, () => n++)).toBe(1);
    expect(f.alpha).toBeCloseTo((0.025 - 1 / 60) * 60, 9);
    expect(f.advance(1 / 60, () => n++)).toBe(1);
    expect(n).toBe(2);
  });
  it('clamps substeps and drops the backlog', () => {
    const f = new FixedStep(1 / 60, 5); let n = 0;
    expect(f.advance(10, () => n++)).toBe(5);
    expect(f.dropped).toBeGreaterThan(9);
    expect(f.alpha).toBeLessThan(1);
    expect(f.advance(-1, () => n++)).toBe(0);
    f.reset(); expect(f.accumulator).toBe(0);
  });
});
