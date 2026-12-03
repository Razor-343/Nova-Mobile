// Procedural galaxy. Everything is derived from seeds, so saves only store what the player changed.
import { RNG, TAU, makeName, ROMAN, hashStr } from '../../core/util';
import { ECON, COMMODITIES, COMMODITY, FACTION, GALAXY_SEED, registerMinors } from '../../content/tables';
import { setMinorResolver } from '../../content/data/factions';
import { ECON_SPREAD, IN_SYSTEM_MARGIN } from '../../content/data/commodities';
import { WAR } from '../../content/data/world';
import { depthFactor, depthValue, worldPriceFactor } from './market';
import { overlayHoldings } from './bases'; // the player's own sites (ISL-27)
import { claimants, controlOf, systemOwner } from './war';
import { isReal, onLayoutChange } from './layout';
import { realSystemDetail } from './realSites';
import { galaxySize, isFarRoute, estimateJumps, isScaled, isTrunk, lazyGalaxy, onGalaxyReset, populationOf, routeScaled, sectorMood, sectorOf, setExtraSystems } from './galaxyScale';
import { DARK } from '../../content/data/interstellar';
import { JUMPGATE } from '../../content/data/jumpgates';
import { primaryStar } from './systemGen';
import { gateCount } from './formation';
import { type Wants, linksFrom, mstEdges, nearestLists, preference, rngEdges } from './gateNet';
import { darkSystem, moodSector } from './darkSystems';

export { GALAXY_SEED };

export const N_SYSTEMS = 180;

export interface Sys {
  id: number; name: string; x: number; y: number; faction: string; // 'none' = unclaimed and uninhabited
  links: number[]; minors: string[]; seed: number; danger: number; tech: number; capital?: boolean;
  star: { cls: string; color: number; radius: number; heat: number };
  /** A lane-less dark system (ISL-64): unclaimed, richer ore, more dangerous. Absent on every lane system. */
  dark?: boolean;
}

export interface Site {
  id: string; name: string; kind: string; econ: string; services: string[]; tech: number; faction: string;
  desc: string; bodyIdx: number; sysId: number; fee: number; minRep: number;
  /** Id of the player's holding this site is (ISL-27 outposts and stations, added by the bases overlay; never seeded). */
  holding?: string;
}

export interface Body {
  id: string; idx: number; sysId: number;
  kind: 'star' | 'planet' | 'moon' | 'station' | 'field' | 'derelict';
  sub: string; name: string; parent: number; orbitR: number; a0: number; w: number; radius: number;
  x: number; z: number; sites: Site[]; faction: string; seed: number; color: number;
  res: Record<string, number>;   // ore richness 0..1
  grav: number;                  // >1.6 needs a lift compensator
  hot: boolean;                  // needs thermal plating to land
  ring: boolean; desc: string;
  /** Id of the player's orbit holding this station body is (ISL-120: derived by the bases overlay, never seeded or saved). */
  holding?: string;
  /**
   * ISL-147 (real layout): height layer and height above the flight plane (gu). Layer 0 is the plane ships fly in; structures
   * there are solid to ships. Natural bodies always sit in a layer above (+1) or below (-1) it, so ships pass over or under them.
   * Absent on the legacy layout (the renderer sinks bodies as before).
   */
  layer?: number; y?: number;
}
export interface SysDetail { sys: Sys; bodies: Body[]; extent: number; }

export const STARS = [
  { cls: 'Red dwarf', color: 0xff7a4a, radius: 620, heat: 0.6, w: 30 },
  { cls: 'Orange star', color: 0xffa860, radius: 850, heat: 0.8, w: 22 },
  { cls: 'Yellow star', color: 0xffe9a0, radius: 1000, heat: 1.0, w: 20 },
  { cls: 'White star', color: 0xf4f6ff, radius: 1250, heat: 1.3, w: 10 },
  { cls: 'Blue giant', color: 0x9cc4ff, radius: 2100, heat: 1.9, w: 5 },
  { cls: 'Red giant', color: 0xff5a3a, radius: 2900, heat: 1.4, w: 5 },
  { cls: 'White dwarf', color: 0xdfe9ff, radius: 360, heat: 0.9, w: 4 },
  { cls: 'Neutron star', color: 0xb8f0ff, radius: 240, heat: 1.6, w: 2 },
];

export const PLANET_TYPES: Record<string, { name: string; color: number; desc: string }> = {
  lava: { name: 'Molten world', color: 0xd9502a, desc: 'A crust of cooling slag over open magma seas.' },
  barren: { name: 'Barren rock', color: 0x8d8478, desc: 'Airless, cratered, and rich in exposed minerals.' },
  desert: { name: 'Desert world', color: 0xc9a468, desc: 'Thin air, dune seas and deep canyon systems.' },
  terran: { name: 'Temperate world', color: 0x4f8f6a, desc: 'Oceans, continents and breathable air.' },
  ocean: { name: 'Ocean world', color: 0x2f6fb5, desc: 'A global sea broken by scattered archipelagos.' },
  jungle: { name: 'Jungle world', color: 0x3f8a3a, desc: 'Hot, wet and aggressively alive.' },
  toxic: { name: 'Toxic world', color: 0xa8b04a, desc: 'A corrosive greenhouse atmosphere under crushing pressure.' },
  ice: { name: 'Ice world', color: 0xbfe0f0, desc: 'Frozen plains over a buried ocean.' },
  gas: { name: 'Gas giant', color: 0xd8a878, desc: 'Banded storms of hydrogen and helium. No surface to land on.' },
  icegiant: { name: 'Ice giant', color: 0x7fc4d8, desc: 'A cold giant of methane and ammonia.' },
};

