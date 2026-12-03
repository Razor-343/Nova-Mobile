// Headless balance simulation (design 10.3). Three scripted agents (trader, miner, fighter) play the real sim code for
// BALANCE.hours of play time: market prices with depth and events, the shipyard, fuel, repairs, landing fees, missions,
// insurance and the world tick all run unchanged. Only the parts that need a pilot are abstracted, from the BALANCE
// table in src/content/data/world.ts: how long docking, mining and fights take, how much ore a laser cuts, and what a
// fight costs in ammunition and hull (calibrated against live Arena engagements in tests/world/balance.sim.test.ts).
// The XP the Arena grants for those abstracted actions (first visits, kills, ore picked up) is granted here the same way,
// so pilot rank, and with it the hull gates (M3, 9.1), climbs as it would in play.
//
// Run: `npm run balance` (prints the table) or `npm test` (tests/world/balance.sim.test.ts gates it in CI).
// Deterministic: the galaxy seed, the agent seeds and the day decide everything; no wall clock, no Math.random.
import { SHIP, MODULE, autoFit } from '../src/content/tables';
import type { ShipDef } from '../src/content/tables';
import { BALANCE, AMMO_COST } from '../src/content/data/world';
import { RNG, clamp } from '../src/core/util';
import { P, newPlayer, stats, shipValue, shipQuote, buyShip, jumpCostOf, cargoFree, computeStats, installBlock } from '../src/sim/game/state';
import { galaxy, allSites, price, stock, systemDetail, route, undisturbedPrice, findSite, Site } from '../src/sim/game/galaxy';
import { buyCommodity, sellCommodity, tradeQuote, buyUnit, sellUnit, repairHull, refuelShip, payLandingFee, installModule, sellModule } from '../src/sim/game/economy';
import { syncWorld } from '../src/sim/game/worldTick';
import { insureShip, insurancePremium } from '../src/sim/game/insurance';
import { offers, accept, arriveAt, acceptBlock } from '../src/sim/game/missions';
import { pickHull, pirateMaxSize } from '../src/sim/game/ai';
import { depthScale, depthFactor, depthValue } from '../src/sim/game/market';
import type { Layout } from '../src/sim/game/layout';
import { SIZE_CLASS_NAME } from '../src/content/schema';
import { addXp } from '../src/sim/progression';
import { XP } from '../src/content/data/progression';
import { gameDay, setGameDay, setWallClock } from '../src/sim/clock';
setWallClock(() => 1_700_000_000_000); // a frozen wall clock: the sim moves the galaxy day itself

export type Strategy = 'trader' | 'miner' | 'fighter';
export const STRATEGIES: Strategy[] = ['trader', 'miner', 'fighter'];

/** Bounty the arena puts on a pirate it spawns (arena.ts spawn(); tests/world/balance.sim.test.ts checks they agree). */
export const pirateBounty = (def: ShipDef) => Math.round(def.cost * 0.04 + 300);
/**
 * Time in days a jump costs between linked systems. A gate jump is instant whatever the lane's length (Addendum E2, ISL-145): what
 * takes time is the cruise out to the gate and in from the far one, about the same in every system, so every jump costs the same.
 * The old distance-scaled lanes charged 2 days on average (1 + length / 90 over lanes averaging 114 units) for a jump made anywhere
 * clear of the star; a gate stands further out, past 1.5 times the habitable zone, so the cruise to it is longer: 2.5 days.
 */
export const jumpDays = (_a: number, _b: number) => 2.5;

export interface Sample { h: number; day: number; credits: number; wealth: number; ship: string; tier: string }
export interface Run {
  strategy: Strategy; samples: Sample[];
  ledger: Record<string, number>;       // credits by source: faucets positive, sinks negative
  kills: number; ammo: number; bounty: number; ships: string[];
}

