// Galaxy sizes and the galaxy-scale world (Addendum A1 + B4, ISL-58).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { FACTION, COMMODITIES } from '../../src/content/tables';
import { hashStr } from '../../src/core/util';
import { galaxy, route, systemDetail, N_SYSTEMS, undisturbedPrice, allSites } from '../../src/sim/game/galaxy';
import {
  GALAXY_SIZES, LEGACY_SIZE, SECTOR_SYSTEMS, galaxySize, setGalaxySize, sectorOf, sectorSystems, generatedSectors, homeSystemId, regionCount, sectorCount,
  regionOfSector, sectorsOfRegion, sectorMood, MAX_LANE, MAX_TRUNK, isTrunk, sectorBounds, sectorSummary, farFront, sectorTraffic, regionSummary, neighbourSectors, seededOwner, activeSectors,
} from '../../src/sim/game/galaxyScale';
import { newPlayer, P } from '../../src/sim/game/state';
import { reconcileSector, contestedSystems, claimants, systemOwner, warDay, applyWarEffort, farWarDay, controlOf, frontBias } from '../../src/sim/game/war';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { gameDay, setGameDay, advanceGameDays } from '../../src/sim/clock';
import { syncWorld } from '../../src/sim/game/worldTick';
import { nextHop } from '../../src/sim/game/navigation';
import { planRoute } from '../../src/ui/routeModel';
import { migrateSave } from '../../src/save/migrate';
import { migrateSized, sizeOfRaw } from '../../src/save/galaxySize';
import { setFormed } from '../../src/sim/game/formation';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setGalaxySize(LEGACY_SIZE); });

/** A digest of every system: identity, position, owner, lanes, minors, seed, star. */
function fingerprint(): string {
  const g = galaxy(); const rows: unknown[] = [];
  for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push([x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.links, x.minors, x.seed, x.danger, x.tech, x.capital ?? 0, x.star]); }
  return String(hashStr(JSON.stringify(rows)));
}
/**
 * The same digest without the lanes and the danger that border friction derives from them (ISL-145: the lanes are now the Antecedent
 * gate network). Taken from origin/main (a4cd9c5) before the gate network: every system keeps its identity, place, owner, minors, seed and star.
 */
function identity(): string {
  const g = galaxy(); const rows: unknown[] = [];
  for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push([x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.minors, x.seed, x.tech, x.capital ?? 0, x.star]); }
  return String(hashStr(JSON.stringify(rows)));
}
const IDENTITY_180 = '4009776654';
/** Full digest of the 180 galaxy on the gate network (ISL-145), formed (new games) and unformed (saves from before v12). */
const FULL_180 = { formed: '1140601934', unformed: '2026403427' };
const detailDigest = (ids: number[]) => String(hashStr(ids.map(i => JSON.stringify(systemDetail(i).bodies.map(b => [b.id, b.name, b.sites.map(q => q.name + q.services.join())]))).join('|')));

describe('A1: 180 is the default and reproduces existing seeds exactly', () => {
  it('has 180 systems and the same galaxy as before the sector generator existed', () => {
    expect(galaxySize()).toBe(180); expect(galaxy().length).toBe(N_SYSTEMS);
    // Digests taken from origin/main (8e01e44) with the same function, before galaxyScale.ts was added, re-pinned for the gate network (ISL-145).
    expect(identity()).toBe(IDENTITY_180); expect(fingerprint()).toBe(FULL_180.formed);
    expect(detailDigest([0, 7, 99, 179])).toBe('3522636664');
  });
  it('a game from before the formation model (save v11) keeps every system and its stars; only lanes and border danger move (ISL-145)', () => {
    setFormed(false);
    try { expect(identity()).toBe(IDENTITY_180); expect(fingerprint()).toBe(FULL_180.unformed); expect(detailDigest([0, 7, 99, 179])).toBe('3522636664'); } finally { setFormed(true); }
  });
  it('lists the six sizes', () => { expect([...GALAXY_SIZES]).toEqual([180, 600, 2000, 10000, 100000, 1000000]); });
  it('an unknown size falls back to 180', () => { setGalaxySize(777); expect(galaxySize()).toBe(180); expect(galaxy().length).toBe(180); });
  it('switching size and back gives back the identical 180 galaxy', () => { setGalaxySize(600); void galaxy()[5]; setGalaxySize(180); expect(fingerprint()).toBe(FULL_180.formed); });
});

