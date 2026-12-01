// ISL-67 shared contract: the plain-data types of player gateways (Addendum D4). Types and defaults only, no imports of state.ts,
// so state.ts, migrate.ts and the UI can depend on it without cycles. Behaviour lives in gateways.ts.
// World state (Addendum D5.4): a gate belongs to the world with the station it is built on. Stable ids: `gate:<holding id>`.

/** The owner's access rules. Every rule is optional; a gate with none set is open. */
export interface GateAccess {
  /** Credits per jump, paid into the entry gate's till. 0 = free. */
  toll: number;
  /** Only travellers with at least this standing with `faction` may pass. */
  standing: { faction: string; min: number } | null;
  /** Only these flags (faction ids, or `player`) may pass. null = anyone. The owner's own ships (`player`) always pass this rule. */
  allow: string[] | null;
  /** Contraband scan: a ship carrying illegal cargo is refused. */
  scan: boolean;
  /** Open only on these days of the galaxy week (day % 7), from..to inclusive, wrapping. null = always. */
  days: { from: number; to: number } | null;
}
export const openAccess = (): GateAccess => ({ toll: 0, standing: null, allow: null, scan: false, days: null });

export interface Gate {
  id: string; holding: string;
  /** Id of the gate at the far end, or null while unlinked. Links are kept in step on both ends. */
  link: string | null;
  access: GateAccess;
  /** Paid for with the owner of the system (an unlicensed gate in faction space is hostile). */
  licensed: boolean;
  /** The faction was told and has reacted to the link (once). */
  warned: boolean;
  /** Gone dark: the standby fuel ran out. It restarts when the store holds the standby fuel again. */
  dark: boolean;
  /** The last day the standby fuel was burnt. A gate with this day and an empty store is paid up; one never paid, or paid earlier, needs the fuel on hand. */
  paid?: number;
  /** Tolls collected and not yet taken. */
  till: number;
  /** Mass sent through on `day` (the daily limit), and the real-time ms at which each ship may jump again. */
  load: { day: number; mass: number };
  cool: Record<string, number>;
  jumps: number;
  last: string;
}

export interface GatesState {
  list: Gate[];
  /** Totals since the first gate: tolls earned, He-3 burnt crossing. */
  ledger: { tolls: number; fuel: number };
  /** Last day processed (the tick is idempotent per day). */
  day: number;
}
export const gatesDefaults = (day = 1): GatesState => ({ list: [], ledger: { tolls: 0, fuel: 0 }, day });
export const newGate = (holding: string): Gate => ({ id: `gate:${holding}`, holding, link: null, access: openAccess(), licensed: false, warned: false, dark: false, till: 0, load: { day: 0, mass: 0 }, cool: {}, jumps: 0, last: '' });
