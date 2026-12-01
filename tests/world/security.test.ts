// Security status (ISL-70): range, determinism, bands, and what the generator's owners map to.
import { describe, it, expect } from 'vitest';
import { FACTION } from '../../src/content/tables';
import { SECURITY } from '../../src/content/data/security';
import { galaxy } from '../../src/sim/game/galaxy';
import { securityOf, bandOf, bandOfSystem, curveAt, ambushChanceOf, preplacedMeanOf, secText } from '../../src/sim/game/security';
import { combatStrength, pirateGrade } from '../../src/sim/game/ai';
import { SHIP } from '../../src/content/tables';

const all = () => galaxy().map(s => s.id);

describe('securityOf', () => {
  it('stays in -1..1 in steps of one decimal, for every system', () => {
    for (const id of all()) { const v = securityOf(id); expect(v).toBeGreaterThanOrEqual(-1); expect(v).toBeLessThanOrEqual(1); expect(Math.round(v * 10) / 10).toBe(v); expect(Object.is(v, -0)).toBe(false); }
  });
  it('is deterministic: the same value on every call', () => {
    const a = all().map(securityOf), b = all().map(securityOf); expect(a).toEqual(b);
  });
  it('puts capitals of lawful factions in high-sec and pirate-held systems in null-sec', () => {
    const caps = galaxy().filter(s => s.capital && !FACTION[s.faction].pirate);
    expect(caps.length).toBeGreaterThan(5);
    for (const s of caps) expect(bandOfSystem(s.id), s.name).toBe('high');
    const pirates = galaxy().filter(s => FACTION[s.faction]?.pirate);
    expect(pirates.length).toBeGreaterThan(0);
    for (const s of pirates) expect(securityOf(s.id), s.name).toBeLessThanOrEqual(0);
  });
  it('puts unclaimed space in null-sec and uses all three bands across the galaxy', () => {
    for (const s of galaxy().filter(x => x.faction === 'none')) expect(securityOf(s.id)).toBeLessThanOrEqual(0);
    const bands = new Set(all().map(bandOfSystem)); expect([...bands].sort()).toEqual(['high', 'low', 'null']);
  });
  it('unknown systems read as the worst security', () => { expect(securityOf(-5)).toBe(-1); expect(securityOf(1e6)).toBe(-1); });
});

describe('bands', () => {
  it('split at 0.5 and 0.1 on the displayed value', () => {
    expect(bandOf(1)).toBe('high'); expect(bandOf(0.5)).toBe('high');
    expect(bandOf(0.4)).toBe('low'); expect(bandOf(0.1)).toBe('low');
    expect(bandOf(0)).toBe('null'); expect(bandOf(-1)).toBe('null');
    expect(secText(0.3)).toBe('0.3'); expect(secText(-0.4)).toBe('-0.4'); expect(secText(1)).toBe('1.0');
  });
});

describe('encounter curves (tuning in content/data/security.ts)', () => {
  it('ambush chance is exactly zero in high-sec and rises monotonically as security falls', () => {
    for (const v of [1, 0.9, 0.7, 0.5]) expect(curveAt(SECURITY.ambushChance, v)).toBe(0);
    let last = 0; for (let v = 0.5; v >= -1; v -= 0.1) { const c = curveAt(SECURITY.ambushChance, v); expect(c).toBeGreaterThanOrEqual(last); last = c; }
    expect(curveAt(SECURITY.ambushChance, -1)).toBeGreaterThanOrEqual(0.5);
  });
  it('pre-placed pirates are zero in high-sec and grow toward null-sec', () => {
    expect(curveAt(SECURITY.preplaced, 0.5)).toBe(0);
    expect(curveAt(SECURITY.preplaced, 0.3)).toBeGreaterThan(0);
    expect(curveAt(SECURITY.preplaced, -0.5)).toBeGreaterThan(curveAt(SECURITY.preplaced, 0.3));
  });
  it('follow the system accessors', () => {
    for (const id of all()) { const hi = bandOfSystem(id) === 'high'; expect(ambushChanceOf(id) === 0).toBe(hi); expect(preplacedMeanOf(id) === 0).toBe(hi); }
  });
});

describe('pirate grade scales with the player and is capped by the band', () => {
  const skiff = combatStrength(SHIP.skiff, ['pulse1', 'shield1']);
  const warship = combatStrength(SHIP.warden, ['armor2', 'shield2', 'wm-rail40', 'wm-rail40', 'wm-torp533']);
  it('a starter fit is weak and a fitted warship is much stronger', () => { expect(warship).toBeGreaterThan(skiff * 4); });
  it('a starter meets tier 1 and size 1 in every band; a lone pirate in high- and low-sec, the null-sec minimum group beyond', () => {
    for (const band of [0, 1, 2]) { const g = pirateGrade(skiff, band); expect(g.tier).toBe(1); expect(g.maxSize).toBe(1); expect(g.group).toBe(SECURITY.groupMin[band]); }
    expect(SECURITY.groupMin.slice(0, 2)).toEqual([1, 1]); // only null-sec raises the floor (ISL-81)
  });
  it('a strong ship meets more in null-sec than in low-sec, and the band caps it', () => {
    const hi = pirateGrade(warship, 0), lo = pirateGrade(warship, 1), nu = pirateGrade(warship, 2);
    expect(hi.tier).toBe(1); expect(lo.tier).toBe(2); expect(nu.tier).toBe(3);
    expect(nu.group).toBeGreaterThanOrEqual(lo.group); expect(nu.maxSize).toBeGreaterThanOrEqual(lo.maxSize);
    expect(lo.maxSize).toBeLessThanOrEqual(SECURITY.sizeCap[1]);
  });
  it('strength never lowers the grade', () => {
    let last = pirateGrade(0, 2); for (const s of [2, 5, 10, 20, 40, 80, 200]) { const g = pirateGrade(s, 2); expect(g.tier).toBeGreaterThanOrEqual(last.tier); expect(g.group).toBeGreaterThanOrEqual(last.group); last = g; }
  });
});