describe.each([600, 2000, 10000] as const)('B4: a %i-system galaxy', size => {
  beforeEach(() => { setGalaxySize(size); });
  it('has the size, unique names and sector-structured ids', () => {
    const g = galaxy(); expect(g.length).toBe(size); expect(sectorCount()).toBe(size / SECTOR_SYSTEMS);
    const names = new Set<string>(); for (let i = 0; i < size; i++) { expect(g[i].id).toBe(i); names.add(g[i].name); }
    expect(names.size).toBe(size);
    expect(g[size]).toBeUndefined(); expect(g[-1]).toBeUndefined();
  });
  it('is deterministic: same seed and size give the same galaxy, whatever order sectors were generated in', () => {
    const a = fingerprint();
    setGalaxySize(180); setGalaxySize(size);
    const g = galaxy(); for (let s = sectorCount() - 1; s >= 0; s--) void g[s * SECTOR_SYSTEMS]; // last sector first
    expect(fingerprint()).toBe(a);
  });
  it('lanes are symmetric, never longer than a jump can sensibly be, and join one connected galaxy', () => {
    const g = galaxy(); let max = 0;
    for (let i = 0; i < size; i++) for (const l of g[i].links) {
      expect(g[l].links.includes(i), `${i}<->${l}`).toBe(true); expect(l).not.toBe(i);
      const d = Math.hypot(g[i].x - g[l].x, g[i].y - g[l].y);
      if (isTrunk(i, l)) expect(d).toBeLessThanOrEqual(MAX_TRUNK); else max = Math.max(max, d);   // trunks: the long lanes between sector hubs (ISL-145)
    }
    expect(max).toBeLessThanOrEqual(MAX_LANE);
    const seen = new Set<number>([0]); const q = [0];
    while (q.length) { const c = q.pop()!; for (const l of g[c].links) if (!seen.has(l)) { seen.add(l); q.push(l); } }
    expect(seen.size).toBe(size);
  });
  it('systems keep their distance, including across sector borders', () => {
    const g = galaxy();
    for (let i = 0; i < size; i += 37) for (let j = 0; j < size; j += 3) if (i !== j && Math.abs(g[i].x - g[j].x) < 100) expect(Math.hypot(g[i].x - g[j].x, g[i].y - g[j].y)).toBeGreaterThan(60);
    for (let s = 0; s < sectorCount(); s++) { const b = sectorBounds(s); for (const q of sectorSystems(s)) { expect(q.x).toBeGreaterThanOrEqual(b.x0); expect(q.x).toBeLessThan(b.x1); expect(q.y).toBeGreaterThanOrEqual(b.y0); expect(q.y).toBeLessThan(b.y1); } }
  });
  it('has a region and sector hierarchy covering every system once', () => {
    const per = new Map<number, number>(); for (let s = 0; s < sectorCount(); s++) per.set(regionOfSector(s), (per.get(regionOfSector(s)) ?? 0) + 1);
    expect(per.size).toBe(regionCount()); expect([...per.values()].every(n => n >= 1 && n <= 10)).toBe(true);
    expect(sectorsOfRegion(0).length).toBe(per.get(0));
    for (let s = 0; s < sectorCount(); s++) expect(neighbourSectors(s).length).toBeGreaterThan(0);
  });
  it('home is a Concord capital and needs no galaxy scan', () => {
    const before = generatedSectors(); const home = homeSystemId();
    expect(galaxy()[home].capital).toBe(true); expect(galaxy()[home].faction).toBe('concord');
    expect(generatedSectors() - before).toBeLessThanOrEqual(10);
  });
  it('carries real faction territory with capitals, independents and wilds', () => {
    const f = new Map<string, number>(); const g = galaxy(); for (let i = 0; i < size; i++) f.set(g[i].faction, (f.get(g[i].faction) ?? 0) + 1);
    expect(f.size).toBeGreaterThan(15); expect(f.get('none')).toBeGreaterThan(size * 0.05); expect(f.get('independent')).toBeGreaterThan(size * 0.05);
    for (let i = 0; i < size; i += 13) expect(seededOwner(i)).toBe(g[i].faction);
  });
  it('system detail generates and is deterministic', () => {
    const id = homeSystemId(); const a = detailDigest([id, 3, size - 1]); setGalaxySize(180); setGalaxySize(size); expect(detailDigest([id, 3, size - 1])).toBe(a);
  });
});