export const STATION_TYPES: Record<string, { name: string; econ: string; services: string[]; desc: string }> = {
  tradehub: { name: 'Trade Hub', econ: 'trade', services: ['market', 'outfit', 'missions', 'repair', 'fuel', 'bar', 'carto'], desc: 'A ring of warehouses, brokerages and docking arms.' },
  shipyard: { name: 'Shipyard', econ: 'industrial', services: ['shipyard', 'outfit', 'repair', 'fuel', 'missions', 'market'], desc: 'Open construction frames and the constant flicker of welding.' },
  refinery: { name: 'Refinery', econ: 'refinery', services: ['market', 'refine', 'fuel', 'repair'], desc: 'Smelters and cracking towers venting heat into the dark.' },
  research: { name: 'Research Station', econ: 'research', services: ['market', 'carto', 'outfit', 'missions', 'fuel'], desc: 'Laboratories, sensor arrays and very little small talk.' },
  military: { name: 'Naval Base', econ: 'military', services: ['outfit', 'shipyard', 'missions', 'repair', 'fuel', 'market'], desc: 'Armoured docks under overlapping fields of fire.' },
  fueldepot: { name: 'Fuel Depot', econ: 'refinery', services: ['fuel', 'repair', 'market'], desc: 'Tank farms and a single bar that never closes.' },
  habitat: { name: 'Orbital Habitat', econ: 'tourism', services: ['market', 'missions', 'bar', 'fuel', 'repair'], desc: 'A spinning cylinder with parks along its inner surface.' },
  miningstation: { name: 'Mining Station', econ: 'mining', services: ['market', 'refine', 'fuel', 'repair', 'missions'], desc: 'Ore hoppers, crew quarters and a dust problem.' },
  pirate: { name: 'Free Port', econ: 'pirate', services: ['market', 'black', 'outfit', 'shipyard', 'missions', 'repair', 'fuel', 'bar'], desc: 'No customs, no questions, no refunds.' },
};

export const SITE_SERVICES: Record<string, string[]> = {
  city: ['market', 'outfit', 'shipyard', 'missions', 'repair', 'fuel', 'bar', 'carto'],
  colony: ['market', 'missions', 'repair', 'fuel', 'bar'],
  outpost: ['market', 'fuel', 'repair'],
  dig: ['market', 'fuel', 'drill', 'refine'],
  ruins: ['explore'],
  wild: ['explore', 'drill'],
};

let systems: Sys[] | null = null;
let systemsView: Sys[] | null = null;
setExtraSystems(DARK.idBase, darkSystem);
/** The 180 galaxy's array with dark systems (ids >= DARK.idBase, ISL-64) readable through it. A thin view: lane systems read straight through. */
function withDark(base: Sys[]): Sys[] {
  return systemsView ??= new Proxy(base, {
    get(t, k, r) { return typeof k === 'string' && k !== '' && k.charCodeAt(0) <= 57 && k.charCodeAt(0) >= 48 && +k >= DARK.idBase ? darkSystem(+k) : Reflect.get(t, k, r); },
    has(t, k) { return typeof k === 'string' && /^\d+$/.test(k) && +k >= DARK.idBase ? !!darkSystem(+k) : Reflect.has(t, k); },
  });
}
const detailCache = new Map<number, SysDetail>();
// A minor group whose sector has left the cache is regenerated with its system when something names it (factions.ts, ISL-145).
setMinorResolver(id => { const m = /^m(\d+)-/.exec(id); if (m) void galaxy()[+m[1]]; });

// A new galaxy size invalidates detail on both layouts (ISL-63 keeps the other layout's cache stashed).
onGalaxyReset(() => { systems = null; systemsView = null; detailCache.clear(); overlaid.clear(); stashed.clear(); });
/** Detail of systems beyond the 180 galaxy is kept in a small LRU, so a long trip does not grow memory (Addendum B4). */
const DETAIL_CAP = 48;

