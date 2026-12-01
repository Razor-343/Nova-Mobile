// Pilot progression and reputation tiers (ISL-41, design 9.1 / 9.2): XP curve, every perk at its sim hook, tiers, unlocks, save migration.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { bus, type GameEvents } from '../src/core/events';
import { P, newPlayer, addCargo, adjustRep, Mission, buyShip, shipQuote, jumpCostOf, stats, callRescue, skimPass, localFaction, computeStats, SAVE_VERSION } from '../src/sim/game/state';
import { accept, acceptBlock, finish, missionPay, offers } from '../src/sim/game/missions';
import {
  buyPrice, sellPrice, sellCommodity, buyCommodity, tradeQuote, sellUnit, knownAveragePrice, averagePrice, payLandingFee, refine, sellData, repairHull,
  recordSurvey, installModule, buyModuleBlock, moduleCost,
} from '../src/sim/game/economy';
import { allSites, galaxy, price, stock } from '../src/sim/game/galaxy';
import { resolveDamage, damageMul } from '../src/sim/game/combat';
import { Arena, DEFAULT_BUDGETS } from '../src/sim/game/arena';
import { SIM_DT } from '../src/sim/units';
import {
  addXp, rankOf, rankProgress, perksOf, hasPerk, perkFx, repTier, repUnlocks, wingmanCap, wingmanBlock, wingmanHired, wingmanKill, hullRank, missionRank, hullAccess, moduleAccess,
  missionAccess, playerTitles, factionTitle, estimateXp, xpForRank, totalXp, trackTier, emptyXp, noteRepChange, SKILL_TRACKS, PERKS,
} from '../src/sim/progression';
import { RANK_XP, PERK_XP, MAX_RANK, REP_UNLOCKS, BASE_FX, SkillTrack, XP } from '../src/content/data/progression';
import { SHIP, SHIPS, MODULES, FACTION, FACTIONS, COMMODITY } from '../src/content/tables';
import { RNG } from '../src/core/util';
import { migrateSave, migrateRaw, MIGRATIONS, progressionDefaults } from '../src/save/migrate';
import { readFileSync } from 'node:fs';
import { gameDay, setGameDay } from '../src/sim/clock';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

let log: [string, any][] = []; let offs: (() => void)[] = [];
const watch = (...types: (keyof GameEvents)[]) => { for (const t of types) offs.push(bus.on(t, p => log.push([t, p]))); };
beforeEach(() => { log = []; newPlayer('T', 0); });
afterEach(() => { offs.forEach(f => f()); offs = []; });

/** Puts `track` exactly at perk tier `t` (0 = none). */
const tier = (track: SkillTrack, t: number) => { P.xp[track] = t ? PERK_XP[t - 1] : 0; };
const mission = (o: Partial<Mission>): Mission => ({ id: 'm1', type: 'delivery', title: 'T', desc: '', faction: 'concord', reward: 1000, deadline: 50, destSys: 0, destName: 'X', ...o });
const market = () => allSites(0).find(s => s.services.includes('market') && !s.services.includes('black'))!;
const ship = (isPlayer: boolean): any => ({ isPlayer, shield: 0, hull: 1000, st: { resist: 0 } });
const W = { kind: 'bolt', dmg: 100, shield: 1, hull: 1, rate: 1, speed: 1, range: 1, energy: 1, color: 0 } as const;

