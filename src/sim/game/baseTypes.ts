// ISL-27 shared contract: the plain-data types of player outposts and stations (design 8.6, Addendum B5).
// Types and defaults only: no import of state.ts, so state.ts, migrate.ts and the UI can all depend on it without cycles.
// Behaviour lives in bases.ts.
import type { BaseModuleId } from '../../content/data/bases';

/** One structure or module of a holding. `building` modules wait for materials, then for `days` of work. */
export interface BaseModuleState {
  id: BaseModuleId; level: number; state: 'building' | 'built';
  need: Record<string, number>;     // materials still to be drawn from the store (building only)
  days: number;                     // days of work left once the materials are in (building only)
  downUntil: number;                // damaged by a raid: offline until this day
}

/** A claim the player holds: a ground outpost, or a station (orbital, or an upgraded outpost). Ownership is mirrored in P.diff.outposts. */
export const HOLDING_NAME_MAX = 32;
/** A holding name as stored: control characters dropped, whitespace collapsed, trimmed, cut to the limit. Markup brackets are refused on entry and stripped here. */
export const tidyHoldingName = (raw: unknown): string => typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, HOLDING_NAME_MAX) : '';

/**
 * ISL-147: where an orbit holding's station rides, on rails: a circular orbit of `rKm` around the host body (`Holding.body`, the
 * star for a station placed in open space), at angle `phase` (radians) at galaxy time 0, in height layer `layer` (0 = the flight
 * plane). Placed at any free coordinate (placement.ts). Holdings from before ISL-147 have none and keep the orbit their seed gave them.
 */
export interface HoldingOrbit { rKm: number; phase: number; layer: number }

export interface Holding {
  id: string; name: string; sys: number;
  body: string;                     // body id `${sys}:${idx}`
  mode: 'ground' | 'orbit';
  /** ISL-147: the station's orbit when it was placed at a coordinate (save v16). */
  at?: HoldingOrbit;
  kind: 'outpost' | 'station';
  since: number;
  modules: BaseModuleState[];
  sell: boolean;                    // the market sells surplus goods (not materials still needed) each day
  besiegedUntil: number;            // production is halved until this day
  raidsHeld: number; raidsLost: number;
  /** Upkeep went unpaid on the latest day: the holding idles (not saved; the next tick finds it again). */
  idle?: boolean;
  last: string;                     // result line of the latest day with news, shown on the holding's tab
}

/** Save v9 section. */
export interface BasesState {
  list: Holding[];
  nextId: number;
  /** Credits spent on and earned by holdings since the first claim: the economy test and the assets window read it. */
  ledger: { spent: number; earned: number };
  /** Last day processed (the tick is idempotent per day). */
  day: number;
}
export const basesDefaults = (day = 1): BasesState => ({ list: [], nextId: 1, ledger: { spent: 0, earned: 0 }, day });
