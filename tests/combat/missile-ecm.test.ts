import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import {
  burnThroughRange, CM_ID_BASE, CM_LIFE, cmSignature, Contact, Countermeasures, DEFAULT_MISSILE, eccmFrom, lockQuality, Missile, MissileSpec,
  noiseFromQuality, seekerMode, stepMissile,
} from '../../src/sim/combat';

const contact = (id: number, x: number, y: number, o: Partial<Contact> = {}): Contact =>
  ({ id, x, y, vx: 0, vy: 0, radar: 1, ir: 1, jam: 0, decoy: false, team: 1, radius: 5, ...o });

function fly(m: Missile, cs: Contact[], rng: Rng, steps: number, move?: (t: number) => void): number {
  for (let i = 0; i < steps; i++) {
    move?.(i / 60);
    const hit = stepMissile(m, 1 / 60, cs, rng);
    if (hit !== -1 || !m.alive) return hit;
  }
  return -1;
}

describe('ECM / ECCM', () => {
  it('lock quality: 1 unjammed, falls with jamming, recovers with ECCM and at short range (burn-through)', () => {
    expect(lockQuality(1e6, 1, 1000, 0, 0)).toBe(1);
    const far = lockQuality(1e6, 1, 2000, 10, 0), near = lockQuality(1e6, 1, 100, 10, 0);
    expect(far).toBeLessThan(0.5); expect(near).toBeGreaterThan(0.5);
    expect(lockQuality(1e6, 1, 2000, 10, 0.9)).toBeGreaterThan(far);
    expect(lockQuality(1e6, 1, 2000, 10, 1)).toBe(1);
    const r = burnThroughRange(1e6, 1, 10, 0);
    expect(lockQuality(1e6, 1, r, 10, 0)).toBeCloseTo(0.5, 9);
    expect(burnThroughRange(1e6, 1, 0, 0)).toBe(Infinity);
    expect(noiseFromQuality(1)).toBe(1); expect(noiseFromQuality(0)).toBe(20);
  });
  it('content seekers and susceptibility map onto sim modes', () => {
    expect(seekerMode('ir')).toBe('ir'); expect(seekerMode('optical')).toBe('ir');
    expect(seekerMode('radar')).toBe('radar'); expect(seekerMode('passive')).toBe('radar'); expect(seekerMode('multimode')).toBe('radar');
    expect(seekerMode('none')).toBe('command'); expect(seekerMode(undefined)).toBe('command');
    expect(eccmFrom(0.2)).toBeCloseTo(0.8, 12); expect(eccmFrom(undefined)).toBe(0.5); expect(eccmFrom(0.5, 'multimode')).toBe(0.75);
  });
  it('countermeasure signatures match the seeker they target; command guidance ignores them', () => {
    expect(cmSignature('chaff', 'radar')).toBeGreaterThan(1); expect(cmSignature('chaff', 'ir')).toBe(0);
    expect(cmSignature('flare', 'ir')).toBeGreaterThan(1); expect(cmSignature('flare', 'radar')).toBe(0);
    expect(cmSignature('decoy', 'radar')).toBeGreaterThan(1); expect(cmSignature('decoy', 'ir')).toBeGreaterThan(1);
    expect(cmSignature('decoy', 'command')).toBe(0);
  });
  it('countermeasure pool: deploy, ids clear of ships, age, expire, capacity', () => {
    const c = new Countermeasures(2), rng = new Rng(1);
    const id = c.deploy('chaff', 0, 0, 0, 0, 5, rng);
    expect(id).toBeGreaterThanOrEqual(CM_ID_BASE);
    expect(c.deploy('flare', 0, 0, 0, 0, 5, rng)).toBeGreaterThan(id);
    expect(c.deploy('decoy', 0, 0, 0, 0, 5, rng)).toBe(-1);
    expect(c.signature(0, 'radar')).toBe(0); // chaff blooms
    c.step(1); expect(c.signature(0, 'radar')).toBeGreaterThan(1);
    expect(c.kindOf(1)).toBe('flare');
    c.step(CM_LIFE.flare); // flare expires, chaff (life 4) has 0 left -> also gone
    expect(c.count).toBe(0);
  });
});