describe('XP curve and rank', () => {
  it('rank 1 at 0 XP, 20 at the top, monotonic thresholds', () => {
    expect(RANK_XP.length).toBe(MAX_RANK); expect(RANK_XP[0]).toBe(0);
    for (let i = 1; i < RANK_XP.length; i++) expect(RANK_XP[i]).toBeGreaterThan(RANK_XP[i - 1]);
    // the gap grows: each rank costs more than the last
    for (let i = 2; i < RANK_XP.length; i++) expect(RANK_XP[i] - RANK_XP[i - 1]).toBeGreaterThan(RANK_XP[i - 1] - RANK_XP[i - 2]);
    expect(rankOf(0)).toBe(1); expect(rankOf(1e9)).toBe(20);
    for (let r = 1; r <= MAX_RANK; r++) { expect(rankOf(xpForRank(r))).toBe(r); if (r > 1) expect(rankOf(xpForRank(r) - 0.01)).toBe(r - 1); }
    expect(xpForRank(0)).toBe(0); expect(xpForRank(99)).toBe(RANK_XP[19]);
  });
  it('rank counts XP from every track', () => {
    P.xp.combat = 50; P.xp.trade = 30; P.xp.command = 20;
    expect(totalXp(P)).toBe(100); expect(rankOf(P)).toBe(2);
    expect(rankProgress(P)).toEqual({ rank: 2, xp: 100, floor: 100, next: RANK_XP[2] });
    P.xp.mining = 1e9; expect(rankProgress(P).next).toBe(Infinity);
  });
  it('addXp emits xpGained, then perkUnlocked per tier, then rankUp per rank, in order', () => {
    watch('xpGained', 'perkUnlocked', 'rankUp');
    const r = addXp(P, 'combat', PERK_XP[1]);
    expect(r.rankUp).toBe(true); expect(r.perks.map(k => k.id)).toEqual(['combat1', 'combat2']);
    expect(log.map(l => l[0])).toEqual(['xpGained', 'perkUnlocked', 'perkUnlocked', ...Array(rankOf(P) - 1).fill('rankUp')]);
    expect(log[0][1]).toEqual({ track: 'combat', amount: PERK_XP[1], total: PERK_XP[1], rank: rankOf(P) });
    expect(log.filter(l => l[0] === 'rankUp').map(l => l[1].rank)).toEqual(Array.from({ length: rankOf(P) - 1 }, (_, i) => i + 2));
    expect(log[1][1]).toEqual({ perkId: 'combat1', track: 'combat', tier: 1, name: 'Steady Hand' });
  });
  it('addXp ignores zero, negative, NaN and unknown tracks', () => {
    watch('xpGained');
    for (const v of [0, -5, NaN, Infinity]) expect(addXp(P, 'trade', v).rankUp).toBe(false);
    addXp(P, 'nope' as SkillTrack, 50);
    expect(log).toEqual([]); expect(totalXp(P)).toBe(0);
  });
});

describe('skill tracks and perks', () => {
  it('five tracks of five perks, tiers 1..5, ids unique', () => {
    expect(SKILL_TRACKS.length).toBe(5);
    for (const t of SKILL_TRACKS) expect(PERKS.filter(k => k.track === t).map(k => k.tier)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(PERKS.map(k => k.id)).size).toBe(25);
    for (const k of PERKS) for (const key in k.fx) expect(key in BASE_FX, `${k.id}.${key}`).toBe(true);
  });
  it('perks are earned by track XP, not total XP', () => {
    P.xp.trade = 1e6; expect(trackTier(P, 'combat')).toBe(0); expect(hasPerk(P, 'combat1')).toBe(false);
    expect(perksOf(P).every(k => k.track === 'trade')).toBe(true); expect(perksOf(P).length).toBe(5);
    tier('combat', 3); expect(perksOf(P).filter(k => k.track === 'combat').map(k => k.id)).toEqual(['combat1', 'combat2', 'combat3']);
    expect(hasPerk(P, 'combat3')).toBe(true); expect(hasPerk(P, 'combat4')).toBe(false); expect(hasPerk(P, 'bogus')).toBe(false);
  });
  it('no perks = base effects', () => { expect(perkFx(P)).toEqual(BASE_FX); expect(wingmanCap(P)).toBe(1); });
});

