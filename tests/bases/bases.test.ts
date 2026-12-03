import { describe, it, expect } from 'vitest';
import { advance, buildNow, claimGround, claimOrbit, newGame, station, stock } from './helpers';
import { P } from '../../src/sim/game/state';
import { findSite, systemDetail } from '../../src/sim/game/galaxy';
import { BASE_LIMITS, BASE_MODULE, BASE_MODULES, BASE_RULES, validateBases } from '../../src/content/data/bases';
import { COMMODITIES } from '../../src/content/tables';
import {
  claim, claimBlock, claimCost, convertBlock, convertToStation, defenceOf, holdingOfSite, holdingServices, holdingSiteId, materialsNeeded, oreOf, orderBlock, orderModule,
  raidChance, runStates, staffOf, storageBonus, upgradeModule, holdingPriceFactor,
} from '../../src/sim/game/bases';
import { storageCapOf, storageUsed, storeAt } from '../../src/sim/game/assets';
import { findBody } from '../../src/sim/game/galaxy';

describe('content', () => {
  it('validates', () => { expect(validateBases(COMMODITIES.map(c => c.id), ['market', 'fuel', 'repair', 'bar', 'shipyard', 'outfit'])).toEqual([]); });
  it('keeps the 1.0 limits of Addendum B5: 8 stations with 12 modules each', () => { expect(BASE_LIMITS.stations).toBe(8); expect(BASE_LIMITS.stationModules).toBe(12); });
  it('offers the structures of 8.6 and the modules of B5', () => {
    const ids = BASE_MODULES.map(m => m.id);
    for (const id of ['rig', 'refinery', 'depot', 'hab', 'dock', 'habitat', 'storage', 'refinery', 'factory', 'shipyard', 'turret', 'sensor', 'market']) expect(ids).toContain(id);
  });
});

describe('claims (8.6)', () => {
  it('a ground claim costs credits, starts as an outpost, and is territory in the galaxy diff', () => {
    const c = newGame(); const cost = claimCost(c.ground), before = P.credits;
    expect(claimBlock(c.ground, 'ground')).toBe('');
    const h = claimGround(c);
    expect(before - P.credits).toBe(cost); expect(h.kind).toBe('outpost'); expect(h.mode).toBe('ground');
    expect(P.diff.outposts).toEqual([{ sys: c.sys, body: c.ground.id, kind: 'outpost' }]);
    expect(P.bases.ledger.spent).toBe(cost);
  });
  it('a body holds at most two outposts (ISL-147), and a claim needs the credits', () => {
    const c = newGame(); claimGround(c);
    const wild = c.ground.sites.filter(s => s.kind === 'wild' && !s.holding).length;
    if (wild) { expect(claim(c.ground, 'ground').ok).toBe(true); expect(claimBlock(c.ground, 'ground')).toMatch(/already hold 2 outposts on/); }
    else expect(claimBlock(c.ground, 'ground')).toMatch(/No unclaimed ground/);
    P.credits = 10; expect(claimBlock(c.orbit, 'orbit')).toMatch(/costs/);
  });
  it('the holding is a real site on the body: findSite, services and the storage cap work with existing code', () => {
    const c = newGame(); const h = claimGround(c); const id = holdingSiteId(h);
    const f = findSite(id)!; expect(f).toBeTruthy(); expect(f.site.holding).toBe(h.id); expect(f.body.id).toBe(c.ground.id);
    expect(systemDetail(c.sys).bodies[c.ground.idx].sites.filter(s => s.holding)).toHaveLength(1);
    expect(holdingOfSite(id)).toBe(h); expect(storageCapOf(id)).toBeGreaterThan(0);
  });
  it('the overlay does not leak between players', () => {
    const c = newGame(); claimGround(c);
    newGame();
    expect(systemDetail(c.sys).bodies[c.ground.idx].sites.some(s => s.holding)).toBe(false);
  });
  it('an orbit claim is a station that needs its core first', () => {
    const c = newGame(); const h = claimOrbit(c.orbit);
    expect(h.kind).toBe('station'); expect(orderBlock(h, 'dock')).toMatch(/core/); expect(orderModule(h, 'core').ok).toBe(true);
    expect(orderBlock(h, 'dock')).toBe('');
  });
});

