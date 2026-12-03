// Patrol coverage (ISL-70, ISL-197): range, determinism, bands, drift, and what the generator's owners map to.
import { describe, it, expect, beforeEach } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import { FACTION } from '../../src/content/tables';
import { PATROL } from '../../src/content/data/patrol';
import { galaxy } from '../../src/sim/game/galaxy';
import { coverageOf, bandOf, bandOfSystem, curveAt, ambushChanceOf, preplacedMeanOf, coverageText, baseCoveragePoints, driftOf, nudgeCoverage, onShipLost, patrolDay } from '../../src/sim/game/patrol';
import { hasNavalBase, fixedStationCount } from '../../src/sim/game/infrastructure';
import { systemDetail } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { combatStrength, pirateGrade } from '../../src/sim/game/ai';
import { SHIP } from '../../src/content/tables';

const all = () => galaxy().map(s => s.id);

describe('coverageOf', () => {
  it('is a whole percentage 0..100% for every system', () => {
    for (const id of all()) { const v = coverageOf(id); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); expect(Math.round(v * 100) / 100).toBe(v); }
  });
  it('is deterministic: the same value on every call', () => {
    const a = all().map(coverageOf), b = all().map(coverageOf); expect(a).toEqual(b);
  });
  it('puts capitals of lawful factions in Patrolled space and pirate-held systems in Lawless space', () => {
    const caps = galaxy().filter(s => s.capital && !FACTION[s.faction].pirate);
    expect(caps.length).toBeGreaterThan(5);
    for (const s of caps) expect(bandOfSystem(s.id), s.name).toBe('patrolled');
    const pirates = galaxy().filter(s => FACTION[s.faction]?.pirate);
    expect(pirates.length).toBeGreaterThan(0);
    for (const s of pirates) expect(bandOfSystem(s.id), s.name).toBe('lawless');
  });
  it('puts unclaimed space in Lawless space and uses all three bands across the galaxy', () => {
    for (const s of galaxy().filter(x => x.faction === 'none')) expect(bandOfSystem(s.id)).toBe('lawless');
    const bands = new Set(all().map(bandOfSystem)); expect([...bands].sort()).toEqual(['frontier', 'lawless', 'patrolled']);
  });
  it('comes from the patrol inputs: closer to the core, more stations and a naval base raise the base', () => {
    const lawful = galaxy().filter(s => !s.capital && FACTION[s.faction] && !FACTION[s.faction].pirate && s.faction !== 'none');
    const low = lawful.filter(s => s.danger > 0.3), near = lawful.filter(s => s.danger < 0.15);
    const mean = (l: typeof lawful) => l.reduce((n, s) => n + baseCoveragePoints(s.id), 0) / l.length;
    expect(mean(near)).toBeGreaterThan(mean(low));
  });
  it('unknown systems read as no coverage', () => { expect(coverageOf(-5)).toBe(0); expect(coverageOf(1e6)).toBe(0); });
});

describe('bands', () => {
  it('split at 60% and 25% on the displayed value', () => {
    expect(bandOf(1)).toBe('patrolled'); expect(bandOf(0.6)).toBe('patrolled');
    expect(bandOf(0.59)).toBe('frontier'); expect(bandOf(0.25)).toBe('frontier');
    expect(bandOf(0.24)).toBe('lawless'); expect(bandOf(0)).toBe('lawless');
    expect(coverageText(0.3)).toBe('30%'); expect(coverageText(0.075)).toBe('8%'); expect(coverageText(1)).toBe('100%');
  });
});