describe('every perk applies at its sim hook', () => {
  it('combat1 / combat4: player weapon damage +5%, then +7% more', () => {
    const hit = () => { const t = ship(false); resolveDamage(t, 100, W, ship(true)); return 1000 - t.hull; };
    expect(hit()).toBeCloseTo(100); tier('combat', 1); expect(hit()).toBeCloseTo(105);
    tier('combat', 4); expect(hit()).toBeCloseTo(105 * 1.07); expect(damageMul(ship(false), ship(true))).toBeCloseTo(1.05 * 1.07);
    expect(damageMul(ship(false), ship(false))).toBe(1); expect(damageMul(ship(false), null)).toBe(1);
  });
  it('combat3 / combat5: damage taken from ships -8%, then -8% more (on top of the 30% player reduction)', () => {
    const hit = () => { const p = ship(true); resolveDamage(p, 100, W, ship(false)); return 1000 - p.hull; };
    expect(hit()).toBeCloseTo(70); tier('combat', 3); expect(hit()).toBeCloseTo(70 * 0.92);
    tier('combat', 5); expect(hit()).toBeCloseTo(70 * 0.92 * 0.92);
    const p = ship(true); resolveDamage(p, 100, W, null); expect(1000 - p.hull).toBeCloseTo(100); // star heat is not a ship
  });
  it('combat2 / combat5: bounty missions pay +15%, then +15% more', () => {
    const m = mission({ type: 'bounty', reward: 10000 });
    expect(missionPay(m)).toBe(10000); tier('combat', 2); expect(missionPay(m)).toBe(11500); tier('combat', 5); expect(missionPay(m)).toBe(13225);
  });
  it('combat2: arena pirate bounties pay +15%', () => {
    const run = (t: number) => {
      const a = fresh(); tier('combat', t); const s = a.makeShip(SHIP['skiff'], [], 'redwake', 'Dummy', null); s.bounty = 1000;
      const c0 = P.credits; (a as any).kill(s, a.player); return P.credits - c0;
    };
    expect(run(0)).toBe(1000); expect(run(2)).toBe(1150);
  });
  it('trade1: markets pay 2% more; trade2: cargo costs 3% less', () => {
    const s = market(); const notStocked = Object.keys(COMMODITY).find(c => !stock(s).includes(c) && !COMMODITY[c].illegal)!;
    const stocked = stock(s).find(c => !COMMODITY[c].illegal)!;
    const sell0 = sellPrice(s, notStocked), buy0 = buyPrice(s, stocked);
    expect(sell0).toBe(price(s, notStocked, gameDay())); expect(buy0).toBe(price(s, stocked, gameDay()));
    tier('trade', 1); expect(sellPrice(s, notStocked)).toBe(Math.round(price(s, notStocked, gameDay()) * 1.02));
    tier('trade', 2); expect(buyPrice(s, stocked)).toBe(Math.round(price(s, stocked, gameDay()) * 0.97));
  });
  it('trade3: the galaxy average price is hidden until Market Sense', () => {
    expect(knownAveragePrice('food')).toBeNull(); tier('trade', 3);
    const avg = knownAveragePrice('food')!; expect(avg).toBe(averagePrice('food', gameDay()));
    expect(avg).toBeGreaterThan(COMMODITY.food.base * 0.5); expect(avg).toBeLessThan(COMMODITY.food.base * 1.6);
    expect(averagePrice('food', gameDay())).toBe(avg); // cached
  });
  it('trade4: delivery and smuggling pay +15%', () => {
    tier('trade', 4); expect(missionPay(mission({ type: 'delivery' }))).toBe(1150); expect(missionPay(mission({ type: 'smuggle' }))).toBe(1150);
    const c0 = P.credits; accept(mission({})); finish(P.missions[0]); expect(P.credits - c0).toBe(1150);
  });
  it('trade5: landing fees waived', () => {
    expect(payLandingFee(200)).toBe(200); tier('trade', 5); const c0 = P.credits; expect(payLandingFee(200)).toBe(0); expect(P.credits).toBe(c0);
  });
  it('mining1: refining fees -25%', () => {
    P.cargo.ferrous = 20; let c0 = P.credits; refine('ferrous', 'alloys', 2, 8); expect(c0 - P.credits).toBe(160);
    tier('mining', 1); P.cargo.ferrous = 20; c0 = P.credits; refine('ferrous', 'alloys', 2, 8); expect(c0 - P.credits).toBe(120);
  });
  it('mining2 / mining5: asteroid ore pickups yield +50%, then +33% more', () => {
    const drops = (t: number) => {
      const a = fresh(); tier('mining', t); (a as any).rng.int = () => 2; a.pickups.length = 0;
      const o = { id: 1, x: 0, z: 0, ox: 0, oz: 0, r: 10, hp: 1, acc: 0, spin: 0, dead: false, type: 'rock', body: { alive: true }, field: { id: 'f1', res: { ferrous: 1 } } };
      (a as any).hitRoid(o, 10, a.player); return a.pickups.map(k => k.qty);
    };
    expect(drops(0)).toEqual([2]); expect(drops(2)).toEqual([3]); expect(drops(5)).toEqual([4]);
  });
  it('mining3: mining contracts pay +20%', () => { tier('mining', 3); expect(missionPay(mission({ type: 'mining' }))).toBe(1200); });
  it('mining4: skimming yields +50% Helium-3', () => {
    const st = { ...stats(), scoop: 4, heat: 1 }; const r = () => { const g = new RNG('x'); g.int = () => 2; return g; };
    const h0 = skimPass(st, 'b1', r()).helium; tier('mining', 4); P.depleted = {}; P.looted = {}; P.cargo = {};
    expect(skimPass(st, 'b1', r()).helium).toBe(Math.floor(h0 * 1.5));
  });
  it('exploration1: survey data sells for 10% more', () => {
    const s = market(); P.data = 1000; let c0 = P.credits; sellData(s); expect(P.credits - c0).toBe(1000);
    tier('exploration', 1); P.data = 1000; c0 = P.credits; sellData(s); expect(P.credits - c0).toBe(1100); expect(P.data).toBe(0);
  });
  it('exploration2: jumps use 10% less fuel', () => {
    const st = stats(); const j0 = jumpCostOf(st); tier('exploration', 2); expect(jumpCostOf(st)).toBeCloseTo(j0 * 0.9);
  });
  it('exploration3: survey contracts pay +20%', () => { tier('exploration', 3); expect(missionPay(mission({ type: 'survey' }))).toBe(1200); });
  it('exploration4: anomalies-on-map flag', () => { expect(perkFx(P).anomaliesOnMap).toBe(false); tier('exploration', 4); expect(perkFx(P).anomaliesOnMap).toBe(true); });
  it('exploration5: distress calls cost half', () => {
    const fee = () => { P.fuel = 0; P.credits = 1e6; const c0 = P.credits; callRescue(); return c0 - P.credits; };
    const full = () => Math.round(Math.min(stats().fuelMax, jumpCostOf(stats()) * 3) * 85 * 2); // tier 5 includes the tier 2 fuel perk
    expect(fee()).toBe(full()); tier('exploration', 5); expect(fee()).toBe(Math.round(full() * 0.5));
  });
  it('command1: passenger contracts pay +15%', () => { tier('command', 1); expect(missionPay(mission({ type: 'passenger' }))).toBe(1150); });
  it('command2 / command5: one more wingman each', () => {
    tier('command', 2); expect(wingmanCap(P)).toBe(2); tier('command', 3); expect(wingmanCap(P)).toBe(3); tier('command', 4); expect(wingmanCap(P)).toBe(4); // Command rank itself adds a slot at III and IV
    tier('command', 5); expect(wingmanCap(P)).toBe(5);
    expect(wingmanCap(P, 4)).toBe(8); // on top of the fleet's own slot rule, up to the 8-escort ceiling
  });
  it('command2: the hire gate opens a second slot', () => {
    expect(wingmanBlock(P, 0)).toBe(''); expect(wingmanBlock(P, 1)).toMatch(/Fleet full \(1\/1\)/);
    tier('command', 2); expect(wingmanBlock(P, 1)).toBe(''); expect(wingmanBlock(P, 2)).toMatch(/Fleet full \(2\/2\)/);
    tier('command', 5); expect(wingmanBlock(P, 2)).toBe(''); expect(wingmanBlock(P, 3, 2)).toBe(''); expect(wingmanBlock(P, 6, 2)).toMatch(/6\/6/);
  });
  it('command3: completed contracts earn 25% more reputation', () => {
    const gain = () => { const r0 = P.rep.concord; accept(mission({ id: 'r' + Math.random() })); finish(P.missions[0]); return P.rep.concord - r0; };
    expect(gain()).toBeCloseTo(2); tier('command', 3); expect(gain()).toBeCloseTo(2.5);
  });
  it('command4: repairs cost 20% less', () => {
    const cost = () => { P.hull = 10; P.credits = 1e6; const c0 = P.credits; repairHull(); return c0 - P.credits; };
    const c0 = cost(); tier('command', 4); expect(cost()).toBe(Math.round(c0 * 0.8));
  });
});

