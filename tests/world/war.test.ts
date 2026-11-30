// Faction war (design 8.4, ISL-39): control, flips and their effects, determinism, news.
import { describe, it, expect, beforeEach } from 'vitest';
import { FACTION } from '../../src/content/tables';
import { WAR } from '../../src/content/data/world';
import { P } from '../../src/sim/game/state';
import { controlKey } from '../../src/sim/game/living';
import { contestedSystems, controlOf, systemOwner, trafficFaction, applyWarEffort, challengers, claimants, offensive, atWar } from '../../src/sim/game/war';
import { syncWorld } from '../../src/sim/game/worldTick';
import { galaxy, allSites, systemDetail, price } from '../../src/sim/game/galaxy';
import { fresh, lawfulFront, pirateFront } from './helpers';
import { gameDay, setGameDay } from '../../src/sim/clock';

beforeEach(() => { fresh(); });

describe('contested systems', () => {
  it('are a bounded set of border systems whose claimants are at war with the owner', () => {
    const cs = contestedSystems(); const g = galaxy();
    expect(cs.size).toBeGreaterThan(5); expect(cs.size).toBeLessThanOrEqual(WAR.maxContested);
    for (const [sys, cl] of cs) {
      expect(cl[0]).toBe(g[sys].faction); expect(cl.length).toBeLessThanOrEqual(WAR.maxClaimants);
      for (const c of cl.slice(1)) {
        expect(atWar(cl[0], c), `${sys} ${c}`).toBe(true);
        expect(g[sys].links.some(l => g[l].faction === c), `${c} borders ${sys}`).toBe(true);
        if (g[sys].capital) expect(FACTION[c].pirate).toBeFalsy();
      }
    }
  });
  it('seeded control: owner at ownerBase (pirates capped), challengers at challengerBase, everyone else 0', () => {
    const { sys, owner, enemy } = lawfulFront();
    expect(controlOf(sys, owner)).toBe(WAR.ownerBase); expect(controlOf(sys, enemy)).toBe(WAR.challengerBase); expect(controlOf(sys, 'vesper')).toBe(0);
    const quiet = galaxy().find(s => !claimants(s.id) && FACTION[s.faction])!;
    expect(controlOf(quiet.id, quiet.faction)).toBe(100);
    expect(systemOwner(quiet.id)).toBe(quiet.faction); expect(trafficFaction(quiet.id)).toBe(quiet.faction);
  });
});

