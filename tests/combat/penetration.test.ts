import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { AMMO } from '../../src/content/data/ammo';
import {
  AFT, Armour, ARMOUR_MATERIALS, deMarrePenetrationMm, DISABLED, EFFECT_KINDS, effectOf, FORE, FUSION_MJ, HE_MJ_PER_KG, ImpactResult,
  kineticMJ, Munition, munitionFromAmmo, PENETRATED, realSpeed, resolveImpact, RICOCHET, roundMassKg, STOPPED, SURFACE,
} from '../../src/sim/combat';
import { SPEED_SCALE } from '../../src/content/scale';
import { ammo } from './fixtures';

const kin = (massKg: number, speedMps: number, calibreMm: number, penetration = 1): Munition =>
  ({ effect: 'kinetic', massKg, speedMps, calibreMm, penetration, fillKg: 0 });
const plate = (mm: number, material: 'steel' | 'composite' | 'ceramic' | 'whipple' | 'reactive' = 'steel', tiles?: number) =>
  new Armour({ material, thicknessMm: mm, reactiveTiles: tiles });
const deg = (d: number) => d * Math.PI / 180;

describe('De Marre penetration', () => {
  it('20 mm AP at muzzle velocity defeats a few cm of steel (fitted order of magnitude)', () => {
    const p = deMarrePenetrationMm(0.102, 1030, 20);
    expect(p).toBeGreaterThan(20); expect(p).toBeLessThan(50);
  });
  it('a 40 mm railgun slug at 2.5 km/s defeats far more than a PDC round', () => {
    expect(deMarrePenetrationMm(2.5, 2500, 40)).toBeGreaterThan(10 * deMarrePenetrationMm(0.102, 1030, 20));
  });
  it('rises with mass and speed, falls with calibre at fixed mass, scales with the factor', () => {
    const base = deMarrePenetrationMm(1, 1000, 30);
    expect(deMarrePenetrationMm(2, 1000, 30)).toBeGreaterThan(base);
    expect(deMarrePenetrationMm(1, 1500, 30)).toBeGreaterThan(base);
    expect(deMarrePenetrationMm(1, 1000, 60)).toBeLessThan(base);
    expect(deMarrePenetrationMm(1, 1000, 30, 2)).toBeCloseTo(base * 2, 9);
  });
  it('is zero for degenerate input', () => {
    expect(deMarrePenetrationMm(0, 1000, 30)).toBe(0);
    expect(deMarrePenetrationMm(1, -1, 30)).toBe(0);
    expect(deMarrePenetrationMm(1, 1000, 0)).toBe(0);
    expect(deMarrePenetrationMm(1, 1000, 30, 0)).toBe(0);
  });
  it('realSpeed inverts SPEED_SCALE; kineticMJ is 1/2 m v^2', () => {
    expect(realSpeed(SPEED_SCALE * 1000)).toBeCloseTo(1000, 9);
    expect(kineticMJ(2, 1000)).toBeCloseTo(1, 12);
  });
});

