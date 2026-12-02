import { securityOf } from '../../src/sim/game/security';
// Galaxies beyond 10,000 systems (ISL-84): the 100,000 "Expanse" and the 1,000,000 "Milky Way". The design rule under test: cost scales with
// what the player has visited or changed, never with the size of the galaxy, so each check here touches a bounded part of a 1M galaxy.
import { describe, it, expect, afterEach } from 'vitest';
import { hashStr, RNG } from '../../src/core/util';
import { galaxy, route, routeJumps, systemDetail } from '../../src/sim/game/galaxy';
import {
  GALAXY_SIZES, LEGACY_SIZE, MAX_LANE_REAL, MAX_TRUNK, isTrunk, SECTOR_SYSTEMS, armCount, armName, armOfRegion, armOfSector, armSectorCount, coarseOwner, generatedSectors, homeSystemId, isRealShape,
  linksOf, mapExtent, neighbourSectors, regionCount, regionName, regionOfSector, sectorBounds, sectorCount, sectorName, sectorOf, sectorRoute, sectorSummary, sectorSystems, SLICE_NODES, heapPops, plotRoute, extendRoute, routeScaled, sampleRoute, routeEstimate, planFor, isFarRoute, HIERARCHICAL_GAP,
  sectorsOfRegion, setGalaxySize, probeRealGrid, idLimit, isSector, sectorsInRect, sectorGrid, cellAt, cellX, cellY, storyPool, systemAt, systemName, regionSummary, regionCentreX, regionCentreY, sectorAtPoint, LY_PER_UNIT, unitsToLy, discRadiusUnits, storyCentre,
} from '../../src/sim/game/galaxyScale';
import { BASE_NAMES, NAME_SPACE, uniqueBaseName, uniqueSystemName } from '../../src/sim/game/galaxyNames';
import { densityAt, shapeFor } from '../../src/sim/game/galaxyShape';
import { newPlayer, P } from '../../src/sim/game/state';
import { claimants, applyWarEffort } from '../../src/sim/game/war';
import { advanceGameDays, gameDay } from '../../src/sim/clock';
import { syncWorld } from '../../src/sim/game/worldTick';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setGalaxySize(LEGACY_SIZE); });

/** A real-shaped galaxy's sector indexes are sparse (a cell's index is its grid position), so tests draw sectors from the cells that hold one. */
function randomSector(r: RNG): number { const { gw, gh } = sectorGrid(); for (;;) { const si = cellAt(r.int(0, gw - 1), r.int(0, gh - 1)); if (si >= 0) return si; } }
const randomId = (r: RNG) => randomSector(r) * SECTOR_SYSTEMS + r.int(0, SECTOR_SYSTEMS - 1);
/** Test-only: the sector farthest from the home sector, among a stride over the grid. */
function farthestSector(): number {
  const { gw, gh } = sectorGrid(); const h = sectorOf(homeSystemId()); let best = h, bd = -1;
  for (let gy = 0; gy < gh; gy += 2) for (let gx = 0; gx < gw; gx += 2) { const si = cellAt(gx, gy); if (si < 0) continue; const d = Math.hypot(gx - cellX(h), gy - cellY(h)); if (d > bd) { bd = d; best = si; } }
  return best;
}
/** Test-only: every sector of the active galaxy (a full scan of the grid; the product never does this). */
function allSectors(): number[] { const { gw, gh } = sectorGrid(); const out: number[] = []; for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const si = cellAt(gx, gy); if (si >= 0) out.push(si); } return out; }

/** Digest of every system of a galaxy: identity, position, owner, lanes, minors, seed, star. */
function fingerprint(): string {
  const g = galaxy(); const rows: unknown[] = [];
  for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push([x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.links, x.minors, x.seed, x.danger, x.tech, x.capital ?? 0, x.star]); }
  return String(hashStr(JSON.stringify(rows)));
}
/** The same without the lanes and the border danger derived from them: what the gate network (ISL-145) must leave alone. */
function identity(): string {
  const g = galaxy(); const rows: unknown[] = [];
  for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push([x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.minors, x.seed, x.tech, x.capital ?? 0, x.star]); }
  return String(hashStr(JSON.stringify(rows)));
}

