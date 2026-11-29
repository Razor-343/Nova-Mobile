// First-hour tutorial state machine (design 7.1), pure: no DOM, no world. The runtime feeds it events; it moves the
// persisted TutProgress forward one step at a time. One step teaches one thing and ends when the player does it.
import type { TutProgress } from '../../sim/game/state';

export type TutStep = 'steer' | 'thrust' | 'drift' | 'fire' | 'pd' | 'escape' | 'dock' | 'buy' | 'sell' | 'contract' | 'map' | 'jump' | 'deliver' | 'branch' | 'done';
export type TutEvent = 'steered' | 'thrusted' | 'drifted' | 'fired' | 'defended' | 'escaped' | 'docked' | 'bought' | 'sold' | 'accepted' | 'mapOpened' | 'jumped' | 'delivered' | 'picked' | 'skip';

/** The path through the tutorial, in order. 'done' means the sandbox is open. */
export const STEPS: readonly TutStep[] = ['steer', 'thrust', 'drift', 'fire', 'pd', 'escape', 'dock', 'buy', 'sell', 'contract', 'map', 'jump', 'deliver', 'branch', 'done'];
/** The one event that completes each step. */
export const TRIGGER: Readonly<Record<Exclude<TutStep, 'done'>, TutEvent>> = {
  steer: 'steered', thrust: 'thrusted', drift: 'drifted', fire: 'fired', pd: 'defended', escape: 'escaped', dock: 'docked', buy: 'bought', sell: 'sold',
  contract: 'accepted', map: 'mapOpened', jump: 'jumped', deliver: 'delivered', branch: 'picked',
};
/** Steps flown in the cold open, before the escape jump lands in the mentor's system. */
export const COLD_STEPS: readonly TutStep[] = ['steer', 'thrust', 'drift', 'fire', 'pd', 'escape'];

export const isStep = (s: string): s is TutStep => (STEPS as readonly string[]).includes(s);
export const stepIndex = (s: string): number => STEPS.indexOf(s as TutStep);
export const isDone = (t: TutProgress): boolean => t.step === 'done';
export const inColdOpen = (t: TutProgress): boolean => (COLD_STEPS as readonly string[]).includes(t.step);
/** The i18n key of the one-sentence instruction for the current step ('' when finished). */
export const stepKey = (t: TutProgress): string => (isDone(t) ? '' : `tut.step.${t.step}`);

/** Applies an event. Returns true when the step changed. 'skip' always finishes; any other event only counts for the step it belongs to. */
export function applyEvent(t: TutProgress, ev: TutEvent): boolean {
  if (isDone(t)) return false;
  if (ev === 'skip') { t.step = 'done'; t.skipped = true; return true; }
  if (!isStep(t.step) || TRIGGER[t.step as Exclude<TutStep, 'done'>] !== ev) return false;
  t.step = STEPS[stepIndex(t.step) + 1];
  return true;
}

/** Makes sure a loaded progress block names a real step (a stale or unknown one finishes the tutorial rather than trapping the player). */
export function normalise(t: TutProgress): TutProgress {
  if (!isStep(t.step)) t.step = 'done';
  return t;
}

// ---- contextual first-time tips (design 7.1 step 5)

export type TipId = 'gas' | 'derelict' | 'customs' | 'asteroids' | 'ruins';
export const TIPS: readonly TipId[] = ['gas', 'derelict', 'customs', 'asteroids', 'ruins'];
export const tipKey = (id: TipId): string => `tip.${id}`;

/** Which tip, if any, a context unlocks. Tips never interrupt the scripted steps, only appear once each, and obey the Tips toggle. */
export function tipFor(t: TutProgress, ctx: { bodyKind?: string; sub?: string; customs?: boolean; ruins?: boolean }): TipId | null {
  if (!t.tips || !isDone(t)) return null;
  let id: TipId | null = null;
  if (ctx.customs) id = 'customs';
  else if (ctx.ruins) id = 'ruins';
  else if (ctx.bodyKind === 'derelict') id = 'derelict';
  else if (ctx.bodyKind === 'field') id = 'asteroids';
  else if (ctx.bodyKind === 'planet' && (ctx.sub === 'gas' || ctx.sub === 'icegiant')) id = 'gas';
  return id && !t.seen.includes(id) ? id : null;
}
/** Records a tip as seen (kept short so the save stays small). */
export function markSeen(t: TutProgress, id: TipId): void { if (!t.seen.includes(id)) t.seen.push(id); }
