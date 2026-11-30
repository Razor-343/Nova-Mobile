// ISL-25 (M4) shared contract: the plain-data types of the living galaxy (design 8.1, 8.4, 8.5, 10.2).
// Types and constants only, no imports from the rest of sim/game, so state.ts, the world tick, the arena and the UI
// can all depend on it without cycles. Behaviour lives in the modules named below.

/** Wingmen (8.1). Owned by the fleet code: sim/game/fleet.ts (rules), arena.ts (flight), ui (radial menu, cantina). */
export type WingOrder = 'attack' | 'defend' | 'hold' | 'mine' | 'formation' | 'dock';
export const WING_ORDERS: readonly WingOrder[] = ['attack', 'defend', 'hold', 'mine', 'formation', 'dock'];
export interface Wingman {
  id: string; name: string; portrait: number;       // portrait: index into a procedural portrait set
  skill: number;                                     // 1..10 pilot skill: scales accuracy, reaction and evasion
  wage: number;                                      // credits per day, paid on day ticks (a sink, 10.1)
  line: string;                                      // personality line shown at the cantina
  faction: string; ship: string; mods: string[];     // the ship hired together with the pilot
  hull: number;                                      // persisted hull (absolute points); damage carries between systems
  xp: number; kills: number; level: number;          // levels from kills and survival; permadeath on loss
  order: WingOrder; hiredDay: number;
}
/** Absolute escort limit (Command tier V). Below it, progression.escortCeiling() rises 4 -> 8 with Command rank and fleet.fleetCap() gives slots from kills plus Command (9.1). */
export const MAX_FLEET = 8;

/** Law (8.5). One status per faction; bounty is credits owed to that faction. */
export type LegalStatus = 'clean' | 'suspect' | 'wanted' | 'kos';
export const LEGAL_STATUSES: readonly LegalStatus[] = ['clean', 'suspect', 'wanted', 'kos'];

/** Faction war and dynamic events (8.4, 10.2), stored in the save and advanced only on day ticks. */
export type WorldEventKind = 'famine' | 'war' | 'plague' | 'boom';
export interface WorldEvent { id: string; kind: WorldEventKind; sys: number; start: number; until: number; }
export interface NewsItem { day: number; kind: 'war' | 'event' | 'law' | 'market' | 'player'; text: string; sys?: number; }
export const NEWS_CAP = 30;

/** Market depth (10.2): net tonnes the player has pushed into (+) or pulled out of (-) a market, and when it was last touched. */
export interface DepthEntry { v: number; day: number; }

/** Control value of `faction` in system `sys` lives in GalaxyDiff.strength under this key, 0..100 (8.4, 3.5). */
export const controlKey = (sys: number, faction: string) => `${sys}|${faction}`;

/** The M4 slice of the Player, with its defaults. state.ts spreads this into newPlayer; migrate.ts fills it on v3 -> v4. */
export interface LivingState {
  fleet: Wingman[];
  bounty: Record<string, number>;          // faction id -> credits of outstanding bounty
  news: NewsItem[];                        // newest first, capped at NEWS_CAP
  worldEvents: WorldEvent[];
  depth: Record<string, DepthEntry>;       // key `${siteId}|${commodityId}`
  lastTick: number;                        // last day the world tick processed
  insured: boolean;                        // insurance policy on the current ship (10.2)
  fakeUntil: number;                       // day the fake transponder expires; 0 when none (8.5)
}
export const livingDefaults = (day: number): LivingState => ({ fleet: [], bounty: {}, news: [], worldEvents: [], depth: {}, lastTick: day, insured: false, fakeUntil: 0 });