/** Days of jumping along the shortest route. */
export const travelDays = (from: number, to: number) => route(from, to).reduce((n, s, i, a) => n + jumpDays(i ? a[i - 1] : from, s), 0);
/** Systems within `n` jumps of `sys` (including it), with the jumps to each: the length of the shortest route, found once by the walk. */
export function hopsWithin(sys: number, n: number): Map<number, number> {
  const g = galaxy(); const seen = new Map([[sys, 0]]); let f = [sys];
  for (let j = 0; j < n; j++) { const nx: number[] = []; for (const s of f) for (const l of g[s].links) if (!seen.has(l)) { seen.set(l, j + 1); nx.push(l); } f = nx; }
  return seen;
}
/** Systems within `n` jumps of `sys` (including it). */
export const within = (sys: number, n: number): number[] => [...hopsWithin(sys, n).keys()];
export const markets = (sys: number) => allSites(sys).filter(s => s.services.includes('market') && !s.services.includes('black'));
const legalStock = (s: Site) => stock(s).filter(c => c !== 'relics');
const ORES = ['ferrous', 'rareearth', 'ice', 'crystal'];

interface Trip { o: Site; d: Site; plan: { c: string; q: number }[]; profit: number; rate: number }

export class Agent {
  clock = 0; site: Site; rng: RNG; v0: number; nextSample = 0;
  run: Run;
  /** `start` is the system to begin in (default: Concord's capital; tools/career-sim passes the home system of scaled galaxies and sampled starts). */
  constructor(readonly strategy: Strategy, seed: number, start?: number, layout: Layout = 'legacy') {
    const home = { id: start ?? galaxy().find(s => s.capital && s.faction === 'concord')!.id };
    newPlayer(`Sim ${strategy}`, home.id, layout);
    this.rng = new RNG(`balance|${strategy}|${seed}`);
    this.site = markets(home.id).find(s => s.kind === 'station') ?? markets(home.id)[0];
    this.v0 = shipValue();
    this.run = { strategy, samples: [], ledger: {}, kills: 0, ammo: 0, bounty: 0, ships: [P.ship] };
    if (strategy === 'miner') this.fitMiningLaser();
    this.sample();
  }
  /** Miners refit every weapon slot with the best mining laser the hull can mount and power (outfitter prices, real install rules). */
  fitMiningLaser() {
    const def = SHIP[P.ship];
    for (let i = P.mods.length - 1; i >= 0; i--) if (MODULE[P.mods[i]]?.slot === 'W' && MODULE[P.mods[i]].fam !== 'mlaser') this.book('outfit', () => sellModule(i));
    for (let n = 0; n < def.slots.W; n++) {
      const id = ['mlaser3', 'mlaser2', 'mlaser1'].find(x => MODULE[x] && P.credits >= MODULE[x].cost && !installBlock(def, P.mods, MODULE[x]));
      if (!id) break; this.book('outfit', () => installModule(id));
    }
  }
  get hours() { return this.clock / BALANCE.daysPerHour; }
  wealth() { return P.credits + shipValue() - this.v0; }
  sample() {
    while (this.hours >= this.nextSample) {
      const d = SHIP[P.ship];
      this.run.samples.push({ h: this.nextSample, day: gameDay(), credits: Math.round(P.credits), wealth: Math.round(this.wealth()), ship: d.name, tier: SIZE_CLASS_NAME[d.sizeClass] });
      this.nextSample += SAMPLE_H;
    }
  }
  /** Called for every booked action with its label and credit change (tools/career-sim reads it to find outlier payouts). */
  onBook: ((label: string, delta: number) => void) | null = null;
  book(label: string, fn: () => unknown) { const c = P.credits; fn(); const d = P.credits - c; this.run.ledger[label] = (this.run.ledger[label] ?? 0) + d; this.onBook?.(label, d); }
  advance(days: number) {
    this.clock += days; const day = 1 + Math.floor(this.clock);
    if (day !== gameDay()) { setGameDay(day); syncWorld(); }
    this.sample();
  }
  jump(to: number) {
    const days = jumpDays(P.sys, to);
    P.fuel -= jumpCostOf(stats()); P.sys = to; if (!P.visited.includes(to)) { P.visited.push(to); addXp(P, 'exploration', XP.firstVisit); }
    this.advance(days);
  }
  travel(sysId: number, onJump?: (sys: number) => void) { for (const s of route(P.sys, sysId)) { this.jump(s); onJump?.(s); } }
  dock(site: Site) {
    if (site.sysId !== P.sys) this.travel(site.sysId);
    this.book('fees', () => payLandingFee(site.fee));
    this.advance(BALANCE.dockDays);
    this.book('repair', () => repairHull()); this.book('fuel', () => refuelShip());
    this.book('missions', () => arriveAt(site));
    this.site = site;
  }

