// Shared setup for the ISL-55 suites: a player docked at a real station with a market, outfitter, shipyard and cantina.
import { newPlayer, P } from '../../src/sim/game/state';
import { allSites, galaxy, Site } from '../../src/sim/game/galaxy';
import { crewCandidates, hireCrew } from '../../src/sim/game/assets';
import type { CrewRole } from '../../src/sim/game/holdings';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

/** Stations with every service the storage and crew flows touch, in galaxy order. */
export function fullStations(): Site[] {
  const out: Site[] = [];
  for (const s of galaxy()) for (const site of allSites(s.id)) if (['market', 'outfit', 'shipyard', 'bar'].every(x => site.services.includes(x))) out.push(site);
  return out;
}
export function docked(i = 0): Site {
  const site = fullStations()[i]; newPlayer('Tester', site.sysId); P.credits = 1e7; P.kills = 100;
  return site;
}
/** Hires a candidate of `role` (searching epochs until one appears) and returns their id. */
export function hireRole(site: Site, role: CrewRole): string {
  for (let day = 1; day < 600; day += 3) {
    const c = crewCandidates(site, day, 12).find(x => x.role === role);
    if (c) { const r = hireCrew(site, c); if (!r.ok) throw new Error(r.msg); return c.id; }
  }
  throw new Error('no candidate for ' + role);
}
