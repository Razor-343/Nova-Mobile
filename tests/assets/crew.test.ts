import { describe, it, expect } from 'vitest';
import './helpers';
import { docked, hireRole } from './helpers';
import { P, newPlayer, stats, jumpCostOf, computeStats, addCargo } from '../../src/sim/game/state';
import { SHIP, MODULES } from '../../src/content/tables';

const MODULE_REPAIR = MODULES.find(x => x.s.repair > 0 && x.size <= 1 && x.slot === 'U')!.id;
import { CREW_ROLES, CREW_ROLE_DEFS, CREW_TRAITS } from '../../src/content/data/crew';
import { CrewMember, FLAGSHIP, NO_FX, crewFx, crewPower } from '../../src/sim/game/holdings';
import {
  boardCrew, buyShipParked, crewCandidates, crewCap, crewCasualties, crewById, crewOn, dismissCrew, hireCrew, hireCrewBlock, leaveShip, parkedShipQuote, crewWage, storeAt, rentPerDay, storageCapOf,
} from '../../src/sim/game/assets';
import { sellCommodity } from '../../src/sim/game/economy';
import { syncWorld } from '../../src/sim/game/worldTick';
import { RNG } from '../../src/core/util';
import { advanceGameDays } from '../../src/sim/clock';

const m = (role: CrewMember['role'], skill = 5, morale = 70, traits: string[] = []) => ({ role, skill, morale, traits });
const advance = (days: number) => { advanceGameDays(days); syncWorld(); };

describe('B3 crew roles: each role has its own effect (pure)', () => {
  it('no crew means no effect', () => { expect(crewFx([])).toEqual(NO_FX); });
  it('gunner: aim and reload only', () => {
    const f = crewFx([m('gunner')]); expect(f.aim).toBeGreaterThan(1); expect(f.reload).toBeGreaterThan(1);
    expect({ ...f, aim: 1, reload: 1 }).toEqual(NO_FX);
  });
  it('engineer: repair, heat and power', () => {
    const f = crewFx([m('engineer')]); expect(f.repair).toBeGreaterThan(1); expect(f.heat).toBeGreaterThan(0); expect(f.power).toBeGreaterThan(0);
    expect({ ...f, repair: 1, heat: 0, power: 0 }).toEqual(NO_FX);
  });
  it('pilot: turn, thrust and evasion', () => {
    const f = crewFx([m('pilot')]); expect(f.turn).toBeGreaterThan(1); expect(f.thrust).toBeGreaterThan(1); expect(f.evasion).toBeGreaterThan(0);
    expect({ ...f, turn: 1, thrust: 1, evasion: 0 }).toEqual(NO_FX);
  });
  it('navigator: less jump fuel', () => { const f = crewFx([m('nav')]); expect(f.jumpFuel).toBeLessThan(1); expect({ ...f, jumpFuel: 1 }).toEqual(NO_FX); });
  it('marine: boarding strength', () => { const f = crewFx([m('marine')]); expect(f.boarding).toBeGreaterThan(1); expect({ ...f, boarding: 1 }).toEqual(NO_FX); });
  it('medic: lower casualty chance and morale recovery', () => {
    const f = crewFx([m('medic')]); expect(f.casualty).toBeLessThan(1); expect(f.moraleRegen).toBeGreaterThan(0); expect({ ...f, casualty: 1, moraleRegen: 0 }).toEqual(NO_FX);
  });
  it('scientist: better survey value', () => { const f = crewFx([m('scientist')]); expect(f.scan).toBeGreaterThan(1); expect({ ...f, scan: 1 }).toEqual(NO_FX); });
  it('quartermaster: trade margin and cheaper storage', () => {
    const f = crewFx([m('quartermaster')]); expect(f.tradeMargin).toBeGreaterThan(1); expect(f.storageFee).toBeLessThan(1); expect({ ...f, tradeMargin: 1, storageFee: 1 }).toEqual(NO_FX);
  });
  it('every role in the content data has a definition, and effects grow with skill, then saturate at a cap', () => {
    expect(CREW_ROLE_DEFS.map(r => r.id).sort()).toEqual([...CREW_ROLES].sort());
    for (const r of CREW_ROLES) { const lo = crewFx([m(r, 2)]), hi = crewFx([m(r, 10)]), all = crewFx(Array.from({ length: 30 }, () => m(r, 10))); expect(JSON.stringify(hi)).not.toBe(JSON.stringify(lo)); expect(all.jumpFuel).toBeGreaterThanOrEqual(0.75); expect(all.casualty).toBeGreaterThanOrEqual(0.4); }
  });
  it('morale and traits scale the effect', () => {
    expect(crewPower(m('gunner', 5, 100))).toBeGreaterThan(crewPower(m('gunner', 5, 0)));
    expect(crewPower(m('gunner', 5, 70, ['gifted']))).toBeGreaterThan(crewPower(m('gunner', 5, 70, ['green'])));
    expect(CREW_TRAITS.length).toBeGreaterThanOrEqual(4);
  });
});

