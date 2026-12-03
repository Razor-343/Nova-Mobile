// Patrol infrastructure of a system (ISL-197): which stations a lawful system really has. The site generators (galaxy.ts legacy layout,
// realSites.ts real layout) are untouched, because every saved site id depends on their RNG stream; coverage reads the generated result
// instead. Only a capital or a border system (danger > 0.3, tech >= 3) can hold a naval base, so only those are ever generated to find out,
// and the answer is remembered per layout.
import { FACTION } from '../../content/tables';
import { galaxy, systemDetail } from './galaxy';
import { layout } from './layout';
import { onGalaxyReset } from './galaxyScale';

interface InfraSys { id: number; faction: string; tech: number; danger: number; capital?: boolean }

const lawful = (s: InfraSys): boolean => s.faction !== 'none' && !FACTION[s.faction]?.pirate;
const known = new Map<string, boolean>();
onGalaxyReset(() => known.clear());

/** A naval base: a military station of the system's own lawful faction, as generated in the running layout. */
export function hasNavalBase(s: InfraSys): boolean {
  if (!lawful(s)) return false;
  if (!s.capital && !(s.danger > 0.3 && s.tech >= 3)) return false;   // the generators place no military station elsewhere
  const key = `${layout()}:${s.id}`;
  let v = known.get(key);
  if (v === undefined) {
    v = !!galaxy()[s.id] && systemDetail(s.id).bodies.some(b => b.kind === 'station' && b.sub === 'military' && !FACTION[b.faction]?.pirate);
    known.set(key, v);
  }
  return v;
}

/** Stations the generators place by fixed rule (trade hub, research station, naval base). Random extras (shipyard, depots) are not counted. */
export function fixedStationCount(s: InfraSys): number {
  if (!lawful(s)) return 0;
  return (s.tech >= 2 ? 1 : 0) + (s.tech >= 4 || s.capital ? 1 : 0) + (hasNavalBase(s) ? 1 : 0);
}