/** Every system. At 180 this is the original array; larger sizes return a lazy array that generates a sector when an id inside it is read (galaxyScale.ts). */
export function galaxy(): Sys[] {
  if (isScaled(galaxySize())) return lazyGalaxy();
  if (systems) return withDark(systems);
  const r = new RNG(GALAXY_SEED);
  const out: Sys[] = [];
  const R = 1150, MIN = 62;
  let guard = 0;
  while (out.length < N_SYSTEMS && guard++ < 40000) {
    // Disc with a couple of spiral arms so the map has shape.
    const arm = r.int(0, 2);
    const rad = Math.sqrt(r.next()) * R;
    const a = r.chance(0.6) ? arm * (TAU / 3) + rad / 420 + r.range(-0.45, 0.45) : r.range(0, TAU);
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad * 0.82;
    if (out.some(s => (s.x - x) ** 2 + (s.y - y) ** 2 < MIN * MIN)) continue;
    const st = weighted(r, STARS);
    out.push({ id: out.length, name: '', x, y, faction: 'none', links: [], minors: [], seed: r.int(1, 2 ** 30), danger: 0.3, tech: 1,
      star: { cls: st.cls, color: st.color, radius: st.radius * r.range(0.85, 1.15), heat: st.heat } });
  }
  const names = new Set<string>();
  for (const s of out) { let n = makeName(r); while (names.has(n)) n = makeName(r); names.add(n); s.name = n; }

  // Jump links: the Antecedent gate network (ISL-145, gateNet.ts). The draws the old nearest-neighbour rule took are still taken,
  // so territory and everything generated after it reproduce exactly.
  const d2 = (a: Sys, b: Sys) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  for (let i = 0; i < out.length; i++) r.int(2, 3);
  gateLinks180(out);

  // Territory: each faction grows outward from a capital.
  const caps: [string, number, number, number][] = [ // faction, angle, radius, reach
    ['concord', 0, 0, 430], ['hegemony', 0.2, 640, 340], ['combine', 2.2, 560, 300], ['freehold', 1.0, 860, 250],
    ['covenant', 3.6, 620, 250], ['drift', 4.7, 760, 230], ['redwake', 5.5, 520, 150], ['redwake', 2.9, 930, 140], ['ashen', 4.1, 1050, 190],
    // ISL-22 (A1): the expanded majors get small, deterministic holdings, so their hulls are reachable at their own yards.
    ['korvane', 0.9, 330, 130], ['helix', 1.6, 250, 120], ['ironvein', 2.6, 760, 120], ['aurelian', 0.5, 480, 120], ['thalassa', 3.2, 360, 120],
    ['orison', 4.0, 330, 110], ['vesper', 5.1, 280, 110], ['kestrel', 5.9, 400, 120], ['brandt', 1.3, 960, 110], ['quorum', 2.0, 440, 110],
    ['stellan', 0.0, 980, 120], ['tessera', 3.9, 820, 110], ['longhaul', 4.4, 480, 110], ['rimward', 5.0, 980, 120],
    ['sable', 1.9, 1000, 100], ['cinder', 3.0, 700, 100], ['gravewind', 5.7, 800, 100],
  ];
  const capSys: [Sys, string, number][] = [];
  for (const [f, a, rad, reach] of caps) {
    const cx = Math.cos(a) * rad, cy = Math.sin(a) * rad * 0.82;
    const s = out.filter(o => !o.capital).sort((p, q) => ((p.x - cx) ** 2 + (p.y - cy) ** 2) - ((q.x - cx) ** 2 + (q.y - cy) ** 2))[0];
    s.capital = true; s.faction = f; capSys.push([s, f, reach]);
  }
  for (const s of out) {
    if (s.capital) { s.tech = 5; s.danger = FACTION[s.faction].pirate ? 0.9 : 0.05; continue; }
    let best = '', bestScore = Infinity, bestD = 0;
    for (const [c, f, reach] of capSys) { const d = Math.sqrt(d2(s, c)); const sc = d / reach; if (sc < bestScore) { bestScore = sc; best = f; bestD = d; } }
    if (bestScore < 1) {
      s.faction = best; s.tech = Math.max(1, Math.round(5 - bestScore * 3.2 + r.range(-0.5, 0.5)));
      s.danger = FACTION[best].pirate ? 0.85 : 0.08 + bestScore * 0.3;
    } else {
      const roll = r.next();
      s.faction = roll < 0.42 ? 'independent' : roll < 0.52 ? 'redwake' : roll < 0.56 ? 'drift' : 'none';
      s.tech = s.faction === 'none' ? 0 : r.int(1, 3);
      s.danger = s.faction === 'none' ? r.range(0.4, 0.8) : s.faction === 'redwake' ? 0.8 : r.range(0.25, 0.55);
    }
    void bestD;
  }
  // Border friction: systems next to an enemy are more dangerous.
  for (const s of out) {
    const f = FACTION[s.faction];
    if (f && s.links.some(l => f.enemies.includes(out[l].faction))) s.danger = Math.min(1, s.danger + 0.25);
  }
  // Minor groups: 2-4 per system from the galaxy seed, leaning toward the system's owner. Registered in FACTION so site
  // owners, standing and saves can name them; the ids are deterministic, so nothing about them is stored in a save.
  for (const s of out) s.minors = registerMinors(s.id, FACTION[s.faction]).map(g => g.id);
  systems = out;
  return withDark(out);
}

/**
 * The 180-system galaxy's gate network: the rules of the sector galaxies (galaxyScale.ts) on one sector. Every star's spanning-tree
 * links, then its relative-neighbourhood and nearest partners by preference within its gate count, and trunks between the hubs
 * (the JUMPGATE.hubs180 stars with the most gates) along their own relative-neighbourhood graph.
 */
