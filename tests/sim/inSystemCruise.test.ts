// ISL-63 / Addendum D2: the in-system cruise drive. Planet-to-planet hops take about 1-5 real minutes on the one clock,
// with drop-outs at the destination, near other bodies, on interdiction and under mass lock.
import { describe, it, expect } from 'vitest';
import { galaxy } from '../../src/sim/game/galaxy';
import { bodyPosAU, generateRealSystem } from '../../src/sim/game/systemGen';
import { CruiseEnv, Well, cruiseSpeed, cruiseStep, disengage, engage, estimateTrip, massLock, newCruise, wellDistance } from '../../src/sim/game/inSystemCruise';
import { ASTRO, PHYS } from '../../src/content/data/astro';

function wellsOf(id: number): Well[] {
  const s = galaxy()[id], rs = generateRealSystem({ id: s.id, seed: s.seed, name: s.name });
  return [{ id: 'star', pos: [0, 0], radiusKm: rs.stars[0].radiusKm, massE: rs.stars[0].mass / PHYS.EARTH_MASS_SUN },
    ...rs.bodies.filter(b => b.kind === 'planet' || b.kind === 'moon').map(b => {
      const [x, y] = bodyPosAU(rs, b, 0); return { id: b.id, pos: [x * PHYS.AU_KM, y * PHYS.AU_KM] as [number, number], radiusKm: b.radiusKm, massE: b.massE };
    })];
}
const env = (wells: Well[], dest: string | null, hostileKm = Infinity): CruiseEnv => ({ wells, dest, heading: [1, 0], hostileKm });

describe('in-system cruise trip times (D2: about 1-5 minutes between planets)', () => {
  it('every adjacent planet pair across the galaxy arrives, with the median near 2 minutes and 95% under 5', () => {
    const times: number[] = [];
    for (const s of galaxy()) {
      const wells = wellsOf(s.id), pl = wells.filter(w => /:p\d+$/.test(w.id));
      for (let i = 0; i + 1 < pl.length; i++) {
        const a = pl[i], ang = Math.atan2(a.pos[1], a.pos[0]);
        const start: [number, number] = [a.pos[0] + Math.cos(ang) * (a.radiusKm + 500), a.pos[1] + Math.sin(ang) * (a.radiusKm + 500)];
        const r = estimateTrip(start, pl[i + 1].id, wells);
        expect(r.event, `${a.id} -> ${pl[i + 1].id}`).toBe('arrived');
        times.push(r.seconds);
      }
    }
    times.sort((x, y) => x - y);
    const q = (p: number) => times[Math.floor(p * (times.length - 1))];
    expect(times.length).toBeGreaterThan(200);
    expect(q(0.05)).toBeGreaterThan(30); expect(q(0.5)).toBeGreaterThan(60); expect(q(0.5)).toBeLessThan(180); expect(q(0.95)).toBeLessThan(300);
  }, 120000);
});