function fresh(): Arena { newPlayer('T', 0); P.clock = 100; P.pos = null; P.hull = 1e9; const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT); return a; }

describe('combat perks through Arena.hitShip', () => {
  // 10 kg at 1000 m/s: 5 MJ = 20 shield points (HULL_MJ 0.25)
  const round = () => ({ effect: 'kinetic' as const, massKg: 10, speedMps: 1000, calibreMm: 30, penetration: 1, fillKg: 0 });
  const hit = (a: Arena, t: any, by: any, u = round()) => { (a as any).hitShip(t, u, 1, 1, -t.radius, 0, 100, 0, by); return u; };
  const setup = () => { const a = fresh(); const pirate = a.makeShip(SHIP['skiff'], [], 'redwake', 'P', null); return { a, pirate }; };

  it('outgoing (combat1/combat4): a shield-absorbed hit takes 5%, then 12.35% more', () => {
    const { a, pirate } = setup();
    const drop = () => { pirate.shield = 100; hit(a, pirate, a.player); return 100 - pirate.shield; };
    expect(drop()).toBeCloseTo(20); tier('combat', 1); expect(drop()).toBeCloseTo(21); tier('combat', 4); expect(drop()).toBeCloseTo(20 * 1.05 * 1.07);
  });
  it('incoming (combat3/combat5): the player shield takes 8%, then 15.36% less', () => {
    const { a, pirate } = setup();
    const drop = () => { a.player.shield = 100; hit(a, a.player, pirate); return 100 - a.player.shield; };
    expect(drop()).toBeCloseTo(20); tier('combat', 3); expect(drop()).toBeCloseTo(20 * 0.92); tier('combat', 5); expect(drop()).toBeCloseTo(20 * 0.92 * 0.92);
  });
  it('a shield-breaking hit with Combat I leaves the shield at 0, raises shieldDown and overflows to the hull', () => {
    const { a, pirate } = setup(); tier('combat', 1); watch('shieldDown');
    pirate.shield = 1; const s0 = pirate.combat.hull.structure; hit(a, pirate, a.player);
    expect(pirate.shield).toBe(0); expect(log.filter(l => l[0] === 'shieldDown').length).toBe(1);
    expect(pirate.combat.hull.structure).toBeLessThan(s0); expect(pirate.combat.stats.hitsTaken).toBe(1);
  });
  it('an incoming shield-breaking hit with Combat III still breaks the shield', () => {
    const { a, pirate } = setup(); tier('combat', 5); watch('shieldDown');
    a.player.shield = 1; hit(a, a.player, pirate);
    expect(a.player.shield).toBe(0); expect(log.filter(l => l[0] === 'shieldDown').length).toBe(1);
    expect(a.player.combat.stats.hitsTaken).toBe(1);
  });
  it('the scaled round is put back as it was after the hit', () => {
    const { a, pirate } = setup(); tier('combat', 4); pirate.shield = 100;
    const u = hit(a, pirate, a.player); expect(u.massKg).toBe(10); expect(u.fillKg).toBe(0);
  });
  it('ships hitting each other with no player involved are unscaled', () => {
    const { a, pirate } = setup(); tier('combat', 5); const other = a.makeShip(SHIP['skiff'], [], 'redwake', 'Q', null);
    pirate.shield = 100; hit(a, pirate, other); expect(100 - pirate.shield).toBeCloseTo(20);
  });
});