  /** Hulls this agent climbs, cheapest first (careers beyond the three strategies override it). */
  ladder(): string[] { return BALANCE.ladders[this.strategy]; }
  /** Buys the next hull on the ladder when it can, travelling up to three jumps to a yard that sells it. */
  upgrade() {
    const ladder = this.ladder(); const i = ladder.indexOf(P.ship);
    const next = ladder[i + 1]; if (!next) return;
    const d = SHIP[next]; const q = shipQuote(d, 5);
    if (P.credits < q.net * (1 + BALANCE.upgradeReserve) + insurancePremium() * 4) return;
    const yardOk = (s: Site) => s.services.includes('shipyard') && s.tech >= d.tech && !s.services.includes('black');
    let yard = allSites(P.sys).find(yardOk);
    if (!yard) {
      const g = galaxy(); const seen = new Set([P.sys]); let frontier = [P.sys];
      for (let j = 0; j < 3 && !yard; j++) {
        const nxt: number[] = [];
        for (const s of frontier) for (const l of g[s].links) if (!seen.has(l)) { seen.add(l); nxt.push(l); }
        for (const s of nxt) { yard = allSites(s).find(yardOk); if (yard) break; }
        frontier = nxt;
      }
    }
    if (!yard) return;
    for (const k of Object.keys(P.cargo)) this.book('trade', () => sellCommodity(this.site, k, P.cargo[k]));
    this.dock(yard);
    const r = { ok: false };
    this.book('ships', () => Object.assign(r, buyShip(next, yard!.tech)));
    if (r.ok) { this.run.ships.push(next); this.book('insurance', () => insureShip(yard!)); if (this.strategy === 'miner') this.fitMiningLaser(); }
  }

  // ---------------------------------------------------------------- trader

  /**
   * Freight contracts from the live board at the current site: deliveries within two jumps whose cargo fits in a
   * quarter of the hold (contract cargo reserves hold space that trade goods would otherwise use), at most three.
   */
  takeContracts() {
    if (!this.site.services.includes('missions')) return;
    const board = offers(this.site).filter(m => m.type === 'delivery' && m.destSite && route(P.sys, m.destSys).length <= 2 && !acceptBlock(m))
      .sort((a, b) => b.reward / b.cargo!.qty - a.reward / a.cargo!.qty);
    const held = () => P.missions.reduce((n, m) => n + (m.cargo?.qty ?? 0), 0);
    for (const m of board) { if (P.missions.length >= 3 || acceptBlock(m) || held() + m.cargo!.qty > stats().cargo * 0.25) continue; accept(m); }
  }
  /** Reward of carried contracts that complete on docking at `d`. */
  contractsAt(d: Site) { return P.missions.reduce((n, m) => n + (m.destSite === d.id && m.deadline >= gameDay() ? m.reward : 0), 0); }