describe('sizes', () => {
  it('adds the Expanse (100,000) and the Milky Way (1,000,000) to the four existing sizes', () => {
    expect([...GALAXY_SIZES]).toEqual([180, 600, 2000, 10000, 100000, 1000000]);
    for (const n of GALAXY_SIZES) expect(isRealShape(n)).toBe(n > 10000);
  });
  it('existing sizes reproduce exactly: digests taken from main (babfb53) before this work', () => {
    // Taken with the same functions on the unmodified generator. The 600, 2,000 and 10,000 galaxies, their sector and region summaries and their
    // home system must not change by a bit. ISL-145 replaced the lanes with the Antecedent gate network: every system's identity (main a4cd9c5),
    // the summaries and the home are still those digests; the full fingerprint and the three cross-galaxy routes are re-pinned on the gate network.
    const want: Record<number, [string, string, string, number, string]> = {
      600: ['1110165009', '3421008864', '87532386', 552, '1598183954'], 2000: ['2180193589', '3911233504', '781316221', 1035, '482047028'], 10000: ['1726123487', '1060745870', '1116121089', 5066, '1788126458'],
    };
    for (const size of [600, 2000, 10000] as const) {
      setGalaxySize(size); const sums: unknown[] = [];
      for (let s = 0; s < sectorCount(); s++) sums.push(sectorSummary(s, 40), sectorName(s));
      for (let r = 0; r < regionCount(); r++) sums.push(regionSummary(r, 40), regionName(r));
      const routes = [[0, size - 1], [homeSystemId(), size / 2], [5, size - 7]].map(([a, b]) => route(a, b));
      expect([identity(), fingerprint(), String(hashStr(JSON.stringify(sums))), homeSystemId(), String(hashStr(JSON.stringify(routes)))], `size ${size}`).toEqual(want[size]);
    }
  });
});

describe('names are unique by construction', () => {
  it('no two of the first 1,000,000 systems share a name, and none is stored', () => {
    const seen = new Set<string>(); for (let id = 0; id < 1_000_000; id++) seen.add(uniqueSystemName('k|1000000|name', id));
    expect(seen.size).toBe(1_000_000);
  });
  it('the name space is large enough for 1M and keeps going: past it a numeral is added, still no collision', () => {
    expect(NAME_SPACE).toBeGreaterThanOrEqual(1_000_000);
    const seen = new Set<string>(); for (let id = NAME_SPACE - 3000; id < NAME_SPACE + 3000; id++) seen.add(uniqueSystemName('k|x|name', id));
    expect(seen.size).toBe(6000);
    expect(uniqueSystemName('k|x|name', 10 * NAME_SPACE + 5)).toMatch(/ 11$/);
  });
  it('a name depends on the id alone, not on the order ids are asked in, and reads as a name', () => {
    expect(uniqueSystemName('k|y|name', 123456)).toBe(uniqueSystemName('k|y|name', 123456));
    for (const id of [0, 1, 2, 99999, 999999]) expect(uniqueSystemName('k|y|name', id)).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  });
  it('sectors and regions of the 1M galaxy have unique names too', () => {
    setGalaxySize(1_000_000);
    const all = allSectors(); const s = new Set<string>(); for (const i of all) s.add(sectorName(i)); expect(s.size).toBe(all.length);
    const r = new Set<string>(); for (let i = 0; i < regionCount(); i++) r.add(regionName(i)); expect(r.size).toBe(regionCount());
    expect(uniqueBaseName('a', 5)).not.toBe(uniqueBaseName('a', 6));
  });
  it('systemName in a real-shaped galaxy is what the sector generator uses', () => {
    setGalaxySize(100000); const h = homeSystemId(); for (const id of [h, h + 7, farthestSector() * SECTOR_SYSTEMS + 3]) expect(systemAt(id)!.name).toBe(systemName(id));
  });
});