describe('XP sources', () => {
  it('combat: a pirate kill earns XP, a lawful kill does not', () => {
    const a = fresh(); const pirate = a.makeShip(SHIP['skiff'], [], 'redwake', 'P', null); (a as any).kill(pirate, a.player);
    expect(P.xp.combat).toBe(XP.kill + XP.killPerSize * SHIP.skiff.size);
    const lawful = a.makeShip(SHIP['skiff'], [], 'concord', 'L', null); (a as any).kill(lawful, a.player);
    expect(P.xp.combat).toBe(XP.kill + XP.killPerSize * SHIP.skiff.size);
  });
  it('trade: profit over the price paid earns XP; selling at a loss earns none', () => {
    const s = market(); const c = stock(s).find(x => !COMMODITY[x].illegal)!;
    const q = tradeQuote(s, c, 10, 'buy'); buyCommodity(s, c, 10); expect(P.paid[c]).toBeCloseTo(q.total / q.n); // the depth-walked mean of the purchase
    sellCommodity(s, c, 10); expect(P.xp.trade).toBe(0); expect(P.paid[c]).toBeUndefined(); // sold back at a loss
    addCargo('electronics', 10, 1); const pr = sellPrice(s, 'electronics'), got = tradeQuote(s, 'electronics', 10, 'sell').total; sellCommodity(s, 'electronics', 10);
    expect(P.xp.trade).toBeCloseTo((got - 10) * XP.tradePerProfit);
    expect(hasPerk(P, 'trade1')).toBe(true); expect(sellUnit(s, 'electronics', 0)).toBeGreaterThan(pr); // that sale earned Haggler (same depth)
  });
  it('trade: the average price paid blends purchases', () => {
    addCargo('food', 10, 10); addCargo('food', 10, 30); expect(P.paid.food).toBe(20);
  });
  it('mining: ore pickups, broken asteroids', () => {
    const a = fresh(); a.pickups.push({ x: a.player.x, z: a.player.z, vx: 0, vz: 0, id: 'ferrous', qty: 3, color: 0, life: 10 });
    (a as any).updatePickups(SIM_DT); expect(P.xp.mining).toBe(3 * XP.miningPerTonne);
    a.pickups.push({ x: a.player.x, z: a.player.z, vx: 0, vz: 0, id: 'food', qty: 3, color: 0, life: 10 });
    (a as any).updatePickups(SIM_DT); expect(P.xp.mining).toBe(3 * XP.miningPerTonne);
    const o = { id: 1, x: 0, z: 0, ox: 0, oz: 0, r: 10, hp: 1, acc: 0, spin: 0, dead: false, type: 'rock', body: { alive: true }, field: { id: 'f1', res: { ferrous: 1 } } };
    (a as any).hitRoid(o, 10, a.player); expect(P.xp.mining).toBe(3 * XP.miningPerTonne + XP.roidBroken);
  });
  it('exploration: a survey scan earns XP once per scanner level', () => {
    expect(recordSurvey('b1', 1, 1000)).toBe(1000); expect(P.data).toBe(1000); expect(P.scanned.b1).toBe(1);
    expect(P.xp.exploration).toBe(XP.scan + 1000 * XP.scanPerCredit);
    expect(recordSurvey('b1', 1, 1000)).toBe(0); expect(P.data).toBe(1000);
    expect(recordSurvey('b1', 2, 500)).toBe(500); expect(P.xp.exploration).toBe(2 * XP.scan + 1500 * XP.scanPerCredit);
  });
  it('missions feed their track', () => {
    for (const [type, track] of [['delivery', 'trade'], ['passenger', 'command'], ['bounty', 'combat'], ['mining', 'mining'], ['survey', 'exploration']] as const) {
      newPlayer('T', 0); accept(mission({ type, targetShip: 'cutthroat' })); finish(P.missions[0]);
      expect(P.xp[track], type).toBe(XP.mission + 1000 * XP.missionPerCredit);
    }
  });
  it('command: hiring a wingman and wingman kills earn Command XP and announce perks', () => {
    watch('xpGained', 'perkUnlocked');
    wingmanHired(P); expect(P.xp.command).toBe(XP.wingmanHired);
    wingmanKill(P); wingmanKill(P); expect(P.xp.command).toBe(XP.wingmanHired + 2 * XP.wingmanKill);
    expect(log.filter(l => l[0] === 'xpGained').map(l => l[1].track)).toEqual(['command', 'command', 'command']);
    while (!hasPerk(P, 'command2')) wingmanKill(P);
    expect(log.some(l => l[0] === 'perkUnlocked' && l[1].perkId === 'command2')).toBe(true); expect(wingmanCap(P)).toBe(2);
  });
  it('a late mission earns nothing', () => { setGameDay(100); accept(mission({})); finish(P.missions[0]); expect(totalXp(P)).toBe(0); });
});

