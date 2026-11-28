import type { GameEvent } from '../schema';
import { RUINS_EVENTS } from './ruins';
import { WILD_EVENTS } from './wild';
import { DERELICT_EVENTS } from './derelict';

export { CHAINS } from './chains';
export { choiceBlock } from './choice';
/** Text encounters for surface expeditions and derelict boarding. Order is preserved from the original table. */
export const EVENTS: GameEvent[] = [...RUINS_EVENTS, ...WILD_EVENTS, ...DERELICT_EVENTS];