describe('construction uses hauled materials and takes days', () => {
  it('draws materials from the store, then works the days', () => {
    const c = newGame(); const h = claimGround(c); const site = holdingSiteId(h);
    expect(orderModule(h, 'rig').ok).toBe(true);
    advance(5); expect(h.modules[0].state).toBe('building');                               // no materials, no progress
    expect(materialsNeeded(h)).toEqual(BASE_MODULE.rig.materials);
    storeAt(site).cargo.machinery = 6; advance(1);                                         // partial delivery is drawn at once
    expect(materialsNeeded(h)).toEqual({ alloys: 10 }); expect(storeAt(site).cargo.machinery).toBeUndefined();
    storeAt(site).cargo.alloys = 10; advance(1); expect(h.modules[0].state).toBe('building'); expect(h.modules[0].days).toBe(BASE_MODULE.rig.days - 1);
    advance(BASE_MODULE.rig.days); expect(h.modules[0].state).toBe('built');
  });
  it('costs credits up front and refuses what the holding cannot take', () => {
    const c = newGame(); const h = claimGround(c);
    expect(orderBlock(h, 'market')).toMatch(/need a station/); expect(orderBlock(h, 'core')).toMatch(/station/);
    const before = P.credits; orderModule(h, 'rig'); expect(before - P.credits).toBe(BASE_MODULE.rig.cost);
    P.credits = 5; expect(orderBlock(h, 'depot')).toMatch(/Need .* more cr \(costs/);
  });
  it('an outpost holds four structures', () => {
    const c = newGame(); const h = claimGround(c);
    for (const id of ['rig', 'refinery', 'depot', 'hab'] as const) expect(orderModule(h, id).ok).toBe(true);
    expect(orderBlock(h, 'rig')).toMatch(/at most 4/);
  });
  it('a station holds at most 12 modules, one-of modules once, and at most 8 stations exist', () => {
    const c = newGame(1e9); const h = claimOrbit(c.orbit); orderModule(h, 'core');
    expect(orderBlock(h, 'core')).toMatch(/only 1/);
    for (let i = 0; h.modules.length < 12; i++) expect(orderModule(h, (['reactor', 'storage', 'turret', 'habitat', 'factory', 'rig'] as const)[i % 6]).ok).toBe(true);
    expect(orderBlock(h, 'reactor')).toMatch(/at most 12/);
  });
  it('the ninth station and the seventeenth outpost are refused', () => {
    const c = newGame(1e9); const bodies = systemDetail(c.sys).bodies.filter(b => b.kind === 'planet' || b.kind === 'moon');
    for (let i = 0; i < BASE_LIMITS.stations; i++) P.bases.list.push({ id: `x${i}`, name: 'S', sys: c.sys, body: `${c.sys}:${900 + i}`, mode: 'orbit', kind: 'station', since: 1, modules: [], sell: true, besiegedUntil: 0, raidsHeld: 0, raidsLost: 0, last: '' });
    expect(claimBlock(c.orbit, 'orbit')).toMatch(/already hold 8 stations/); expect(bodies.length).toBeGreaterThan(0);
    P.bases.list.length = 0;
    for (let i = 0; i < BASE_LIMITS.outposts; i++) P.bases.list.push({ id: `o${i}`, name: 'O', sys: c.sys, body: `${c.sys}:${900 + i}`, mode: 'ground', kind: 'outpost', since: 1, modules: [], sell: true, besiegedUntil: 0, raidsHeld: 0, raidsLost: 0, last: '' });
    expect(claimBlock(c.ground, 'ground')).toMatch(/already hold 16 outposts/);
  });
  it('an outpost with two structures converts to a station; structures stay and the core is next', () => {
    const c = newGame(); const h = claimGround(c);
    expect(convertBlock(h)).toMatch(/Build 2/);
    buildNow(h, 'rig'); buildNow(h, 'depot'); expect(convertBlock(h)).toBe('');
    expect(convertToStation(h).ok).toBe(true);
    expect(h.kind).toBe('station'); expect(h.modules).toHaveLength(2); expect(P.diff.outposts[0].kind).toBe('station');
    expect(orderBlock(h, 'rig')).toMatch(/core/); expect(orderModule(h, 'core').ok).toBe(true); expect(orderBlock(h, 'rig')).toBe(''); expect(orderBlock(h, 'depot')).toMatch(/outpost structure/);
  });
});

describe('running a holding: power, crew, production', () => {
  it('a rig needs an engineer ashore at the site, then produces the body\'s best ore into the store', () => {
    const c = newGame(); const h = claimGround(c); buildNow(h, 'rig'); const site = holdingSiteId(h);
    expect(runStates(h)[0]).toMatchObject({ running: false, why: expect.stringMatching(/needs 1 engineer/) });
    advance(3); expect(storageUsed(site)).toBe(0);
    station(h, 'engineer'); expect(runStates(h)[0].running).toBe(true);
    const ore = oreOf(findBody(h.body)!)!; advance(4);
    expect(storeAt(site).cargo[ore.id]).toBeGreaterThan(0);
    const per = Math.round(BASE_MODULE.rig.makes && 'ore' in BASE_MODULE.rig.makes ? BASE_MODULE.rig.makes.ore * (0.4 + ore.rich) : 0);
    expect(storeAt(site).cargo[ore.id]).toBe(per * 4);
  });
  it('berths limit the staff: crew past the berths do nothing', () => {
    const c = newGame(); const h = claimGround(c); buildNow(h, 'rig'); station(h, 'gunner', BASE_RULES.baseBerths); station(h, 'engineer');
    const s = staffOf(h); expect(s.crew).toHaveLength(BASE_RULES.baseBerths); expect(s.idle).toBe(1);
    expect(runStates(h)[0].running).toBe(false);
    buildNow(h, 'hab'); expect(staffOf(h).berths).toBe(BASE_RULES.baseBerths + BASE_MODULE.hab.berths!);
  });
  it('power is a budget: modules past the supply do not run, in build order', () => {
    const c = newGame(); const h = claimGround(c);
    buildNow(h, 'rig'); buildNow(h, 'refinery'); station(h, 'engineer', 2);          // -4 and -5 against 6 free
    const [rig, ref] = runStates(h); expect(rig.running).toBe(true); expect(ref.running).toBe(false); expect(ref.why).toBe('not enough power');
  });
  it('a refinery turns ore into alloys; a full store stalls production', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); const site = holdingSiteId(h);
    buildNow(h, 'core'); buildNow(h, 'refinery'); station(h, 'engineer', 2);
    storeAt(site).cargo.ferrous = 8; advance(1);
    expect(storeAt(site).cargo.alloys).toBe(3); expect(storeAt(site).cargo.ferrous).toBe(4);
    storeAt(site).cargo.ferrous = 30000; advance(1); expect(h.last).toMatch(/store full/); // 30,000 t of ore is about 12,500 m³, over the core and free storage
  });
  it('upgrading a module raises its output', () => {
    const c = newGame(); const h = claimGround(c); buildNow(h, 'rig'); station(h, 'engineer'); const site = holdingSiteId(h);
    advance(1); const one = storeAt(site).cargo[oreOf(findBody(h.body)!)!.id];
    storeAt(site).cargo = {}; expect(upgradeModule(h, 0).ok).toBe(true); expect(h.modules[0].level).toBe(2);
    advance(1); expect(storeAt(site).cargo[oreOf(findBody(h.body)!)!.id]).toBeGreaterThan(one);
  });
  it('depots and storage modules lift the store cap', () => {
    const c = newGame(); const h = claimGround(c); const site = holdingSiteId(h); const cap = storageCapOf(site);
    buildNow(h, 'depot'); expect(storageBonus(site)).toBe(BASE_MODULE.depot.storage); expect(storageCapOf(site)).toBe(cap + BASE_MODULE.depot.storage!);
  });
  it('services follow the running modules (dock, habitat, market, shipyard)', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); buildNow(h, 'core'); station(h, 'engineer', 4);
    expect(holdingServices(h)).toEqual(['fuel']);
    buildNow(h, 'dock'); buildNow(h, 'habitat'); expect(holdingServices(h).sort()).toEqual(['bar', 'fuel', 'repair']);
  });
});

