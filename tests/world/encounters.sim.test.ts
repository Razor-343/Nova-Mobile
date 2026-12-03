// Seeded encounter-rate sim (ISL-70): how often a player is ambushed, and what is waiting on arrival, per security band.
// Everything is seeded (system, clock), so the numbers repeat. Fails on the pre-ISL-70 code: high-sec was rolled at danger * 0.55.
import { describe, it, expect, beforeAll } from 'vitest';
import { PATROL } from '../../src/content/data/patrol';
import { flyIn, openSystemsOfBand, FlightLog } from './patrolSim';

const MIN = 10;
function band(b: 'patrolled' | 'frontier' | 'lawless', systems: number, seeds: number): FlightLog[] {
  const out: FlightLog[] = [];
  for (const s of openSystemsOfBand(b, systems)) for (let k = 0; k < seeds; k++) out.push(flyIn(s, k, MIN, PATROL.arrivalClearance));
  return out;
}
const perTen = (l: FlightLog[]) => l.reduce((n, x) => n + x.ambushes.length, 0) / l.length * (10 / MIN);

describe('encounter rates by security band', () => {
  let high: FlightLog[], low: FlightLog[], nul: FlightLog[];
  beforeAll(() => { high = band('patrolled', 10, 5); low = band('frontier', 10, 5); nul = band('lawless', 10, 5); });

  it('high-sec: no ambush in 10 minutes of flight and nothing pre-placed (target <= 1% per 10 min)', () => {
    expect(high.length).toBe(50);
    expect(perTen(high)).toBeLessThanOrEqual(0.01);
    for (const l of high) expect(l.preplaced).toBe(0);
  });
  it('ambush rate rises from low-sec to null-sec, and null-sec stays dangerous', () => {
    expect(perTen(low)).toBeGreaterThan(perTen(high));
    expect(perTen(nul)).toBeGreaterThan(perTen(low));
    expect(perTen(nul)).toBeGreaterThanOrEqual(1);
  });
  it('arrival grace: no ambush roll in the first 60 s, in any band', () => {
    for (const l of [...high, ...low, ...nul]) for (const t of l.ambushes) expect(t).toBeGreaterThanOrEqual(PATROL.graceS - 1e-6);
  });
  it('nothing hostile is pre-placed within weapons range of the arrival point', () => {
    for (const l of [...high, ...low, ...nul]) expect(l.nearArrival).toBe(0);
  });
  it('pre-placed pirates scale with the band', () => {
    const mean = (l: FlightLog[]) => l.reduce((n, x) => n + x.preplaced, 0) / l.length;
    expect(mean(high)).toBe(0); expect(mean(nul)).toBeGreaterThan(mean(low)); expect(mean(nul)).toBeGreaterThan(0.5);
  });
}, 120_000);