function gateLinks180(out: Sys[]): void {
  const n = out.length, xs = out.map(s => s.x), ys = out.map(s => s.y), cap: number[] = [], mass: number[] = [];
  for (const s of out) { const st = primaryStar(s.seed, '', populationOf(s.x, s.y, s.seed)); cap.push(Math.max(1, gateCount(st, s.seed))); mass.push(st.mass); }
  const forced = Array.from({ length: n }, () => new Set<number>()), opt = Array.from({ length: n }, () => new Set<number>());
  const both = (sets: Set<number>[], i: number, j: number) => { sets[i].add(j); sets[j].add(i); };
  for (const [i, j] of mstEdges(xs, ys)) both(forced, i, j);
  const near = nearestLists(xs, ys, Math.max(JUMPGATE.rngNeighbours, JUMPGATE.extraNeighbours));
  for (const [i, j] of rngEdges(xs, ys, near)) both(opt, i, j);
  for (let i = 0; i < n; i++) for (let k = 0; k < JUMPGATE.extraNeighbours; k++) opt[i].add(near[i][k]);
  const hubs = Array.from({ length: n }, (_, i) => i).sort((a, b) => cap[b] - cap[a] || mass[b] - mass[a] || a - b).slice(0, JUMPGATE.hubs180);
  const hx = hubs.map(i => xs[i]), hy = hubs.map(i => ys[i]);
  for (const [a, b] of rngEdges(hx, hy, nearestLists(hx, hy, hubs.length - 1))) both(forced, hubs[a], hubs[b]);
  const wants: Wants[] = out.map((s, i) => ({ forced: [...forced[i]].sort((a, b) => a - b), cap: cap[i],
    ranked: [...opt[i]].filter(j => !forced[i].has(j)).sort((a, b) => preference(Math.sqrt(d2i(i, a)), mass[i], mass[a]) - preference(Math.sqrt(d2i(i, b)), mass[i], mass[b]) || a - b) }));
  function d2i(i: number, j: number) { return (xs[i] - xs[j]) ** 2 + (ys[i] - ys[j]) ** 2; }
  for (let i = 0; i < n; i++) out[i].links = linksFrom(i, j => wants[j]);
  hubs180 = new Set(hubs);
}
let hubs180 = new Set<number>();
/** Whether the link a - b is a trunk between two hubs (a long Antecedent lane), at any galaxy size. */
export function isTrunkLink(a: number, b: number): boolean {
  if (isScaled(galaxySize())) return a < DARK.idBase && b < DARK.idBase && isTrunk(a, b);
  void galaxy(); return hubs180.has(a) && hubs180.has(b) && !!systems && !!systems[a]?.links.includes(b);
}

export function weighted<T extends { w: number }>(r: RNG, arr: T[]): T {
  let tot = 0; for (const a of arr) tot += a.w;
  let x = r.next() * tot;
  for (const a of arr) { x -= a.w; if (x <= 0) return a; }
  return arr[0];
}

/** Jumps from `from` to `to`: exact where `route` is, a straight-line estimate for far pairs of the largest galaxies (which are plotted in slices). */
export function routeJumps(from: number, to: number): number {
  if (from === to) return 0;
  return isScaled(galaxySize()) && isFarRoute(from, to) ? estimateJumps(from, to) : route(from, to).length;
}

export function sysDist(a: Sys, b: Sys) { return Math.hypot(a.x - b.x, a.y - b.y); }

/**
 * Shortest route by number of jumps, excluding the start. The route contract is the Technical Director's ruling in ISL-117
 * (docs/galaxy-scale.md, "Route contract"):
 *  - every hop is a lane, and a route is found whenever one exists (the galaxy is connected);
 *  - routes between systems within 4 sectors of each other, and every route up to 10,000 systems, are exactly BFS-shortest;
 *  - far routes in a 100,000 or 1,000,000-system galaxy are near-shortest: on sampled far pairs at least 90% are exactly shortest and the
 *    worst is at most 1.05 times the BFS length (a sector-level chain, then exact A* in its corridor of ring 3; tests/world/galaxy-scale-large.test.ts).
 * A far route cannot be had in one call (the work follows its length), so for those pairs this returns [] and callers use `planFor` (from
 * galaxyScale), which plots in slices and reports `plotting` until the route is known, or `routeJumps` for a count.
 */
export function route(from: number, to: number): number[] {
  if (isScaled(galaxySize())) return isFarRoute(from, to) ? [] : routeScaled(from, to);
  const g = galaxy(); const prev = new Map<number, number>([[from, -1]]); const q = [from];
  while (q.length) {
    const c = q.shift()!;
    if (c === to) break;
    for (const l of g[c].links) if (!prev.has(l)) { prev.set(l, c); q.push(l); }
  }
  if (!prev.has(to)) return [];
  const path: number[] = []; let c = to;
  while (c !== from) { path.unshift(c); c = prev.get(c)!; }
  return path;
}

/**
 * A system's bodies and sites. Generation always uses the seeded owner; the living galaxy (8.4) is laid over the cached
 * result: when a system changes hands, sites of the seeded owner pass to the new one, pirate holders close the yards
 * and open a black market, and shipyards stay shut while a siege keeps the owner's control low.
 */
export function systemDetail(id: number): SysDetail {
  const hit = detailCache.get(id);
  if (hit) { if (detailCache.size > 1 && isScaled(galaxySize())) { detailCache.delete(id); detailCache.set(id, hit); } overlayOwner(hit); overlayHoldings(hit); return hit; }
  const det = generateDetail(id); overlayOwner(det); overlayHoldings(det);
  if (isScaled(galaxySize()) && detailCache.size > DETAIL_CAP) { const old = detailCache.keys().next().value!; detailCache.delete(old); overlaid.delete(old); }
  return det;
}


/** Re-applies the owner overlay to `sysId` if its detail is cached (war.ts calls this whenever control changes). */
export function refreshOwnership(sysId: number): void { const hit = detailCache.get(sysId); if (hit) overlayOwner(hit); }