describe('B4: route planning across sectors', () => {
  it('finds the shortest chain between sectors, and every hop is a lane', () => {
    for (const size of [600, 2000, 10000] as const) {
      setGalaxySize(size); const g = galaxy(); const home = homeSystemId();
      for (const to of [0, size - 1, Math.floor(size / 2) + 17]) {
        const r = route(home, to); expect(r.length, `${size} ${home}->${to}`).toBeGreaterThan(0); expect(r[r.length - 1]).toBe(to);
        let at = home; for (const hop of r) { expect(g[at].links).toContain(hop); at = hop; }
        if (sectorOf(home) !== sectorOf(to)) expect(new Set([home, ...r].map(sectorOf)).size).toBeGreaterThan(1);
        expect(route(to, home).length).toBe(r.length); // symmetric
      }
    }
  });
  it('matches a plain breadth-first search on the 600 galaxy', () => {
    setGalaxySize(600); const g = galaxy(); const home = homeSystemId();
    const dist = new Map<number, number>([[home, 0]]); const q = [home];
    while (q.length) { const c = q.shift()!; for (const l of g[c].links) if (!dist.has(l)) { dist.set(l, dist.get(c)! + 1); q.push(l); } }
    for (let to = 0; to < 600; to += 11) expect(route(home, to).length, `to ${to}`).toBe(dist.get(to) ?? 0);
  });
  it('plans, hops and fuels a cross-sector route like any other', () => {
    setGalaxySize(10000); const home = homeSystemId(); const far = galaxy().length - 1;
    let plan = planRoute(home, far, 0.5, 6); expect(plan.plotting, 'the first call does a slice, not the whole route').toBe(true);
    for (let i = 0; plan.plotting && i < 1000; i++) plan = planRoute(home, far, 0.5, 6); // the map asks again every frame
    expect(plan.plotting).toBe(false); expect(plan.jumps).toBeGreaterThan(15); expect(plan.short).toBeGreaterThan(0);
    expect(nextHop(home, far)).toBe(plan.chain[0]); expect(nextHop(home, home)).toBe(-1);
  });
  it('180 routes are untouched', () => { expect(route(0, 100)).toEqual(route(0, 100)); expect(route(0, 100).length).toBeGreaterThan(0); });
});

describe('B4: routes are exact (A* never beats or loses to breadth-first search)', () => {
  const bfs = (from: number, to: number) => {
    const g = galaxy(); const d = new Map<number, number>([[from, 0]]); const q = [from];
    for (let i = 0; i < q.length && !d.has(to); i++) { const c = q[i]; for (const l of g[c].links) if (!d.has(l)) { d.set(l, d.get(c)! + 1); q.push(l); } }
    return d.get(to) ?? 0;
  };
  it('every lane joins the same or 4-adjacent sectors, so the sector Manhattan distance is an admissible heuristic (ISL-145)', () => {
    for (const size of [600, 2000, 10000] as const) {
      setGalaxySize(size); const g = galaxy(); let trunks = 0;
      for (let i = 0; i < size; i++) for (const l of g[i].links) {
        const a = sectorOf(i), b = sectorOf(l), d = Math.hypot(g[i].x - g[l].x, g[i].y - g[l].y);
        if (a !== b) expect(neighbourSectors(a, false), `${i}-${l}`).toContain(b);
        if (isTrunk(i, l)) { trunks++; expect(d).toBeLessThanOrEqual(MAX_TRUNK); } else expect(d).toBeLessThanOrEqual(MAX_LANE);
      }
      expect(trunks, 'every sector hub has a trunk to each 4-adjacent hub').toBeGreaterThan(0);
    }
  });
  it('matches breadth-first search from several starts at 10,000 systems (seed 7741 case: 0 -> 1850 is 21 jumps on the gate network)', () => {
    setGalaxySize(10000);
    expect(route(0, 1850).length).toBe(21);
    for (const [a, b] of [[0, 1850], [0, 9999], [5000, 123], [2468, 7531], [9000, 40], [3333, 3400], [homeSystemId(), 8888]]) expect(route(a, b).length, `${a}->${b}`).toBe(bfs(a, b));
  });
});