  /** Recent rate (credits a day) of the trips the trader chose: the yardstick for "trade here has thinned". */
  rate = 0;
  /** Best trip loading at one of `origins` and selling within two jumps (or at `due`, a contract about to run out), with carried contracts. */
  bestTrip(origins: Site[], due: Site | undefined): Trip | null {
    const cap = cargoFree();
    const dests = due ? [due] : within(P.sys, 2).flatMap(markets);
    const cands: { o: Site; d: Site; c: string; m: number }[] = [];
    const sells = dests.map(d => { const st = new Set(stock(d)); const m = new Map<string, number>(); return { d, st, m }; });
    const sellAt = (x: typeof sells[number], c: string) => { let v = x.m.get(c); if (v === undefined) x.m.set(c, v = sellUnit(x.d, c, depthValue(x.d, c, gameDay()))); return v; };
    /** Days from here to load at o and sell at d. */
    const tripDays = (o: Site, d: Site) => (o === this.site ? 0 : BALANCE.dockDays + travelDays(P.sys, o.sysId)) + BALANCE.dockDays + travelDays(o.sysId, d.sysId);
    for (const o of origins) for (const c of legalStock(o)) {
      const pb = buyUnit(o, c, depthValue(o, c, gameDay())); const w = Math.min(cap, depthScale(o, c));
      for (const x of sells) {
        if (x.d === o) continue;
        const ps = sellAt(x, c);
        if (ps > pb) cands.push({ o, d: x.d, c, m: (ps - pb) * w / tripDays(o, x.d) });
      }
    }
    cands.sort((a, b) => b.m - a.m);
    let best: Trip | null = null;
    for (const k of cands.slice(0, 10)) {
      const pick = this.bestQty(k.o, k.d, k.c, cap, P.credits); if (!pick) continue;
      const plan = [{ c: k.c, q: pick.q }]; let left = cap - pick.q, cash = P.credits - pick.buy, profit = pick.profit;
      for (const x of cands) {
        if (left < 5 || cash < 100) break;
        if (x.o !== k.o || x.d !== k.d || plan.some(p => p.c === x.c)) continue;
        const more = this.bestQty(x.o, x.d, x.c, left, cash); if (!more) continue;
        plan.push({ c: x.c, q: more.q }); left -= more.q; cash -= more.buy; profit += more.profit;
      }
      const days = tripDays(k.o, k.d);
      profit += this.contractsAt(k.d);
      const rate = profit / days;
      if (!best || rate > best.rate) best = { o: k.o, d: k.d, plan, profit, rate };
    }
    // A carried contract can be worth the trip on its own.
    for (const m of P.missions) {
      const d = m.destSite ? findSite(m.destSite)?.site : null; if (!d || m.deadline < gameDay()) continue;
      const days = BALANCE.dockDays + travelDays(P.sys, d.sysId);
      const rate = this.contractsAt(d) / days;
      if (!best || rate > best.rate) best = { o: this.site, d, plan: [], profit: this.contractsAt(d), rate };
    }
    return best;
  }
  trade() {
    // A contract about to run out sets the destination (trading on the way): a missed deadline costs standing (-4), and
    // with M3's reputation tiers (9.2) a Wary or Hostile faction marks up every price at its markets.
    const due = P.missions.map(m => (m.destSite ? findSite(m.destSite)?.site : null) && m.deadline >= gameDay() ? { m, d: findSite(m.destSite!)!.site } : null)
      .find(x => x && x.m.deadline - gameDay() <= travelDays(P.sys, x.d.sysId) + 2 * BALANCE.dockDays + 1)?.d;
    if (!due) this.takeContracts();
    // ISL-145: gate jumps are a flat cost, so a trader that only ever bought where it stood circled the few systems near it once
    // their markets thinned. When the best trip from here pays under half its recent rate, it looks one gate over for the cargo too.
    let best = this.bestTrip(due ? [this.site] : markets(P.sys), due);
    if (!due && (!best || best.rate < 0.5 * this.rate)) { const wide = this.bestTrip(within(P.sys, 1).flatMap(markets), due); if (wide && (!best || wide.rate > best.rate)) best = wide; }
    if (best && !due) this.rate = this.rate ? 0.8 * this.rate + 0.2 * best.rate : best.rate;
    if (due && (!best || best.d !== due)) best = { o: this.site, d: due, plan: [], profit: this.contractsAt(due), rate: 0 };
    if (!best || best.profit <= 0) { this.wander(); return; }
    if (best.o !== this.site) this.dock(best.o);
    for (const p of best.plan) this.book('trade', () => buyCommodity(best!.o, p.c, p.q));
    this.dock(best.d);
    for (const p of best.plan) this.book('trade', () => sellCommodity(best!.d, p.c, P.cargo[p.c] ?? 0));
  }
  /**
   * Most profitable quantity of `c` from o to d within the hold and budget: buys tonne by tonne while the next tonne
   * still sells at d for more than it costs at o, walking depth on both markets (tradeQuote's unit prices, with the
   * player's reputation tier and perks).
   */
  bestQty(o: Site, d: Site, c: string, cap: number, cash: number): { q: number; buy: number; profit: number } | null {
    let vb = depthValue(o, c, gameDay()), vs = depthValue(d, c, gameDay()), q = 0, buy = 0, profit = 0;
    while (q < cap) {
      const pb = buyUnit(o, c, vb), ps = sellUnit(d, c, vs + 1);
      if (ps <= pb || buy + pb > cash) break;
      q++; buy += pb; profit += ps - pb; vb -= 1; vs += 1;
    }
    return q ? { q, buy, profit } : null;
  }
  wander() {
    const to = this.rng.pick(galaxy()[P.sys].links.filter(l => markets(l).length)) ?? P.sys;
    const m = markets(to); if (m.length) this.dock(this.rng.pick(m)); else this.jump(to);
  }