const seedSites = new WeakMap<Site, { faction: string; services: string[] }>();
const overlaid = new Map<number, string>();
// A game on the other layout (ISL-63) must never see detail built for this one: each layout keeps its own cache.
const stashed = new Map<string, [Map<number, SysDetail>, Map<number, string>]>();
onLayoutChange((l, prev) => {
  stashed.set(prev, [new Map(detailCache), new Map(overlaid)]);
  detailCache.clear(); overlaid.clear();
  const s = stashed.get(l); if (s) { for (const [k, v] of s[0]) detailCache.set(k, v); for (const [k, v] of s[1]) overlaid.set(k, v); }
});
function overlayOwner(det: SysDetail): void {
  const id = det.sys.id, owner = systemOwner(id);
  const yards = !claimants(id) || controlOf(id, owner) >= WAR.yardMinControl;
  const k = owner + (yards ? '' : '!');
  if ((overlaid.get(id) ?? det.sys.faction) === k) return;
  overlaid.set(id, k);
  const taken = owner !== det.sys.faction, pirate = !!FACTION[owner]?.pirate;
  for (const b of det.bodies) for (const s of b.sites) {
    let seed = seedSites.get(s); if (!seed) seedSites.set(s, seed = { faction: s.faction, services: s.services.slice() });
    const mine = seed.faction === det.sys.faction;
    s.faction = mine && taken ? owner : seed.faction;
    let sv = seed.services.slice();
    if (mine && taken && pirate) { sv = sv.filter(x => x !== 'shipyard'); if (sv.includes('market') && !sv.includes('black')) sv.push('black'); }
    if (mine && !yards) sv = sv.filter(x => x !== 'shipyard');
    s.services = sv;
  }
}

/** Dark systems are richer: every body's ore richness is multiplied (ISL-64, Addendum C3), capped at 1. */
function enrichDark(det: SysDetail): void {
  if (!det.sys.dark) return;
  for (const b of det.bodies) for (const k of Object.keys(b.res)) b.res[k] = Math.min(1, +(b.res[k] * DARK.richness).toFixed(3));
}

