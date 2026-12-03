// ISL-50: where campaign missions happen. Systems and sites are seeded, so missions name a rule (SysRef / SiteRef in
// content/schema.ts) and this resolves it against the galaxy seed, the player's position and the living galaxy.
// Deterministic: the same (rule, origin, seed) always picks the same place on the same galaxy diff.
import { FACTION, GALAXY_SEED } from '../../content/tables';
import type { SiteRef, SysRef } from '../../content/schema';
import { hashStr } from '../../core/util';
import { galaxy, allSites, Site } from './galaxy';
import { galaxySize, isScaled, onGalaxyReset, storyPool } from './galaxyScale';
import { systemOwner } from './war';

/** Farthest ring byJumps walks at Galaxy size. */
const BYJUMPS_LIMIT = 12;
/**
 * Systems in breadth-first order from `from` with their jump distance; ties broken by id so the order is stable.
 * With `enough`, the walk stops before the next ring once `enough.n` systems other than `from` pass `enough.want` within the
 * rings already walked: a caller that keeps the nearest n by jumps gets the same answer without building far sectors (ISL-145's
 * gate trunks reach across the galaxy in a few jumps).
 */
export function byJumps(from: number, enough?: { n: number; want: (id: number) => boolean }): { id: number; jumps: number }[] {
  const g = galaxy(); const limit = galaxySize() > 2000 ? BYJUMPS_LIMIT : Infinity; /* Galaxy size: never walk all 10,000 systems */ const seen = new Map<number, number>([[from, 0]]); const q = [from]; const out = [{ id: from, jumps: 0 }];
  let ring = 0;
  while (q.length) {
    const c = q.shift()!; const d = seen.get(c)!; if (d >= limit) continue;
    if (enough && d > ring) { ring = d; if (out.filter(x => x.jumps <= d && x.id !== from && enough.want(x.id)).length >= enough.n) break; }
    for (const l of [...g[c].links].sort((a, b) => a - b)) if (!seen.has(l)) { seen.set(l, d + 1); q.push(l); out.push({ id: l, jumps: d + 1 }); }
  }
  return out;
}

/** Number of systems in the precursor gate region (design 7.2: about 12). */
export const GATE_REGION_SIZE = 12;
let gate: number[] | null = null;
onGalaxyReset(() => { gate = null; });

/**
 * The gate region: the unclaimed system farthest from the galactic core (ties on a seeded hash) and the nearest
 * non-capital systems around it, preferring unclaimed ones. Element 0 is the gate system itself. Seeded, never stored.
 */
export function gateRegion(): number[] {
  if (gate) return gate;
  const g = galaxy(); const all = isScaled(galaxySize()) ? storyPool() : g; // scaled galaxies keep the story in the original-sized core
  const wild = all.filter(s => s.faction === 'none');
  const pool = wild.length ? wild : all.filter(s => !s.capital);
  const key = (s: { id: number; x: number; y: number }) => Math.hypot(s.x, s.y) + (hashStr(`gate|${GALAXY_SEED}|${s.id}`) % 1000) / 1e6;
  const core = pool.reduce((a, b) => (key(b) > key(a) ? b : a));
  const near = byJumps(core.id, { n: GATE_REGION_SIZE - 1, want: id => !g[id].capital }).filter(x => !g[x.id].capital);
  const wildFirst = [...near.filter(x => g[x.id].faction === 'none'), ...near.filter(x => g[x.id].faction !== 'none')]
    .sort((a, b) => a.jumps - b.jumps || Number(g[a.id].faction !== 'none') - Number(g[b.id].faction !== 'none') || a.id - b.id);
  gate = [core.id, ...wildFirst.filter(x => x.id !== core.id).slice(0, GATE_REGION_SIZE - 1).map(x => x.id)];
  return gate;
}
export const gateSystem = (): number => gateRegion()[0];

const inGate = (id: number) => gateRegion().includes(id);
const seeded = <T>(arr: T[], seed: number): T => arr[seed % arr.length];

/**
 * Resolves a SysRef from `from` (the player's system when the mission is accepted).
 *   near      an inhabited system 1..jumps (default 2) away, seeded pick
 *   faction   the nearest system `faction` holds now (after the war diff)
 *   frontier  the nearest unclaimed system outside the gate region (next to `faction` space when one is named)
 *   gate      the gate system
 * Falls back to `from` only when nothing in the galaxy matches.
 */
export function resolveSys(ref: SysRef, from: number, seed: number): number {
  const g = galaxy(); const order = byJumps(from);
  if (ref.rule === 'gate') return gateSystem();
  if (ref.rule === 'faction' && ref.faction) {
    const hit = order.find(x => systemOwner(x.id) === ref.faction);
    if (hit) return hit.id;
  }
  if (ref.rule === 'frontier') {
    const borders = (id: number) => !ref.faction || g[id].links.some(l => systemOwner(l) === ref.faction);
    const hit = order.find(x => x.jumps > 0 && g[x.id].faction === 'none' && !inGate(x.id) && borders(x.id))
      ?? order.find(x => x.jumps > 0 && g[x.id].faction === 'none' && !inGate(x.id));
    if (hit) return hit.id;
  }
  const max = Math.max(1, ref.jumps ?? 2);
  const cands = order.filter(x => x.jumps >= 1 && x.jumps <= max && systemOwner(x.id) !== 'none').map(x => x.id);
  if (cands.length) return seeded(cands, seed);
  return order.find(x => x.jumps >= 1)?.id ?? from;
}

/** Sites where something can be handed over: markets first, then any settlement, then any site. */
function bestSite(sysId: number, faction?: string): Site | null {
  const all = allSites(sysId).filter(s => !faction || s.faction === faction);
  return all.find(s => s.services.includes('market')) ?? all.find(s => s.kind !== 'ruins' && s.kind !== 'wild') ?? all[0] ?? null;
}

/**
 * Resolves a SiteRef from `from`. `giverFaction` is the faction of the mission's giver (for the `giver` rule).
 *   giver     the nearest site of the giver's faction (a market where there is one)
 *   faction   the nearest site of `faction`
 *   frontier  a site in the nearest unclaimed system that has one, outside the gate region
 *   gate      a site in the gate region, nearest the gate system first
 * Falls back to the nearest site of any kind.
 */
export function resolveSite(ref: SiteRef, from: number, giverFaction: string | undefined): { sys: number; site: string } {
  const g = galaxy();
  const scan = (order: number[], pick: (id: number) => Site | null) => { for (const id of order) { const s = pick(id); if (s) return { sys: id, site: s.id }; } return null; };
  const order = byJumps(from).map(x => x.id);
  let hit: { sys: number; site: string } | null = null;
  if (ref.rule === 'giver' && giverFaction && FACTION[giverFaction]) hit = scan(order, id => bestSite(id, giverFaction));
  else if (ref.rule === 'faction' && ref.faction) hit = scan(order, id => bestSite(id, ref.faction));
  else if (ref.rule === 'frontier') hit = scan(order.filter(id => g[id].faction === 'none' && !inGate(id)), id => bestSite(id));
  else if (ref.rule === 'gate') hit = scan(byJumps(gateSystem()).map(x => x.id), id => bestSite(id));
  return hit ?? scan(order, id => bestSite(id)) ?? { sys: from, site: '' };
}
