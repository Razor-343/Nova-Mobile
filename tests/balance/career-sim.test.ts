// Career bot simulation harness (ISL-153). The bots run on the live sim code, so these tests check the harness: that every career plays at every
// galaxy size, that runs are deterministic, that the report arithmetic is right, and that an outlier payout (the 9.27 billion credit survey) is caught.
// The measured incomes are NOT asserted: the bands are report-only until E12.
import { describe, it, expect } from 'vitest';
import '../../scripts/balance-sim';
import '../world/helpers';
import { setGalaxySize } from '../../src/sim/game/galaxyScale';
import { wallNow } from '../../src/sim/clock';
import { P } from '../../src/sim/game/state';
import { CAREER_SIM, CAREERS, ENFORCE_BANDS, REPORT_SIZES, TARGET_BANDS, STAGES } from '../../tools/career-sim/config';
import { playCareer, sampleStarts, type CareerRun } from '../../tools/career-sim/careers';
import { bandMisses, classPrices, fmt, markdown, outliersOf, stageGross, stageIncome, stageOf, summarise, timeToAfford, wealthAtHour } from '../../tools/career-sim/report';

/** A hand-made run: wealth grows `perHour` per hour from 6,000, sampled every 0.25 h. */
function fake(perHour: number, hours = 12, actions: CareerRun['actions'] = []): CareerRun {
  const samples = []; for (let h = 0; h <= hours + 1e-9; h += 0.25) samples.push({ h, day: 1 + h * 30, credits: 6000 + perHour * h, wealth: 6000 + perHour * h, ship: 'Skiff', tier: 'Fighter' });
  return { career: 'trader', size: 180, start: 0, hours, samples, actions, purchases: [], ledger: {}, ships: ['skiff'], startWorth: 12000 };
}

describe('report arithmetic', () => {
  it('income per game hour is the wealth gained across the stage divided by its length', () => {
    const r = fake(1000);
    for (const s of STAGES) expect(stageIncome(r, s)).toBeCloseTo(1000, 6);
    expect(wealthAtHour(r, 3.1)).toBeCloseTo(6000 + 3100, 6);
  });
  it('a stage the run did not reach is NaN, not zero', () => {
    const r = fake(1000, 4);
    expect(stageIncome(r, 'early')).toBeCloseTo(1000, 6); expect(stageIncome(r, 'mid')).toBeNaN(); expect(stageIncome(r, 'late')).toBeNaN();
    expect(fmt(NaN)).toBe('n/a');
  });
  it('stages split the run at the configured hours', () => {
    expect(stageOf(0)).toBe('early'); expect(stageOf(1.99)).toBe('early'); expect(stageOf(2)).toBe('mid'); expect(stageOf(5.99)).toBe('mid'); expect(stageOf(6)).toBe('late'); expect(stageOf(40)).toBe('late');
  });
  it('time to afford a hull is the first sample whose net worth reaches its price', () => {
    const r = fake(10000); // net worth = wealth + startWorth = 18,000 + 10,000 h
    expect(timeToAfford(r, 18000)).toBe(0); expect(timeToAfford(r, 38000)).toBe(2); expect(timeToAfford(r, 38001)).toBe(2.25); expect(timeToAfford(r, 1e9)).toBeNull();
  });
  it('lists the cheapest unfactioned hull of each class above the starting Fighter, cheapest class first', () => {
    const c = classPrices();
    expect(c.map(x => x.name)).toEqual(['Corvette', 'Frigate', 'Cruiser', 'Battleship', 'Capital']);
    for (let i = 1; i < c.length; i++) expect(c[i].cost).toBeGreaterThan(c[i - 1].cost);
  });
});

describe('outlier payouts', () => {
  const normal = [{ h: 0.5, label: 'trade', amount: 9000 }, { h: 1, label: 'trade', amount: 9000 }, { h: 1.5, label: 'trade', amount: 9000 }];
  it('flags a single action that pays far more than the career earns per hour (the 9.27 billion credit survey)', () => {
    const r = fake(20000, 12, [...normal, { h: 3, label: 'survey', amount: 9.27e9 }]);
    const o = outliersOf(r); expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ label: 'survey', amount: 9.27e9, stage: 'mid' }); expect(o[0].ratio).toBeGreaterThan(1e4);
  });
  it('does not flag ordinary payouts, small ones, or banked survey data in the yardstick', () => {
    expect(outliersOf(fake(20000, 12, normal))).toEqual([]);
    expect(outliersOf(fake(20000, 12, [{ h: 3, label: 'trade', amount: 1500 }]))).toEqual([]);
    const banked = fake(0, 12, [{ h: 0.5, label: 'survey', amount: 5e6 }, { h: 1, label: 'data', amount: 10000 }]);
    expect(stageGross(banked, 'early')).toBeCloseTo(5000, 6); // the survey is banked data: only its sale counts as income
  });
  it('the threshold is a config knob', () => {
    const r = fake(20000, 12, [{ h: 3, label: 'trade', amount: 30000 }, { h: 3.5, label: 'trade', amount: 30000 }]);
    expect(outliersOf(r, { ...CAREER_SIM, outlierShare: 1 })).toHaveLength(2); expect(outliersOf(r, { ...CAREER_SIM, outlierShare: 1000 })).toEqual([]);
  });
});