describe('kinetic impacts', () => {
  const rng = new Rng(1);
  it('effective thickness is t / cos(theta): a round that penetrates square-on is stopped at 60 degrees', () => {
    const m = kin(1, 1000, 30);
    const p = deMarrePenetrationMm(1, 1000, 30);
    const r0 = resolveImpact(m, plate(p * 0.7), FORE, 0, rng);
    expect(r0.outcome).toBe(PENETRATED);
    expect(r0.effectiveMm).toBeCloseTo(p * 0.7, 6);
    const r60 = resolveImpact(m, plate(p * 0.7), FORE, deg(60), rng);
    expect(r60.effectiveMm).toBeCloseTo(p * 1.4, 6);
    expect([STOPPED, RICOCHET]).toContain(r60.outcome);
  });
  it('sloped armour adds to the obliquity', () => {
    const a = new Armour({ material: 'steel', thicknessMm: 50, slopeDeg: 60 });
    const r = resolveImpact(kin(1, 1000, 30), a, FORE, 0, rng);
    expect(r.effectiveMm).toBeCloseTo(100, 6);
  });
  it('shallow impacts ricochet; square-on ones never do', () => {
    const r = new Rng(3); let shallow = 0, square = 0;
    for (let i = 0; i < 200; i++) {
      if (resolveImpact(kin(0.5, 900, 25), plate(60), FORE, deg(80), r).ricochet) shallow++;
      if (resolveImpact(kin(0.5, 900, 25), plate(60), FORE, 0, r).ricochet) square++;
    }
    expect(shallow).toBeGreaterThan(150);
    expect(square).toBe(0);
  });
  it('heavy overmatch bites in at angles where a marginal round glances off', () => {
    const r = new Rng(4); let big = 0, small = 0;
    for (let i = 0; i < 400; i++) {
      if (resolveImpact(kin(10, 2500, 60, 3), plate(30), FORE, deg(70), r).ricochet) big++;
      if (resolveImpact(kin(0.1, 700, 20), plate(30), FORE, deg(70), r).ricochet) small++;
    }
    expect(big).toBeLessThan(small);
  });
  it('penetration ablates the facing and passes energy inside; a stopped round spalls only near the limit', () => {
    const a = plate(10);
    const r = resolveImpact(kin(2.5, 2500, 40, 3), a, AFT, 0, rng);
    expect(r.outcome).toBe(PENETRATED);
    expect(r.interiorMJ).toBeGreaterThan(0);
    expect(a.mm[AFT]).toBeLessThan(10);
    expect(a.mm[FORE]).toBe(10);
    const thick = resolveImpact(kin(0.1, 1000, 20), plate(500), FORE, 0, rng);
    expect(thick.outcome).toBe(STOPPED); expect(thick.interiorMJ).toBe(0);
    const p = deMarrePenetrationMm(1, 1000, 30);
    const near = resolveImpact(kin(1, 1000, 30), plate(p * 1.1), FORE, 0, rng);
    expect(near.outcome).toBe(STOPPED); expect(near.interiorMJ).toBeGreaterThan(0);
  });
  it('bare hull (no plate) is always penetrated', () => {
    expect(resolveImpact(kin(0.01, 100, 7), plate(0), FORE, deg(85), rng).outcome).toBe(PENETRATED);
  });
  it('Whipple shields stop small fast fragments that would hole the same thickness of steel', () => {
    const frag: Munition = { effect: 'fragment', massKg: 0.05, speedMps: 3000, calibreMm: 10, penetration: 1, fillKg: 0 };
    const p = deMarrePenetrationMm(0.05, 3000, 10);
    expect(resolveImpact(frag, plate(p * 0.5, 'steel'), FORE, 0, rng).outcome).toBe(PENETRATED);
    expect(resolveImpact(frag, plate(p * 0.5, 'whipple'), FORE, 0, rng).outcome).not.toBe(PENETRATED);
  });
  it('reactive tiles blunt long rods some of the time and are used up', () => {
    const a = plate(20, 'reactive', 3), r = new Rng(9); let used = 0;
    for (let i = 0; i < 20; i++) if (resolveImpact(kin(1, 1500, 30, 2), a, FORE, 0, r).tileUsed) used++;
    expect(used).toBe(3);
    expect(a.tiles[FORE]).toBe(0);
  });
  it('flechettes and frangible rounds do nothing to real armour', () => {
    const fl: Munition = { effect: 'flechette', massKg: 1.2, speedMps: 1000, calibreMm: 40, penetration: 0.15, fillKg: 0 };
    expect(resolveImpact(fl, plate(40), FORE, 0, rng).outcome).toBe(STOPPED);
    const fr: Munition = { ...kin(0.08, 900, 20, 0.2), effect: 'frangible' };
    const r = resolveImpact(fr, plate(20), FORE, deg(85), rng);
    expect(r.outcome).toBe(STOPPED); // never ricochets either
  });
});

