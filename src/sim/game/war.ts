// Dynamic faction war (design 8.4). Control 0..100 per faction per contested system, stored in P.diff (3.5).
// ISL-39 interface stub: signatures are the contract the arena and UI code against; behaviour lands in later commits.
import { galaxy } from './galaxy';

/** Faction that holds `sysId` now: the seeded owner unless the galaxy diff overrides it. */
export function systemOwner(sysId: number): string { return galaxy()[sysId]?.faction ?? 'none'; }
/** Faction whose ships fly the lanes of `sysId` (traders, patrols). The arena's populate() should use this, not Sys.faction. */
export function trafficFaction(sysId: number): string { return systemOwner(sysId); }
/** Control of `faction` in `sysId`, 0..100. */
export function controlOf(sysId: number, faction: string): number { return systemOwner(sysId) === faction ? 100 : 0; }
/** Moves control of `faction` in `sys` by `amount` (war missions, player kills). */
export function applyWarEffort(sys: number, faction: string, amount: number): void { void sys; void faction; void amount; }