describe('control flips', () => {
  it('war effort past the flip margin changes the owner, traffic, sites, prices and yards, and makes news', () => {
    const { sys, owner, enemy } = lawfulFront();
    const site = allSites(sys).find(s => s.faction === owner && s.services.includes('market'))!;
    const before = price(site, 'arms', gameDay());
    applyWarEffort(sys, owner, -30); applyWarEffort(sys, enemy, 30);
    expect(systemOwner(sys)).toBe(enemy); expect(trafficFaction(sys)).toBe(enemy);
    expect(P.diff.owner[String(sys)]).toBe(enemy);
    expect(site.faction).toBe(enemy);
    const flip = P.news.find(n => n.kind === 'war')!; expect(flip.text).toContain(galaxy()[sys].name); expect(flip.sys).toBe(sys); expect(flip.text).toContain(FACTION[enemy].short);
    expect(P.worldEvents.some(e => e.sys === sys && e.kind === 'war')).toBe(true);
    expect(price(site, 'arms', gameDay())).not.toBe(before);
    // The seeded owner takes it back: the override is dropped, not stored.
    applyWarEffort(sys, enemy, -30); applyWarEffort(sys, owner, 30); applyWarEffort(sys, owner, 30);
    expect(systemOwner(sys)).toBe(owner); expect(P.diff.owner[String(sys)]).toBeUndefined(); expect(site.faction).toBe(owner);
  });
  it('shipyards close while a siege holds the owner below yardMinControl', () => {
    const { sys, owner } = lawfulFront();
    const yards = () => allSites(sys).filter(s => s.services.includes('shipyard')).length;
    const n = yards();
    P.diff.strength[controlKey(sys, owner)] = WAR.yardMinControl - 1;
    if (n) expect(yards()).toBe(0);
    P.diff.strength[controlKey(sys, owner)] = WAR.ownerBase;
    expect(yards()).toBe(n);
  });
  it('pirates hold at low control, open a black market, close the yards, and never take a capital', () => {
    const { sys, owner, pirate } = pirateFront();
    applyWarEffort(sys, owner, -30); applyWarEffort(sys, owner, -30); applyWarEffort(sys, pirate, 30);
    expect(controlOf(sys, pirate)).toBeLessThanOrEqual(WAR.pirateCap);
    if (!galaxy()[sys].capital) {
      expect(systemOwner(sys)).toBe(pirate);
      const sites = allSites(sys).filter(s => s.faction === pirate);
      expect(sites.length).toBeGreaterThan(0);
      for (const s of sites) { expect(s.services).not.toContain('shipyard'); if (s.services.includes('market')) expect(s.services).toContain('black'); }
    }
    for (const [cap] of [...contestedSystems()].filter(([id]) => galaxy()[id].capital)) {
      for (const c of claimants(cap)!) if (FACTION[c].pirate && c !== galaxy()[cap].faction) throw new Error(`pirate ${c} claims capital ${cap}`);
    }
  });
  it('a fresh player sees the seeded galaxy again (site overlay follows the player state)', () => {
    const { sys, owner, enemy } = lawfulFront();
    applyWarEffort(sys, owner, -30); applyWarEffort(sys, enemy, 30); expect(systemOwner(sys)).toBe(enemy);
    fresh();
    expect(systemOwner(sys)).toBe(owner);
    expect(systemDetail(sys).bodies.flatMap(b => b.sites).some(s => s.faction === enemy && s.kind === 'station')).toBe(false);
  });
  it('ignores war effort outside contested systems and for non-claimants', () => {
    const quiet = galaxy().find(s => !claimants(s.id) && FACTION[s.faction])!;
    applyWarEffort(quiet.id, quiet.faction, -30); expect(P.diff.strength).toEqual({});
    const { sys } = lawfulFront(); applyWarEffort(sys, 'vesper', 30); applyWarEffort(sys, 'nobody', 30); applyWarEffort(sys, 'vesper', NaN);
    expect(P.diff.strength).toEqual({});
  });
});

describe('daily war tick', () => {
  const run = (days: number) => { fresh(); for (let d = 2; d <= days; d++) { setGameDay(d); syncWorld(); } return JSON.stringify({ diff: P.diff, news: P.news, ev: P.worldEvents }); };
  it('is deterministic from seed, day and diff', () => { expect(run(200)).toBe(run(200)); });
  it('moves control and flips systems over months, with siege news', () => {
    fresh(); for (let d = 2; d <= 900; d++) { setGameDay(d); syncWorld(); }
    expect(Object.keys(P.diff.strength).length).toBeGreaterThan(10);
    expect(Object.keys(P.diff.owner).length).toBeGreaterThan(0);
    for (const k in P.diff.strength) { expect(P.diff.strength[k]).toBeGreaterThanOrEqual(0); expect(P.diff.strength[k]).toBeLessThanOrEqual(100); }
    for (const k in P.diff.owner) { const id = Number(k); if (galaxy()[id].capital) expect(FACTION[P.diff.owner[k]].pirate && P.diff.owner[k] !== galaxy()[id].faction).toBeFalsy(); }
  });
  it('offensives are seeded windows against the current owner', () => {
    const { sys } = lawfulFront(); let n = 0;
    for (let d = 0; d < 2000; d += WAR.offensiveWindow) { const o = offensive(sys, d); if (o) { n++; expect(o.faction).not.toBe(systemOwner(sys)); expect(o.since).toBeLessThanOrEqual(d); } }
    expect(n).toBeGreaterThan(0);
    expect(challengers(sys)[0].faction).not.toBe(systemOwner(sys));
  });
  it('a weekly bulletin names the closest front', () => {
    fresh(); for (let d = 2; d <= 120; d++) { setGameDay(d); syncWorld(); }
    expect(P.news.some(n => n.kind === 'war' && n.text.startsWith('Front line'))).toBe(true);
  });
});
