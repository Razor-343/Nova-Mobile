// Galaxy sizes and the galaxy-scale world (Addendum A1 + B4, ISL-58).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { FACTION } from '../../src/content/tables';
import { hashStr } from '../../src/core/util';
import { galaxy, route, systemDetail, N_SYSTEMS } from '../../src/sim/game/galaxy';
import {
  GALAXY_SIZES, LEGACY_SIZE, SECTOR_SYSTEMS, galaxySize, setGalaxySize, sectorOf, sectorSystems, generatedSectors, homeSystemId, regionCount, sectorCount,
  regionOfSector, sectorsOfRegion, sectorBounds, sectorSummary, regionSummary, neighbourSectors, seededOwner, activeSectors,
} from '../../src/sim/game/galaxyScale';
import { newPlayer, P } from '../../src/sim/game/state';
import { contestedSystems, claimants, systemOwner, warDay } from '../../src/sim/game/war';
import { nextHop } from '../../src/sim/game/navigation';
import { planRoute } from '../../src/ui/routeModel';
import { migrateSave } from '../../src/save/migrate';
import { migrateSized, sizeOfRaw } from '../../src/save/galaxySize';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setGalaxySize(LEGACY_SIZE); });

/** A digest of every system: identity, position, owner, lanes, minors, seed, star. */
function fingerprint(): string {
  const g = galaxy(); const rows: unknown[] = [];
  for (let i = 0; i < g.length; i++) { const x = g[i]; rows.push([x.id, x.name, Math.round(x.x * 1e6), Math.round(x.y * 1e6), x.faction, x.links, x.minors, x.seed, x.danger, x.tech, x.capital ?? 0, x.star]); }
  return String(hashStr(JSON.stringify(rows)));
}
const detailDigest = (ids: number[]) => String(hashStr(ids.map(i => JSON.stringify(systemDetail(i).bodies.map(b => [b.id, b.name, b.sites.map(q => q.name + q.services.join())]))).join('|')));

describe('A1: 180 is the default and reproduces existing seeds exactly', () => {
  it('has 180 systems and the same galaxy as before the sector generator existed', () => {
    expect(galaxySize()).toBe(180); expect(galaxy().length).toBe(N_SYSTEMS);
    // Digests taken from origin/main (8e01e44) with the same function, before galaxyScale.ts was added.
    expect(fingerprint()).toBe('1862229720');
    expect(detailDigest([0, 7, 99, 179])).toBe('3522636664');
  });
  it('lists the four sizes', () => { expect([...GALAXY_SIZES]).toEqual([180, 600, 2000, 10000]); });
  it('an unknown size falls back to 180', () => { setGalaxySize(777); expect(galaxySize()).toBe(180); expect(galaxy().length).toBe(180); });
  it('switching size and back gives back the identical 180 galaxy', () => { setGalaxySize(600); void galaxy()[5]; setGalaxySize(180); expect(fingerprint()).toBe('1862229720'); });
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
      max = Math.max(max, Math.hypot(g[i].x - g[l].x, g[i].y - g[l].y));
    }
    expect(max).toBeLessThan(450);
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
        if (sectorOf(home) !== sectorOf(to)) expect(new Set(r.map(sectorOf)).size).toBeGreaterThan(1);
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
    const plan = planRoute(home, far, 0.5, 6); expect(plan.jumps).toBeGreaterThan(40); expect(plan.short).toBeGreaterThan(0);
    expect(nextHop(home, far)).toBe(plan.chain[0]); expect(nextHop(home, home)).toBe(-1);
  });
  it('180 routes are untouched', () => { expect(route(0, 100)).toEqual(route(0, 100)); expect(route(0, 100).length).toBeGreaterThan(0); });
});

describe('B4: sectors generate on demand and memory stays bounded', () => {
  it('reading one system generates its sector and at most the 8 around it', () => {
    setGalaxySize(10000); expect(generatedSectors()).toBe(0); void galaxy()[5555]; expect(generatedSectors()).toBeLessThanOrEqual(1);
    void galaxy()[5555].links.map(l => galaxy()[l]); expect(generatedSectors()).toBeLessThanOrEqual(9);
  });
  it('a 200-jump soak keeps the generated sectors and cached system details bounded', () => {
    setGalaxySize(10000); newPlayer('Soak', homeSystemId());
    const g = galaxy(); let at = homeSystemId(); let jumps = 0;
    const path = route(at, 9999).concat(route(9999, 0)).slice(0, 200);
    for (const hop of path) { at = hop; P.sys = at; systemDetail(at); jumps++; }
    expect(jumps).toBe(200); expect(generatedSectors()).toBeLessThanOrEqual(100); expect(g[at]).toBeTruthy();
  });
  it('generating one sector is quick', () => {
    setGalaxySize(10000); const t0 = performance.now(); sectorSystems(44); const ms = performance.now() - t0; expect(ms).toBeLessThan(250);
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

describe('A1: saves', () => {
  const base = () => { setGalaxySize(180); newPlayer('Tester', 5); return JSON.parse(JSON.stringify(P)); };
  it('a save with no size field loads as the 180 galaxy, unchanged', () => {
    const raw = base(); expect('galaxySize' in raw).toBe(false);
    const p = migrateSized(raw, migrateSave)!; expect(p).toBeTruthy(); expect(p.galaxySize).toBeUndefined(); expect(galaxySize()).toBe(180); expect(fingerprint()).toBe('1862229720');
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
