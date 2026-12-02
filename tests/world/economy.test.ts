// Economy pass (design 10.2, ISL-39): market depth, events, insurance, ammunition, war contracts.
import { describe, it, expect, beforeEach } from 'vitest';
import { DEPTH, INSURANCE, AMMO_COST, EVENTS } from '../../src/content/data/world';
import { P, shipValue, buyShip, Mission } from '../../src/sim/game/state';
import type { WorldEventKind } from '../../src/sim/game/living';
import { price, undisturbedPrice, allSites, galaxy } from '../../src/sim/game/galaxy';
import { buyCommodity, sellCommodity, tradeQuote, rearmCost, rearm } from '../../src/sim/game/economy';
import { recordTrade, depthValue, depthScale, pruneDepth } from '../../src/sim/game/market';
import { addEvent, eventPriceFactor, eventsIn, eventsDay } from '../../src/sim/game/worldEvents';
import { insureShip, deathPayout, settleInsurance, insurancePremium } from '../../src/sim/game/insurance';
import { offers, finish } from '../../src/sim/game/missions';
import { controlOf, claimants } from '../../src/sim/game/war';
import { fresh, lawfulMarket, lawfulFront } from './helpers';
import { ECON_SPREAD, IN_SYSTEM_MARGIN, COMMODITIES } from '../../src/content/data/commodities';
import { ECON } from '../../src/content/tables';
import { gameDay, setGameDay } from '../../src/sim/clock';

let site: ReturnType<typeof lawfulMarket>;
beforeEach(() => { fresh(); site = lawfulMarket(); P.credits = 1e7; });

describe('market depth', () => {
  it('selling a market\'s depth of ferrous ore crashes the local price; it recovers over days', () => {
    const p0 = price(site, 'ferrous', gameDay()), q = Math.ceil(depthScale(site, 'ferrous'));
    P.cargo.ferrous = q; sellCommodity(site, 'ferrous', q);
    const crashed = price(site, 'ferrous', gameDay());
    expect(crashed).toBeLessThan(p0 * 0.45);
    expect(price(site, 'ferrous', gameDay() + DEPTH.halfLife)).toBeGreaterThan(crashed);
    expect(price(site, 'ferrous', gameDay() + 60)).toBe(price({ ...site }, 'ferrous', gameDay() + 60) && undisturbedPriceRounded(gameDay() + 60));
  });
  it('is bounded to DEPTH.min..DEPTH.max of the undisturbed price', () => {
    recordTrade(site, 'ferrous', 1e6, 'sell'); expect(price(site, 'ferrous', gameDay()) / undisturbedPrice(site, 'ferrous', gameDay())).toBeCloseTo(DEPTH.min, 1);
    recordTrade(site, 'food', 1e6, 'buy'); expect(price(site, 'food', gameDay()) / undisturbedPrice(site, 'food', gameDay())).toBeCloseTo(DEPTH.max, 1);
  });
  it('big trades are priced tonne by tonne: a depth\'s worth earns less than that many x the first tonne, buying raises the price', () => {
    const q = Math.ceil(depthScale(site, 'ferrous'));
    const one = tradeQuote(site, 'ferrous', 1, 'sell').total, all = tradeQuote(site, 'ferrous', q, 'sell').total;
    expect(all).toBeLessThan(one * q * 0.8);
    const p0 = price(site, 'food', gameDay()); buyCommodity(site, 'food', Math.ceil(depthScale(site, 'food') / 10)); expect(price(site, 'food', gameDay())).toBeGreaterThan(p0);
    expect(P.depth[`${site.id}|food`].v).toBeLessThan(0);
  });
  it('dear goods have thinner markets than bulk goods, and big ports are deeper than small settlements', () => {
    expect(depthScale(site, 'luxuries')).toBeLessThan(depthScale(site, 'ferrous') / 5);
    const at = (kind: string) => depthScale({ ...site, kind } as typeof site, 'food');
    expect(at('city')).toBeGreaterThan(at('station')); expect(at('station')).toBeGreaterThan(at('colony')); expect(at('colony')).toBeGreaterThan(at('outpost'));
  });
  it('a buy-then-sell round trip at one market never makes money', () => {
    for (const c of ['food', 'ferrous', 'electronics']) {
      fresh(); P.credits = 1e6; const c0 = P.credits;
      buyCommodity(site, c, 30); sellCommodity(site, c, P.cargo[c] ?? 0);
      expect(P.credits, c).toBeLessThanOrEqual(c0);
    }
  });
  it('prunes recovered entries and keeps the table bounded', () => {
    recordTrade(site, 'food', 5, 'sell'); pruneDepth(gameDay() + 200); expect(P.depth).toEqual({});
    for (let i = 0; i < DEPTH.maxEntries + 20; i++) { setGameDay(1 + i); recordTrade({ ...site, id: `${site.id}x${i}` }, 'food', 5, 'sell'); }
    expect(Object.keys(P.depth).length).toBeLessThanOrEqual(DEPTH.maxEntries);
    expect(depthValue(site, 'water', gameDay())).toBe(0); expect(depthScale(site, 'food')).toBeGreaterThan(0);
  });
});
function undisturbedPriceRounded(day: number) { return Math.max(1, Math.round(undisturbedPrice(site, 'ferrous', day))); }