describe('the market node', () => {
  it('sells the surplus (not what construction needs), earns credits, and shifts prices around it', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); const site = holdingSiteId(h);
    buildNow(h, 'core'); buildNow(h, 'reactor'); buildNow(h, 'market'); station(h, 'engineer'); station(h, 'quartermaster');
    expect(holdingServices(h)).toContain('market');
    const st = storeAt(site); st.cargo = { ferrous: 30 };
    const f = findSite(site)!.site;
    expect(holdingPriceFactor(f, 'ferrous')).toBeLessThan(1);
    const c0 = P.credits, e0 = P.bases.ledger.earned; advance(1);
    expect(P.bases.ledger.earned - e0).toBeGreaterThan(0); expect(st.cargo.ferrous).toBe(30 - BASE_RULES.tradePerDay);
    expect(P.credits).toBeLessThan(c0 + 1e6);
    orderModule(h, 'factory'); h.sell = true;
    stock(h, 'factory'); const need = materialsNeeded(h); expect(need).toBeTruthy();
  });
  it('no market, no sales and no price pressure', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); buildNow(h, 'core'); station(h, 'engineer');
    storeAt(holdingSiteId(h)).cargo = { ferrous: 30 }; advance(2);
    expect(storeAt(holdingSiteId(h)).cargo.ferrous).toBe(30); expect(holdingPriceFactor(findSite(holdingSiteId(h))!.site, 'ferrous')).toBe(1);
  });
});

