// ISL-145 AC1 and AC6: the formation model (real data drives what star stands where) and its cost at 1,000,000 systems.
// Barred spiral structure, star formation on the arms, the radial metallicity gradient, the Kroupa IMF's mix, multiplicity rising
// with mass, remnants in proportion, giant planets following metallicity, halo globular clusters and the central black hole.
import { afterEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { FORMATION } from '../../src/content/data/formation';
import { COMPONENT_LABEL, coreHole, discFeh, giantFactor, globularClusters, haloShare, populationAt, youngShare, type Component } from '../../src/sim/game/formation';
import { generateRealSystem, isGiant, primaryStar } from '../../src/sim/game/systemGen';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { LEGACY_SIZE, SECTOR_SYSTEMS, cellAt, homeSystemId, linksOf, mapLandmarks, sectorGrid, setGalaxySize, whereAt } from '../../src/sim/game/galaxyScale';
import { gatesOf } from '../../src/sim/game/jumpGates';
import { setLayout } from '../../src/sim/game/layout';

afterEach(() => { setLayout('legacy'); setGalaxySize(LEGACY_SIZE); });

describe('stellar populations', () => {
  it('the halo grows outward against the disc, the bulge holds the centre, the thick disc is its measured share', () => {
    expect(haloShare(15)).toBeGreaterThan(haloShare(8.2)); expect(haloShare(8.2)).toBeCloseTo(FORMATION.haloLocalFrac / (1 + FORMATION.haloLocalFrac), 6);
    const count = (w: { rKpc: number; arm: number; core: number }) => { const n: Record<Component, number> = { thin: 0, thick: 0, halo: 0, bulge: 0 }; for (let i = 1; i <= 4000; i++) n[populationAt(i * 104729, w).comp]++; return n; };
    const sun = count({ rKpc: 8.2, arm: 0.5, core: 0 }), centre = count({ rKpc: 0.5, arm: 0, core: 0.9 });
    expect(sun.thick / (sun.thin + sun.thick)).toBeCloseTo(FORMATION.thickFrac, 1);
    expect(centre.bulge / 4000).toBeGreaterThan(0.8); expect(sun.bulge).toBe(0);
    expect(Object.keys(COMPONENT_LABEL)).toHaveLength(4);
  });
  it('metallicity falls outward by the measured gradient; the old populations are metal-poor', () => {
    expect(discFeh(9.2) - discFeh(8.2)).toBeCloseTo(FORMATION.fehGradient, 9);
    const mean = (w: { rKpc: number; arm: number; core: number }, c: Component) => { let s = 0, n = 0; for (let i = 1; i <= 6000; i++) { const p = populationAt(i * 7919, w); if (p.comp === c) { s += p.feh; n++; } } return s / n; };
    expect(mean({ rKpc: 4, arm: 0.5, core: 0 }, 'thin')).toBeGreaterThan(mean({ rKpc: 12, arm: 0.5, core: 0 }, 'thin') + 0.3);
    expect(mean({ rKpc: 8.2, arm: 0.5, core: 0 }, 'halo')).toBeLessThan(-1);
  });
  it('star formation follows the arms: young stars are commoner on an arm\'s crest than between the arms', () => {
    expect(youngShare(1) / youngShare(0)).toBeCloseTo(FORMATION.youngShare[1] / FORMATION.youngShare[0], 9);
    const young = (arm: number) => { let n = 0; for (let i = 1; i <= 8000; i++) if (populationAt(i * 31337, { rKpc: 8.2, arm, core: 0 }).young) n++; return n; };
    expect(young(1)).toBeGreaterThan(young(0) * 4);
  });
});

describe('the star mix', () => {
  it('Kroupa IMF: about three in four stars are red dwarfs; white dwarfs, neutron stars and black holes in proportion', () => {
    const k: Record<string, number> = {}, N = 20000;
    for (let i = 1; i <= N; i++) { const s = primaryStar(i * 7919, '', populationAt(i * 7919, { rKpc: 8.2, arm: 0.5, core: 0 })); const c = s.kind === 'main' ? s.spec : s.kind; k[c] = (k[c] ?? 0) + 1; }
    expect(k.M / N).toBeGreaterThan(0.7); expect(k.M / N).toBeLessThan(0.85);
    expect((k.whitedwarf ?? 0) / N).toBeGreaterThan(0.03); expect((k.whitedwarf ?? 0) / N).toBeLessThan(0.12);
    expect((k.neutron ?? 0) / N).toBeGreaterThan(0.001); expect((k.blackhole ?? 0)).toBeGreaterThan(0); expect(k.blackhole).toBeLessThan(k.neutron);
  });
  it('multiplicity rises with mass (Raghavan 2010, Duchene and Kraus 2013)', () => {
    const by: Record<string, [number, number]> = {};
    for (let i = 1; i <= 3000; i++) { const rs = generateRealSystem({ id: i, seed: i * 7919, name: 'x', pop: populationAt(i * 7919, { rKpc: 8.2, arm: 0.5, core: 0 }) }); const s = rs.stars[0]; if (s.kind !== 'main') continue; const b = s.spec === 'M' ? 'M' : 'FGK'; by[b] ??= [0, 0]; by[b][0]++; if (rs.binary) by[b][1]++; }
    expect(by.FGK[1] / by.FGK[0]).toBeGreaterThan(by.M[1] / by.M[0]);
  });
  it('giant planets follow metallicity (Fischer and Valenti 2005)', () => {
    expect(giantFactor(0)).toBe(1); expect(giantFactor(0.3)).toBeGreaterThan(giantFactor(0)); expect(giantFactor(-0.5)).toBeLessThan(giantFactor(0) / 4);
    // gas giants only: ice giants do not follow metallicity in the generator
    const giants = (feh: number) => { let n = 0; for (let i = 1; i <= 1500; i++) { const pop = { ...populationAt(i * 7919, { rKpc: 8.2, arm: 0.5, core: 0 }), feh }; if (generateRealSystem({ id: i, seed: i * 7919, name: 'x', pop }).bodies.some(b => isGiant(b) && b.sub === 'gas')) n++; } return n; };
    expect(giants(0.3)).toBeGreaterThan(giants(-0.5) * 1.5);
  });
});

describe('landmarks', () => {
  it('a Milky Way-sized galaxy carries the Milky Way\'s globular clusters, a smaller one fewer; the central black hole sits at the centre', () => {
    expect(globularClusters(1_000_000, 1)).toHaveLength(FORMATION.globularClusters); expect(globularClusters(180, 1)).toHaveLength(1); expect(globularClusters(100_000, 1)).toHaveLength(16);
    for (const c of globularClusters(1_000_000, 1)) { const r = Math.hypot(c.xKpc, c.yKpc); expect(r).toBeLessThanOrEqual(FORMATION.clusterRadiusKpc[1] + 1e-9); }
    expect(coreHole().massSun).toBe(FORMATION.smbhMass);
    setGalaxySize(1_000_000); const lm = mapLandmarks(); expect(lm.filter(l => l.kind === 'cluster')).toHaveLength(FORMATION.globularClusters); expect(lm.find(l => l.kind === 'core')).toMatchObject({ x: 0, y: 0 });
  });
  it('the Milky Way galaxy reads as a barred spiral: home at the Sun\'s radius, a bar-and-bulge core, arms with stronger star formation', () => {
    setGalaxySize(1_000_000); const h = galaxy()[homeSystemId()], w = whereAt(h.x, h.y);
    expect(w.rKpc).toBeGreaterThan(6); expect(w.rKpc).toBeLessThan(10.5); expect(whereAt(0, 0).core).toBeGreaterThan(0.8);
  });
});

describe('cost at 1,000,000 systems (AC6, ISL-84 budgets)', () => {
  it('a system far from home, its gate links and its gates generate within the budget, cold', () => {
    setGalaxySize(1_000_000); setLayout('real'); const { gw, gh } = sectorGrid(); const times: number[] = [];
    for (const [fx, fy] of [[0.3, 0.5], [0.7, 0.4], [0.5, 0.75], [0.45, 0.25], [0.6, 0.6]]) {
      let si = -1; for (let k = 0; si < 0 && k < gw; k++) si = cellAt(Math.floor(gw * fx) + k, Math.floor(gh * fy));
      // CPU time of this worker (vitest forks one process per file), not wall time: the suite runs files in parallel on shared runners, and
      // wall time there measured the neighbours (274-299 ms on CI against 120-150 ms alone, the same code before and after the ISL-145 merge).
      const id = si * SECTOR_SYSTEMS + 37, c0 = process.cpuUsage();
      void linksOf(id); const det = systemDetail(id); const gs = gatesOf(det);
      const c = process.cpuUsage(c0); times.push((c.user + c.system) / 1000); expect(gs.length).toBe(det.sys.links.length);
    }
    times.sort((a, b) => a - b); console.log(`GATES 1M cold: ${times.map(t => t.toFixed(0)).join(', ')} ms`);
    expect(times[times.length >> 1], 'median').toBeLessThan(250); expect(times[times.length - 1], 'worst').toBeLessThan(1000);
  });
});
