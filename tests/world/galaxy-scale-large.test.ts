// Galaxies beyond 10,000 systems (ISL-84): the 100,000 "Expanse" and the 1,000,000 "Milky Way". The design rule under test: cost scales with
// what the player has visited or changed, never with the size of the galaxy, so each check here touches a bounded part of a 1M galaxy.
import { describe, it, expect, afterEach } from 'vitest';
import { hashStr, RNG } from '../../src/core/util';
import { galaxy, route, systemDetail } from '../../src/sim/game/galaxy';
import {
  GALAXY_SIZES, LEGACY_SIZE, MAX_LANE_REAL, SECTOR_SYSTEMS, armCount, armName, armOfRegion, armOfSector, armSectorCount, coarseOwner, generatedSectors, homeSystemId, isRealShape,
  linksOf, mapExtent, neighbourSectors, regionCount, regionName, regionOfSector, sectorBounds, sectorCount, sectorName, sectorOf, sectorRoute, sectorSummary, sectorSystems,
  sectorsOfRegion, setGalaxySize, buildRows, sectorsInRect, sectorGrid, cellAt, cellX, cellY, storyPool, systemAt, systemName, regionSummary, regionCentreX, regionCentreY, sectorAtPoint, LY_PER_UNIT, unitsToLy, discRadiusUnits, storyCentre,
} from '../../src/sim/game/galaxyScale';
import { BASE_NAMES, NAME_SPACE, uniqueBaseName, uniqueSystemName } from '../../src/sim/game/galaxyNames';
import { densityAt, homePoint, shapeFor } from '../../src/sim/game/galaxyShape';
import { newPlayer, P } from '../../src/sim/game/state';
import { claimants, applyWarEffort } from '../../src/sim/game/war';
import { advanceGameDays, gameDay } from '../../src/sim/clock';
import { syncWorld } from '../../src/sim/game/worldTick';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setGalaxySize(LEGACY_SIZE); });

/** Digest of every system of a galaxy: identity, position, owner, lanes, minors, seed, star. */
function fingerprint(): string {
  const g = galaxy(); const rows: unknown[] = [];
  for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push([x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.links, x.minors, x.seed, x.danger, x.tech, x.capital ?? 0, x.star]); }
  return String(hashStr(JSON.stringify(rows)));
}