describe('rank gates', () => {
  it('hulls: by size class, with overrides', () => {
    expect(hullRank(SHIP.skiff)).toBe(1); expect(hullRank(SHIP.drover)).toBe(3); expect(hullRank(SHIP.stiletto)).toBe(2);
    expect(hullRank(SHIP.sovereign)).toBe(10);
    P.credits = 1e8; const r = buyShip('drover', 5); expect(r.ok).toBe(false); expect(r.msg).toMatch(/pilot rank 3/);
    P.xp.trade = xpForRank(3); expect(buyShip('drover', 5).ok).toBe(true);
    const v = SHIPS.find(s => s.variantOf === 'stiletto'); if (v) expect(hullRank(v)).toBe(2);
  });
  it('missions: smuggling at rank 3, bounties by target class, contract minimums', () => {
    expect(missionRank({ type: 'delivery' })).toBe(1); expect(missionRank({ type: 'smuggle' })).toBe(3);
    expect(missionRank({ type: 'bounty', targetShip: 'cutthroat' })).toBe(1);
    expect(missionRank({ type: 'bounty', targetShip: 'sovereign' })).toBe(6);
    expect(missionRank({ type: 'delivery', minRank: 7 })).toBe(7);
    expect(acceptBlock(mission({ type: 'smuggle', cargo: { id: 'glint', qty: 1 } }))).toMatch(/pilot rank 3/);
    P.xp.combat = xpForRank(3); expect(acceptBlock(mission({ type: 'smuggle', cargo: { id: 'glint', qty: 1 } }))).toBe('');
  });
});