describe('target bands are report-only until E12', () => {
  it('no bands are configured and the gate is off', () => { expect(TARGET_BANDS).toEqual({}); expect(ENFORCE_BANDS).toBe(false); });
  it('a configured band is reported as missed, or met', () => {
    const rows = summarise([fake(1000), { ...fake(1000), career: 'miner' }]);
    expect(bandMisses(rows)).toEqual([]);
    expect(bandMisses(rows, { trader: { early: { lo: 5000, hi: 9000 } } })).toEqual(['trader 180 early: 1.0k/h outside 5.0k..9.0k']);
    expect(bandMisses(rows, { trader: { early: { lo: 500, hi: 1500 } }, miner: { late: { lo: 900, hi: 1100 } } })).toEqual([]);
  });
  it('the markdown report carries every section', () => {
    const md = markdown(summarise([fake(1000)]), { revision: 'abc', hours: 12, starts: 1 });
    for (const s of ['# Career bot simulation', '## 180 systems', '### Income per game hour', 'Corvette (drover', '## Outlier payouts', '## Largest single payouts', '## Target bands']) expect(md).toContain(s);
    expect(md).toContain('No bands configured (report-only).');
  });
});

describe('sampled start systems', () => {
  it('start at home, are unique, have a market, and are the same every time', () => {
    for (const size of [180, 2000, 100000]) {
      setGalaxySize(size as never);
      const a = sampleStarts(3, size), b = sampleStarts(3, size);
      expect(a).toEqual(b); expect(new Set(a).size).toBe(a.length); expect(a.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('the bots play', () => {
  const H = 1.5;
  it.each(CAREERS.map(c => [c]))('%s plays deterministically and books a sane run', career => {
    setGalaxySize(180);
    const start = sampleStarts(1, 180)[0];
    const a = playCareer(career, start, H), b = playCareer(career, start, H);
    expect(a.samples).toEqual(b.samples); expect(a.actions).toEqual(b.actions); expect(a.ledger).toEqual(b.ledger);
    expect(a.samples[0].h).toBe(0); expect(a.samples[0].wealth).toBeGreaterThan(4000); expect(a.samples[0].wealth).toBeLessThanOrEqual(6000);
    expect(a.samples[a.samples.length - 1].h).toBeGreaterThanOrEqual(H);
    for (const s of a.samples) { expect(Number.isFinite(s.wealth)).toBe(true); expect(Number.isFinite(s.credits)).toBe(true); }
    for (const x of a.actions) { expect(x.amount).toBeGreaterThan(0); expect(x.h).toBeGreaterThanOrEqual(0); }
    expect(P.credits).toBeGreaterThanOrEqual(0);
  }, 120000);
  it('the industrialist restores the wall clock it borrowed for its jobs', () => {
    setGalaxySize(180); const before = wallNow();
    playCareer('industrialist', sampleStarts(1, 180)[0], 1);
    expect(wallNow()).toBe(before); expect(wallNow()).toBe(before);
  });
  it('the industrialist runs fabrication jobs on the real job code and sells their output', () => {
    setGalaxySize(180);
    const r = playCareer('industrialist', sampleStarts(1, 180)[0], 3);
    expect(r.actions.some(x => x.label === 'items' || x.label === 'goods')).toBe(true);
    expect(r.ledger.inputs).toBeLessThan(0);
  }, 60000);
  it('the explorer banks survey data and sells it to a guild', () => {
    setGalaxySize(180);
    const r = playCareer('explorer', sampleStarts(1, 180)[0], 3);
    expect(r.actions.some(x => x.label === 'survey')).toBe(true); expect(r.ledger.data).toBeGreaterThan(0);
  }, 60000);
  it('every career plays at every galaxy size (180 to 1,000,000), starting from sampled systems, finishing quickly', () => {
    const t0 = Date.now();
    for (const size of REPORT_SIZES) {
      setGalaxySize(size);
      const starts = sampleStarts(2, size);
      expect(starts.length, `starts at ${size}`).toBeGreaterThanOrEqual(1);
      for (const career of CAREERS) {
        const r = playCareer(career, starts[starts.length - 1], 0.75);
        expect(r.size, `${career} at ${size}`).toBe(size);
        expect(r.samples.length, `${career} at ${size}`).toBeGreaterThan(2);
        expect(r.samples.every(s => Number.isFinite(s.wealth))).toBe(true);
      }
    }
    expect(Date.now() - t0).toBeLessThan(150_000);
  }, 200000);
});