describe('sizes', () => {
  it('adds the Expanse (100,000) and the Milky Way (1,000,000) to the four existing sizes', () => {
    expect([...GALAXY_SIZES]).toEqual([180, 600, 2000, 10000, 100000, 1000000]);
    for (const n of GALAXY_SIZES) expect(isRealShape(n)).toBe(n > 10000);
  });
  it('existing sizes reproduce exactly: digests taken from main (babfb53) before this work', () => {
    // Taken with the same functions on the unmodified generator. The 600, 2,000 and 10,000 galaxies, their sector and region summaries, their
    // home system and three cross-galaxy routes must not change by a bit.
    const want: Record<number, [string, string, number, string]> = { 600: ['1351362010', '87532386', 552, '67054736'], 2000: ['3302739204', '781316221', 1035, '2918175856'], 10000: ['4019113876', '1116121089', 5066, '2656076653'] };
    for (const size of [600, 2000, 10000] as const) {
      setGalaxySize(size); const sums: unknown[] = [];
      for (let s = 0; s < sectorCount(); s++) sums.push(sectorSummary(s, 40), sectorName(s));
      for (let r = 0; r < regionCount(); r++) sums.push(regionSummary(r, 40), regionName(r));
      const routes = [[0, size - 1], [homeSystemId(), size / 2], [5, size - 7]].map(([a, b]) => route(a, b));
      expect([fingerprint(), String(hashStr(JSON.stringify(sums))), homeSystemId(), String(hashStr(JSON.stringify(routes)))], `size ${size}`).toEqual(want[size]);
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
    const s = new Set<string>(); for (let i = 0; i < sectorCount(); i++) s.add(sectorName(i)); expect(s.size).toBe(sectorCount());
    const r = new Set<string>(); for (let i = 0; i < regionCount(); i++) r.add(regionName(i)); expect(r.size).toBe(regionCount());
    expect(BASE_NAMES).toBeGreaterThan(sectorCount()); expect(uniqueBaseName('a', 5)).not.toBe(uniqueBaseName('a', 6));
  });
  it('systemName in a real-shaped galaxy is what the sector generator uses', () => {
    setGalaxySize(100000); for (const id of [0, 54417, 99999]) expect(systemAt(id)!.name).toBe(systemName(id));
  });
});

describe.each([100000, 1000000] as const)('a %i-system galaxy', size => {
  it('has the size, a connected real-shaped sector grid, and bounded start-up work', () => {
    const t0 = performance.now(); setGalaxySize(size); const home = homeSystemId(); const g = galaxy();
    expect(g.length).toBe(size); expect(sectorCount()).toBe(size / SECTOR_SYSTEMS); expect(g[size]).toBeUndefined(); expect(g[-1]).toBeUndefined();
    expect(g[home].faction).toBe('concord'); expect(g[home].capital).toBe(true);
    expect(performance.now() - t0, 'time to the home system').toBeLessThan(2500);
    expect(generatedSectors(), 'sectors built to start').toBeLessThanOrEqual(2);
    // every sector reachable from sector 0 by 4-neighbour steps (the generator links every 4-adjacent pair)
    const seen = new Uint8Array(sectorCount()); const q = [0]; seen[0] = 1; let n = 1;
    for (let i = 0; i < q.length; i++) for (const m of neighbourSectors(q[i], false)) if (!seen[m]) { seen[m] = 1; n++; q.push(m); }
    expect(n).toBe(sectorCount());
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
    const si = sectorCount() >> 1; expect(armOfSector(si)).toBe(armOfRegion(regionOfSector(si)));
  });
  it('light-year coordinates: a fixed scale, so the Milky Way spans about 100,000 ly and a lane is a believable jump', () => {
    expect(unitsToLy(1)).toBe(LY_PER_UNIT); setGalaxySize(size);
    const sys = sectorSystems(sectorOf(homeSystemId())); const lane = sys.flatMap(s => s.links.map(l => Math.hypot(s.x - systemAt(l)!.x, s.y - systemAt(l)!.y)));
    const mean = lane.reduce((a, b) => a + b, 0) / lane.length; expect(unitsToLy(mean)).toBeGreaterThan(30); expect(unitsToLy(mean)).toBeLessThan(120);
    if (size === 1_000_000) { const d = unitsToLy(2 * mapExtent()); expect(d).toBeGreaterThan(90_000); expect(d).toBeLessThan(160_000); }
  });
  it('is deterministic whatever order sectors are generated in', () => {
    setGalaxySize(size); const ids = [0, 777, size - 1, size >> 1, 31337]; const a = ids.map(i => JSON.stringify(galaxy()[i]));
    setGalaxySize(LEGACY_SIZE); setGalaxySize(size); const b = [...ids].reverse().map(i => JSON.stringify(galaxy()[i])).reverse(); expect(b).toEqual(a);
  });
  it('lanes are symmetric, never longer than MAX_LANE_REAL, and systems keep their distance, across sampled sectors including borders', () => {
    setGalaxySize(size); const r = new RNG('lanes' + size); let max = 0;
    for (let k = 0; k < 60; k++) {
      const si = r.int(0, sectorCount() - 1);
      for (const s of sectorSystems(si)) for (const l of s.links) {
        const o = systemAt(l)!; expect(o.links.includes(s.id), `${s.id}<->${l}`).toBe(true); expect(l).not.toBe(s.id);
        max = Math.max(max, Math.hypot(s.x - o.x, s.y - o.y));
      }
      const sys = sectorSystems(si); for (const ni of neighbourSectors(si).slice(0, 3)) for (const a of sys.slice(0, 20)) for (const b of sectorSystems(ni)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(40);
    }
    expect(max).toBeLessThanOrEqual(MAX_LANE_REAL);
  });
  it('every border between 4-adjacent sectors has a lane (so the galaxy is one connected piece)', () => {
    setGalaxySize(size); const r = new RNG('border' + size);
    for (let k = 0; k < 150; k++) {
      const si = r.int(0, sectorCount() - 1); const ns = neighbourSectors(si, false); const ni = ns[r.int(0, ns.length - 1)];
      const cross = sectorSystems(si).some(s => s.links.some(l => sectorOf(l) === ni)); expect(cross, `sectors ${si} and ${ni}`).toBe(true);
    }
  });
  it('territory is coherent: every region has a ruler and the 26 powers recur in permuted copies, not thousands of Concords', () => {
    setGalaxySize(size); const r = new RNG('terr' + size); const dominant = new Set<string>(); let withHome = 0;
    for (let k = 0; k < 40; k++) { const s = sectorSummary(r.int(0, sectorCount() - 1), 10); dominant.add(s.dominant); if (s.byFaction.concord) withHome++; expect(Object.values(s.byFaction).reduce((a, b) => a + b, 0)).toBe(100); }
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
    expect(JSON.stringify(systemDetail(size - 1).bodies.map(b => b.id))).toBe(JSON.stringify(systemDetail(size - 1).bodies.map(b => b.id)));
  });
});

/** Plain breadth-first search over every lane of a 100,000-system galaxy (the whole graph is built: this is the reference, not the product). */
function bfsFrom(size: number, src: number): Int32Array {
  const d = new Int32Array(size).fill(-1); d[src] = 0; const q = [src];
  for (let i = 0; i < q.length; i++) { const c = q[i]; for (const n of linksOf(c)) if (d[n] < 0) { d[n] = d[c] + 1; q.push(n); } }
  return d;
}
describe('routes at 100,000 systems match breadth-first search', () => {
  it('the galaxy is connected, nearby routes are exactly shortest, and far routes (hierarchical) are valid and near shortest', () => {
    const size = 100000; setGalaxySize(size);
    const d0 = bfsFrom(size, 0); expect(d0.every(x => x >= 0), 'every system reachable from system 0').toBe(true);
    const r = new RNG('route100k'); let hier = 0, hierExact = 0, near = 0, worst = 1;
    for (let k = 0; k < 8; k++) {
      const a = r.int(0, size - 1), d = bfsFrom(size, a);
      for (let m = 0; m < 14; m++) {
        const b = m < 4 ? Math.min(size - 1, a + r.int(1, 900)) : r.int(0, size - 1); if (a === b) continue;     // the first few are close, the rest anywhere
        const rt = route(a, b); let prev = a; for (const x of rt) { expect(linksOf(prev).includes(x), `hop ${prev}->${x}`).toBe(true); prev = x; } expect(prev).toBe(b);
        const far = sectorGap(a, b) > 4;
        if (!far) { near++; expect(rt.length, `${a}->${b}`).toBe(d[b]); } else { hier++; if (rt.length === d[b]) hierExact++; worst = Math.max(worst, rt.length / d[b]); expect(rt.length).toBeGreaterThanOrEqual(d[b]); }
      }
    }
    console.log(`ROUTES 100k: near exact ${near}, hierarchical ${hierExact}/${hier} exact, worst ratio ${worst.toFixed(3)}`);
    expect(hier).toBeGreaterThan(30); expect(hierExact / hier).toBeGreaterThan(0.85); expect(worst).toBeLessThan(1.06);
  }, 300_000);
});
function sectorGap(a: number, b: number): number {
  const ba = sectorBounds(sectorOf(a)), bb = sectorBounds(sectorOf(b)); return Math.max(Math.abs(ba.x0 - bb.x0), Math.abs(ba.y0 - bb.y0)) / 1600;
}

describe('routes at 1,000,000 systems', () => {
  it('a crossing of the whole galaxy plans in a second or two from a few hundred sectors, and every hop is a lane', () => {
    setGalaxySize(1_000_000); const home = homeSystemId(); const far = 999_999;
    const t0 = performance.now(); const rt = route(home, far); const ms = performance.now() - t0;
    let prev = home; for (const x of rt) { expect(linksOf(prev).includes(x)).toBe(true); prev = x; } expect(prev).toBe(far);
    expect(rt.length).toBeGreaterThan(800); expect(ms, 'planning ms').toBeLessThan(6000);
    expect(generatedSectors(), 'route planning builds no systems').toBeLessThanOrEqual(2);
    console.log(`ROUTE 1M: ${rt.length} jumps in ${ms.toFixed(0)} ms`);
  }, 120_000);
  it('the coarse level is a chain of 4-adjacent sectors between the two ends', () => {
    setGalaxySize(1_000_000); const chain = sectorRoute(0, sectorCount() - 1); expect(chain[0]).toBe(0); expect(chain[chain.length - 1]).toBe(sectorCount() - 1);
    for (let i = 1; i < chain.length; i++) expect(neighbourSectors(chain[i - 1], false)).toContain(chain[i]);
    const reg = sectorsOfRegion(regionOfSector(0)); expect(reg.length).toBeGreaterThan(0);
    expect(regionCentreX(0)).toBeTypeOf('number'); expect(regionCentreY(0)).toBeTypeOf('number'); expect(sectorAtPoint(0, 0)).toBeGreaterThanOrEqual(0);
  });
});

describe('a long game at 1,000,000 systems stays small (cost follows what the player did)', () => {
  it('a 400-jump soak with war work: bounded caches, and a save of well under 100 KB holding only deltas', () => {
    setGalaxySize(1_000_000); const home = homeSystemId(); newPlayer('Long', home); P.lastTick = gameDay();
    let at = home; const path = route(at, 999_999).slice(0, 400); let jumps = 0; const t0 = performance.now(); let worst = 0;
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

describe('the sector grid costs the rows, not the sectors (ISL-84 review)', () => {
  const build = (systems: number) => {
    const sectors = systems / SECTOR_SYSTEMS, gw = 2 * (Math.ceil(Math.sqrt(sectors / Math.PI) * 1.9) + 2) + 1, sh = shapeFor(1600 * Math.sqrt(sectors / Math.PI) * 0.8);
    return { sectors, gw, t: buildRows(sectors, gw, gw, sh, homePoint(sh)) };
  };
  it('holds exactly the sectors asked for, in one 4-connected piece, at 100k, 1M, 10M and 100M systems', () => {
    for (const systems of [100_000, 1_000_000, 10_000_000, 100_000_000]) {
      const { sectors, gw, t } = build(systems); expect(t.start[gw]).toBe(sectors);
      // flood fill over the runs (test-only: the product never walks them all)
      const at = (gx: number, gy: number): boolean => { const r = t.runs[gy]; if (!r || gx < 0 || gx >= gw) return false; for (let k = 0; k < r.length; k += 2) if (gx >= r[k] && gx <= r[k + 1]) return true; return false; };
      const mid = (gw - 1) >> 1; const seen = new Set<number>([mid * gw + mid]); const q = [mid * gw + mid];
      for (let i = 0; i < q.length; i++) { const k = q[i], x = k % gw, y = (k - x) / gw; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = (y + dy) * gw + x + dx; if (at(x + dx, y + dy) && !seen.has(n)) { seen.add(n); q.push(n); } } }
      expect(seen.size, `${systems} systems: sectors reachable from the centre`).toBe(sectors);
    }
  });
  it('stores a handful of runs per row and nothing per sector: memory follows the square root of the galaxy', () => {
    const small = build(1_000_000), big = build(100_000_000);   // 100x the sectors
    const ints = (t: { runs: Int32Array[] }) => t.runs.reduce((n, r) => n + r.length, 0);
    expect(ints(small.t)).toBeLessThan(small.gw * 12); expect(ints(big.t)).toBeLessThan(big.gw * 12);
    expect(ints(big.t) / ints(small.t), 'stored ints grow ~10x for 100x the sectors').toBeLessThan(14);
  });
  it('start-up work (rows scanned) grows ~10x for 100x the galaxy, not 100x', () => {
    build(1_000_000); const t0 = performance.now(); build(1_000_000); const a = performance.now() - t0;
    const t1 = performance.now(); build(100_000_000); const b = performance.now() - t1;
    expect(b / a, `1M ${a.toFixed(0)} ms, 100M ${b.toFixed(0)} ms`).toBeLessThan(30);
  });
  it('a new 1M game builds no per-sector structure before a lookup: time to the first lookup is small and the caches are empty', () => {
    const t0 = performance.now(); setGalaxySize(1_000_000); const home = homeSystemId(); expect(systemAt(home)).toBeDefined();
    expect(performance.now() - t0).toBeLessThan(1500); expect(generatedSectors()).toBeLessThanOrEqual(2);
  });
  it('cell lookups agree with the sector order, and the home cell is always a sector', () => {
    setGalaxySize(1_000_000); const n = sectorCount();
    for (let si = 0; si < n; si += 37) expect(cellAt(cellX(si), cellY(si))).toBe(si);
    const { gw, gh } = sectorGrid(); let hits = 0; for (let gy = 0; gy < gh; gy += 3) for (let gx = 0; gx < gw; gx += 3) { const si = cellAt(gx, gy); if (si >= 0) { hits++; expect(cellX(si)).toBe(gx); expect(cellY(si)).toBe(gy); } }
    expect(hits).toBeGreaterThan(100); expect(sectorAtPoint(storyCentre().x, storyCentre().y)).toBeGreaterThanOrEqual(0);
  });
  it('a whole-galaxy view samples a bounded number of cells, on a stride that does not move when the view pans', () => {
    setGalaxySize(1_000_000); const e = mapExtent(); const out: number[] = [];
    expect(sectorsInRect(-e, -e, e, e, out, 2400).length).toBeLessThanOrEqual(2400); expect(out.length).toBeGreaterThan(300);
    const a = new Set(sectorsInRect(-e, -e, e, e, [], 2400)), b = sectorsInRect(-e * 0.9, -e * 0.9, e * 0.9, e * 0.9, [], 2400);
    expect(b.filter(si => a.has(si)).length / b.length, 'sampled cells shared between two nearby views').toBeGreaterThan(0.5);
  });
});
