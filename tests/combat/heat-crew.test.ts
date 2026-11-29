import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { WEAPONS } from '../../src/content/data/weapons';
import { DIST_SCALE, TIME_COMPRESSION } from '../../src/content/scale';
import {
  accelG, CrewState, equilibriumLoad, FAMILY_HEAT, G_GAME, LOCKOUT_LOAD, MIN_RATE_FACTOR, rateFactor, STIM_CRASH, ThermalSystem, THROTTLE_LOAD,
  WeaponHeat, weaponHeatSpec,
} from '../../src/sim/combat';

const spec = { sinkCapacity: 100, radiatorRetracted: 5, radiatorExtended: 15, baseLoad: 0, driveHeat: 10 };

describe('heat', () => {
  it('rate of fire is full when cool, falls past THROTTLE_LOAD, locks out above LOCKOUT_LOAD', () => {
    expect(rateFactor(0)).toBe(1);
    expect(rateFactor(THROTTLE_LOAD)).toBe(1);
    expect(rateFactor(0.8)).toBeLessThan(1);
    expect(rateFactor(0.8)).toBeGreaterThan(MIN_RATE_FACTOR);
    expect(rateFactor(1.1)).toBe(MIN_RATE_FACTOR);
    expect(rateFactor(LOCKOUT_LOAD)).toBe(0);
  });
  it('firing heats a weapon; it throttles, then locks out, then cools through the sink', () => {
    const t = new ThermalSystem(spec), w = new WeaponHeat({ heatPerShot: 2, capacity: 10 });
    t.addWeapon(w);
    w.fired(4); expect(w.load).toBeCloseTo(0.8, 9); expect(w.rateFactor).toBeLessThan(1);
    w.fired(3); expect(w.canFire).toBe(false);
    const rng = new Rng(1);
    for (let i = 0; i < 600; i++) t.step(1 / 60, 0, rng);
    expect(w.load).toBeLessThan(THROTTLE_LOAD);
    expect(w.canFire).toBe(true);
  });
  it('an overheated weapon reports damage for its own component', () => {
    const t = new ThermalSystem(spec), w = new WeaponHeat({ heatPerShot: 20, capacity: 10, conductance: 0 }, 3);
    t.addWeapon(w); w.fired();
    const r = t.step(1 / 60, 0, new Rng(1));
    expect(r.weaponMJ[0]).toBeGreaterThan(0);
    expect(w.component).toBe(3);
  });
  it('extended radiators shed faster but enlarge the target; damaged radiators shed less', () => {
    const run = (ext: boolean, eff = 1) => {
      const t = new ThermalSystem(spec); t.heat = 80; t.extended = ext; t.radiatorEfficiency = eff;
      const rng = new Rng(1);
      for (let i = 0; i < 300; i++) t.step(1 / 60, 0, rng);
      return t;
    };
    expect(run(true).heat).toBeLessThan(run(false).heat);
    expect(run(true, 0.3).heat).toBeGreaterThan(run(true).heat);
    expect(run(true).crossSection).toBeGreaterThan(run(false).crossSection);
    expect(run(false).crossSection).toBe(1);
  });
  it('sustained drive burn with retracted radiators overheats the sink and damages a picked component', () => {
    const t = new ThermalSystem(spec), rng = new Rng(2);
    let damage = 0, picked = -1;
    for (let i = 0; i < 60 * 60; i++) { const r = t.step(1 / 60, 1, rng, g => g.int(5)); damage += r.shipMJ; if (r.shipComponent >= 0) picked = r.shipComponent; }
    expect(t.load).toBeGreaterThan(1);
    expect(damage).toBeGreaterThan(0);
    expect(picked).toBeGreaterThanOrEqual(0);
    expect(equilibriumLoad(10, 5)).toBe(2);
    expect(equilibriumLoad(10, 0)).toBe(Infinity);
    t.vent(1e9); expect(t.heat).toBe(0);
  });
  it('IR signature grows with heat, throttle and extended radiators', () => {
    const t = new ThermalSystem(spec);
    const cold = t.irSignature(0);
    t.heat = 50; expect(t.irSignature(0)).toBeGreaterThan(cold);
    expect(t.irSignature(1)).toBeGreaterThan(t.irSignature(0));
    t.extended = true; expect(t.irSignature(0)).toBeGreaterThan(cold + 1);
  });
  it('weapon heat specs come from content heatPerShot (kJ) or the family default', () => {
    const rail = WEAPONS.find(w => w.heatPerShot !== undefined)!;
    const s = weaponHeatSpec(rail);
    expect(s.heatPerShot).toBeCloseTo(rail.heatPerShot! / 1000, 12);
    expect(s.capacity).toBeCloseTo(s.heatPerShot * FAMILY_HEAT[rail.family].shots, 9);
    expect(weaponHeatSpec({ family: 'pdc' }).heatPerShot).toBe(FAMILY_HEAT.pdc.perShot);
    for (const w of WEAPONS) expect(weaponHeatSpec(w).capacity).toBeGreaterThan(0);
  });
});

describe('crew g-fatigue', () => {
  it('G_GAME follows the documented scale factors', () => {
    expect(G_GAME).toBeCloseTo(9.81 * DIST_SCALE * TIME_COMPRESSION ** 2, 9);
    expect(accelG(0, 0, G_GAME / 60, 0, 1 / 60)).toBeCloseTo(1, 9);
    expect(accelG(0, 0, 1, 0, 0)).toBe(0);
  });
  it('builds above the threshold, recovers below, and lowers accuracy and repair speed', () => {
    const c = new CrewState();
    for (let i = 0; i < 60 * 5; i++) c.step(1 / 60, 2);
    expect(c.fatigue).toBe(0);
    for (let i = 0; i < 60 * 5; i++) c.step(1 / 60, 6);
    expect(c.fatigue).toBeCloseTo(3 * 0.04 * 5, 6);
    expect(c.accuracyFactor).toBeLessThan(1); expect(c.repairFactor).toBeLessThan(c.accuracyFactor);
    const f = c.fatigue;
    for (let i = 0; i < 60; i++) c.step(1 / 60, 0);
    expect(c.fatigue).toBeCloseTo(f - 0.02, 6);
  });
  it('blackout at full fatigue zeroes accuracy and repair', () => {
    const c = new CrewState({ gainRate: 1 });
    for (let i = 0; i < 60; i++) c.step(1 / 60, 10);
    expect(c.blackout).toBe(true); expect(c.accuracyFactor).toBe(0); expect(c.repairFactor).toBe(0);
  });
  it('the stimulant raises tolerance and slows fatigue, then crashes', () => {
    const a = new CrewState(), b = new CrewState();
    b.dose(4);
    for (let i = 0; i < 60 * 3; i++) { a.step(1 / 60, 6); b.step(1 / 60, 6); }
    expect(b.fatigue).toBeLessThan(a.fatigue);
    const before = b.fatigue;
    for (let i = 0; i < 61; i++) b.step(1 / 60, 0);
    expect(b.stim).toBe(0);
    expect(b.fatigue).toBeGreaterThan(before + STIM_CRASH * 0.9);
  });
});
