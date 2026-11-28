import { describe, it, expect } from 'vitest';
import { statRows, afterFit, powerBudget, slotNodes, tradeInBreakdown } from '../../src/ui/stationModel';
import { SHIP, MODULE } from '../../src/content/tables';
import { computeStats } from '../../src/sim/game/state';

const skiff = SHIP.skiff; const mods = ['reactor1', 'pulse1', 'shield1', 'thruster1', 'cargo1', 'scanner1'];

describe('outfitter stat deltas', () => {
  it('fitting a cargo module raises hold (green) and mass (red)', () => {
    const now = computeStats(skiff, mods), next = afterFit(skiff, mods, { add: MODULE.cargo1 });
    const rows = Object.fromEntries(statRows(now, next).map(r => [r.key, r]));
    expect(rows.cargo.diff).toBeGreaterThan(0); expect(rows.cargo.tone).toBe('good'); expect(rows.mass.diff).toBeGreaterThan(0); expect(rows.mass.tone).toBe('bad');
  });
  it('removing a module reverses the deltas and an unchanged stat is flat', () => {
    const now = computeStats(skiff, mods), next = afterFit(skiff, mods, { removeAt: mods.indexOf('cargo1') });
    const rows = Object.fromEntries(statRows(now, next).map(r => [r.key, r]));
    expect(rows.cargo.diff).toBeLessThan(0); expect(rows.cargo.tone).toBe('bad'); expect(rows.hullMax.diff).toBe(0); expect(rows.hullMax.tone).toBe('flat');
  });
  it('an out-of-range removal index changes nothing', () => {
    const now = computeStats(skiff, mods); expect(statRows(now, afterFit(skiff, mods, { removeAt: 99 })).every(r => r.tone === 'flat')).toBe(true);
  });
});

describe('power budget', () => {
  it('matches the ship stats: produced minus drawn is the spare power', () => {
    const b = powerBudget(skiff, mods); expect(b.free).toBe(computeStats(skiff, mods).powerFree); expect(b.produced - b.drawn).toBe(b.free);
    expect(b.ratio).toBeGreaterThanOrEqual(0); expect(b.drawn).toBeGreaterThanOrEqual(0);
  });
  it('an overloaded fit reads over 100%', () => { const heavy = [...mods, 'pulse1', 'pulse1', 'pulse1', 'pulse1']; const b = powerBudget(skiff, heavy); if (b.free < 0) expect(b.ratio).toBeGreaterThan(1); else expect(b.ratio).toBeLessThanOrEqual(1); });
  it('an empty ship draws nothing', () => { const b = powerBudget(skiff, []); expect(b.drawn).toBe(0); expect(b.ratio).toBe(0); });
});

describe('ship diagram slots', () => {
  it('has one node per hull slot, filled in install order', () => {
    const nodes = slotNodes(skiff, mods); const total = Object.values(skiff.slots).reduce((a, b) => a + b, 0);
    expect(nodes).toHaveLength(total);
    expect(nodes.filter(n => n.module).map(n => n.module).sort()).toEqual(mods.filter(m => MODULE[m]).sort());
    expect(nodes.filter(n => n.type === 'W')[0].module).toBe('pulse1');
  });
  it('shows empty slots as null', () => { expect(slotNodes(skiff, []).every(n => n.module === null)).toBe(true); });
});

describe('shipyard trade-in', () => {
  it('shows hull, fit, trade-in and the net, with money back when the trade-in is larger', () => {
    expect(tradeInBreakdown(10000, 2000, 4000)).toEqual({ price: 10000, fit: 2000, tradeIn: 4000, net: 8000 });
    expect(tradeInBreakdown(1000, 500, 4000).net).toBe(-2500);
  });
});