describe('B3 crew effects reach the game', () => {
  it('a pilot aboard sharpens turn and thrust of the flown ship', () => {
    const site = docked(); const base = stats(); const id = hireRole(site, 'pilot'); expect(boardCrew(site, id, FLAGSHIP).ok).toBe(true);
    const s = stats(); expect(s.turn).toBeGreaterThan(base.turn); expect(s.accel).toBeGreaterThan(base.accel);
  });
  it('a navigator aboard cuts the fuel per jump', () => {
    const site = docked(); const base = jumpCostOf(stats()); const id = hireRole(site, 'nav'); boardCrew(site, id, FLAGSHIP);
    expect(jumpCostOf(stats())).toBeLessThan(base);
  });
  it('a quartermaster aboard improves what a sale pays', () => {
    const site = docked(); addCargo('food', 20); const c0 = P.credits; sellCommodity(site, 'food', 20); const plain = P.credits - c0;
    addCargo('food', 20); const id = hireRole(site, 'quartermaster'); boardCrew(site, id, FLAGSHIP);
    const c1 = P.credits; sellCommodity(site, 'food', 20); expect(P.credits - c1).toBeGreaterThan(plain);
  });
  it('an engineer aboard raises the repair rate of a ship that repairs', () => {
    const site = docked(); P.mods.push(MODULE_REPAIR); const base = computeStats(SHIP[P.ship], P.mods).repair; expect(base).toBeGreaterThan(0);
    const id = hireRole(site, 'engineer'); boardCrew(site, id, FLAGSHIP); expect(stats().repair).toBeGreaterThan(base);
  });
});

