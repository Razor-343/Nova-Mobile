// Shared setup for the world-sim suites (ISL-39).
import { FACTION } from '../../src/content/tables';
import { newPlayer, P } from '../../src/sim/game/state';
import { contestedSystems } from '../../src/sim/game/war';
import { allSites, galaxy } from '../../src/sim/game/galaxy';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

export const fresh = (sys = 0) => { newPlayer('Tester', sys); return P; };
/** A contested system where two lawful powers fight (owner first). */
export function lawfulFront(): { sys: number; owner: string; enemy: string } {
  for (const [sys, cl] of contestedSystems()) {
    const enemy = cl.slice(1).find(f => !FACTION[f].pirate);
    if (!FACTION[cl[0]].pirate && enemy && !galaxy()[sys].capital) return { sys, owner: cl[0], enemy };
  }
  throw new Error('no lawful front in the seeded galaxy');
}
/** A contested system with a pirate challenger. */
export function pirateFront(): { sys: number; owner: string; pirate: string } {
  for (const [sys, cl] of contestedSystems()) {
    const pirate = cl.slice(1).find(f => FACTION[f].pirate);
    if (!FACTION[cl[0]].pirate && pirate) return { sys, owner: cl[0], pirate };
  }
  throw new Error('no pirate front in the seeded galaxy');
}
/** A lawful market site (no black market) in a lawful system. */
export function lawfulMarket() {
  for (const s of galaxy()) {
    if (!FACTION[s.faction] || FACTION[s.faction].pirate) continue;
    const site = allSites(s.id).find(x => x.services.includes('market') && !x.services.includes('black') && x.faction === s.faction && x.kind === 'station');
    if (site) return site;
  }
  throw new Error('no lawful market');
}
export function blackMarket() {
  for (const s of galaxy()) { const site = allSites(s.id).find(x => x.services.includes('black')); if (site) return site; }
  throw new Error('no black market');
}
