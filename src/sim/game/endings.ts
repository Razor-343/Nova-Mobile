// ISL-50: the three campaign endings (design 7.2) and what each does to the galaxy for continued sandbox play (8.4).
// Every change goes into the galaxy diff through war.claimSystems, so it persists in the save and the war tick,
// prices, traffic and shipyards all follow it.
import { FACTION } from '../../content/tables';
import type { Ending } from '../../content/schema';
import { galaxy } from './galaxy';
import { P, logLine } from './state';
import { claimSystems } from './war';
import { gateRegion, gateSystem } from './storyPlaces';

/** Who holds the gate systems after each ending. `faction` goes to the Act II patron (Hegemony if none was chosen). */
export function endingHolder(e: Ending, patron: string | null): string {
  if (e === 'seal') return FACTION.ashen ? 'ashen' : 'independent';
  if (e === 'open') return 'independent';
  return patron && FACTION[patron] ? patron : 'hegemony';
}
/** Systems an ending hands over: sealing keeps only the gate itself guarded; the other endings open the whole region. */
export const endingSystems = (e: Ending): number[] => (e === 'seal' ? [gateSystem()] : gateRegion());

/** Records the ending and writes its permanent galaxy change. Idempotent: a second call with an ending set does nothing. */
export function applyEnding(e: Ending): boolean {
  const s = P.story; if (s.ending) return false;
  s.ending = e;
  const holder = endingHolder(e, s.patron); const name = galaxy()[gateSystem()].name; const f = FACTION[holder]?.short ?? holder;
  const text = e === 'seal' ? `The precursor gate at ${name} goes dark. ${f} ships hold station over the dead ring.`
    : e === 'open' ? `The gate at ${name} stands open to every flag. Independent prospectors pour into the new lanes.`
      : `${f} fleets take the gate at ${name} and the systems beyond it. Their pickets turn everyone else away.`;
  claimSystems(endingSystems(e), holder, text);
  logLine(text);
  return true;
}