describe('B3 hiring, berths and wages', () => {
  it('candidates are deterministic per site and epoch and differ between epochs', () => {
    const site = docked(); const a = crewCandidates(site, 10), b = crewCandidates(site, 11), c = crewCandidates(site, 40);
    expect(a).toEqual(b); expect(a).not.toEqual(c);
    for (const x of a) { expect(CREW_ROLES).toContain(x.role); expect(x.skill).toBeGreaterThanOrEqual(1); expect(x.wage).toBe(crewWage(x.role, x.skill, x.traits)); expect(x.portrait).toBeGreaterThanOrEqual(0); expect(x.name.length).toBeGreaterThan(2); }
  });
  it('hiring costs the fee, crew wait ashore, and the same person cannot be hired twice', () => {
    const site = docked(); const c = crewCandidates(site, 1)[0]; const cr0 = P.credits;
    expect(hireCrew(site, c).ok).toBe(true); expect(P.credits).toBe(cr0 - c.fee);
    const m1 = crewById(c.id)!; expect(m1.ship).toBeNull(); expect(m1.at).toBe(site.id); expect(m1.morale).toBeGreaterThan(0);
    expect(hireCrewBlock(c)).toMatch(/Already/); P.credits = 0; expect(hireCrewBlock(crewCandidates(site, 100)[0])).toMatch(/afford/);
  });
  it('berths are limited by hull size plus cabin modules', () => {
    const site = docked(); const cap = crewCap(P.ship, P.mods); expect(cap).toBe(SHIP[P.ship].size);
    expect(crewCap(P.ship, [...P.mods, 'cabins1'])).toBeGreaterThan(cap);
    const ids: string[] = []; for (let d = 1; ids.length < cap + 1 && d < 300; d += 3) for (const c of crewCandidates(site, d, 4)) if (ids.length < cap + 1 && hireCrew(site, c).ok) ids.push(c.id);
    for (let i = 0; i < cap; i++) expect(boardCrew(site, ids[i], FLAGSHIP).ok).toBe(true);
    const over = boardCrew(site, ids[cap], FLAGSHIP); expect(over.ok).toBe(false); expect(over.msg).toMatch(/berth/i); expect(crewOn(FLAGSHIP)).toHaveLength(cap);
    expect(leaveShip(site, ids[0]).ok).toBe(true); expect(boardCrew(site, ids[cap], FLAGSHIP).ok).toBe(true);
  });
  it('wages are paid on day ticks; three unpaid days and they quit, with a news line', () => {
    const site = docked(); const id = hireRole(site, 'gunner'); const w = crewById(id)!.wage; const c0 = P.credits;
    advance(2); expect(c0 - P.credits).toBe(2 * w);
    P.credits = 0; advance(2); expect(crewById(id)).toBeDefined(); expect(crewById(id)!.unpaid).toBe(2);
    advance(1); expect(crewById(id)).toBeUndefined(); expect(P.news.some(n => /quits/.test(n.text))).toBe(true);
  });
  it('crew aboard gain xp and level up; ashore they do not', () => {
    const site = docked(); const a = hireRole(site, 'gunner'), b = hireRole(site, 'pilot'); boardCrew(site, a, FLAGSHIP);
    const s0 = crewById(a)!.skill; advance(Math.min(40, crewById(a)!.skill * 30)); const ca = crewById(a)!, cb = crewById(b)!;
    expect(ca.xp + (ca.skill - s0) * 1000).toBeGreaterThan(0); expect(cb.xp).toBe(0);
  });
  it('dismissing removes them', () => { const site = docked(); const id = hireRole(site, 'medic'); expect(dismissCrew(id).ok).toBe(true); expect(crewById(id)).toBeUndefined(); });
});

describe('B3 casualties', () => {
  it('a heavy hit on the crew zone kills crew aboard (deterministically); a medic aboard saves some', () => {
    const run = (withMedic: boolean) => {
      const site = docked(); const ids: string[] = [];
      for (let d = 1; ids.length < 3 && d < 600; d += 3) for (const c of crewCandidates(site, d, 12)) if (ids.length < 3 && c.role === 'gunner' && hireCrew(site, c).ok) ids.push(c.id);
      if (withMedic) { const mid = hireRole(site, 'medic'); void mid; }
      P.mods.push('cabins1', 'cabins1'); for (const id of ids) boardCrew(site, id, FLAGSHIP);
      if (withMedic) boardCrew(site, P.assets.crew.find(c => c.role === 'medic')!.id, FLAGSHIP);
      let dead = 0; for (let i = 0; i < 40; i++) dead += crewCasualties(FLAGSHIP, 0.5, new RNG(`t|${i}`)).filter(c => c.role === 'gunner').length;
      return dead;
    };
    const a = run(false), b = run(false), c = run(true);
    expect(a).toBe(b); expect(a).toBeGreaterThan(0); expect(c).toBeLessThanOrEqual(a);
  });
  it('zero severity kills nobody', () => { const site = docked(); const id = hireRole(site, 'pilot'); boardCrew(site, id, FLAGSHIP); expect(crewCasualties(FLAGSHIP, 0, new RNG(1))).toEqual([]); });
  it('buying a second hull and crewing it works independently of the flagship', () => {
    const site = docked(); buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const sid = P.assets.ships[0].id; const id = hireRole(site, 'engineer');
    expect(boardCrew(site, id, sid).ok).toBe(true); expect(crewOn(sid)).toHaveLength(1); expect(crewOn(FLAGSHIP)).toHaveLength(0); void storeAt; void rentPerDay; void storageCapOf; void newPlayer;
  });
});
