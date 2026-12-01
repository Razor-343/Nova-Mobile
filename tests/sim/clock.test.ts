// ISL-65 (Addendum D1): the galaxy clock. One constant, wall-clock days, an anchor in the save, away detection.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  DAY_MS, GALAXY_TIME_RATIO, advanceGameDays, awayCharges, bindClock, dayAt, deadlineText, formatReal, galaxyDays, gameDay, isAwayDay, msUntilDayEnds, newClock,
  pulse, realMs, setGameDay, setWallClock,
} from '../../src/sim/clock';
import { AWAY } from '../../src/content/data/world';

const T0 = 1_800_000_000_000, HOUR = 3_600_000;
let t = T0;
beforeEach(() => { t = T0; setWallClock(() => t); bindClock(newClock(1, t)); });
afterEach(() => { setWallClock(() => 1_800_000_000_000); });

describe('the ratio', () => {
  it('defaults to 1 real hour = 1 galaxy day (24x), and every length derives from the one constant', () => {
    expect(GALAXY_TIME_RATIO).toBe(24);
    expect(DAY_MS).toBe(86_400_000 / GALAXY_TIME_RATIO); expect(DAY_MS).toBe(HOUR);
    expect(realMs(14)).toBe(14 * HOUR); // a 14-day contract is 14 real hours
  });
  it('the day number is 1 at the anchor and rolls over on each real hour, not on any player action', () => {
    expect(gameDay()).toBe(1);
    t += HOUR - 1; expect(gameDay()).toBe(1);
    t += 1; expect(gameDay()).toBe(2);
    t += 10 * HOUR; expect(gameDay()).toBe(12);
    expect(galaxyDays()).toBeCloseTo(12, 6); t += HOUR / 2; expect(galaxyDays()).toBeCloseTo(12.5, 6);
  });
  it('is the same function of the wall clock for every reader: dayAt(epoch, ms)', () => {
    const c = newClock(30, t); expect(dayAt(c.epoch, t)).toBe(30); expect(dayAt(c.epoch, t + 5 * HOUR)).toBe(35); expect(dayAt(c.epoch, c.epoch - 99 * HOUR)).toBe(1);
  });
  it('a game started on day N reads day N, and the test helpers re-anchor without touching the wall clock', () => {
    bindClock(newClock(42, t)); expect(gameDay()).toBe(42);
    setGameDay(7); expect(gameDay()).toBe(7); advanceGameDays(3); expect(gameDay()).toBe(10); advanceGameDays(-4); expect(gameDay()).toBe(6);
  });
  it('contract deadlines read in real time', () => {
    setGameDay(10); // deadline on day 22 lapses when day 22 ends
    expect(msUntilDayEnds(22)).toBe(13 * HOUR); expect(deadlineText(22)).toBe('due in 13h');
    t += 12.75 * HOUR; expect(deadlineText(22)).toBe('due in 15m');
    t += HOUR; expect(msUntilDayEnds(22)).toBeLessThan(0); expect(deadlineText(22)).toBe('overdue');
    expect(formatReal(90 * 60_000)).toBe('1h 30m'); expect(formatReal(30_000)).toBe('<1m'); expect(formatReal(52 * HOUR)).toBe('2d 4h'); expect(formatReal(0)).toBe('now');
  });
});

describe('away detection', () => {
  it('a short gap is not an absence; the clock still runs', () => {
    t += HOUR / 2; expect(pulse()).toBe(0); expect(isAwayDay(1)).toBe(false);
    t += 3 * HOUR; expect(pulse()).toBe(0 + 3); // three galaxy days between looks is an absence (AWAY.minGapDays = 1 day)
  });
  it('days since the game was last seen are away days, and only the last AWAY.chargeDays of them are charged', () => {
    t += 10 * HOUR; expect(pulse()).toBe(10); // day 1 -> 11
    expect(isAwayDay(1)).toBe(false); expect(isAwayDay(2)).toBe(true); expect(isAwayDay(11)).toBe(true); expect(isAwayDay(12)).toBe(false);
    const charged = [...Array(11)].map((_, i) => i + 2).filter(awayCharges).filter(isAwayDay);
    expect(charged).toEqual([9, 10, 11].slice(-AWAY.chargeDays));
  });
  it('a clock set back never refunds time, and pulse keeps `seen` current', () => {
    t += 5 * HOUR; pulse(); t -= 3 * HOUR; expect(pulse()).toBe(0); // setting it back is not an absence (and lastTick never moves back)
  });
  it('a saved clock that is older than now reads as an absence on the first look after a load', () => {
    const c = newClock(8, t); c.seen = t - 6 * HOUR; c.epoch -= 6 * HOUR; // the game was closed for six galaxy days
    bindClock(c); expect(gameDay()).toBe(14); expect(pulse()).toBe(6); expect(isAwayDay(8)).toBe(false); expect(isAwayDay(9)).toBe(true); expect(isAwayDay(14)).toBe(true);
  });
});

describe('one clock (D5.1)', () => {
  const walk = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const src = walk('src').filter(f => /\.ts$/.test(f));
  it('nothing reads or writes a day counter on the player; the wall clock is read only by sim/clock.ts', () => {
    const bad: string[] = [];
    for (const f of src) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (/\bP\??\.day\b|\bp\.day\b|\.day\s*\+=/.test(code) && !f.includes('content')) bad.push(`${f}: a day counter`);
      if (f.startsWith(join('src', 'sim')) && f !== join('src', 'sim', 'clock.ts') && /\bDate\.now\(|new Date\(/.test(code)) bad.push(`${f}: reads the wall clock directly`);
    }
    expect(bad).toEqual([]);
  });
});