describe('reputation tiers', () => {
  it('thresholds', () => {
    expect([-100, -30, -29.9, -6, -5, 24.9, 25, 74.9, 75, 100].map(repTier)).toEqual(
      ['hostile', 'hostile', 'wary', 'wary', 'neutral', 'neutral', 'trusted', 'trusted', 'honoured', 'honoured']);
  });
  it('unlocks grow with tier', () => {
    expect(repUnlocks('hostile').priceMul).toBeGreaterThan(repUnlocks('wary').priceMul);
    expect(repUnlocks('wary').priceMul).toBeGreaterThan(repUnlocks('neutral').priceMul);
    expect(repUnlocks(0)).toBe(REP_UNLOCKS.neutral); expect(repUnlocks(30)).toBe(REP_UNLOCKS.trusted);
    expect(repUnlocks('neutral')).toMatchObject({ priceMul: 1, factionModules: false, factionHullClass: 0, factionMissions: false, title: false });
    expect(repUnlocks('trusted')).toMatchObject({ priceMul: 0.95, factionModules: true, factionHullClass: 3, factionMissions: true, eliteMissions: false, title: false });
    expect(repUnlocks('honoured')).toMatchObject({ priceMul: 0.9, factionHullClass: 6, eliteMissions: true, title: true });
  });
  it('repTierChanged fires on crossings only', () => {
    watch('repTierChanged'); P.rep.concord = 20;
    adjustRep('concord', 2); expect(log).toEqual([]);
    adjustRep('concord', 5); expect(log.map(l => l[1])).toContainEqual({ faction: 'concord', from: 'neutral', to: 'trusted' });
    log = []; noteRepChange('x', 80, 80); expect(log).toEqual([]);
  });
  it('discount on goods at a faction site, and markup when Wary', () => {
    const s = market(); const c = stock(s).find(x => !COMMODITY[x].illegal)!; const base = price(s, c, gameDay());
    P.rep[s.faction] = 80; expect(buyPrice(s, c)).toBe(Math.round(base * 0.9));
    P.rep[s.faction] = -10; expect(buyPrice(s, c)).toBe(Math.round(base * 1.1));
  });
  it('no discount or perk makes buy-and-sell-back at one site profitable', () => {
    const s = market(); P.rep[s.faction] = 100; for (const t of SKILL_TRACKS) P.xp[t] = 1e6;
    for (const c of stock(s)) expect(sellPrice(s, c), c).toBeLessThan(buyPrice(s, c));
  });
  it('nor does a large round trip through market depth (M3 perks x M4 depth)', () => {
    const s = market(); P.rep[s.faction] = 100; for (const t of SKILL_TRACKS) P.xp[t] = 1e6; P.credits = 1e9;
    for (const c of stock(s).filter(x => !COMMODITY[x].illegal)) {
      for (const k of Object.keys(P.cargo)) delete P.cargo[k];
      const c0 = P.credits; expect(buyCommodity(s, c, 40), c).toBe(''); sellCommodity(s, c, P.cargo[c]);
      expect(P.credits, c).toBeLessThan(c0);
    }
  });
  it('discount on hulls and modules in the faction\'s space', () => {
    const f = localFaction(); expect(FACTION[f]).toBeTruthy(); P.xp.trade = 1e6;
    const d = SHIP.tern; const q0 = shipQuote(d, 5).net; P.rep[f] = 80; const q1 = shipQuote(d, 5);
    const list = d.cost + q1.mods.reduce((n, id) => n + MODULES.find(m => m.id === id)!.cost, 0);
    expect(q0 - q1.net).toBe(list - Math.round(list * 0.9));
    const m = MODULES.find(x => !x.faction && x.cost > 1000)!; expect(moduleCost(m)).toBe(Math.round(m.cost * 0.9));
  });
  it('faction modules need Trusted; faction hulls need Trusted (up to class 3) or Honoured', () => {
    const fm = MODULES.find(m => m.faction && FACTION[m.faction])!;
    P.rep[fm.faction!] = 0; expect(moduleAccess(P, fm)).toMatch(/Trusted/); expect(buyModuleBlock(fm.id)).toMatch(/Trusted/);
    P.credits = 1e8; expect(installModule(fm.id)).toBe(false);
    P.rep[fm.faction!] = 30; expect(moduleAccess(P, fm)).toBe('');
    expect(moduleAccess(P, MODULES.find(m => !m.faction)!)).toBe('');
    P.xp.combat = 1e6;
    const small = SHIPS.find(s => s.faction && FACTION[s.faction] && s.sizeClass <= 3)!, big = SHIPS.find(s => s.faction === small.faction && s.sizeClass > 3);
    P.rep[small.faction!] = 0; expect(hullAccess(P, small)).toMatch(/Trusted/);
    P.rep[small.faction!] = 30; expect(hullAccess(P, small)).toBe('');
    if (big) { expect(hullAccess(P, big)).toMatch(/Honoured/); P.rep[small.faction!] = 80; expect(hullAccess(P, big)).toBe(''); }
    expect(buyModuleBlock('nope')).toBe('Unknown module');
  });
  it('unique faction contracts appear at Trusted and Honoured and need that standing', () => {
    const s = allSites(0).find(x => x.services.includes('market') && !x.services.includes('black') && FACTION[x.faction])!;
    const excl = () => offers(s).filter(m => m.exclusive);
    P.rep[s.faction] = 0; expect(excl()).toEqual([]);
    P.rep[s.faction] = 30; expect(excl().map(m => m.exclusive)).toEqual(['trusted']);
    P.rep[s.faction] = 80; const ms = excl(); expect(ms.map(m => m.exclusive)).toEqual(['trusted', 'honoured']);
    expect(ms[0].minRank).toBe(4); expect(acceptBlock(ms[0])).toMatch(/pilot rank/);
    P.xp.combat = 1e6; P.rep[s.faction] = 30;
    expect(missionAccess(P, ms[1])).toMatch(/Honoured/);
  });
  it('a title at Honoured', () => {
    expect(playerTitles(P)).toEqual([]); P.rep.concord = 80; P.rep.korvane = 90;
    expect(playerTitles(P)).toEqual(['Envoy of the Concord', `${FACTION.korvane.short} Honoured`]);
    expect(factionTitle('bogus')).toBe('');
  });
});

