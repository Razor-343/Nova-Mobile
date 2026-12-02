// Shipyard stock (ISL-146, addendum E9): which hulls a station's yard sells. The authored hulls and yard variants keep the ISL-53
// rule (tech, the yard's faction, pirate yards). On top of that, manufacturer builds: a yard stocks the makers of its own region
// first, then the nearest others, within the site's tech level, and never a maker tied to an enemy of the site's faction. Each
// stocked maker offers a few of its classes in the Mk tiers the site's tech allows and a seeded size. World data only: nothing
// here depends on the player, so every player at one yard sees the same list (Addendum D).
import { FACTION, SHIP, SHIPS, YARD_VARIANTS, GALAXY_SEED, SHIP_MAKERS, ShipDef } from '../../content/tables';
import { makerBases, makerHull, sizesFor, type ShipMaker } from '../../content/shipMakers';
import type { MkTier } from '../../content/schema';
import { RNG } from '../../core/util';
import { galaxy, type Site } from './galaxy';
import { galaxySize, isScaled, mapExtent, onGalaxyReset, regionOfSector, regionCount, sectorAtPoint, sectorOf } from './galaxyScale';

/** How many makers a yard carries, and how many hulls each shows. */
export const YARD_MAKERS = 6, YARD_HULLS_PER_MAKER = 3;

/** A maker's home point in map units: its 0..1 fractions over the galaxy's map extent. */
export function makerHomeXY(m: ShipMaker): { x: number; y: number } {
  const e = isScaled(galaxySize()) ? mapExtent() : LEGACY_EXTENT;
  return { x: (m.home.u - 0.5) * 2 * e, y: (m.home.v - 0.5) * 2 * e };
}
/** The original 180-system galaxy has no sector grid; its systems lie within about this radius of the centre (galaxy.ts). */
const LEGACY_EXTENT = 1400;

const regionCache = new Map<string, number>();
onGalaxyReset(() => regionCache.clear());
/** The region a maker calls home: the region of the sector under its home point. The unscaled galaxy is one region (0). Off-grid points go to region 0 too. */
export function makerRegion(m: ShipMaker): number {
  if (!isScaled(galaxySize())) return 0;
  const hit = regionCache.get(m.id); if (hit !== undefined) return hit;
  const { x, y } = makerHomeXY(m), si = sectorAtPoint(x, y);
  const ri = si >= 0 ? regionOfSector(si) : 0;
  regionCache.set(m.id, ri); return ri;
}
/** Makers whose home is region `ri`, in generation order. */
export const regionMakers = (ri: number): ShipMaker[] => SHIP_MAKERS.filter(m => makerRegion(m) === ri);
/** The region a system is in. */
export const systemRegion = (sysId: number): number => isScaled(galaxySize()) ? regionOfSector(sectorOf(sysId)) : 0;
export { regionCount };

/** True when a maker's faction ties would keep it out of a yard of `faction`: it builds for one of the faction's enemies, or for a faction that counts this one an enemy. */
export function makerBarred(m: ShipMaker, faction: string): boolean {
  const f = FACTION[faction]; if (!f) return false;
  return m.factions.some(t => f.enemies.includes(t) || !!FACTION[t]?.enemies.includes(faction));
}

/**
 * The makers a yard stocks: those of the site's own region first (nearest home point first), then the nearest from elsewhere, up to
 * YARD_MAKERS, each with tech <= the site's and none barred by faction. A pirate yard (black market) also admits makers tied to a pirate faction.
 */
export function yardMakers(site: Site): ShipMaker[] {
  const sys = galaxy()[site.sysId]; if (!sys) return [];
  const ri = systemRegion(site.sysId), pirateYard = site.services.includes('black');
  const dist = (m: ShipMaker) => { const h = makerHomeXY(m); return Math.hypot(h.x - sys.x, h.y - sys.y); };
  const ok = (m: ShipMaker) => m.tech <= site.tech && (!makerBarred(m, site.faction) || (pirateYard && m.factions.some(t => !!FACTION[t]?.pirate)));
  const pool = SHIP_MAKERS.filter(ok).map(m => ({ m, d: dist(m), home: makerRegion(m) === ri }));
  pool.sort((a, b) => (a.home === b.home ? a.d - b.d : a.home ? -1 : 1));
  return pool.slice(0, YARD_MAKERS).map(p => p.m);
}

/** The Mk tiers a site's tech and a maker's tech allow: up to min(site, maker), never below Mk I. */
export const mkTiersAt = (siteTech: number, maker: ShipMaker): MkTier[] => {
  const top = Math.max(1, Math.min(5, siteTech, maker.tech)) as MkTier;
  return top === 1 ? [1] : [(top - 1) as MkTier, top];
};

/** The manufacturer builds on offer at a yard: a seeded pick of each stocked maker's bases, in the tiers and sizes the yard allows. Faction hulls follow the ISL-53 rule. */
export function yardMakerHulls(site: Site): ShipDef[] {
  const out: ShipDef[] = [], pirateYard = site.services.includes('black');
  for (const m of yardMakers(site)) {
    const r = new RNG(`${GALAXY_SEED}|yard|${site.id}|${m.id}`);
    const bases = makerBases(m).filter(b => b.tech <= site.tech && (!b.faction || b.faction === site.faction || (pirateYard && !!FACTION[b.faction]?.pirate)));
    const picks = r.shuffle(bases).slice(0, YARD_HULLS_PER_MAKER), tiers = mkTiersAt(site.tech, m);
    for (const b of picks) { const sizes = sizesFor(b); out.push(makerHull(b, m, r.pick(tiers), r.pick(sizes))); }
  }
  return out;
}

/** Everything a yard sells apart from the ship the buyer flies: authored hulls and yard variants (ISL-53 rule) plus the manufacturer builds, cheapest first. */
export function yardStock(site: Site, exceptId?: string): ShipDef[] {
  const pirateYard = site.services.includes('black');
  const classic = [...SHIPS, ...YARD_VARIANTS].filter(d => d.tech <= site.tech && (!d.faction || d.faction === site.faction || (pirateYard && !!FACTION[d.faction]?.pirate)));
  return [...classic, ...yardMakerHulls(site)].filter(d => d.id !== exceptId).sort((a, b) => a.cost - b.cost);
}

/** The maker of a hull on offer, if it is a manufacturer build. */
export const hullMaker = (d: ShipDef): ShipMaker | undefined => (d.maker ? SHIP_MAKERS.find(m => m.id === d.maker) : undefined);
/** Whether an id names a hull the yard system can sell or load: authored, yard variant or a resolvable maker build. */
export const knownHull = (id: string): boolean => !!SHIP[id];