function generateDetail(id: number): SysDetail {
  if (isReal()) { const real = realSystemDetail(galaxy()[id]); enrichDark(real); detailCache.set(id, real); return real; }
  const sys = galaxy()[id];
  const r = new RNG(sys.seed);
  const bodies: Body[] = [];
  const inhabited = sys.faction !== 'none';
  const pirate = !!FACTION[sys.faction]?.pirate;
  const add = (b: Partial<Body>): Body => {
    const body: Body = { id: `${id}:${bodies.length}`, idx: bodies.length, sysId: id, kind: 'planet', sub: '', name: '', parent: -1, orbitR: 0, a0: 0, w: 0,
      radius: 100, x: 0, z: 0, sites: [], faction: sys.faction, seed: r.int(1, 2 ** 30), color: 0xffffff, res: {}, grav: 1, hot: false, ring: false, desc: '', ...b };
    if (body.orbitR > 0) body.w = Math.min(0.006 * Math.pow(4000 / body.orbitR, 1.5), 26 / body.orbitR) * (r.chance(0.92) ? 1 : -1);
    bodies.push(body); return body;
  };
  const site = (body: Body, kind: string, name: string, econ: string, services: string[], desc: string, faction = sys.faction): Site => {
    const s: Site = { id: `${body.id}/${body.sites.length}`, name, kind, econ, services: services.slice(), tech: Math.max(1, sys.tech), faction, desc,
      bodyIdx: body.idx, sysId: id, fee: 0, minRep: -30 };
    body.sites.push(s); return s;
  };

  const star = add({ kind: 'star', sub: sys.star.cls, name: sys.name, radius: sys.star.radius, color: sys.star.color, desc: sys.star.cls });
  const nPlanets = r.int(3, 6) + (sys.star.radius > 900 ? r.int(0, 4) : 0);
  let orbit = star.radius * 2.2 + r.range(5500, 9500);
  const planets: Body[] = [];
  let mainWorld: Body | null = null;
  for (let i = 0; i < nPlanets; i++) {
    const zone = i / nPlanets * sys.star.heat < 0.22 ? 'hot' : i / nPlanets < 0.6 ? 'mid' : 'cold';
    const sub = zone === 'hot' ? r.pick(['lava', 'barren', 'desert', 'toxic', 'barren'])
      : zone === 'mid' ? r.pick(['terran', 'ocean', 'jungle', 'desert', 'toxic', 'barren', 'gas', 'terran'])
        : r.pick(['gas', 'gas', 'icegiant', 'ice', 'ice', 'barren']);
    const giant = sub === 'gas' || sub === 'icegiant';
    const radius = giant ? r.range(520, 900) : r.range(160, 380);
    const p = add({ kind: 'planet', sub, name: `${sys.name} ${ROMAN[i]}`, orbitR: orbit, a0: r.range(0, TAU), radius, color: PLANET_TYPES[sub].color,
      grav: giant ? 3 : radius / 240 * r.range(0.75, 1.35), hot: sub === 'lava' || sub === 'toxic', ring: giant ? r.chance(0.55) : r.chance(0.06), desc: PLANET_TYPES[sub].desc });
    p.res = giant ? { helium: r.range(0.4, 1) } : oreMix(r, sub);
    planets.push(p);
    if (!mainWorld && ['terran', 'ocean', 'jungle'].includes(sub)) mainWorld = p;
    // Moons
    const nMoons = giant ? r.int(1, 4) : r.chance(0.4) ? r.int(1, 2) : 0;
    let mo = radius * 3 + 700;
    for (let m = 0; m < nMoons; m++) {
      const msub = r.pick(['barren', 'ice', 'barren', 'desert', 'lava']);
      const moon = add({ kind: 'moon', sub: msub, name: `${p.name}-${String.fromCharCode(97 + m)}`, parent: p.idx, orbitR: mo, a0: r.range(0, TAU), radius: r.range(55, 130),
        color: PLANET_TYPES[msub].color, grav: r.range(0.1, 0.5), hot: msub === 'lava', desc: PLANET_TYPES[msub].desc });
      moon.res = oreMix(r, msub);
      mo += r.range(700, 1400);
    }
    // Asteroid belt between this orbit and the next
    if (r.chance(0.3)) {
      const br = orbit * r.range(1.2, 1.32); const nF = r.int(2, 5); const a = r.range(0, TAU);
      const comp = r.pick(['rock', 'metal', 'ice', 'crystal', 'rock', 'metal']);
      for (let f = 0; f < nF; f++) {
        const fb = add({ kind: 'field', sub: r.chance(0.7) ? comp : r.pick(['rock', 'metal', 'ice', 'crystal']), name: `${sys.name} Belt ${String.fromCharCode(65 + f)}${i + 1}`,
          orbitR: br * r.range(0.97, 1.03), a0: a + f * (TAU / nF) + r.range(-0.3, 0.3), radius: 95, color: 0x8a8378, grav: 0.02,
          desc: 'A dense cluster of asteroids around a large parent body.' });
        fb.res = fieldMix(r, fb.sub);
      }
    }
    orbit = orbit * r.range(1.1, 1.22) + r.range(4000, 9000) + (giant ? 5000 : 0);
  }
  if (!mainWorld) mainWorld = planets.find(p => p.sub !== 'gas' && p.sub !== 'icegiant' && !p.hot) || planets.find(p => p.sub !== 'gas' && p.sub !== 'icegiant') || planets[0];

  // Settlements
  const landable = (b: Body) => (b.kind === 'planet' || b.kind === 'moon') && b.sub !== 'gas' && b.sub !== 'icegiant';
  if (inhabited && !pirate) {
    const econs = sys.tech >= 4 ? ['hightech', 'trade', 'industrial'] : sys.tech >= 2 ? ['industrial', 'agri', 'trade', 'tourism'] : ['agri', 'colony', 'mining'];
    if (landable(mainWorld)) {
      const nCities = sys.capital ? 3 : sys.tech >= 3 ? 2 : 1;
      for (let c = 0; c < nCities; c++) {
        const kind = sys.tech >= 2 ? 'city' : 'colony';
        const s = site(mainWorld, kind, makeName(r) + (kind === 'city' ? r.pick([' City', ' Prime', ' Landing', ' Spire', '']) : r.pick([' Colony', ' Settlement', ' Station'])),
          c === 0 && sys.capital ? 'trade' : r.pick(econs), SITE_SERVICES[kind], kind === 'city' ? 'A crowded port city with a sprawl of landing pads.' : 'A young colony still living out of prefabs.');
        if (sys.tech < 2) s.services = s.services.filter(x => x !== 'shipyard');
      }
    }
    for (const b of bodies) {
      if (!landable(b) || b === mainWorld) continue;
      const p = 0.12 + sys.tech * 0.07;
      if (r.chance(p)) {
        const mining = (b.res.ferrous || 0) + (b.res.rareearth || 0) + (b.res.crystal || 0) > 0.9;
        if (mining) site(b, 'dig', makeName(r) + r.pick([' Pit', ' Works', ' Deep', ' Quarry']), 'mining', SITE_SERVICES.dig, 'An open-cast mine with a pad cut into the rim.');
        else site(b, r.chance(0.5) ? 'colony' : 'outpost', makeName(r) + r.pick([' Outpost', ' Base', ' Hold', ' Camp']), r.pick(['colony', 'mining', 'agri', 'research']),
          r.chance(0.5) ? SITE_SERVICES.colony : SITE_SERVICES.outpost, 'A sealed habitat and a strip of fused regolith.');
      }
    }
  }
  // Wild sites: ruins, prospecting grounds. Every landable body has somewhere to set down.
  for (const b of bodies) {
    if (!landable(b)) continue;
    const n = r.int(1, b.kind === 'planet' ? 3 : 1);
    for (let i = 0; i < n; i++) {
      if (r.chance(sys.faction === 'covenant' ? 0.25 : 0.08)) site(b, 'ruins', r.pick(['Sunken', 'Shattered', 'Silent', 'Buried', 'Glass', 'Hollow']) + ' ' + r.pick(['Vault', 'Causeway', 'Spires', 'Archive', 'Gate', 'Terraces']),
        'research', SITE_SERVICES.ruins, 'Structures older than any living culture, half swallowed by the ground.', 'none');
      else site(b, 'wild', r.pick(['Northern', 'Equatorial', 'Southern', 'Polar', 'Highland', 'Lowland', 'Rift']) + ' ' + r.pick(['Flats', 'Basin', 'Ridge', 'Shelf', 'Plateau', 'Wastes', 'Scarp']),
        'mining', SITE_SERVICES.wild, 'Unclaimed ground. Nobody will stop you digging.', 'none');
    }
  }
  // Stations
  const stationAt = (parent: Body, type: string, faction = sys.faction) => {
    const t = STATION_TYPES[type];
    const st = add({ kind: 'station', sub: type, name: `${makeName(r)} ${t.name}`, parent: parent.idx, orbitR: parent.kind === 'star' ? parent.radius * 2 + r.range(4000, 14000) : parent.radius * 2.2 + r.range(500, 1100),
      a0: r.range(0, TAU), radius: type === 'tradehub' || type === 'military' || type === 'shipyard' ? 130 : 90, color: FACTION[faction]?.color ?? 0xaaaaaa, faction, desc: t.desc });
    const s = site(st, 'station', st.name, t.econ, t.services, t.desc, faction);
    if (type === 'military') s.minRep = 15;
    return st;
  };
  const giants = planets.filter(p => p.sub === 'gas' || p.sub === 'icegiant');
  const fields = bodies.filter(b => b.kind === 'field');
  if (pirate) {
    stationAt(r.pick(planets), 'pirate');
    if (sys.capital) { stationAt(r.pick(planets), 'pirate'); stationAt(star, 'shipyard'); }
  } else if (inhabited) {
    const main = mainWorld;
    if (sys.tech >= 2) stationAt(main, 'tradehub');
    if (sys.tech >= 3 && r.chance(0.7)) stationAt(main, 'shipyard');
    if (sys.tech >= 4 || sys.capital) stationAt(r.pick(planets), 'research');
    if (sys.capital || (sys.danger > 0.3 && sys.tech >= 3 && r.chance(0.6))) stationAt(r.pick(planets), 'military');
    if (sys.tech >= 3 && r.chance(0.5)) stationAt(main, 'habitat');
    if (giants.length && r.chance(0.75)) stationAt(r.pick(giants), r.chance(0.6) ? 'fueldepot' : 'refinery');
    if (fields.length && r.chance(0.7)) stationAt(r.pick(planets), 'miningstation');
    if (sys.faction === 'drift') stationAt(star, 'miningstation');
    if (sys.tech <= 1 && !bodies.some(b => b.kind === 'station')) stationAt(main, 'fueldepot');
    if (r.chance(sys.danger * 0.25)) stationAt(planets[planets.length - 1], 'pirate', 'redwake');
  } else if (r.chance(0.18)) {
    stationAt(planets[planets.length - 1], 'pirate', 'redwake');
  }
  // Derelicts
  const nDer = r.chance(sys.danger * 0.7) ? r.int(1, 2) : 0;
  for (let i = 0; i < nDer; i++) {
    add({ kind: 'derelict', sub: r.pick(['freighter', 'warship', 'probe', 'liner']), name: 'Derelict ' + makeName(r), orbitR: r.range(star.radius * 3 + 2000, orbit), a0: r.range(0, TAU),
      radius: 60, color: 0x666b74, faction: 'none', desc: 'A dead hull, tumbling slowly. No transponder.' });
  }
  // Minor groups hold some of the small settlements. A hash of the site id picks them, so no roll shifts the generation above.
  const holders = sys.minors.filter(m => !FACTION[m].pirate);
  if (holders.length) for (const b of bodies) for (const s of b.sites) {
    if (s.kind !== 'colony' && s.kind !== 'outpost' && s.kind !== 'dig') continue;
    const h = hashStr(s.id + 'minor');
    if (h % 100 < 45) s.faction = holders[(h >>> 8) % holders.length];
  }
  for (const b of bodies) for (const s of b.sites) s.fee = s.kind === 'city' ? 120 : s.kind === 'station' ? 80 : s.services.includes('market') ? 40 : 0;

  const det: SysDetail = { sys, bodies, extent: orbit };
  enrichDark(det);
  updateOrbits(det, 0);
  detailCache.set(id, det);
  return det;
}

