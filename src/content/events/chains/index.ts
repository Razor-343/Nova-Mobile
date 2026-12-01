import type { EventChain } from '../../schema';
import { DERELICT_CHAINS } from './derelict';
import { RUINS_CHAINS } from './ruins';
import { WILD_CHAINS } from './wild';
import { ANY_CHAINS } from './any';
import { DEEP_CHAINS } from './deepspace';
import { CAMPAIGN_CHAINS } from './campaign';

// Authored multi-step event chains. A chain is a graph of steps; an outcome's `next` names the step it leads to,
// and an outcome without `next` ends the chain. The validator checks links resolve and every step is reachable.
export const CHAINS: EventChain[] = [...DERELICT_CHAINS, ...RUINS_CHAINS, ...WILD_CHAINS, ...ANY_CHAINS, ...DEEP_CHAINS, ...CAMPAIGN_CHAINS];