  // ---------------------------------------------------------------- miner

  miningPower(): number {
    let n = 0;
    for (const id of P.mods) { const w = MODULE[id]?.w; if (w) n += w.dmg * (w.kind === 'beam' ? 1 : w.rate) * (w.mining ?? 0.15); }
    return Math.max(BALANCE.mining.minPower, n + stats().drill * BALANCE.mining.perDrill);
  }
  mine() {
    const g = galaxy();
    const options = [P.sys, ...g[P.sys].links].filter(s => systemDetail(s).bodies.some(b => b.kind === 'field'));
    if (!options.length) { this.wander(); return; }
    const value = (res: Record<string, number>) => ORES.reduce((n, o) => n + (res[o] ?? 0) * priceHint(o), 0);
    const sysId = options.includes(P.sys) ? P.sys : options[0];
    const fields = systemDetail(sysId).bodies.filter(b => b.kind === 'field').sort((a, b) => value(b.res) - value(a.res));
    const f = fields[0];
    if (sysId !== P.sys) this.travel(sysId);
    const tpd = this.miningPower() * BALANCE.mining.tPerPowerDay;
    const days = clamp(cargoFree() / tpd, 0.25, BALANCE.mining.maxTripDays);
    const tonnes = Math.floor(tpd * days);
    const tot = ORES.reduce((n, o) => n + (f.res[o] ?? 0), 0) || 1;
    let left = Math.min(tonnes, cargoFree());
    for (const o of ORES) { const n = Math.min(left, Math.round(tonnes * (f.res[o] ?? 0) / tot)); if (n > 0) { P.cargo[o] = (P.cargo[o] ?? 0) + n; left -= n; addXp(P, 'mining', n * XP.miningPerTonne); } }
    this.advance(days);
    // Sell ore market by market (up to three stops), each time where it fetches most per day of travel, and only while
    // the market still pays at least half the ore's undisturbed price (depth: a thin market is not worth flooding).
    for (let stop = 0; stop < 3 && ORES.some(o => P.cargo[o]); stop++) {
      let best: { s: Site; rate: number; q: Record<string, number> } | null = null;
      for (const s of within(P.sys, 1).flatMap(markets)) {
        const q: Record<string, number> = {}; let total = 0;
        for (const o of ORES) {
          const have = P.cargo[o] ?? 0; if (!have) continue;
          let v = depthValue(s, o, gameDay()), n = 0;
          while (n < have) { const pr = sellUnit(s, o, v + 1); if (pr < priceHint(o) * 0.5) break; total += pr; n++; v++; }
          if (n) q[o] = n;
        }
        const rate = total / (BALANCE.dockDays + travelDays(P.sys, s.sysId));
        if (total > 0 && (!best || rate > best.rate)) best = { s, rate, q };
      }
      if (!best) break;
      this.dock(best.s);
      for (const o in best.q) this.book('ore', () => sellCommodity(best!.s, o, best!.q[o]));
    }
    for (const o of ORES) if (P.cargo[o] && cargoFree() < 5) this.book('ore', () => sellCommodity(this.site, o, P.cargo[o]));
  }