export function oreMix(r: RNG, sub: string): Record<string, number> {
  const m: Record<string, number> = { ferrous: r.range(0.1, 0.6) };
  if (sub === 'barren' || sub === 'lava') { m.ferrous += 0.3; m.rareearth = r.range(0.1, 0.7); }
  if (sub === 'ice') { m.ice = r.range(0.5, 1); }
  if (sub === 'desert' || sub === 'toxic') { m.rareearth = r.range(0, 0.5); m.crystal = r.range(0, 0.5); }
  if (r.chance(0.12)) m.crystal = r.range(0.4, 0.9);
  return m;
}
export function fieldMix(r: RNG, sub: string): Record<string, number> {
  if (sub === 'metal') return { ferrous: 0.9, rareearth: r.range(0.3, 0.7) };
  if (sub === 'ice') return { ice: 1, ferrous: 0.1 };
  if (sub === 'crystal') return { crystal: r.range(0.5, 0.9), rareearth: 0.3, ferrous: 0.2 };
  return { ferrous: 0.6, rareearth: r.range(0.05, 0.3), ice: 0.2 };
}

export function updateOrbits(det: SysDetail, t: number) {
  for (const b of det.bodies) {
    if (b.kind === 'star') { b.x = 0; b.z = 0; continue; }
    const p = b.parent >= 0 ? det.bodies[b.parent] : det.bodies[0];
    const a = b.a0 + b.w * t;
    b.x = p.x + Math.cos(a) * b.orbitR; b.z = p.z + Math.sin(a) * b.orbitR;
  }
}

