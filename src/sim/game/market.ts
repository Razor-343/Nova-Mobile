// Market depth and the world's price modifiers (design 10.2). Selling pushes a market's depth up and its price down,
// buying the reverse; the push recovers with a half-life of DEPTH.halfLife days, and the effect is clamped to
// DEPTH.min..DEPTH.max of the undisturbed price. galaxy.price() reads this, so every screen and transaction sees it.
import { COMMODITY, FACTION } from '../../content/tables';
import { DEPTH, WAR } from '../../content/data/world';
import { clamp, hashStr } from '../../core/util';
import type { Site } from './galaxy';
import { galaxy } from './galaxy';
import { P } from './state';
import { systemOwner } from './war';
import { eventPriceFactor } from './worldEvents';
import { holdingPriceFactor } from './bases';
import { gameDay } from '../clock';

export type TradeSide = 'buy' | 'sell';
const key = (site: Site, cid: string) => `${site.id}|${cid}`;

/** Net tonnes the player has pushed into (+) or pulled out of (-) this market, recovered to `day`. */
export function depthValue(site: Site, cid: string, day: number): number {
  const e = P?.depth?.[key(site, cid)]; if (!e) return 0;
  return e.v * Math.pow(0.5, Math.max(0, day - e.day) / DEPTH.halfLife);
}
/** Tonnes of `cid` that move this market's price by a factor of e. */
export const depthScale = (site: Site, cid: string) =>
  DEPTH.scale * Math.pow(DEPTH.refBase / (COMMODITY[cid]?.base ?? DEPTH.refBase), DEPTH.valueExp) * (DEPTH.siteScale[site.kind] ?? 1);
/** Price multiplier for a market of `cid` pushed by `v` t. */
export const depthFactor = (site: Site, cid: string, v: number) => clamp(Math.exp(-v / depthScale(site, cid)), DEPTH.min, DEPTH.max);

/** Records `qty` t of `cid` bought or sold at `site`, so later prices there reflect it. */
export function recordTrade(site: Site, cid: string, qty: number, side: TradeSide): void {
  if (!P || !(qty > 0)) return;
  const v = depthValue(site, cid, gameDay()) + (side === 'sell' ? qty : -qty);
  P.depth[key(site, cid)] = { v: Math.round(v * 100) / 100, day: gameDay() };
  const keys = Object.keys(P.depth);
  if (keys.length > DEPTH.maxEntries) {
    keys.sort((a, b) => P.depth[a].day - P.depth[b].day);
    for (const k of keys.slice(0, keys.length - DEPTH.maxEntries)) delete P.depth[k];
  }
}

/** World tick: drop depth entries that have recovered. */
export function pruneDepth(day: number): void {
  for (const k in P.depth) { const e = P.depth[k]; if (Math.abs(e.v * Math.pow(0.5, Math.max(0, day - e.day) / DEPTH.halfLife)) < DEPTH.pruneBelow) delete P.depth[k]; }
}

/**
 * Everything the living galaxy does to a price apart from depth: active events, and the tariffs of an owner who took
 * the system from its seeded holder (each faction leans on each commodity differently).
 */
export function worldPriceFactor(site: Site, cid: string, day: number): number {
  if (!P) return 1;
  let f = eventPriceFactor(site.sysId, cid, day) * holdingPriceFactor(site, cid); // ISL-27: a player station with a market undercuts what it holds
  const owner = systemOwner(site.sysId);
  if (owner !== galaxy()[site.sysId].faction && site.faction === owner && FACTION[owner]) f *= 1 + WAR.tariff * ((hashStr(owner + '|' + cid) % 201) / 100 - 1);
  return f;
}