describe.each([100000, 1000000] as const)('a %i-system galaxy', size => {
  it('has the size, a connected real-shaped sector grid, and bounded start-up work', () => {
    const t0 = performance.now(); setGalaxySize(size); const home = homeSystemId(); const g = galaxy();
    expect(g.length).toBe(idLimit()); expect(g[idLimit()]).toBeUndefined(); expect(g[-1]).toBeUndefined();
    expect(g[home].faction).toBe('concord'); expect(g[home].capital).toBe(true);
    expect(performance.now() - t0, 'time to the home system').toBeLessThan(2500);
    expect(generatedSectors(), 'sectors built to start').toBeLessThanOrEqual(2);
    // the sparse ids: a cell outside the galaxy has no system, and the count of sectors is within a few percent of the nominal size
    const { gw } = sectorGrid(); expect(systemAt(0)).toBeUndefined(); expect(isSector(0)).toBe(false);
    const all = allSectors(); expect(all.length / (size / SECTOR_SYSTEMS), 'sectors against the nominal size').toBeGreaterThan(0.94); expect(all.length / (size / SECTOR_SYSTEMS)).toBeLessThan(1.06);
    expect(all.every(si => isSector(si) && cellAt(cellX(si), cellY(si)) === si && si < gw * gw)).toBe(true);
    // every sector reachable from the home sector by 4-neighbour steps (the generator links every 4-adjacent pair)
    const seen = new Set<number>(); const h = sectorOf(home); const q = [h]; seen.add(h);
    for (let i = 0; i < q.length; i++) for (const m of neighbourSectors(q[i], false)) if (!seen.has(m)) { seen.add(m); q.push(m); }
    expect(seen.size).toBe(all.length);
  });
  it('is shaped like a barred spiral: dense core, arms reaching further than the gaps between them', () => {
    setGalaxySize(size); const R = discRadiusUnits(); const sh = shapeFor(R);
    expect(R).toBeGreaterThan(0); expect(mapExtent()).toBeGreaterThan(R * 0.9);
    expect(densityAt(sh, 0, 0)).toBeGreaterThan(densityAt(sh, R * 0.5, 0) * 3);                     // density falls off with radius
    const ring = (r: number) => { let hi = 0, lo = Infinity; for (let a = 0; a < 360; a += 3) { const d = densityAt(sh, Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r); hi = Math.max(hi, d); lo = Math.min(lo, d); } return hi / lo; };
    expect(ring(R * 0.7), 'arm to gap contrast').toBeGreaterThan(3);
    expect(armCount()).toBe(5); expect(armName(0)).toBe('Core and Bar'); expect(armName(1)).toContain('Perseus');
    let total = 0; for (let a = 0; a < armCount(); a++) total += armSectorCount(a); expect(total).toBe(sectorCount());
    expect(armSectorCount(0)).toBeGreaterThan(0);
    for (let ri = 0; ri < regionCount(); ri += 17) expect(armOfRegion(ri)).toBeLessThan(armCount());
    const si = sectorOf(homeSystemId()); expect(armOfSector(si)).toBe(armOfRegion(regionOfSector(si)));
  });
  it('light-year coordinates: a fixed scale, so the Milky Way spans about 100,000 ly and a lane is a believable jump', () => {
    expect(unitsToLy(1)).toBe(LY_PER_UNIT); setGalaxySize(size);
    const sys = sectorSystems(sectorOf(homeSystemId())); const lane = sys.flatMap(s => s.links.map(l => Math.hypot(s.x - systemAt(l)!.x, s.y - systemAt(l)!.y)));
    const mean = lane.reduce((a, b) => a + b, 0) / lane.length; expect(unitsToLy(mean)).toBeGreaterThan(30); expect(unitsToLy(mean)).toBeLessThan(120);
    if (size === 1_000_000) { const d = unitsToLy(2 * mapExtent()); expect(d).toBeGreaterThan(90_000); expect(d).toBeLessThan(160_000); }
  });
  it('is deterministic whatever order sectors are generated in', () => {
    setGalaxySize(size); const rr = new RNG('det' + size); const ids = [homeSystemId(), randomId(rr), randomId(rr), randomId(rr), randomId(rr)]; const a = ids.map(i => JSON.stringify(galaxy()[i]));
    setGalaxySize(LEGACY_SIZE); setGalaxySize(size); const b = [...ids].reverse().map(i => JSON.stringify(galaxy()[i])).reverse(); expect(b).toEqual(a);
  });
  it('lanes are symmetric, never longer than MAX_LANE_REAL (trunks: MAX_TRUNK), and systems keep their distance, across sampled sectors including borders', () => {
    setGalaxySize(size); const r = new RNG('lanes' + size); let max = 0;
    for (let k = 0; k < 60; k++) {
      const si = randomSector(r);
      for (const s of sectorSystems(si)) for (const l of s.links) {
        const o = systemAt(l)!; expect(o.links.includes(s.id), `${s.id}<->${l}`).toBe(true); expect(l).not.toBe(s.id);
        const d = Math.hypot(s.x - o.x, s.y - o.y);
        if (isTrunk(s.id, l)) expect(d).toBeLessThanOrEqual(MAX_TRUNK); else max = Math.max(max, d);
        if (sectorOf(l) !== si) expect(neighbourSectors(si, false), 'a lane joins the same or a 4-adjacent sector').toContain(sectorOf(l));
      }
      const sys = sectorSystems(si); for (const ni of neighbourSectors(si).slice(0, 3)) for (const a of sys.slice(0, 20)) for (const b of sectorSystems(ni)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(40);
    }
    expect(max).toBeLessThanOrEqual(MAX_LANE_REAL);
  });
  it('every border between 4-adjacent sectors has a lane (so the galaxy is one connected piece)', () => {
    setGalaxySize(size); const r = new RNG('border' + size);
    for (let k = 0; k < 150; k++) {
      const si = randomSector(r); const ns = neighbourSectors(si, false); const ni = ns[r.int(0, ns.length - 1)];
      const cross = sectorSystems(si).some(s => s.links.some(l => sectorOf(l) === ni)); expect(cross, `sectors ${si} and ${ni}`).toBe(true);
    }
  });
  it('territory is coherent: every region has a ruler and the 26 powers recur in permuted copies, not thousands of Concords', () => {
    setGalaxySize(size); const r = new RNG('terr' + size); const dominant = new Set<string>(); let withHome = 0;
    for (let k = 0; k < 40; k++) { const s = sectorSummary(randomSector(r), 10); dominant.add(s.dominant); if (s.byFaction.concord) withHome++; expect(Object.values(s.byFaction).reduce((a, b) => a + b, 0)).toBe(100); }
    expect(dominant.size).toBeGreaterThan(4);
    expect(coarseOwner(sectorOf(homeSystemId()))).toBe('concord');
    expect(withHome, 'sectors with Concord systems in a 40-sector sample').toBeLessThan(20);
  });
  it('the story stays in a home-sized core around the home system', () => {
    setGalaxySize(size); const c = storyCentre(), pool = storyPool(); expect(pool.length).toBeGreaterThan(100); expect(pool.length).toBeLessThan(400);
    for (const s of pool) expect(Math.hypot(s.x - c.x, s.y - c.y)).toBeLessThanOrEqual(1250);
    expect(pool.some(s => s.id === homeSystemId())).toBe(true);
  });
  it('system detail generates and is deterministic', () => {
    setGalaxySize(size); const id = homeSystemId(); expect(systemDetail(id).bodies.length).toBeGreaterThan(0);
    const other = farthestSector() * SECTOR_SYSTEMS + 9; expect(JSON.stringify(systemDetail(other).bodies.map(b => b.id))).toBe(JSON.stringify(systemDetail(other).bodies.map(b => b.id)));
  });
});

/** Plain breadth-first search over every lane of a 100,000-system galaxy (the whole graph is built: this is the reference, not the product). */
function bfsFrom(size: number, src: number): Int32Array {
  const d = new Int32Array(idLimit()).fill(-1); d[src] = 0; const q = [src];
  for (let i = 0; i < q.length; i++) { const c = q[i]; for (const n of linksOf(c)) if (d[n] < 0) { d[n] = d[c] + 1; q.push(n); } }
  return d;
}
describe('routes at 100,000 systems match breadth-first search', () => {
  it('the galaxy is connected, nearby routes are exactly shortest, and far routes (hierarchical) are valid and near shortest', () => {
    const size = 100000; setGalaxySize(size);
    const d0 = bfsFrom(size, homeSystemId()); const sectorsHeld = allSectors().length; expect(d0.filter(x => x >= 0).length, 'every system of every sector reachable from home').toBe(sectorsHeld * SECTOR_SYSTEMS);
    const r = new RNG('route100k'); let hier = 0, hierExact = 0, near = 0, worst = 1;
    for (let k = 0; k < 8; k++) {
      const a = randomId(r), d = bfsFrom(size, a);
      for (let m = 0; m < 14; m++) {
        const b = m < 4 ? Math.min(idLimit() - 1, a + r.int(1, 900)) : randomId(r); if (a === b || d[b] < 0) continue;     // the first few are close, the rest anywhere
        const rt = routeScaled(a, b); let prev = a; for (const x of rt) { expect(linksOf(prev).includes(x), `hop ${prev}->${x}`).toBe(true); prev = x; } expect(prev).toBe(b);
        const far = sectorGap(a, b) > HIERARCHICAL_GAP;
        if (!far) { near++; expect(rt.length, `${a}->${b}`).toBe(d[b]); } else { hier++; if (rt.length === d[b]) hierExact++; worst = Math.max(worst, rt.length / d[b]); expect(rt.length).toBeGreaterThanOrEqual(d[b]); }
      }
    }
    console.log(`ROUTES 100k: near exact ${near}, hierarchical ${hierExact}/${hier} exact, worst ratio ${worst.toFixed(3)}`);
    expect(hier).toBeGreaterThan(30); expect(hierExact / hier, 'far pairs exactly shortest').toBeGreaterThanOrEqual(0.9); expect(worst, 'worst ratio to BFS').toBeLessThanOrEqual(1.05);
  }, 300_000);
});
function sectorGap(a: number, b: number): number {
  const ba = sectorBounds(sectorOf(a)), bb = sectorBounds(sectorOf(b)); return Math.max(Math.abs(ba.x0 - bb.x0), Math.abs(ba.y0 - bb.y0)) / 1600;
}

/** Plots `from` -> `to` the way the game does, call by call, checking the work of every call. Returns the finished plan and the largest call. */
function plotInSlices(from: number, to: number) {
  const plan = plotRoute(from, to); let calls = 1, worstCall = Math.max(plan.lastExpanded, 0), plotCall = plan.lastExpanded;
  while (plan.plotting) { extendRoute(plan); calls++; worstCall = Math.max(worstCall, plan.lastExpanded); }
  return { plan, calls, worstCall, plotCall };
}
/** A whole-galaxy crossing on the gate network (ISL-145) takes about one trunk per sector crossed plus the hops to and from the hubs. */
const MIN_CROSSING: Record<number, number> = { 100_000: 25, 1_000_000: 150 }, MIN_CROSSING_EST: Record<number, number> = { 100_000: 25, 1_000_000: 100 };
describe('routes at 100,000 and 1,000,000 systems: bounded work per call (ISL-117)', () => {
  // The work of one planning call is a fixed constant, the same at every size and for every route length: a deterministic bound, not a clock.
  for (const size of [100_000, 1_000_000]) {
    it(`${size}: a crossing of the whole galaxy is plotted in calls of at most ${SLICE_NODES} nodes, every hop is a lane, and it reaches the far end`, () => {
      setGalaxySize(size); const home = homeSystemId(); const far = farthestSector() * SECTOR_SYSTEMS + 5;
      const first = plotRoute(home, far);
      expect(first.plotting, 'the first call has not resolved a crossing').toBe(true); expect(first.lastExpanded, 'nodes expanded by the plotting call').toBeLessThanOrEqual(SLICE_NODES);
      expect(routeJumps(home, far), 'the estimate needs no search').toBeGreaterThan(MIN_CROSSING_EST[size]); expect(route(home, far), 'route() never does a far plot in one call').toEqual([]);
      const { plan, calls, worstCall } = plotInSlices(home, far); const rt = plan.path;
      let prev = home; for (const x of rt) { expect(linksOf(prev).includes(x), `hop ${prev}->${x}`).toBe(true); prev = x; } expect(prev).toBe(far);
      expect(worstCall, 'nodes expanded by the largest call').toBeLessThanOrEqual(SLICE_NODES); expect(rt.length).toBeGreaterThan(MIN_CROSSING[size]);
      expect(calls).toBeGreaterThan(Math.floor(plan.expanded / SLICE_NODES));
      expect(generatedSectors(), 'route planning builds no systems').toBeLessThanOrEqual(2);
      console.log(`ROUTE ${size}: ${rt.length} jumps (estimate ${routeEstimate(plotRoute(home, far))}) in ${calls} calls, ${plan.expanded} nodes in all, largest call ${worstCall} nodes, plotting call ${first.lastExpanded} nodes`);
    }, 300_000);
  }
  it('counts real operations: heap pops (duplicates included) and read-back steps in every call stay within the budget, and the reported work covers the pops', () => {
    for (const size of [100_000, 1_000_000]) {
      setGalaxySize(size); const home = homeSystemId(), far = farthestSector() * SECTOR_SYSTEMS + 5;
      let p0 = heapPops(); const plan = plotRoute(home, far); let worst = heapPops() - p0; expect(plan.lastExpanded).toBeGreaterThanOrEqual(heapPops() - p0);
      while (plan.plotting) { p0 = heapPops(); extendRoute(plan); const pops = heapPops() - p0; worst = Math.max(worst, pops); expect(pops, 'pops in one call').toBeLessThanOrEqual(plan.lastExpanded); expect(plan.lastExpanded).toBeLessThanOrEqual(SLICE_NODES); }
      expect(worst).toBeLessThanOrEqual(SLICE_NODES);
    }
  }, 300_000);
  it('a far crossing keeps a bounded, non-empty set of systems to take danger from (fleet hauling), all of them real systems', () => {
    setGalaxySize(1_000_000); const home = homeSystemId(), far = farthestSector() * SECTOR_SYSTEMS + 5;
    const s = sampleRoute(home, far); expect(s.length).toBeGreaterThan(3); expect(s.length).toBeLessThanOrEqual(10); expect(s).toContain(home); expect(s).toContain(far);
    expect(s.some(id => securityOf(id) < 1), 'some sampled system carries risk').toBe(true);
  }, 60_000);
  it('near routes (within 4 sectors) plot in the same bounded calls and are exact; the estimate before plotting ends is within a factor of two', () => {
    setGalaxySize(1_000_000); const home = homeSystemId(), r = new RNG('near1m');
    for (let i = 0; i < 6; i++) { const to = Math.min(idLimit() - 1, home + r.int(5, 900)); if (!isFarRoute(home, to) && to !== home) { const { plan, worstCall } = plotInSlices(home, to); expect(worstCall).toBeLessThanOrEqual(SLICE_NODES); expect(plan.path.length).toBeGreaterThan(0); } }
    const far = farthestSector() * SECTOR_SYSTEMS + 5, p = plotInSlices(home, far).plan; const est = routeEstimate(plotRoute(home, far));
    expect(est / p.path.length, 'coarse estimate against the real jump count').toBeGreaterThan(0.5); expect(est / p.path.length).toBeLessThan(2);
  }, 120_000);
  it('planFor keeps one plan per target, advances it a slice per ask, and drops hops as the ship flies them', () => {
    setGalaxySize(1_000_000); const home = homeSystemId(), far = farthestSector() * SECTOR_SYSTEMS + 5;
    let p = planFor(home, far); const same = planFor(home, far); expect(same).toBe(p); let asks = 2; while (p.plotting && asks < 5000) { planFor(home, far); asks++; }
    expect(p.plotting).toBe(false); expect(asks, 'one slice per ask').toBeGreaterThan(20); const second = p.path[1], n = p.path.length;
    const q = planFor(second, far); expect(q).toBe(p); expect(q.path.length).toBe(n - 2); expect(q.from).toBe(second);
  }, 120_000);
});
describe('routes at 1,000,000 systems', () => {
  it('the coarse level is a chain of 4-adjacent sectors between the two ends', () => {
    setGalaxySize(1_000_000); const e = farthestSector(), s0 = sectorOf(homeSystemId()); const chain = sectorRoute(s0, e); expect(chain[0]).toBe(s0); expect(chain[chain.length - 1]).toBe(e);
    for (let i = 1; i < chain.length; i++) expect(neighbourSectors(chain[i - 1], false)).toContain(chain[i]);
    const reg = sectorsOfRegion(regionOfSector(s0)); expect(reg.length).toBeGreaterThan(0);
    expect(regionCentreX(regionOfSector(s0))).toBeTypeOf('number'); expect(regionCentreY(regionOfSector(s0))).toBeTypeOf('number'); expect(sectorAtPoint(0, 0)).toBeGreaterThanOrEqual(0);
  });
});

describe('a long game at 1,000,000 systems stays small (cost follows what the player did)', () => {
  it('a 400-jump soak with war work: bounded caches, and a save of well under 100 KB holding only deltas', () => {
    setGalaxySize(1_000_000); const home = homeSystemId(); newPlayer('Long', home); P.lastTick = gameDay();
    // A tour of random systems in the sectors along the way to the far end, a few per sector, until 400 jumps. On the gate network (ISL-145)
    // a trunk crosses a sector a jump, so a straight 400-jump run would cover four times the ground the lane network's did (~100 sectors);
    // the tour keeps the ground about what it was and still visits mostly new systems.
    const r = new RNG('soak1m'), chain = sectorRoute(sectorOf(home), farthestSector()), path: number[] = [];
    for (let k = 0, from = home; path.length < 400; k++) { const to = chain[Math.min(chain.length - 1, Math.floor(k / 3))] * SECTOR_SYSTEMS + r.int(0, SECTOR_SYSTEMS - 1); path.push(...routeScaled(from, to)); from = to; }
    path.length = 400; let at = home; let jumps = 0; const t0 = performance.now(); let worst = 0;
    for (const hop of path) {
      const t = performance.now(); at = hop; P.sys = at; if (!P.visited.includes(at)) P.visited.push(at); systemDetail(at); jumps++;
      if (jumps % 4 === 0) { advanceGameDays(1); syncWorld(); }
      const cl = claimants(at); if (cl && cl.length > 1) applyWarEffort(at, cl[1], 10);
      worst = Math.max(worst, performance.now() - t);
    }
    for (let d = 0; d < 100; d++) { advanceGameDays(1); syncWorld(); }
    const bytes = JSON.stringify(P).length;
    console.log(`SAVE 1M, ${jumps} jumps, day ${gameDay()}: ${bytes} bytes, ${P.visited.length} visited, ${Object.keys(P.diff.strength).length} control values, ${Object.keys(P.diff.owner).length} owner overrides, ${generatedSectors()} sectors cached, slowest jump ${worst.toFixed(0)} ms, total ${(performance.now() - t0).toFixed(0)} ms`);
    expect(jumps).toBe(400); expect(bytes).toBeLessThan(100_000); expect(generatedSectors()).toBeLessThanOrEqual(100);
  }, 300_000);
});

describe('the sector index costs nothing to start and nothing per sector (ISL-84 review)', () => {
  it('a sector is a pure function of its grid cell: a start-up of the same fixed work and no stored cells at 100k, 1M, 10M, 100M and 1B systems', () => {
    for (const systems of [100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000]) {
      const t0 = performance.now(); const p = probeRealGrid(systems); const ms = performance.now() - t0;
      expect(p.stored, `${systems}: cells stored at start-up`).toBe(0); expect(ms, `${systems}: start-up ms`).toBeLessThan(400);
      // a lookup costs the cell looked at (and its 8 neighbours), never the grid: ten thousand spread-out lookups store at most ten thousand cells' worth, in a bounded cache
      let hits = 0; for (let i = 0; i < 2000; i++) if (p.cellAt((i * 7919) % p.gw, (i * 104729) % p.gw)) hits++;
      expect(hits).toBeGreaterThan(0);
    }
  });
  it('the count of sectors is within 6% of the nominal one and they form one 4-connected piece, at 100k, 1M and 10M systems (test-only full scans)', () => {
    for (const systems of [100_000, 1_000_000, 10_000_000]) {
      const p = probeRealGrid(systems), gw = p.gw; const seen = new Uint8Array(gw * gw); let count = 0, start = -1;
      for (let gy = 0; gy < gw; gy++) for (let gx = 0; gx < gw; gx++) if (p.cellAt(gx, gy)) { count++; if (start < 0 && gx === (gw - 1) / 2 && gy === (gw - 1) / 2) start = gy * gw + gx; }
      if (start < 0) start = ((gw - 1) / 2) * gw + (gw - 1) / 2;
      expect(count / (systems / SECTOR_SYSTEMS), `${systems}: sectors against nominal`).toBeGreaterThan(0.94); expect(count / (systems / SECTOR_SYSTEMS)).toBeLessThan(1.06);
      const q = [start]; seen[start] = 1; let n = 0;
      for (let i = 0; i < q.length; i++) { n++; const k = q[i], x = k % gw, y = (k - x) / gw; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gw) continue; const m = ny * gw + nx; if (!seen[m] && p.cellAt(nx, ny)) { seen[m] = 1; q.push(m); } } }
      expect(n, `${systems}: sectors reachable from the centre`).toBe(count);
    }
  }, 120_000);
  it('a new 1M game builds no per-sector structure before a lookup: time to the first lookup is small and the caches are empty', () => {
    const t0 = performance.now(); setGalaxySize(1_000_000); const home = homeSystemId(); expect(systemAt(home)).toBeDefined();
    expect(performance.now() - t0).toBeLessThan(1500); expect(generatedSectors()).toBeLessThanOrEqual(2);
  });
  it('cell lookups agree with the sector index, the map window holds every sector, and the home cell is a sector', () => {
    setGalaxySize(1_000_000); const { gw, gh } = sectorGrid(); const e = mapExtent(); let hits = 0;
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const si = cellAt(gx, gy); if (si < 0) continue; hits++; expect(cellX(si)).toBe(gx); expect(cellY(si)).toBe(gy);
      const b = sectorBounds(si); expect(Math.max(Math.abs(b.x0), Math.abs(b.x1), Math.abs(b.y0), Math.abs(b.y1))).toBeLessThanOrEqual(e + 1e-6);
    }
    expect(hits).toBeGreaterThan(9000); expect(sectorAtPoint(storyCentre().x, storyCentre().y)).toBeGreaterThanOrEqual(0);
  });
  it('a whole-galaxy view samples a bounded number of cells, on a stride that does not move when the view pans', () => {
    setGalaxySize(1_000_000); const e = mapExtent(); const out: number[] = [];
    expect(sectorsInRect(-e, -e, e, e, out, 2400).length).toBeLessThanOrEqual(2400); expect(out.length).toBeGreaterThan(300);
    const a = new Set(sectorsInRect(-e, -e, e, e, [], 2400)), b = sectorsInRect(-e * 0.9, -e * 0.9, e * 0.9, e * 0.9, [], 2400);
    expect(b.filter(si => a.has(si)).length / b.length, 'sampled cells shared between two nearby views').toBeGreaterThan(0.5);
  });
});