  // ---------------------------------------------------------------- fighter

  /** One fight with a ship of `def` (`hullMult` for mission targets). Ammo, hull damage and time from BALANCE.fighter. */
  fight(def: ShipDef, hullMult: number, pirate: boolean) {
    const st = computeStats(def, autoFit(def, Math.max(1, def.tech), this.rng.int(1, 1e9)));
    const pts = st.hullMax * hullMult + st.shieldMax;
    const own = stats(); const ratio = clamp(pts / (own.hullMax + own.shieldMax), 0.3, 2);
    const ammo = Math.round(pts * BALANCE.fighter.ammoCrPerPoint * AMMO_COST.mult);
    this.book('ammo', () => { const a = Math.min(P.credits, ammo); P.credits -= a; this.run.ammo += a; });
    P.hull = Math.max(1, P.hull - pts * BALANCE.fighter.damagePerPoint * ratio);
    this.advance(BALANCE.fighter.killDays * (0.5 + 0.5 * def.size));
    this.run.kills++;
    // pirates and contract targets are hostile, so every kill here earns combat XP (arena.ts kill)
    addXp(P, 'combat', XP.kill + XP.killPerSize * def.size + (def.size >= 3 && def.role === 'war' ? XP.killCapital : 0));
    if (pirate) { const b = pirateBounty(def); this.book('bounty', () => { P.credits += b; }); this.run.bounty += b; }
  }
  pirateEncounter(sys: number) {
    const sv = shipValue();
    if (!this.rng.chance(galaxy()[sys].danger * 0.5)) return;
    this.fight(pickHull('redwake', 'pirate', pirateMaxSize(sv), sv, this.rng), 1, true);
  }
  /** Expected bounty per day from sweeping the most dangerous system in reach. */
  huntRate(): number {
    const g = galaxy(); const sv = shipValue();
    const danger = Math.max(...within(P.sys, BALANCE.fighter.huntRange).map(s => g[s].danger * BALANCE.fighter.huntDays / (BALANCE.fighter.huntDays + travelDays(P.sys, s) / BALANCE.fighter.huntStay)));
    const typical = pickHull('redwake', 'pirate', pirateMaxSize(sv), sv, new RNG(`hint|${gameDay()}`));
    return BALANCE.fighter.huntKillsPerDanger * danger / 3 * pirateBounty(typical);
  }
  hunt() {
    const sv = shipValue(); const cap = sv * BALANCE.fighter.maxTargetValue;
    const lawful = markets(P.sys).filter(s => s.services.includes('missions'));
    const board = lawful.flatMap(s => offers(s).map(m => ({ s, m }))).filter(x => x.m.type === 'bounty' && x.m.targetShip && SHIP[x.m.targetShip].cost <= cap);
    const pick = board.sort((a, b) => b.m.reward / (1 + route(P.sys, b.m.destSys).length) - a.m.reward / (1 + route(P.sys, a.m.destSys).length))[0];
    const huntRate = this.huntRate();
    const jd = pick ? travelDays(P.sys, pick.m.destSys) * 2 + BALANCE.dockDays * 2 + BALANCE.fighter.killDays : 1;
    if (pick && P.missions.length < 8 && pick.m.reward / jd > huntRate) {
      if (pick.s !== this.site) this.dock(pick.s);
      accept(pick.m);
      const m = P.missions[P.missions.length - 1];
      this.travel(m.destSys, s => this.pirateEncounter(s));
      this.fight(SHIP[m.targetShip!], 1.3, false); m.done = true;
      const ports = markets(P.sys);
      const back = ports.length ? ports[0] : markets(galaxy()[P.sys].links.find(l => markets(l).length) ?? m.destSys)[0];
      const c = P.credits; if (back) this.dock(back);
      this.run.bounty += Math.max(0, P.credits - c); // the contract pays on docking (missions ledger), counted as bounty income
      return;
    }
    // No contract: sweep the most dangerous system in reach. A hunter moves to the frontier once and works it, so the
    // trip is amortised over `huntStay` sweeps; it needs a market within a jump to rearm and repair, and when that market is
    // in the next system every sweep pays the jump there and back (ISL-145: on the gate network that is the common case).
    // Every gate jump takes the same time, so the trip to a system is its jumps from the walk (no route search per candidate: on the gate
    // network ten jumps reach thousands of systems).
    const g = galaxy(); const rearm = (s: number) => (markets(s).length ? 0 : 2 * jumpDays(s, s)); const hops = hopsWithin(P.sys, BALANCE.fighter.huntRange);
    const score = new Map<number, number>();
    for (const [s, h] of hops) if (within(s, 1).some(x => markets(x).length)) score.set(s, g[s].danger / (BALANCE.fighter.huntDays + h * jumpDays(P.sys, s) / BALANCE.fighter.huntStay + rearm(s)));
    const to = [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)! || a - b)[0] ?? P.sys;
    if (to !== P.sys) this.travel(to);
    const n = Math.round(BALANCE.fighter.huntKillsPerDanger * g[to].danger * BALANCE.fighter.huntDays / 3);
    this.advance(Math.max(0, BALANCE.fighter.huntDays - n * BALANCE.fighter.killDays));
    for (let i = 0; i < n; i++) this.fight(pickHull('redwake', 'pirate', pirateMaxSize(sv), sv, this.rng), 1, true);
    const port = within(to, 1).flatMap(markets)[0]; if (port) this.dock(port); else this.wander();
  }

  step() {
    if (this.strategy === 'trader') this.trade(); else if (this.strategy === 'miner') this.mine(); else this.hunt();
    this.upgrade();
  }
}

