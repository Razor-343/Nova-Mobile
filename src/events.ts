// Compatibility shim: event content now lives in src/content/events/. Export names are unchanged.
export type { Outcome, Choice, GameEvent } from './content/schema';
export { EVENTS, choiceBlock } from './content/events';
