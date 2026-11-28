// Market depth and dynamic price modifiers (design 10.2). ISL-39 interface stub.
import type { Site } from './galaxy';

export type TradeSide = 'buy' | 'sell';
/** Records `qty` t of `cid` bought or sold at `site`, so later prices there reflect it. */
export function recordTrade(site: Site, cid: string, qty: number, side: TradeSide): void { void site; void cid; void qty; void side; }
