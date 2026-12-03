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

export interface Holding {
  id: string; name: string; sys: number;
  body: string;                     // body id `${sys}:${idx}`
  mode: 'ground' | 'orbit';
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