describe('missile guidance', () => {
  it('has finite delta-v from the rocket equation and burns fuel while steering', () => {
    const m = new Missile(DEFAULT_MISSILE, 50, 0, 1, 0, 0, 0, 0);
    const dv0 = m.deltaV;
    expect(dv0).toBeCloseTo(DEFAULT_MISSILE.exhaustVelocity * Math.log(2), 9);
    fly(m, [contact(1, 2000, 0)], new Rng(1), 30);
    expect(m.fuel).toBeLessThan(DEFAULT_MISSILE.fuelMass);
    expect(m.deltaV).toBeLessThan(dv0);
    expect(Math.hypot(m.body.vx, m.body.vy)).toBeCloseTo(dv0 - m.deltaV, 0);
  });
  it('proportional navigation hits a crossing target', () => {
    const tgt = contact(1, 1200, 0, { vx: 0, vy: 40 });
    const m = new Missile(DEFAULT_MISSILE, 50, 0, 1, 0, 0, 30, 0);
    const hit = fly(m, [tgt], new Rng(2), 60 * 20, t => { tgt.y = 40 * t; });
    expect(hit).toBe(1);
    expect(m.alive).toBe(false); expect(m.detonatedOn).toBe(1);
  });
  it('out of delta-v it coasts and misses a target that manoeuvres away', () => {
    const lean: MissileSpec = { ...DEFAULT_MISSILE, fuelMass: 0.02 };
    const tgt = contact(1, 1500, 0, { vx: 0, vy: 120 });
    const m = new Missile(lean, 50, 0, 1, 0, 0, 30, 0);
    expect(fly(m, [tgt], new Rng(3), 60 * 20, t => { tgt.y = 120 * t; })).toBe(-1);
    expect(m.fuel).toBe(0);
  });
  it('self-destructs at maxLife and does not fuze before arming or on its own side', () => {
    const m = new Missile({ ...DEFAULT_MISSILE, maxLife: 0.5 }, 50, 0, 1, 0, 0, 0, 0);
    fly(m, [], new Rng(4), 60);
    expect(m.alive).toBe(false);
    const n = new Missile(DEFAULT_MISSILE, 51, 0, 1, 0, 0, 0, 0);
    expect(n.fuze(1 / 60, [contact(1, 0, 0)])).toBe(-1); // not armed yet
    n.age = 1;
    expect(n.fuze(1 / 60, [contact(2, 0, 0, { team: 0 })])).toBe(-1);
    expect(n.fuze(1 / 60, [contact(3, 0, 0, { decoy: true })])).toBe(-1);
    expect(n.fuze(1 / 60, [contact(1, 0, 0)])).toBe(1);
  });
  it('seekers respect field of view and range, and never lock their own side', () => {
    const m = new Missile(DEFAULT_MISSILE, 50, 0, 1, 0, 0, 30, 0); // heading +x
    const rng = new Rng(5);
    m.seek([contact(1, -500, 0)], rng); expect(m.locked).toBe(-1); // behind
    m.seek([contact(1, 1e5, 0)], rng); expect(m.locked).toBe(-1); // too far
    m.seek([contact(1, 500, 0, { team: 0 })], rng); expect(m.locked).toBe(-1);
    m.seek([contact(1, 500, 0, { radar: 0 })], rng); expect(m.locked).toBe(-1);
    m.seek([contact(1, 500, 0)], rng); expect(m.locked).toBe(1);
  });
  it('radar seekers are seduced by chaff, IR seekers by flares; ECCM resists; command guidance ignores both', () => {
    const lockOn = (spec: MissileSpec, cm: Partial<Contact>, seeds = 40) => {
      let decoyed = 0;
      for (let s = 0; s < seeds; s++) {
        const m = new Missile(spec, 50, 0, 1, 0, 0, 30, 0), rng = new Rng(100 + s);
        const cs = [contact(1, 800, 0), contact(CM_ID_BASE + 1, 780, 20, { decoy: true, radar: 0, ir: 0, ...cm })];
        m.seek(cs, rng);
        if (m.locked === CM_ID_BASE + 1) decoyed++;
      }
      return decoyed;
    };
    const radar = { ...DEFAULT_MISSILE, seeker: 'radar' as const, eccm: 0 };
    const ir = { ...DEFAULT_MISSILE, seeker: 'ir' as const, eccm: 0 };
    expect(lockOn(radar, { radar: 4 })).toBe(40);
    expect(lockOn(radar, { ir: 5 })).toBe(0);
    expect(lockOn(ir, { ir: 5 })).toBe(40);
    expect(lockOn({ ...radar, eccm: 0.8 }, { radar: 4 })).toBeLessThan(20);
    expect(lockOn({ ...radar, seeker: 'command' }, { radar: 4 })).toBe(0);
  });
  it('lock is sticky unless something clearly brighter appears; jamming degrades command-link quality', () => {
    const m = new Missile({ ...DEFAULT_MISSILE, eccm: 0 }, 50, 0, 2, 0, 0, 30, 0), rng = new Rng(6);
    m.seek([contact(1, 800, 0), contact(2, 820, 0)], rng);
    const first = m.locked;
    m.seek([contact(1, 800, 0), contact(2, 820, 0)], rng);
    expect(m.locked).toBe(first);
    const c = new Missile({ ...DEFAULT_MISSILE, seeker: 'command' }, 52, 0, 1, 0, 0, 30, 0);
    c.seek([contact(1, 2000, 0, { jam: 50 })], rng);
    expect(c.locked).toBe(1); expect(c.quality).toBeLessThan(1);
    c.seek([], rng); expect(c.locked).toBe(-1);
  });
  it('reset re-arms a pooled missile with a new spec', () => {
    const m = new Missile(DEFAULT_MISSILE, 50, 0, 1, 0, 0, 0, 0);
    m.kill(); expect(m.body.alive).toBe(false);
    m.reset(60, 1, 2, 5, 5, 10, 0, { ...DEFAULT_MISSILE, fuelMass: 2 });
    expect(m.alive && m.body.alive).toBe(true); expect(m.fuel).toBe(2); expect(m.body.id).toBe(60); expect(m.team).toBe(1);
  });
});