describe('save migration', () => {
  it('new players start at rank 1 with an empty ledger; the version is current', () => {
    expect(P.xp).toEqual(emptyXp()); expect(P.paid).toEqual({}); expect(SAVE_VERSION).toBe(MIGRATIONS.length + 1);
  });
  it('a v4 save gets XP estimated from its record', () => {
    const old = JSON.parse(JSON.stringify(P)); delete old.xp; delete old.paid;
    Object.assign(old, { v: 4, kills: 20, visited: [0, 1, 2, 3, 4, 5], scanned: { a: 1, b: 1 }, credits: 206000, depleted: { f: 5 } });
    const p = migrateSave(old)!;
    expect(p.v).toBe(SAVE_VERSION);
    expect(p.xp).toEqual({ combat: 600, trade: 1000, mining: 60, exploration: 125, command: 0 });
    expect(rankOf(p)).toBe(6); expect(p.paid).toEqual({});
  });
  it('the v1 fixture loads through every migration with a sensible rank', () => {
    const p = migrateSave(JSON.parse(readFileSync('tests/fixtures/save-v1.json', 'utf8')))!;
    expect(p).not.toBeNull(); for (const t of SKILL_TRACKS) expect(p.xp[t]).toBeGreaterThanOrEqual(0);
    expect(rankOf(p)).toBeGreaterThanOrEqual(1); expect(rankOf(p)).toBeLessThan(MAX_RANK);
  });
  it('estimates are capped and ignore junk', () => {
    expect(estimateXp({})).toEqual(emptyXp());
    expect(estimateXp({ kills: 'x', visited: 'y', scanned: null, credits: -5, depleted: { a: 'x' } })).toEqual(emptyXp());
    const big = estimateXp({ kills: 1e9, credits: 1e12, visited: Array(1e4).fill(0), depleted: { a: 1e9 } });
    for (const t of ['combat', 'trade', 'mining', 'exploration'] as const) expect(big[t]).toBe(2500);
    expect(rankOf({ xp: big })).toBeLessThan(MAX_RANK);
  });
  it('the 4 -> 5 step keeps fields already present', () => {
    const xp = { combat: 5, trade: 0, mining: 0, exploration: 0, command: 0 };
    expect(progressionDefaults({ xp, paid: { food: 3 } })).toEqual({ xp, paid: { food: 3 } });
    expect(migrateRaw({ ...JSON.parse(JSON.stringify(P)), v: 4, xp })!.xp).toEqual(xp);
  });
  it('validation repairs bad progression fields', () => {
    const raw = { ...JSON.parse(JSON.stringify(P)), cargo: { food: 4 }, xp: { combat: -5, trade: 'x', mining: 1e99, exploration: 12 }, paid: { food: -3, ghost: 5 } };
    raw.missions = [{ ...mission({ type: 'survey', bodyId: 'b' }), minRank: 'x', exclusive: 'bogus' }, { ...mission({ id: 'm2', type: 'survey', bodyId: 'b' }), minRank: 4, exclusive: 'trusted' }];
    const p = migrateSave(raw)!;
    expect(p.xp).toEqual({ combat: 0, trade: 0, mining: 1e9, exploration: 12, command: 0 });
    expect(p.paid).toEqual({ food: 0 });
    expect(p.missions[0].minRank).toBeUndefined(); expect(p.missions[0].exclusive).toBeUndefined();
    expect(p.missions[1]).toMatchObject({ minRank: 4, exclusive: 'trusted' });
    expect(migrateSave({ ...raw, xp: 7 })!.xp).toEqual(emptyXp());
  });
  it('a round trip keeps XP', () => {
    addXp(P, 'mining', 333); const p = migrateSave(JSON.parse(JSON.stringify(P)))!; expect(p.xp.mining).toBe(333);
  });
});

void computeStats; void FACTIONS; void galaxy;