export function allSites(sysId: number): Site[] {
  return systemDetail(sysId).bodies.flatMap(b => b.sites);
}
export function findSite(siteId: string): { site: Site; body: Body } | null {
  const sysId = Number(siteId.split(':')[0]);
  for (const b of systemDetail(sysId).bodies) for (const s of b.sites) if (s.id === siteId) return { site: s, body: b };
  return null;
}
/**
 * A new game's start: beside the system's trade hub so the first dock is seconds away, measured from the hub (it orbits its
 * world). It sits on the world's side: the camera leans toward the world, so the hub stays out of the opening view instead of
 * filling it (a hull across a phone screen costs the whole idle frame budget on a software GPU, ISL-77).
 */
export function hubStart(sysId: number): { frame: string; pos: { x: number; z: number } } {
  const bodies = systemDetail(sysId).bodies, hub = bodies.find(b => b.sub === 'tradehub') || bodies[1];
  const orb = bodies[hub.parent], dx = orb ? orb.x - hub.x : 0, dz = orb ? orb.z - hub.z : 0, d = Math.hypot(dx, dz);
  return { frame: hub.id, pos: d > 0 ? { x: dx / d * 273, z: dz / d * 273 } : { x: 250, z: 110 } };
}
/** The body `bodyId` among a system's `bodies`. Legacy ids are `sys:index`; real-layout ids are structural (`sys:p2m1`, ISL-63). */
export function bodyIn(bodies: Body[], bodyId: string): Body | null {
  const i = Number(bodyId.split(':')[1]);
  return (Number.isInteger(i) ? bodies[i] : bodies.find(b => b.id === bodyId)) || null;
}
export function findBody(bodyId: string): Body | null {
  const s = Number(bodyId.split(':')[0]);
  if (!galaxy()[s]) return null;
  return bodyIn(systemDetail(s).bodies, bodyId);
}

// ---------------------------------------------------------------- economy

/** Price of a commodity at a site on a given day, including market depth, events and owner tariffs (10.2). */
export function price(site: Site, cid: string, day: number): number {
  return priceAt(site, cid, day, depthValue(site, cid, day));
}
/** Price with the market pushed by `depth` t (market.ts walks this per tonne to price a large trade). */
export function priceAt(site: Site, cid: string, day: number, depth: number): number {
  return Math.max(1, Math.round(undisturbedPrice(site, cid, day) * depthFactor(site, cid, depth)));
}
/** Price before the player's own trading: the seeded price, its daily swing, events and tariffs. */
export function undisturbedPrice(site: Site, cid: string, day: number): number {
  const c = COMMODITY[cid]; const e = ECON[site.econ];
  const h = hashStr(site.id + cid);
  let f = 0.9 + (h % 1000) / 5000;
  const m = e.out.includes(cid) ? ECON_SPREAD.out : e.in.includes(cid) ? ECON_SPREAD.in : 1;
  f *= m === 1 || IN_SYSTEM_MARGIN.share === 1 || !localPairs(site.sysId).has(cid) ? m : 1 + (m - 1) * IN_SYSTEM_MARGIN.share;
  f *= 1 + 0.07 * Math.sin(day / 6 + (h % 628) / 100);
  if (isScaled(galaxySize())) f *= sectorMood(moodSector(site.sysId), day).price; // a scaled galaxy's markets follow their sector's summary price index
  return c.base * f * worldPriceFactor(site, cid, day);
}
/** Commodities that one market of a system makes and another needs: their spread is damped by `IN_SYSTEM_MARGIN` (ISL-145). */
const pairCache = new WeakMap<SysDetail, { n: number; set: Set<string> }>();
function localPairs(sysId: number): Set<string> {
  const det = systemDetail(sysId); let n = 0; for (const b of det.bodies) n += b.sites.length;
  const hit = pairCache.get(det); if (hit && hit.n === n) return hit.set;   // a new holding adds a site: rebuild
  // a site prices a good it lists both ways (industrial alloys) as its maker, as undisturbedPrice does, so a pair is always two markets
  const out = new Set<string>(), inn = new Set<string>();
  for (const b of det.bodies) for (const s of b.sites) {
    const e = ECON[s.econ]; if (!e || !s.services.includes('market')) continue;
    for (const c of e.out) out.add(c);
    for (const c of e.in) if (!e.out.includes(c)) inn.add(c);
  }
  const set = new Set([...out].filter(c => inn.has(c))); pairCache.set(det, { n, set }); return set;
}
/** Which commodities a site has in stock to sell. */
export function stock(site: Site): string[] {
  const e = ECON[site.econ]; const black = site.services.includes('black');
  return COMMODITIES.filter(c => {
    if (c.illegal) return black;
    if (e.out.includes(c.id)) return true;
    if (e.in.includes(c.id)) return false;
    if (c.id === 'relics') return false;
    return hashStr(site.id + c.id + 's') % 100 < (site.kind === 'outpost' || site.kind === 'dig' ? 25 : 55);
  }).map(c => c.id);
}