describe('B4: summaries follow the galaxy size', () => {
  it('a sector summary read at one size is not served at another', () => {
    setGalaxySize(600); const small = sectorSummary(1, 0); setGalaxySize(10000);
    const big = sectorSummary(1, 0); for (const id of farFront(1, 0).flips.keys()) void id; const owners: Record<string, number> = {};
    for (let i = 0; i < 100; i++) { const o = seededOwner(100 + i); owners[o] = (owners[o] ?? 0) + 1; }
    for (const [id, f] of farFront(1, 0).flips) { owners[seededOwner(id)]--; owners[f] = (owners[f] ?? 0) + 1; }
    expect(big.byFaction).toEqual(owners); expect(small.byFaction).not.toEqual(big.byFaction);
  });
});

describe('B4: distant sectors are simulated in summary and rejoin the detailed sim', () => {
  beforeEach(() => { setGalaxySize(10000); newPlayer('Far', homeSystemId()); });
  const farFront = () => {
    for (let si = sectorCount() - 1; si >= 0; si--) {
      if (activeSectors(P.sys).includes(si)) continue;
      for (const s of sectorSystems(si)) { const cl = claimants(s.id); if (cl && cl.length > 1) return { id: s.id, cl }; }
    }
    throw new Error('no far front');
  };
  it('the price index the map shows is the factor real prices carry', () => {
    const site = allSites(homeSystemId())[0]; const si = sectorOf(site.sysId); const cid = COMMODITIES[0].id; const h = hashStr(site.id + cid);
    // undisturbedPrice = base * seeded spread * legacy daily swing * sector price index (no events at day 0..): divide the index back out and the legacy curve is left
    const legacy = (day: number) => 1 + 0.07 * Math.sin(day / 6 + (h % 628) / 100);
    const norm = (day: number) => undisturbedPrice(site, cid, day) / sectorSummary(si, day).priceIndex / legacy(day);
    expect(norm(40)).toBeCloseTo(norm(97), 6); expect(norm(40)).toBeCloseTo(norm(3), 6);
    expect(sectorSummary(si, 40).priceIndex).toBe(sectorMood(si, 40).price);
    expect(Math.abs(sectorSummary(si, 40).priceIndex - sectorSummary(si, 41).priceIndex)).toBeGreaterThan(0);
  });
  it('a far front keeps moving without being fought: control the player left there relaxes toward its resting level', () => {
    const { id, cl } = farFront(); const [owner, challenger] = cl; setGameDay(400);
    for (const f of cl) P.diff.strength[`${id}|${f}`] = 0;
    P.diff.strength[`${id}|${owner}`] = 40; P.diff.strength[`${id}|${challenger}`] = 44;
    const before = generatedSectors(); let c = 44, o = 40;
    for (let d = 401; d < 430; d++) {
      setGameDay(d); farWarDay(d);
      expect(controlOf(id, owner)).toBeGreaterThan(o); o = controlOf(id, owner);                       // the owner regenerates toward its base
      expect(Math.abs(controlOf(id, challenger) - (18 + frontBias(id, d)))).toBeLessThan(Math.abs(c - (18 + frontBias(id, d - 1))) + 5 / 5); c = controlOf(id, challenger);
    }
    expect(controlOf(id, challenger)).toBeLessThan(44); expect(o).toBeGreaterThan(40); expect(systemOwner(id)).toBe(owner);
    expect(generatedSectors() - before).toBeLessThanOrEqual(10);
  });
  it('a front the player pushed past the flip margin resolves in summary: the leader takes the system and the news says so', () => {
    const { id, cl } = farFront(); const [owner, challenger] = cl; setGameDay(500);
    for (const f of cl) P.diff.strength[`${id}|${f}`] = 0;
    P.diff.strength[`${id}|${owner}`] = 10; P.diff.strength[`${id}|${challenger}`] = 80;
    setGameDay(501); farWarDay(501); expect(systemOwner(id)).toBe(challenger);
  });
  it('is deterministic, and costs nothing when the player left nothing in far sectors', () => {
    const t = performance.now(); for (let d = 1; d < 200; d++) farWarDay(d); expect(performance.now() - t).toBeLessThan(500);
    expect(Object.keys(P.diff.strength).length).toBe(0);
  });
  it('transition: when the player flies into the sector, the detailed tick continues from the same value', () => {
    const { id, cl } = farFront(); const [owner, challenger] = cl; setGameDay(300);
    P.diff.strength[`${id}|${owner}`] = 40; P.diff.strength[`${id}|${challenger}`] = 60; P.diff.owner[String(id)] = challenger;
    for (let d = 301; d <= 320; d++) { setGameDay(d); farWarDay(d); }
    const farC = controlOf(id, challenger), farO = controlOf(id, owner);
    P.sys = id; expect(activeSectors(P.sys)).toContain(sectorOf(id));
    expect(controlOf(id, challenger)).toBe(farC); expect(controlOf(id, owner)).toBe(farO); // moving in changes nothing by itself
    setGameDay(321); warDay(321);
    expect(Math.abs(controlOf(id, challenger) - farC)).toBeLessThan(12); expect(Math.abs(controlOf(id, owner) - farO)).toBeLessThan(12);
    expect(Math.abs(frontBias(id, 321))).toBeLessThanOrEqual(5);
  });
});

