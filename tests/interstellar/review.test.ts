// ISL-64 review fixes: wages through supercruise and holds, the arena stays paused during a trip, stations settle through a long haul.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { fresh } from '../world/helpers';
import { P, stats } from '../../src/sim/game/state';
import { DAY_MS, gameDay, setWallClock } from '../../src/sim/clock';
import { setGalaxySize, LEGACY_SIZE } from '../../src/sim/game/galaxyScale';
import { darkSystemsNear } from '../../src/sim/game/darkSystems';
import { quote, depart, here, placeOf } from '../../src/sim/game/interstellar';
import { crewDay } from '../../src/sim/game/assets';
import { summarySkip } from '../../src/sim/game/worldTick';
import { upkeepOf } from '../../src/sim/game/bases';
import { hireRole, docked } from '../assets/helpers';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { TICK } from '../../src/content/data/world';
import { newGame, claimGround, buildNow } from '../bases/helpers';

const T0 = 1_800_000_000_000;
beforeEach(() => { setWallClock(() => T0); setGalaxySize(LEGACY_SIZE); });
afterEach(() => { setWallClock(() => T0); setGalaxySize(LEGACY_SIZE); });

function crewed() {
  fresh(0); const id = hireRole(docked(), 'gunner'); const c = P.assets.crew.find(x => x.id === id)!; c.ship = FLAGSHIP; c.wage = 20;
  P.mods = ['reactor1', 'pulse1', 'shield1', 'thruster1', 'cargo1', 'scanner1', 'fusiontorch2', 'rmtank3', 'rmtank3', 'lifeloop2'];
  P.fuel = stats().fuelMax; P.credits = 500_000; P.cargo = { food: 50 };
  return c;
}
const dest = () => { const at = placeOf(here())!; return { k: 'sys' as const, id: darkSystemsNear(at.x, at.y, 60)[0] }; };

describe('crew wages on a long haul', () => {
  it('supercruise prepays nobody: awake crew are paid daily', () => {
    const c = crewed(); const q = quote('supercruise', dest(), 'oort', undefined, true); expect(q.ok, q.why).toBe(true); depart(q, true);
    const before = P.credits; crewDay(gameDay()); expect(P.credits).toBe(before - c.wage);
  });
  it('a sub-light haul is prepaid while under way, but awake crew are paid through a safe hold; sleepers never are', () => {
    const c = crewed(); const q = quote('sublight', dest(), 'oort'); expect(q.ok, q.why).toBe(true); depart(q);
    let before = P.credits; crewDay(gameDay()); expect(P.credits).toBe(before);
    P.trip!.hold = { id: 'x', since: T0 }; P.trip!.asleep = []; P.trip!.awake = [c.id];
    before = P.credits; crewDay(gameDay()); expect(P.credits).toBe(before - c.wage);
    P.trip!.asleep = [c.id]; P.trip!.awake = [];
    before = P.credits; crewDay(gameDay()); expect(P.credits).toBe(before);
  });
});

describe('hold wages on startup catch-up', () => {
  it('days after a contact that came due while closed are paid even though no hold is set yet', () => {
    const c = crewed(); const q = quote('sublight', dest(), 'oort'); expect(q.ok, q.why).toBe(true); depart(q);
    const t = P.trip!; t.asleep = []; t.awake = [c.id];
    const DAY = DAY_MS; t.contacts = [{ ...(t.contacts[0] ?? ({} as any)), id: 'x', at: 3 * DAY, done: false }];
    t.travelMs = 400 * DAY; expect(t.hold).toBeNull();
    setWallClock(() => T0 + 20 * DAY); // closed across the contact and several days; startup order: wages first, hold discovered later
    const d0 = gameDay(), pay = (day: number) => { const b = P.credits; crewDay(day); return b - P.credits; };
    expect(pay(d0 - 19)).toBe(0);
    expect(pay(d0)).toBe(c.wage);
    expect(pay(d0 - 5)).toBe(c.wage);
  });
});

describe('stations through a long haul', () => {
  it('a multi-year skip settles holdings for at most the catch-up cap of days', () => {
    const c = newGame(); const h = claimGround(c);
    buildNow(h, 'rig');
    const up = upkeepOf(h); expect(up).toBeGreaterThan(0);
    const first = gameDay() + 1, last = first + 5 * 365 - 1, before = P.credits;
    summarySkip(first, last);
    expect(P.bases.day).toBe(last);
    const spent = before - P.credits; // upkeep for the capped days, plus any raid repair fees
    expect(spent).toBeGreaterThanOrEqual(up * TICK.catchUpCap); expect(spent).toBeLessThan(up * 5 * 365 / 4);
  });
});