/** Ore price guide for choosing a field (the base price; selling walks real prices). */
const priceHint = (ore: string) => ({ ferrous: 55, rareearth: 160, ice: 35, crystal: 320 } as Record<string, number>)[ore] ?? 0;

/** Sampling step in hours. */
export const SAMPLE_H = 0.25;
/** Plays one strategy for `hours` of play time (plus half an hour, so the last checkpoint has a full window). */
export function runStrategy(strategy: Strategy, hours = BALANCE.hours, seed = 1): Run {
  const a = new Agent(strategy, seed);
  let guard = 0;
  while (a.hours < hours + BALANCE.span && guard++ < 20000) a.step();
  a.sample();
  return a.run;
}

/** Sample at (or just after) `h` hours. */
export const sampleAt = (r: Run, h: number) => r.samples.find(s => s.h >= h - 1e-9) ?? r.samples[r.samples.length - 1];
/**
 * Wealth the gate reads at `h` hours: the mean over samples within +-BALANCE.span hours, so a checkpoint measures the
 * curve rather than whether a ship purchase (and its trade-in loss) landed a minute before or after it.
 */
export function wealthAt(r: Run, h: number): number {
  const w = r.samples.filter(s => Math.abs(s.h - h) <= BALANCE.span + 1e-9);
  return w.length ? Math.round(w.reduce((n, s) => n + s.wealth, 0) / w.length) : sampleAt(r, h).wealth;
}

export interface Gate { ok: boolean; failures: string[]; lines: string[] }
/**
 * The CI gate (10.1, 10.3). Rules, all from BALANCE:
 * - checkpoint: target = band midpoint, or the lower edge for the open-ended 30 h band; wealth (mean over +-window
 *   hours, see wealthAt) within +-tolerance of it.
 * - ammo: the fighter's ammunition spend is within ammoShareOfBounty of its bounty income (kills and contracts).
 * - income: in every checkpoint segment, no strategy's wealth gain per hour exceeds maxIncomeRatio x another's.
 * Wealth = credits + resale value of ship and fit - resale value of the starting skiff (so 0 h is exactly 6k).
 */