describe('encounter curves (tuning in content/data/patrol.ts)', () => {
  it('ambush chance is exactly zero when Patrolled and rises monotonically as coverage falls', () => {
    for (const v of [1, 0.9, 0.7, 0.6]) expect(curveAt(PATROL.ambushChance, v)).toBe(0);
    let last = 0; for (let v = 0.6; v >= 0; v -= 0.01) { const c = curveAt(PATROL.ambushChance, v); expect(c).toBeGreaterThanOrEqual(last); last = c; }
    expect(curveAt(PATROL.ambushChance, 0)).toBeGreaterThanOrEqual(0.5);
  });
  it('pre-placed pirates are zero when Patrolled and grow toward Lawless space', () => {
    expect(curveAt(PATROL.preplaced, 0.6)).toBe(0);
    expect(curveAt(PATROL.preplaced, 0.4)).toBeGreaterThan(0);
    expect(curveAt(PATROL.preplaced, 0.1)).toBeGreaterThan(curveAt(PATROL.preplaced, 0.4));
  });
  it('follow the system accessors', () => {
    for (const id of all()) { const hi = bandOfSystem(id) === 'patrolled'; expect(ambushChanceOf(id) === 0).toBe(hi); expect(preplacedMeanOf(id) === 0).toBe(hi); }
  });
});

describe('drift (world state, ISL-197)', () => {
  const sys = () => galaxy().find(s => !s.capital && FACTION[s.faction] && !FACTION[s.faction].pirate && baseCoveragePoints(s.id) >= 40 && baseCoveragePoints(s.id) <= 60)!.id;
  beforeEach(() => { newPlayer('Tester', 0); });
  it('starts at zero: coverage equals the base', () => { const id = sys(); expect(driftOf(id)).toBe(0); expect(coverageOf(id)).toBe(baseCoveragePoints(id) / 100); });
  it('falls with piracy and lost patrols and rises with pirate kills and bounty work', () => {
    const id = sys(), c0 = coverageOf(id);
    onShipLost(id, 'concord'); expect(coverageOf(id)).toBeLessThan(c0);
    nudgeCoverage(id, PATROL.drift.bountyDone); onShipLost(id, 'redwake');
    expect(driftOf(id)).toBeCloseTo(PATROL.drift.patrolLoss + PATROL.drift.bountyDone + PATROL.drift.pirateKill, 5);
    expect(coverageOf(id)).toBeGreaterThan(c0);
  });
  it('stays within +-15 points of the base however much happens', () => {
    const id = sys(), base = baseCoveragePoints(id);
    for (let i = 0; i < 40; i++) nudgeCoverage(id, -3); expect(driftOf(id)).toBe(-15); expect(coverageOf(id)).toBe((base - 15) / 100);
    for (let i = 0; i < 40; i++) nudgeCoverage(id, 3); expect(driftOf(id)).toBe(15); expect(coverageOf(id)).toBe(Math.min(100, base + 15) / 100);
  });
  it('relaxes back toward the base over galaxy days, and is saved with the player', () => {
    const id = sys(); nudgeCoverage(id, -12);
    expect(P.diff.patrol?.[String(id)]).toBe(-12);
    for (let d = 1; d <= 80; d++) patrolDay(d, [], () => 100);
    expect(Math.abs(driftOf(id))).toBeLessThan(0.05); expect(P.diff.patrol?.[String(id)]).toBeUndefined();
  });
  it('a firmly held contested system drifts up, a lost one drifts down', () => {
    const id = sys();
    for (let d = 1; d <= 60; d++) patrolDay(d, [id], () => 100); expect(driftOf(id)).toBeGreaterThan(5);
    for (let d = 1; d <= 120; d++) patrolDay(d, [id], () => 0); expect(driftOf(id)).toBeLessThan(-5);
    expect(Math.abs(driftOf(id))).toBeLessThanOrEqual(PATROL.drift.driftMax);
  });
});