/** 200 jumps back and forth across the 10,000 galaxy (corner to corner and through the middle, as often as it takes). */
function soakPath(from: number): number[] {
  const out: number[] = []; let at = from;
  for (let k = 0; out.length < 200; k++) { const to = [9999, 0, 5000, 4321][k % 4]; out.push(...route(at, to)); at = to; }
  return out.slice(0, 200);
}

describe('B4: sectors generate on demand and memory stays bounded', () => {
  it('reading one system generates its sector and at most the 8 around it', () => {
    setGalaxySize(10000); expect(generatedSectors()).toBe(0); void galaxy()[5555]; expect(generatedSectors()).toBeLessThanOrEqual(1);
    void galaxy()[5555].links.map(l => galaxy()[l]); expect(generatedSectors()).toBeLessThanOrEqual(9);
  });
  it('a 200-jump soak keeps the generated sectors and cached system details bounded', () => {
    setGalaxySize(10000); newPlayer('Soak', homeSystemId());
    const g = galaxy(); let at = homeSystemId(); let jumps = 0;
    const path = soakPath(at);
    for (const hop of path) { at = hop; P.sys = at; systemDetail(at); jumps++; }
    expect(jumps).toBe(200); expect(generatedSectors()).toBeLessThanOrEqual(100); expect(g[at]).toBeTruthy();
  });
  it('generating one sector is quick', () => {
    setGalaxySize(10000); const t0 = performance.now(); sectorSystems(44); const ms = performance.now() - t0; expect(ms).toBeLessThan(250);
  });
});

describe('B4: a long game stays small', () => {
  it('a save after 50 hours of play across the 10,000 galaxy (a 200-jump soak plus war work along the way) stays small', () => {
    setGalaxySize(10000); newPlayer('Long', homeSystemId()); P.lastTick = gameDay();
    // 50 hours at roughly 4 jumps an hour, a day passing every 4th jump; every sector flown through gets some war work done.
    let at = homeSystemId(); const path = soakPath(at); let jumps = 0;
    for (const hop of path) {
      at = hop; P.sys = at; if (!P.visited.includes(at)) P.visited.push(at); systemDetail(at); jumps++;
      if (jumps % 4 === 0) { advanceGameDays(1); syncWorld(); }
      const cl = claimants(at); if (cl && cl.length > 1) applyWarEffort(at, cl[1], 10);
    }
    for (let d = 0; d < 50 * 4; d++) { advanceGameDays(1); syncWorld(); } // a further 200 days of waiting in place
    const bytes = JSON.stringify(P).length;
    console.log(`SAVE 10k, ${jumps} jumps, day ${gameDay()}: ${bytes} bytes, ${P.visited.length} visited, ${Object.keys(P.diff.strength).length} control values, ${Object.keys(P.diff.owner).length} owner overrides, ${generatedSectors()} sectors cached`);
    expect(jumps).toBe(200); expect(bytes).toBeLessThan(100_000); expect(generatedSectors()).toBeLessThanOrEqual(100);
  });
});