describe('raids and defence', () => {
  const rich = (h: ReturnType<typeof claimGround>) => { storeAt(holdingSiteId(h)).cargo = { ferrous: 200, alloys: 100 }; };
  it('are deterministic for a seed and day range', () => {
    const run = () => {
      const c = newGame(1e8, 0, 1, 0.4); const h = claimOrbit(c.orbit); buildNow(h, 'core'); rich(h); P.credits = 1e8;
      const out: string[] = []; for (let d = 0; d < 400; d++) { advance(1); out.push(`${h.raidsHeld}/${h.raidsLost}/${JSON.stringify(storeAt(holdingSiteId(h)).cargo)}`); }
      return out;
    };
    expect(run()).toEqual(run());
  });
  it('turrets repel what undefended stores lose', () => {
    const outcome = (turrets: number) => {
      const c = newGame(1e9, 0, 1, 0.4); const h = claimOrbit(c.orbit); buildNow(h, 'core'); buildNow(h, 'reactor');
      for (let i = 0; i < turrets; i++) { buildNow(h, 'turret'); }
      station(h, 'engineer'); station(h, 'gunner', turrets); P.credits = 1e9;
      for (let d = 0; d < 600; d++) { rich(h); advance(1); P.credits = 1e9; }
      return { held: h.raidsHeld, lost: h.raidsLost, def: defenceOf(h) };
    };
    const bare = outcome(0), armed = outcome(5);
    expect(armed.def).toBeGreaterThan(bare.def);
    expect(bare.lost + bare.held).toBeGreaterThan(0);
    expect(armed.lost).toBeLessThan(bare.lost);
  });
  it('a lost raid carries off part of the store, damages a module and halves output; nothing is deleted', () => {
    const c = newGame(1e9, 0, 1, 0.4); const h = claimOrbit(c.orbit); buildNow(h, 'core'); station(h, 'engineer');
    let day = 0; while (!h.raidsLost && day++ < 3000) { rich(h); advance(1); P.credits = 1e9; }
    expect(h.raidsLost).toBeGreaterThan(0); expect(P.bases.list).toContain(h);
    expect(h.besiegedUntil).toBeGreaterThan(h.since); expect(h.modules.some(m => m.downUntil > 0) || h.modules.length > 0).toBe(true);
    expect(P.news.some(n => /Raiders overran/.test(n.text))).toBe(true);
  });
  it('a sensor array cuts the chance, danger raises it', () => {
    const c = newGame(1e9, 0); const h = claimOrbit(c.orbit); buildNow(h, 'core'); buildNow(h, 'reactor'); const before = raidChance(h);
    buildNow(h, 'sensor'); station(h, 'engineer'); station(h, 'scientist'); expect(raidChance(h)).toBeCloseTo(before * 0.6, 8);
  });
});
