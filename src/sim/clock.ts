// The galaxy clock (ISL-65, Addendum D1). All game time comes from the wall clock through GALAXY_TIME_RATIO, and every reader of
// "what day is it" goes through gameDay(). Nothing here speeds up or pauses: the clock keeps running while the app is closed,
// and the world catches up when the pilot comes back (worldTick.ts). A save keeps only an anchor, never a day counter.
//
// Multiplayer-readiness (D5): the clock is the one place that touches Date, and it can be swapped (setWallClock) for a server time
// source later without touching any rule.
import { AWAY } from '../content/data/world';

/** The single time constant: galaxy days per real day. 24 means 1 real hour = 1 galaxy day. The owner can change it (D7.1). */
export const GALAXY_TIME_RATIO = 24;
/** Real milliseconds in one galaxy day. */
export const DAY_MS = 86_400_000 / GALAXY_TIME_RATIO;

let wall: () => number = () => Date.now();
/** Replaces the wall-clock source (tests, and later a server clock). Pass null to restore Date.now. */
export function setWallClock(f: (() => number) | null): void { wall = f ?? (() => Date.now()); }
export const wallNow = (): number => wall();

/** The saved clock anchor: `epoch` is the wall time (ms) at which galaxy day 1 began; `seen` is the last wall time the game was running. */
export interface ClockState { epoch: number; seen: number }

let st: ClockState = { epoch: wall(), seen: wall() };
/** Absences are not saved: they are found again from `seen` the first time a loaded game looks at the clock. Kept per state so a temporary rebind (migration) cannot lose them. */
const aways = new WeakMap<ClockState, { from: number; through: number }>();
const away = (): { from: number; through: number } => { let a = aways.get(st); if (!a) aways.set(st, a = { from: 0, through: 0 }); return a; };

/** A fresh clock whose current galaxy day is `day` (a new game starts at day 1). */
export const newClock = (day = 1, now = wall()): ClockState => ({ epoch: now - (day - 1) * DAY_MS, seen: now });
/** Points the module at the active player's clock state. Called by setPlayer / newPlayer. */
export function bindClock(s: ClockState): void { st = s; }
export const clockState = (): ClockState => st;

/** Galaxy day (1-based) of a wall time under a given anchor. */
export const dayAt = (epoch: number, ms: number): number => Math.max(1, 1 + Math.floor((ms - epoch) / DAY_MS));
/** The current galaxy day. Contract deadlines, wages, rent, the world tick and market recovery all read this. */
export const gameDay = (): number => dayAt(st.epoch, wall());
/** The current galaxy time in fractional days (day 1 starts at 1.0). */
export const galaxyDays = (): number => Math.max(1, 1 + (wall() - st.epoch) / DAY_MS);
/** Real milliseconds until `day` ends, i.e. until a contract due that day lapses. Negative once it has. */
export const msUntilDayEnds = (day: number): number => st.epoch + day * DAY_MS - wall();
/** Real milliseconds a span of galaxy days takes. */
export const realMs = (days: number): number => days * DAY_MS;

/** "3h 20m", "45m", "2d 4h", "<1m": a real-time duration for the UI. */
export function formatReal(ms: number): string {
  if (!(ms > 0)) return 'now';
  const m = Math.floor(ms / 60_000); if (m < 1) return '<1m';
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d}d ${h}h` : h ? (mm ? `${h}h ${mm}m` : `${h}h`) : `${mm}m`;
}
/** Deadline text for a contract due on galaxy day `day`: real time left, or "overdue". */
export function deadlineText(day: number): string {
  const ms = msUntilDayEnds(day); return ms > 0 ? `due in ${formatReal(ms)}` : 'overdue';
}

/**
 * Looks at the wall clock. When the game was last seen at least AWAY.minGapDays ago (app closed, tab suspended, phone locked), the
 * days since then are an absence: world ticks inside it run in away mode (isAwayDay / awayCharges). Cheap; call every frame or second, and before every save (a save stamps `seen`).
 * Returns the length of the absence in galaxy days, or 0.
 */
export function pulse(): number {
  const now = wall(); let gone = 0;
  if (now < st.seen) st.seen = now; // a device clock set back never refunds time
  const was = dayAt(st.epoch, st.seen), is = dayAt(st.epoch, now);
  if ((now - st.seen) / DAY_MS >= AWAY.minGapDays && is > was) { const a = away(); a.from = was + 1; a.through = is; gone = is - was; }
  st.seen = now;
  return gone;
}
/** True for a galaxy day that passed while the pilot was away: crew are on leave and nothing hostile touches unattended ships. */
export const isAwayDay = (day: number): boolean => { const a = away(); return day >= a.from && day <= a.through; };
/** Whether wages and rent are still charged for this away day: only the last AWAY.chargeDays of an absence. */
export const awayCharges = (day: number): boolean => day > away().through - AWAY.chargeDays;

/** Re-anchors so that the current galaxy day is `day` (start of that day). For tests, debugging and migration. */
export function setGameDay(day: number): void { st.epoch = wall() - (day - 1) * DAY_MS; st.seen = wall(); }
/** Moves the clock forward by whole galaxy days as if the pilot had stayed in for them (tests and simulations; the game never calls it). */
export function advanceGameDays(days: number): void { st.epoch -= days * DAY_MS; st.seen = wall(); }
