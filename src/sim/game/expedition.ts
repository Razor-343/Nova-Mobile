// ISL-61: the sim half of "Mount an expedition", shared by the UI (panels.ts acts.explore) and the story walker so both
// take the same path: the site type decides which chains fit, the campaign's own chain jumps the queue, the chain starts.
import { P } from './state';
import { nextChain, startChain } from './chains';
import type { ChainView, ChainWhere } from './chains';
import { expeditionChain } from './campaign';

/** The chain `where` for an expedition mounted at a body / site: a derelict hull, a ruin, or open ground. */
export const exploreWhere = (bodyKind: string, siteKind?: string): Exclude<ChainWhere, 'any'> => (bodyKind === 'derelict' ? 'derelict' : siteKind === 'ruins' ? 'ruins' : 'wild');

/** Starts (or resumes) the event chain for an expedition at a `where` site in the current system. Null when only a one-step event is left. */
export function startExpedition(where: ChainWhere): ChainView | null {
  const id = nextChain(where, expeditionChain(P.sys) ?? undefined);
  return id ? startChain(id) : null;
}