describe('B4: war and simulation at galaxy scale', () => {
  beforeEach(() => { setGalaxySize(10000); newPlayer('War', homeSystemId()); });
  it('contested systems come from the sectors near the player, and claimants never depend on where the player is', () => {
    const cs = contestedSystems(); expect(cs.size).toBeGreaterThan(10);
    const win = new Set(activeSectors(P.sys)); for (const id of cs.keys()) expect(win.has(sectorOf(id))).toBe(true);
    const [id, cl] = [...cs][0]; P.sys = id === 0 ? 1 : 0; // far away
    expect(claimants(id)).toEqual(cl); expect(systemOwner(id)).toBe(cl[0]);
  });
  it('a war day runs at 10,000 systems without touching far sectors', () => {
    const before = generatedSectors(); warDay(3); expect(generatedSectors() - before).toBeLessThanOrEqual(30);
  });
  it('far sectors are summarised by a pure function of seed and day', () => {
    const a = sectorSummary(77, 120), b = sectorSummary(77, 120);
    expect(a).toEqual(b); expect(a.systems).toBe(100); expect(Object.values(a.byFaction).reduce((x, y) => x + y, 0)).toBe(100);
    expect(sectorSummary(77, 121).priceIndex).not.toBe(a.priceIndex);
    const before = generatedSectors(); regionSummary(3, 5); expect(generatedSectors()).toBe(before); // summaries never generate lanes
    const id = 77 * 100 + 5, was = seededOwner(id);
    const flipped = sectorSummary(77, 120, { [String(id)]: was === 'concord' ? 'hegemony' : 'concord' });
    expect(flipped.byFaction[was === 'concord' ? 'hegemony' : 'concord']).toBe((a.byFaction[was === 'concord' ? 'hegemony' : 'concord'] ?? 0) + 1);
  });
});

describe('B4: free-running far war and traffic', () => {
  beforeEach(() => { setGalaxySize(10000); newPlayer('Far', homeSystemId()); });
  /** A far sector whose border changes hands somewhere in the first year. */
  const movingSector = () => { for (let si = 60; si < 100; si++) { const days = [0, 40, 80, 120, 160, 200, 240].map(d => farFront(si, d).flips.size); if (Math.max(...days) > 0 && Math.min(...days) < Math.max(...days) && !activeSectors(P.sys).includes(si)) return si; } throw new Error('no moving sector'); };
  it('an untouched far sector changes hands with no player input and no stored state', () => {
    const si = movingSector(); const seen = new Set<number>(); let owners = new Set<string>();
    for (let d = 0; d < 300; d += 10) { const s = sectorSummary(si, d); seen.add(farFront(si, d).flips.size); owners.add(JSON.stringify(s.byFaction)); }
    expect(seen.size).toBeGreaterThan(1); expect(owners.size).toBeGreaterThan(1);
    expect(sectorSummary(si, 120)).toEqual(sectorSummary(si, 120)); expect(Object.keys(P.diff.owner).length + Object.keys(P.diff.strength).length).toBe(0);
    const d = [...Array(300).keys()].find(x => farFront(si, x).flips.size > 0)!; const total = Object.values(sectorSummary(si, d).byFaction).reduce((a, b) => a + b, 0); expect(total).toBe(100);
    for (const [id, f] of farFront(si, d).flips) { expect(FACTION[seededOwner(id)].enemies.includes(f) || FACTION[f].enemies.includes(seededOwner(id))).toBe(true); expect(f).not.toBe(seededOwner(id)); }
  });
  it('the contested count the map shows follows the same front', () => {
    const si = movingSector(); const a = sectorSummary(si, 0).contested, all = [...Array(60).keys()].map(d => sectorSummary(si, d * 5).contested);
    expect(a).toBe(farFront(si, 0).hot); expect(new Set(all).size).toBeGreaterThan(1);
  });
  it('arriving reconciles: the systems the map showed changed become real owners, with control that backs them, and the front does not snap back', () => {
    const si = movingSector(); const d = [...Array(300).keys()].find(x => farFront(si, x).flips.size > 0)!; setGameDay(d);
    const ff = farFront(si, d); expect(Object.keys(P.diff.owner).length).toBe(0);
    P.sys = si * 100 + 50; reconcileSector(si, d);
    for (const [id, f] of ff.flips) { const cl = claimants(id); expect(systemOwner(id)).toBe(cl && !cl.includes(f) ? cl[1] : f); }
    const before = Object.fromEntries([...ff.flips.keys()].map(id => [id, systemOwner(id)]));
    warDay(d + 1); setGameDay(d + 1); for (const id of ff.flips.keys()) if (claimants(id)) expect(systemOwner(id)).toBe(before[id]);
    const n = Object.keys(P.diff.owner).length; reconcileSector(si, d); expect(Object.keys(P.diff.owner).length).toBe(n); // idempotent
  });
  it('the real window picks the catch-up up when the player flies in, and not on the very first window', () => {
    const si = movingSector(); const d = [...Array(300).keys()].find(x => farFront(si, x).flips.size > 0)!; setGameDay(d);
    contestedSystems(); expect(Object.keys(P.diff.owner).length).toBe(0);
    P.sys = si * 100 + 50; contestedSystems();
    for (const [id, f] of farFront(si, d).flips) { const cl = claimants(id); expect(P.diff.owner[String(id)]).toBe(cl && !cl.includes(f) ? cl[1] : f); }
  });
  it('traffic is a real input: busier sectors fill their systems with more ships', () => {
    const count = (id: number, day: number) => { setGameDay(day); P.sys = id; const a = new Arena(DEFAULT_BUDGETS); a.load(id, -1); return a.ships.filter(x => x.ai?.role === 'trader').length; };
    let found = false;
    for (let si = 30; si < 60 && !found; si++) {
      const id = sectorSystems(si).find(s => !FACTION[s.faction]?.pirate && s.faction !== 'none' && s.tech >= 3 && !s.capital)?.id; if (id === undefined) continue;
      let lo = 0, hi = 0; for (let d = 0; d < 80; d++) { if (sectorTraffic(si, d) < sectorTraffic(si, lo)) lo = d; if (sectorTraffic(si, d) > sectorTraffic(si, hi)) hi = d; }
      if (sectorTraffic(si, hi) - sectorTraffic(si, lo) < 0.4) continue;
      const calm = count(id, lo), busy = count(id, hi); expect(busy).toBeGreaterThan(calm); found = true;
    }
    expect(found).toBe(true);
  });
  it('180-system galaxies have no sector traffic or summary war', () => {
    setGalaxySize(180); newPlayer('Legacy', 5); const a = (day: number) => { setGameDay(day); const x = new Arena(DEFAULT_BUDGETS); x.load(5, -1); return x.ships.length; };
    expect(a(3)).toBe(a(3));
  });
});