export function gate(runs: Run[]): Gate {
  const failures: string[] = []; const lines: string[] = [];
  const cps = BALANCE.checkpoints;
  for (const c of cps) {
    const target = Number.isFinite(c.hi) ? (c.lo + c.hi) / 2 : c.lo;
    const lo = target * (1 - BALANCE.tolerance), hi = target * (1 + BALANCE.tolerance);
    for (const r of runs) {
      const w = wealthAt(r, c.h); const ok = w >= lo && w <= hi;
      lines.push(`${c.h} h ${r.strategy}: ${fmtK(w)} (target ${fmtK(target)}, ${fmtK(lo)}..${fmtK(hi)}) ${ok ? 'ok' : 'FAIL'}`);
      if (!ok) failures.push(`${r.strategy} at ${c.h} h: ${fmtK(w)} outside ${fmtK(lo)}..${fmtK(hi)}`);
    }
  }
  const f = runs.find(r => r.strategy === 'fighter');
  if (f) {
    const share = f.bounty ? f.ammo / f.bounty : Infinity; const [lo, hi] = BALANCE.ammoShareOfBounty;
    const ok = share >= lo && share <= hi;
    lines.push(`fighter ammo: ${fmtK(f.ammo)} over ${f.kills} kills = ${(share * 100).toFixed(1)}% of ${fmtK(f.bounty)} bounty income (${lo * 100}..${hi * 100}%) ${ok ? 'ok' : 'FAIL'}`);
    if (!ok) failures.push(`fighter ammo share ${(share * 100).toFixed(1)}% outside ${lo * 100}..${hi * 100}%`);
  }
  let prev = 0;
  for (const c of cps) {
    const rates = runs.map(r => ({ s: r.strategy, v: (wealthAt(r, c.h) - wealthAt(r, prev)) / (c.h - prev) }));
    const mx = Math.max(...rates.map(x => x.v)), mn = Math.min(...rates.map(x => x.v));
    const ok = mn > 0 && mx / mn <= BALANCE.maxIncomeRatio;
    lines.push(`income ${prev}-${c.h} h: ${rates.map(x => `${x.s} ${fmtK(x.v)}/h`).join(', ')} ratio ${(mx / mn).toFixed(2)} ${ok ? 'ok' : 'FAIL'}`);
    if (!ok) failures.push(`income ratio ${prev}-${c.h} h is ${(mx / mn).toFixed(2)} (max ${BALANCE.maxIncomeRatio})`);
    prev = c.h;
  }
  return { ok: !failures.length, failures, lines };
}

const fmtK = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n)}`);

/** The printed table: credits, wealth and ship per strategy over time, then the ledgers and the gate. */
export function table(runs: Run[], g: Gate = gate(runs)): string {
  const hours = [0, 1, 2, 3, 4, 6, 8, 10, 12, 15, 18, 21, 24, 27, 30].filter(h => h <= BALANCE.hours);
  const pad = (s: string, n: number) => s.padEnd(n);
  const out = [`Balance sim: ${BALANCE.hours} h at ${BALANCE.daysPerHour} days per hour`, pad('hour', 6) + runs.map(r => pad(r.strategy + ' credits / wealth / ship', 46)).join('')];
  for (const h of hours) out.push(pad(String(h), 6) + runs.map(r => { const s = sampleAt(r, h); return pad(`${fmtK(s.credits)} / ${fmtK(s.wealth)} / ${s.ship} (${s.tier})`, 46); }).join(''));
  for (const r of runs) out.push(`${r.strategy} ledger: ${Object.entries(r.ledger).map(([k, v]) => `${k} ${fmtK(v)}`).join(', ')}; ships ${r.ships.join(' > ')}${r.kills ? `; ${r.kills} kills` : ''}`);
  out.push(...g.lines, g.ok ? 'GATE: pass' : `GATE: FAIL\n  ${g.failures.join('\n  ')}`);
  return out.join('\n');
}

/** All three strategies, the gate and the table. */
export function runBalance(hours = BALANCE.hours): { runs: Run[]; gate: Gate; table: string } {
  const runs = STRATEGIES.map(s => runStrategy(s, hours));
  const g = gate(runs);
  return { runs, gate: g, table: table(runs, g) };
}