describe('explosive and special effects', () => {
  const rng = new Rng(2);
  it('HE breaches thin plate and blasts the surface of thick plate', () => {
    const he: Munition = { effect: 'he', massKg: 6, speedMps: 800, calibreMm: 76, penetration: 0.6, fillKg: 0.7 };
    expect(resolveImpact(he, plate(5), FORE, 0, rng).outcome).toBe(PENETRATED);
    const s = resolveImpact(he, plate(300), FORE, 0, rng);
    expect(s.outcome).toBe(SURFACE); expect(s.structureMJ).toBeGreaterThan(0); expect(s.ablatedMm).toBeGreaterThan(0);
  });
  it('HEAT penetration does not depend on impact speed, and reactive tiles defeat it', () => {
    const heat = (v: number): Munition => ({ effect: 'heat', massKg: 5.5, speedMps: v, calibreMm: 76, penetration: 3, fillKg: 0.9 });
    const a = resolveImpact(heat(200), plate(500), FORE, 0, rng), b = resolveImpact(heat(2000), plate(500), FORE, 0, rng);
    expect(a.penetrationMm).toBe(b.penetrationMm);
    expect(resolveImpact(heat(500), plate(400), FORE, 0, rng).outcome).toBe(PENETRATED);
    const era = resolveImpact(heat(500), plate(400, 'reactive', 1), FORE, 0, rng);
    expect(era.tileUsed).toBe(true); expect(era.outcome).toBe(STOPPED);
    expect(resolveImpact(heat(500), plate(400), FORE, deg(85), rng).outcome).toBe(RICOCHET);
  });
  it('airburst shreds thin skins but only scratches plate', () => {
    const ab: Munition = { effect: 'airburst', massKg: 0.75, speedMps: 1000, calibreMm: 35, penetration: 0.5, fillKg: 0.05 };
    expect(resolveImpact(ab, plate(1), FORE, 0, rng).outcome).toBe(PENETRATED);
    expect(resolveImpact(ab, plate(50), FORE, 0, rng).outcome).toBe(SURFACE);
  });
  it('EMP disables without structural damage beyond the casing; thick plate screens part of it', () => {
    const emp: Munition = { effect: 'emp', massKg: 1.1, speedMps: 500, calibreMm: 40, penetration: 0.1, fillKg: 0.05 };
    const a = resolveImpact(emp, plate(0), FORE, 0, rng), b = resolveImpact(emp, plate(400), FORE, 0, rng);
    expect(a.outcome).toBe(DISABLED); expect(a.empSeconds).toBeGreaterThan(b.empSeconds); expect(a.interiorMJ).toBe(0);
  });
  it('inert rounds (chaff) have no terminal effect', () => {
    const r = resolveImpact({ ...kin(1, 1000, 40), effect: 'inert' }, plate(10), FORE, 0, rng);
    expect(r.interiorMJ + r.structureMJ + r.ablatedMm).toBe(0);
  });
  it('energy bookkeeping: interior + structure never exceeds kinetic + chemical energy (property)', () => {
    const r = new Rng(77), out = new ImpactResult();
    for (let i = 0; i < 3000; i++) {
      const m: Munition = {
        effect: EFFECT_KINDS[r.int(EFFECT_KINDS.length)], massKg: r.range(0.01, 50), speedMps: r.range(50, 4000),
        calibreMm: r.range(5, 600), penetration: r.range(0.1, 5), fillKg: r.range(0, 30),
      };
      const a = new Armour({ material: ARMOUR_MATERIALS[r.int(5)], thicknessMm: r.range(0, 400) });
      resolveImpact(m, a, r.int(4) as 0, r.range(0, Math.PI / 2), r, out);
      const total = kineticMJ(m.massKg, m.speedMps) + m.fillKg * HE_MJ_PER_KG;
      expect(out.interiorMJ + out.structureMJ).toBeLessThanOrEqual(total * 1.0000001);
      expect(out.interiorMJ).toBeGreaterThanOrEqual(0); expect(a.mm[0]).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('content ammo -> munitions', () => {
  it('every authored ammo record maps to a known effect with finite mass and fill', () => {
    for (const a of AMMO) {
      const m = munitionFromAmmo(a, 1000);
      expect(EFFECT_KINDS).toContain(m.effect);
      expect(Number.isFinite(m.massKg) && m.massKg > 0).toBe(true);
      expect(Number.isFinite(m.fillKg) && m.fillKg >= 0).toBe(true);
    }
  });
  it('warhead and fuze pick the effect model', () => {
    expect(effectOf(ammo('pay-shaped'))).toBe('heat');
    expect(effectOf(ammo('heat-shell'))).toBe('heat');
    expect(effectOf(ammo('emp-round'))).toBe('emp');
    expect(effectOf(ammo('chaff-round'))).toBe('inert');
    expect(effectOf(ammo('pay-kkv'))).toBe('kinetic');
    expect(effectOf(ammo('flechette'))).toBe('flechette');
    expect(effectOf(ammo('airburst-ahead'))).toBe('airburst');
    expect(effectOf(ammo('prox-fuze'))).toBe('airburst');
    expect(effectOf(ammo('torp-blast'))).toBe('he'); // big warhead on a proximity fuze is blast, not pellets
    expect(effectOf(ammo('he-blast'))).toBe('he');
    expect(effectOf(ammo('apfsds'))).toBe('kinetic');
    expect(effectOf(ammo('tracer'))).toBe('kinetic');
    expect(effectOf({ kind: 'fuzed', massKg: 1, velocityFactor: 1, penetration: 1, calibreMm: [20, 20] })).toBe('airburst');
    expect(effectOf({ kind: 'explosive', massKg: 1, velocityFactor: 1, penetration: 1, calibreMm: [20, 20] })).toBe('he');
    expect(effectOf({ kind: 'payload', massKg: 1, velocityFactor: 1, penetration: 1, calibreMm: [20, 20] })).toBe('he');
  });
  it('mass and fill scale with (calibre / refCalibreMm)^3; fusion gets its yield', () => {
    const he = ammo('he-blast'); // ref 76 mm
    expect(roundMassKg(he, 152)).toBeCloseTo(he.massKg * 8, 9);
    const m = munitionFromAmmo(he, 800, 152);
    expect(m.fillKg).toBeCloseTo((he.fillKg ?? 0) * 8, 9);
    expect(roundMassKg(ammo('pdc20-api'), 20)).toBe(ammo('pdc20-api').massKg);
    expect(munitionFromAmmo(ammo('pay-fusion'), 300, 533).fillKg * HE_MJ_PER_KG).toBeCloseTo(FUSION_MJ * Math.pow(533 / 533, 3), 6);
  });
  it('content armourMult sets material behaviour relative to steel (HEAT is weak against Whipple, rods keep their bite)', () => {
    const heat = munitionFromAmmo(ammo('pay-shaped'), 300, 178), rng = new Rng(5);
    const steel = resolveImpact(heat, plate(300, 'steel'), FORE, 0, rng), whip = resolveImpact(heat, plate(300, 'whipple'), FORE, 0, rng);
    expect(whip.effectiveMm).toBeGreaterThan(steel.effectiveMm * 3);
    const chaff = munitionFromAmmo(ammo('chaff-round'), 800, 40);
    expect(chaff.armourMult?.steel).toBe(0);
    // A record with a zero entry for one class cannot get through it.
    const odd: Munition = { ...kin(2.5, 2500, 40, 3), armourMult: { steel: 1, composite: 0, ceramic: 1, whipple: 1, reactive: 1 } };
    expect(resolveImpact(odd, plate(1, 'composite'), FORE, 0, rng).outcome).not.toBe(PENETRATED);
  });
});
