import { describe, it, expect } from 'vitest';
import { delta, tone, pctLabel, diffLabel, buildRow, sortRows, maxBuy, RowInput, FLAT_BAND } from '../../src/ui/marketModel';

const row = (o: Partial<RowInput> = {}): RowInput => ({ id: 'food', name: 'Food', illegal: false, inStock: true, have: 0, buy: 100, sell: 93, paid: null, last: null, avg: null, canSell: true, econ: '', ...o });

describe('price delta', () => {
  it('reports direction, difference and percentage against a reference', () => {
    expect(delta(110, 100)).toEqual({ diff: 10, pct: 0.1, dir: 'up' });
    expect(delta(80, 100)).toEqual({ diff: -20, pct: -0.2, dir: 'down' });
  });
  it('treats a move inside the flat band as flat', () => {
    expect(delta(100 * (1 + FLAT_BAND / 2), 100)!.dir).toBe('flat'); expect(delta(100, 100)!.dir).toBe('flat'); expect(delta(103, 100)!.dir).toBe('up');
  });
  it('has nothing to say without a usable reference', () => {
    expect(delta(100, null)).toBeNull(); expect(delta(100, undefined)).toBeNull(); expect(delta(100, 0)).toBeNull(); expect(delta(100, -5)).toBeNull(); expect(delta(NaN, 10)).toBeNull();
  });
  it('is good to see a lower price when buying and a higher one when selling', () => {
    expect(tone(delta(80, 100), 'buy')).toBe('good'); expect(tone(delta(120, 100), 'buy')).toBe('bad');
    expect(tone(delta(120, 100), 'sell')).toBe('good'); expect(tone(delta(80, 100), 'sell')).toBe('bad');
    expect(tone(delta(100, 100), 'buy')).toBe('flat'); expect(tone(null, 'sell')).toBe('flat');
  });
  it('labels arrows with rounded percentages and signed credit differences', () => {
    expect(pctLabel(delta(88, 100)!)).toBe('▼ 12%'); expect(pctLabel(delta(100, 100)!)).toBe('▬');
    expect(diffLabel(delta(1209, 1200)!)).toBe('▬'); expect(diffLabel(delta(150, 100)!)).toBe('▲ +50'); expect(diffLabel(delta(1000, 2500)!)).toBe('▼ -1,500');
  });
});

describe('market rows', () => {
  it('compares the price here with the last station and the galaxy average', () => {
    const r = buildRow(row({ buy: 90, last: 100, avg: 120 }));
    expect(r.vsLast).toMatchObject({ dir: 'down', diff: -10 }); expect(r.vsAvg).toMatchObject({ dir: 'down', diff: -30 });
  });
  it('shows no average when the player does not know it, and no last-station arrow on the first stop', () => {
    const r = buildRow(row({ avg: null, last: null })); expect(r.vsAvg).toBeNull(); expect(r.vsLast).toBeNull();
  });
  it('"you bought at X": profit per tonne is the sale price against the average paid', () => {
    const r = buildRow(row({ have: 6, sell: 140, paid: 100 })); expect(r.profit).toMatchObject({ dir: 'up', diff: 40 });
    expect(buildRow(row({ have: 6, sell: 80, paid: 100 })).profit!.dir).toBe('down');
  });
  it('has no profit figure for goods the station will not buy or when nothing is held', () => {
    expect(buildRow(row({ have: 6, sell: 140, paid: 100, canSell: false })).profit).toBeNull(); expect(buildRow(row({ have: 0, paid: 100 })).profit).toBeNull();
  });
  it('lists held cargo first, then the best buys; unstocked goods the player does not hold are hidden', () => {
    const rows = sortRows([
      buildRow(row({ id: 'a', name: 'Alloys', buy: 100, avg: 100 })),
      buildRow(row({ id: 'b', name: 'Bread', buy: 60, avg: 100 })),
      buildRow(row({ id: 'c', name: 'Coal', inStock: false, have: 3, paid: 50, sell: 70 })),
      buildRow(row({ id: 'd', name: 'Dust', inStock: false, have: 0 })),
    ]);
    expect(rows.map(r => r.id)).toEqual(['c', 'b', 'a']);
  });
  it('max buy is limited by credits, free hold space and never negative', () => {
    expect(maxBuy(100, 1000, 50)).toBe(10); expect(maxBuy(100, 100000, 14)).toBe(14); expect(maxBuy(100, 50, 14)).toBe(0); expect(maxBuy(0, 50, 14)).toBe(0); expect(maxBuy(10, 100, -3)).toBe(0);
  });
});