describe('in-system margin (ISL-145)', () => {
  const markets = (sys: number) => allSites(sys).filter(s => s.services.includes('market'));
  const spreadOf = (s: ReturnType<typeof lawfulMarket>, c: string) => { const e = ECON[s.econ]; return e.out.includes(c) ? 'out' : e.in.includes(c) ? 'in' : null; };
  const withShare = <T,>(share: number, f: () => T): T => { const was = IN_SYSTEM_MARGIN.share; IN_SYSTEM_MARGIN.share = share; try { return f(); } finally { IN_SYSTEM_MARGIN.share = was; } };
  it('damps a good one market of a system makes and another needs, toward the plain price, at both ends', () => {
    let hit: { make: ReturnType<typeof lawfulMarket>; need: ReturnType<typeof lawfulMarket>; c: string } | null = null;
    for (const sys of galaxy()) { if (hit) break; const ms = markets(sys.id);
      for (const make of ms) for (const need of ms) for (const c of ECON[make.econ].out) if (!hit && make !== need && spreadOf(need, c) === 'in') hit = { make, need, c }; }
    expect(hit, 'some system pairs a maker and a buyer').toBeTruthy();
    const { make, need, c } = hit!, d = gameDay();
    const [m1, n1] = withShare(1, () => [undisturbedPrice(make, c, d), undisturbedPrice(need, c, d)]);
    const [mh, nh] = withShare(0.5, () => [undisturbedPrice(make, c, d), undisturbedPrice(need, c, d)]);
    expect(mh / m1).toBeCloseTo((1 + (ECON_SPREAD.out - 1) * 0.5) / ECON_SPREAD.out, 6);
    expect(nh / n1).toBeCloseTo((1 + (ECON_SPREAD.in - 1) * 0.5) / ECON_SPREAD.in, 6);
  });
  it('leaves a system with a single market priced exactly as without it', () => {
    const one = galaxy().find(s => markets(s.id).length === 1)!; expect(one).toBeTruthy();
    const site = markets(one.id)[0], d = gameDay();
    for (const c of COMMODITIES) expect(withShare(0.5, () => undisturbedPrice(site, c.id, d)), c.id).toBe(withShare(1, () => undisturbedPrice(site, c.id, d)));
  });
});

describe('dynamic events', () => {
  it('change local prices for a few days, make news, and expire', () => {
    const food0 = price(site, 'food', gameDay());
    addEvent('famine', site.sysId, gameDay(), 5);
    expect(eventsIn(site.sysId)).toHaveLength(1); expect(eventPriceFactor(site.sysId, 'food', gameDay())).toBe(EVENTS.kinds.famine.price.food);
    expect(price(site, 'food', gameDay())).toBeGreaterThan(food0 * 1.5);
    expect(P.news[0]).toMatchObject({ kind: 'event', sys: site.sysId });
    addEvent('famine', site.sysId, gameDay(), 5); expect(P.worldEvents).toHaveLength(1);
    eventsDay(gameDay() + 5); expect(P.worldEvents).toHaveLength(0); expect(price(site, 'food', gameDay())).toBe(food0);
  });
  it('the data table covers exactly the WorldEventKind union of living.ts (content may not import it)', () => {
    const kinds: WorldEventKind[] = ['famine', 'war', 'plague', 'boom'];
    expect(Object.keys(EVENTS.kinds).sort()).toEqual([...kinds].sort());
  });
  it('spawn from a day-seeded roll, with a galaxy-wide cap', () => {
    for (let d = 1; d <= 200; d++) { eventsDay(d); expect(P.worldEvents.filter(e => e.start <= d && e.until >= d).length).toBeLessThanOrEqual(EVENTS.maxActive); }
    const a = JSON.stringify(P.worldEvents); fresh(); for (let d = 1; d <= 200; d++) eventsDay(d);
    expect(JSON.stringify(P.worldEvents)).toBe(a);
    expect(P.news.some(n => n.kind === 'event')).toBe(true);
  });
});