describe('pirate grade scales with the player and is capped by the band', () => {
  const skiff = combatStrength(SHIP.skiff, ['pulse1', 'shield1']);
  const warship = combatStrength(SHIP.warden, ['armor2', 'shield2', 'wm-rail40', 'wm-rail40', 'wm-torp533']);
  it('a starter fit is weak and a fitted warship is much stronger', () => { expect(warship).toBeGreaterThan(skiff * 4); });
  it('a starter meets tier 1 and size 1 in every band; a lone pirate in high- and low-sec, the null-sec minimum group beyond', () => {
    for (const band of [0, 1, 2]) { const g = pirateGrade(skiff, band); expect(g.tier).toBe(1); expect(g.maxSize).toBe(1); expect(g.group).toBe(PATROL.groupMin[band]); }
    expect(PATROL.groupMin.slice(0, 2)).toEqual([1, 1]); // only null-sec raises the floor (ISL-81)
  });
  it('a strong ship meets more in null-sec than in low-sec, and the band caps it', () => {
    const hi = pirateGrade(warship, 0), lo = pirateGrade(warship, 1), nu = pirateGrade(warship, 2);
    expect(hi.tier).toBe(1); expect(lo.tier).toBe(2); expect(nu.tier).toBe(3);
    expect(nu.group).toBeGreaterThanOrEqual(lo.group); expect(nu.maxSize).toBeGreaterThanOrEqual(lo.maxSize);
    expect(lo.maxSize).toBeLessThanOrEqual(PATROL.sizeCap[1]);
  });
  it('strength never lowers the grade', () => {
    let last = pirateGrade(0, 2); for (const s of [2, 5, 10, 20, 40, 80, 200]) { const g = pirateGrade(s, 2); expect(g.tier).toBeGreaterThanOrEqual(last.tier); expect(g.group).toBeGreaterThanOrEqual(last.group); last = g; }
  });
});

describe('patrol infrastructure matches the generated stations (ISL-197 review)', () => {
  const stationsOf = (id: number) => systemDetail(id).bodies.filter(b => b.kind === 'station' && !FACTION[b.faction]?.pirate);
  it('a system has a naval base exactly when hasNavalBase says so, and its fixed-rule stations are all there', () => {
    let navals = 0;
    for (const s of galaxy().slice(0, 90)) {
      const st = stationsOf(s.id), has = st.some(b => b.sub === 'military');
      expect(has, s.name).toBe(hasNavalBase(s)); if (has) navals++;
      const fixed = st.filter(b => ['tradehub', 'research', 'military'].includes(b.sub)).length;
      expect(fixed, s.name).toBe(fixedStationCount(s));
    }
    expect(navals).toBeGreaterThan(5);
  });
  it('the real layout reports its own generated naval bases, and the legacy answer is kept apart (site ids stay as saved)', () => {
    const ids = galaxy().slice(0, 60).map(s => s.id);
    const read = () => ids.map(id => systemDetail(id).bodies.some(b => b.kind === 'station' && b.sub === 'military' && !FACTION[b.faction]?.pirate));
    const legacy = ids.map(id => hasNavalBase(galaxy()[id]));
    setLayout('real');
    try {
      const real = read();
      expect(ids.map(id => hasNavalBase(galaxy()[id]))).toEqual(real);
    } finally { setLayout('legacy'); }
    expect(ids.map(id => hasNavalBase(galaxy()[id]))).toEqual(legacy);
    expect(legacy).toEqual(read());
  });
  it('a naval base and a base next door raise the base coverage', () => {
    const lawful = galaxy().filter(s => !s.capital && FACTION[s.faction] && !FACTION[s.faction].pirate && s.faction !== 'none' && s.tech >= 3);
    const withBase = lawful.filter(hasNavalBase), without = lawful.filter(s => !hasNavalBase(s) && s.danger > 0.3);
    expect(withBase.length).toBeGreaterThan(0); expect(without.length).toBeGreaterThan(0);
    const mean = (l: typeof lawful) => l.reduce((n, s) => n + baseCoveragePoints(s.id), 0) / l.length;
    expect(mean(withBase)).toBeGreaterThan(mean(without));
  });
});

describe('patrolDay with the world tick\'s single-use iterator', () => {
  beforeEach(() => { newPlayer('Tester', 0); });
  it('drifts contested systems and calls the control callback when given Map.keys()', () => {
    const id = galaxy().find(s => !s.capital && FACTION[s.faction] && !FACTION[s.faction].pirate)!.id;
    const m = new Map([[id, true]]); let calls = 0;
    for (let d = 0; d < 20; d++) patrolDay(d, m.keys(), () => { calls++; return 100; });
    expect(calls).toBeGreaterThan(0); expect(driftOf(id)).toBeGreaterThan(0);
  });
});