describe('cruise rules', () => {
  const wells: Well[] = [
    { id: 'sun', pos: [0, 0], radiusKm: 695700, massE: 333000 },
    { id: 'earth', pos: [PHYS.AU_KM, 0], radiusKm: 6371, massE: 1 },
    { id: 'mars', pos: [0, 1.52 * PHYS.AU_KM], radiusKm: 3390, massE: 0.107 },
    { id: 'dock', pos: [PHYS.AU_KM + 7000, 0], radiusKm: 1, massE: 1e-12, lock: true },
  ];
  const nearEarth: [number, number] = [PHYS.AU_KM, 20000];
  it('speed rises with distance from wells and is capped; the star slows you from further out', () => {
    const v1 = cruiseSpeed([PHYS.AU_KM, 10000], env(wells, null)), v2 = cruiseSpeed([PHYS.AU_KM, 1e6], env(wells, null));
    expect(v2).toBeGreaterThan(v1 * 10);
    expect(cruiseSpeed([1e14, 1e14], env(wells, null))).toBe(ASTRO.cruiseMaxC * PHYS.C_KMS);
    expect(wellDistance([2e6, 0], wells)).toBeLessThan(2e6 - 695700);
    expect(cruiseSpeed([PHYS.AU_KM, 6371], env(wells, null))).toBe(ASTRO.cruiseMinKms);
  });
  it('a station or ship mass-locks the drive; planets do not', () => {
    const atDock: [number, number] = [PHYS.AU_KM + 7000 + ASTRO.cruiseMassLockKm * 0.5, 0];
    expect(massLock(atDock, wells)?.id).toBe('dock');
    expect(massLock([PHYS.AU_KM + 7000 + ASTRO.cruiseMassLockKm + 2, 0], wells)).toBeNull();
    expect(engage(newCruise(atDock), env(wells, 'mars')).event).toBe('massLock');
    expect(massLock(nearEarth, wells)).toBeNull();
    const charging = { ...newCruise(atDock), mode: 'charging' as const };
    expect(cruiseStep(charging, env(wells, 'mars'), 0.1).event).toBe('massLock');
  });
  it('charges, engages, flies to the destination and arrives at a few hundred km/s or less', () => {
    let s = engage(newCruise(nearEarth), env(wells, 'mars')).state;
    expect(s.mode).toBe('charging');
    let t = 0, ev = null, engagedAt = -1;
    while (t < 900) { const r = cruiseStep(s, env(wells, 'mars'), 0.1); s = r.state; t += 0.1; if (r.event === 'engaged') engagedAt = t; else if (r.event) { ev = r.event; break; } }
    expect(engagedAt).toBeCloseTo(ASTRO.cruiseChargeS, 0);
    expect(ev).toBe('arrived'); expect(s.mode).toBe('off');
    expect(Math.hypot(s.pos[0] - wells[2].pos[0], s.pos[1] - wells[2].pos[1])).toBeCloseTo(3390 + ASTRO.cruiseDockKm, 3);
    expect(t).toBeGreaterThan(60); expect(t).toBeLessThan(300);
  });
  it('a hostile contact interdicts: no charging, and a cruising ship drops out', () => {
    expect(engage(newCruise(nearEarth), env(wells, 'mars', ASTRO.cruiseInterdictKm * 0.5)).event).toBe('interdicted');
    expect(engage(newCruise(nearEarth), env(wells, 'mars', ASTRO.cruiseInterdictKm * 2)).event).toBeNull();
    const s = { ...newCruise([1e8, 1e8]), mode: 'cruise' as const, speedKms: 1e5 };
    const r = cruiseStep(s, env(wells, 'mars', ASTRO.cruiseInterdictKm - 1), 0.1);
    expect(r.event).toBe('interdicted'); expect(r.state.mode).toBe('off'); expect(r.state.speedKms).toBeLessThanOrEqual(ASTRO.cruiseMinKms);
  });
  it('flying straight at another body drops out at its edge', () => {
    let s = { ...newCruise([PHYS.AU_KM, 5e6]), mode: 'cruise' as const, speedKms: 1 };
    const e: CruiseEnv = { wells, dest: null, heading: [0, -1], hostileKm: Infinity };
    let ev = null;
    for (let i = 0; i < 20000 && !ev; i++) { const r = cruiseStep(s, e, 0.1); s = r.state; ev = r.event; }
    expect(ev).toBe('nearBody');
    const d = Math.hypot(s.pos[0] - PHYS.AU_KM, s.pos[1]);
    expect(d).toBeLessThan(Math.max(ASTRO.cruiseArriveKm, 3 * 6371)); expect(d).toBeGreaterThan(6371);
  });
  it('off does nothing; disengage drops to normal-space speed; engaging twice is a no-op', () => {
    const off = newCruise([0, 0]);
    expect(cruiseStep(off, env(wells, null), 1)).toEqual({ state: off, event: null });
    expect(disengage({ ...off, mode: 'cruise', speedKms: 5e5 }).speedKms).toBe(ASTRO.cruiseMinKms);
    const ch = { ...off, mode: 'charging' as const, pos: nearEarth };
    expect(engage(ch, env(wells, null)).state).toBe(ch);
  });
  it('spool-up is limited per second', () => {
    const s = { ...newCruise([PHYS.AU_KM, 5e7]), mode: 'cruise' as const, speedKms: 100 };
    const r = cruiseStep(s, env(wells, null), 1);
    expect(r.state.speedKms).toBeCloseTo(100 * ASTRO.cruiseSpool, 6);
  });
});