describe('insurance', () => {
  it('premium buys a payout on death; one policy per ship', () => {
    expect(deathPayout()).toBe(0);
    const prem = insurancePremium(); expect(prem).toBe(Math.max(INSURANCE.minPremium, Math.round(shipValue() * INSURANCE.premium)));
    const c0 = P.credits; insureShip(site); expect(P.insured).toBe(true); expect(P.credits).toBe(c0 - prem);
    expect(insureShip(site)).toContain('already');
    expect(deathPayout()).toBe(Math.round(shipValue() * INSURANCE.payout));
    const pay = deathPayout(); const c1 = P.credits;
    expect(settleInsurance()).toBe(pay); expect(P.credits).toBe(c1 + pay); expect(P.insured).toBe(false);
    expect(settleInsurance()).toBe(0);
  });
  it('a new ship starts uninsured; no underwriter at a bare outpost; short of credits is refused', () => {
    insureShip(site); buyShip('mule', 5); expect(P.insured).toBe(false);
    expect(insureShip({ ...site, services: ['market'] })).toContain('No underwriter');
    P.credits = 0; expect(insureShip(site)).toContain('cannot');
  });
});

describe('ammunition', () => {
  const mounts = () => [{ rounds: 10, maxRounds: 100, ammo: { price: 50 } }, { rounds: 0, maxRounds: 20, ammo: { price: 1000 } }, { rounds: Infinity, maxRounds: Infinity, ammo: { price: 0 } }];
  it('rearm cost is every missing round at its record price times AMMO_COST.mult; lasers are free', () => {
    expect(rearmCost(mounts())).toBe(Math.round((90 * 50 + 20 * 1000) * AMMO_COST.mult));
    expect(rearmCost([{ rounds: 5, maxRounds: 5, ammo: { price: 10 } }])).toBe(0);
  });
  it('rearm charges and refills as far as credits allow', () => {
    const m = mounts(); const cost = rearmCost(m); const c0 = P.credits;
    const r = rearm(m); expect(r.paid).toBe(cost); expect(P.credits).toBe(c0 - cost); expect(m[0].rounds).toBe(100); expect(m[1].rounds).toBe(20);
    expect(rearm(m).msg).toContain('full');
    const m2 = mounts(); P.credits = 50 * AMMO_COST.mult * 10 + 1e-6; rearm(m2); expect(m2[0].rounds).toBe(20); expect(m2[1].rounds).toBe(0); expect(P.credits).toBeGreaterThanOrEqual(0);
  });
});

describe('war contracts', () => {
  it('lawful boards near a front offer war missions that move control on completion', () => {
    const { sys, owner } = lawfulFront();
    const sites = [sys, ...galaxy()[sys].links].flatMap(s => allSites(s)).filter(s => s.faction === owner && s.services.includes('missions') && !s.services.includes('black'));
    let war: Mission | undefined;
    for (let e = 0; e < 30 && !war; e++) { setGameDay(1 + e * 4); for (const s of sites) { war = offers(s).find(m => m.war); if (war) break; } }
    expect(war).toBeTruthy(); const w = war!.war!;
    expect(claimants(w.sys)).toContain(w.faction); expect(Math.abs(w.amount)).toBeGreaterThan(0);
    const c0 = controlOf(w.sys, w.faction);
    P.missions.push({ ...war!, done: true }); finish(P.missions[0]);
    expect(controlOf(w.sys, w.faction)).toBeCloseTo(Math.min(100, Math.max(0, c0 + w.amount)), 1);
  });
});
