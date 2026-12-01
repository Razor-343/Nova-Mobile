import { gameDay, advanceGameDays } from '../../src/sim/clock';
// Shared setup for the ISL-27 suites: a player with money, a body to claim, and crew placed ashore at a holding.
import '../assets/helpers';
import { newPlayer, P } from '../../src/sim/game/state';
import { Body, galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { CREW_ROLES } from '../../src/content/data/crew';
import { BASE_MODULE, BaseModuleId } from '../../src/content/data/bases';
import { Holding, } from '../../src/sim/game/baseTypes';
import { claim, holdingSiteId, orderModule } from '../../src/sim/game/bases';
import { storeAt } from '../../src/sim/game/assets';
import { systemOwner } from '../../src/sim/game/war';
import { FACTION } from '../../src/content/tables';
import { syncWorld } from '../../src/sim/game/worldTick';
import type { CrewRole } from '../../src/sim/game/holdings';

export const advance = (days: number) => { advanceGameDays(days); syncWorld(); };

/** The first system (in id order) with a rich landable body that has unclaimed ground, not held by pirates, and a given danger ceiling. */
export function claimable(skip = 0, maxDanger = 0.2, minDanger = 0): { sys: number; ground: Body; orbit: Body; field: Body | null } {
  let n = 0;
  for (const s of galaxy()) {
    if (s.danger > maxDanger || s.danger < minDanger || FACTION[systemOwner(s.id)]?.pirate) continue;
    const bodies = systemDetail(s.id).bodies;
    const ground = bodies.find(b => (b.kind === 'planet' || b.kind === 'moon') && b.sub !== 'gas' && b.sub !== 'icegiant' && b.sites.some(x => x.kind === 'wild') && Object.keys(b.res).length > 0);
    const orbit = bodies.find(b => (b.kind === 'planet' || b.kind === 'moon') && b !== ground && b.sub !== 'gas');
    if (ground && orbit && n++ >= skip) return { sys: s.id, ground, orbit, field: bodies.find(b => b.kind === 'field') ?? null };
  }
  throw new Error('no claimable system');
}
export function newGame(credits = 1e7, skip = 0, maxDanger = 0.2, minDanger = 0) {
  const c = claimable(skip, maxDanger, minDanger); newPlayer('Tester', c.sys); P.credits = credits; return c;
}
/** Puts `n` crew of `role` ashore at the holding's site (they are paid like any crew). */
export function station(h: Holding, role: CrewRole, n = 1, skill = 5): void {
  for (let i = 0; i < n; i++) P.assets.crew.push({ id: `t${P.assets.nextId++}`, name: `Crew ${role} ${i}`, portrait: 0, role, skill, xp: 0, wage: 0, morale: 70, traits: [], ship: null, at: holdingSiteId(h), hiredDay: gameDay(), unpaid: 0 });
}
/** Delivers the full material list of a module straight into a holding's store. */
export function stock(h: Holding, id: BaseModuleId, times = 1): void {
  const st = storeAt(holdingSiteId(h)); for (const k in BASE_MODULE[id].materials) st.cargo[k] = (st.cargo[k] || 0) + BASE_MODULE[id].materials[k] * times;
}
/** Orders a module, supplies its materials and advances until it is built. */
export function buildNow(h: Holding, id: BaseModuleId): void {
  const r = orderModule(h, id); if (!r.ok) throw new Error(r.msg);
  stock(h, id); advance(BASE_MODULE[id].days + 1);
  const m = h.modules.find(x => x.id === id)!; if (m.state !== 'built') throw new Error(`${id} not built`);
}
export const claimGround = (c: ReturnType<typeof claimable>): Holding => { const r = claim(c.ground, 'ground'); if (!r.ok) throw new Error(r.msg); return P.bases.list[P.bases.list.length - 1]; };
export const claimOrbit = (b: Body): Holding => { const r = claim(b, 'orbit'); if (!r.ok) throw new Error(r.msg); return P.bases.list[P.bases.list.length - 1]; };
void CREW_ROLES;
