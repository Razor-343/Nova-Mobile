// Patrol infrastructure of a system (ISL-197): which fixed-rule stations a lawful system has. The two site generators (galaxy.ts, realSites.ts)
// place stations from these same functions, and patrol coverage reads them without generating any system's bodies, so the coverage inputs
// can never disagree with the stations a player actually sees.
import { FACTION } from '../../content/tables';
import { hashStr } from '../../core/util';

interface InfraSys { id: number; faction: string; tech: number; danger: number; capital?: boolean }

const lawful = (s: InfraSys): boolean => s.faction !== 'none' && !FACTION[s.faction]?.pirate;

/** A naval base: every lawful capital, and border systems (danger > 0.3, tech >= 3) on a seeded 60% hash roll. */
export function hasNavalBase(s: InfraSys): boolean {
  if (!lawful(s)) return false;
  return !!s.capital || (s.danger > 0.3 && s.tech >= 3 && ((hashStr(`navalbase|${s.id}`) >>> 0) % 1000) / 1000 < 0.6);
}

/** Stations the generators place by fixed rule (trade hub, research station, naval base). Random extras (shipyard, depots) are not counted. */
export function fixedStationCount(s: InfraSys): number {
  if (!lawful(s)) return 0;
  return (s.tech >= 2 ? 1 : 0) + (s.tech >= 4 || s.capital ? 1 : 0) + (hasNavalBase(s) ? 1 : 0);
}
