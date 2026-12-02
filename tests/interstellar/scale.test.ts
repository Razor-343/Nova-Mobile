// ISL-64 AC1: a real light-year scale at every galaxy size, and the densities of deep-space content per light-year.
import { afterEach, describe, expect, it } from 'vitest';
import { galaxy, type Sys } from '../../src/sim/game/galaxy';
import { GALAXY_SIZES, LEGACY_SIZE, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { LY, CONTACTS } from '../../src/content/data/interstellar';
import { cellSites, sitesAlong, DEEP_CELL_LY, siteById, reachLy, oortSites, beaconsBetween } from '../../src/sim/game/deepSpace';
import { sensorProfile } from '../../src/sim/game/sensors';
import { lyBetween } from '../../src/sim/game/interstellar';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setGalaxySize(LEGACY_SIZE); });

/** The first `m` systems by id. Real-shaped galaxies number sectors by grid cell, so some ids hold no system and `g[i]` is undefined there. */
const firstSystems = (g: Sys[], m: number): Sys[] => { const out: Sys[] = []; for (let i = 0; out.length < m && i < g.length; i++) { const s = g[i]; if (s) out.push(s); } return out; };

describe('the light-year scale (AC1)', () => {
  for (const n of GALAXY_SIZES) {
    it(`${n} systems: neighbour spacing is typically 3 to 10 ly, median 4 to 7`, () => {
      setGalaxySize(n); const g = galaxy(), m = Math.min(n, 800), pts: [number, number][] = [];
      for (const s of firstSystems(g, m)) pts.push([s.x, s.y]);
      const nn = pts.map((p, i) => { let b = Infinity; for (let j = 0; j < m; j++) if (j !== i) b = Math.min(b, Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1])); return b * LY.perUnit; }).sort((a, b) => a - b);
      const q = (f: number) => nn[Math.floor(f * (nn.length - 1))];
      expect(q(0.05)).toBeGreaterThanOrEqual(3); expect(q(0.9)).toBeLessThanOrEqual(10); expect(q(0.5)).toBeGreaterThan(4); expect(q(0.5)).toBeLessThan(7);
    });
  }
  it('the galaxy size in ly: a cluster of 180 spans tens of ly, a 10,000 galaxy hundreds', () => {
    setGalaxySize(180); const a = galaxy(); let w = 0; for (let i = 0; i < a.length; i++) w = Math.max(w, Math.abs(a[i].x)); expect(w * 2 * LY.perUnit).toBeGreaterThan(100);
    setGalaxySize(10000); const b = galaxy(); const far = b[9950]; expect(Math.hypot(far.x, far.y) * LY.perUnit).toBeGreaterThan(100);
  });
  it('lyBetween converts map units', () => { expect(lyBetween({ x: 0, y: 0 }, { x: 100, y: 0 })).toBeCloseTo(100 * LY.perUnit, 9); });
});

describe('deep-space content density (AC6)', () => {
  it('sites are deterministic, in their cell, and found again by id', () => {
    const a = cellSites(3, -2), b = cellSites(3, -2); expect(a).toBe(b);
    for (const s of a) { expect(Math.floor(s.x / (DEEP_CELL_LY / LY.perUnit))).toBe(3); expect(Math.floor(s.y / (DEEP_CELL_LY / LY.perUnit))).toBe(-2); expect(siteById(s.id)).toEqual(s); }
    expect(siteById('ds:3:-2:999')).toBeNull(); expect(siteById('nope')).toBeNull();
  });
  it('per-kind density per square ly matches the content table (within 12%) over 4,000 cells', () => {
    const counts: Record<string, number> = {}; let area = 0;
    for (let cx = -30; cx < 30; cx++) for (let cy = -30; cy < 30; cy++) { area += DEEP_CELL_LY ** 2; for (const s of cellSites(cx, cy)) counts[s.kind] = (counts[s.kind] ?? 0) + 1; }
    for (const c of CONTACTS) { if (c.density <= 0) continue; const got = (counts[c.kind] ?? 0) / area; expect(got / c.density, c.kind).toBeGreaterThan(0.88); expect(got / c.density, c.kind).toBeLessThan(1.12); }
  });
  it('a route meets about the density times its length in contacts, and it never grows with the corridor beyond its width', () => {
    let ly = 0, n = 0;
    for (let i = 0; i < 40; i++) { const a = { x: i * 977, y: i * -311 }, b = { x: a.x + 900 + i * 13, y: a.y + 400 }; ly += lyBetween(a, b); n += sitesAlong(a, b).filter(r => r.site.kind !== 'comet' || !r.site.id.startsWith('oort')).length; }
    const perLy = n / ly, expected = CONTACTS.reduce((s, c) => s + c.density, 0);
    expect(perLy).toBeGreaterThan(expected * 0.75); expect(perLy).toBeLessThan(expected * 1.25);
  });
  it('every Oort cloud holds three comets inside the gravitational edge, and relay beacons stand only between inhabited systems', () => {
    const g = galaxy(); const s = g[0]; const oort = oortSites(s); expect(oort.length).toBe(3);
    for (const o of oort) { expect(o.kind).toBe('comet'); expect(Math.hypot(o.x - s.x, o.y - s.y) * LY.perUnit).toBeLessThanOrEqual(1.61); }
    const lawful = g.filter(x => x.faction !== 'none').slice(0, 2), none = g.find(x => x.faction === 'none')!;
    expect(beaconsBetween(lawful[0], none)).toEqual([]);
    const far = g.filter(x => x.faction !== 'none').find(x => lyBetween(lawful[0], x) > 8)!;
    const bc = beaconsBetween(lawful[0], far); expect(bc.length).toBeGreaterThan(0); for (const b of bc) expect(b.kind).toBe('beacon');
  });
  it('sensors decide what a ship sees: a telescope and a signals array extend the reach', () => {
    const bare = sensorProfile(['scanner1'], 1), kit = sensorProfile(['scanner1', 'telescope3', 'sigint3'], 1);
    for (const k of ['comet', 'rogue', 'browndwarf', 'beacon', 'derelict', 'antecedent', 'hideout', 'signal'] as const) expect(reachLy(kit, k)).toBeGreaterThanOrEqual(reachLy(bare, k));
    expect(reachLy(kit, 'browndwarf')).toBeGreaterThan(reachLy(bare, 'browndwarf') * 1.5);
    expect(reachLy(bare, 'beacon')).toBeGreaterThan(reachLy(bare, 'comet'));
  });
});