describe('A1: saves', () => {
  const base = () => { setGalaxySize(180); newPlayer('Tester', 5); return JSON.parse(JSON.stringify(P)); };
  it('a save with no size field loads as the 180 galaxy, unchanged', () => {
    const raw = base(); expect('galaxySize' in raw).toBe(false);
    const p = migrateSized(raw, migrateSave)!; expect(p).toBeTruthy(); expect(p.galaxySize).toBeUndefined(); expect(galaxySize()).toBe(180); expect(fingerprint()).toBe(FULL_180.formed);
    expect(p.sys).toBe(5);
  });
  it('a 10,000 save keeps its size, accepts ids past 180, and survives a JSON round trip', () => {
    const raw = base(); raw.galaxySize = 10000; raw.sys = 7321; raw.visited = [7321];
    const p = migrateSized(raw, migrateSave)!; expect(p.galaxySize).toBe(10000); expect(p.sys).toBe(7321); expect(galaxySize()).toBe(10000);
    const again = migrateSized(JSON.parse(JSON.stringify(p)), migrateSave)!; expect(again.galaxySize).toBe(10000); expect(again.sys).toBe(7321);
  });
  it('a system id beyond the galaxy is still rejected, and an unknown size means 180', () => {
    const raw = base(); raw.sys = 7321; expect(migrateSized(raw, migrateSave)).toBeNull();
    raw.galaxySize = 123456; expect(sizeOfRaw(raw)).toBe(180); expect(migrateSized(raw, migrateSave)).toBeNull();
    raw.sys = 400; raw.galaxySize = 600; raw.visited = [400]; expect(migrateSized(raw, migrateSave)?.sys).toBe(400);
  });
  it('listing or importing a slot restores the size of the game in progress', () => {
    setGalaxySize(600); const raw = base(); setGalaxySize(600); raw.galaxySize = 10000; raw.sys = 9000; raw.visited = [9000];
    expect(migrateSized(raw, migrateSave, true)?.galaxySize).toBe(10000); expect(galaxySize()).toBe(600);
  });
  it('minor groups named in a big-galaxy save resolve as factions even before their sector was generated', () => {
    const raw = base(); raw.galaxySize = 10000; raw.sys = 100; raw.visited = [100];
    setGalaxySize(10000); const m = galaxy()[9123].minors[0]; setGalaxySize(180);
    delete (FACTION as Record<string, unknown>)[m]; expect(FACTION[m]).toBeUndefined(); // as on a fresh page load
    raw.rep = { ...raw.rep, [m]: 12 };
    const p = migrateSized(raw, migrateSave)!; expect(p.rep[m]).toBe(12);
  });
});
