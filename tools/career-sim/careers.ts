// The six career bots (ISL-153, Addendum E12). Trader, miner and bounty hunter are the existing balance-sim agents (scripts/balance-sim.ts),
// unchanged; the explorer, hauler and industrialist are new agents on the same footing: they call the live sim and economy code
// (surveyValue, surveyFirsts, investigate, sellData, offers/accept/arriveAt, queueJob/collectJob, buy/sell, shipQuote/buyShip) and abstract
// only what needs a pilot (how long a survey flight or a contract leg takes), from CAREER_SIM in config.ts. Nothing here changes a game number.
// New games fly the real star-system layout at every galaxy size (src/main.ts), so every bot starts on it.
// Deterministic: the galaxy seed, the bot seed, the start system and the day decide everything; no wall clock (the industrialist drives its own
// virtual wall clock from the game clock), no Math.random.
import { SHIP, MODULE, COMMODITY } from '../../src/content/tables';
import { BALANCE } from '../../src/content/data/world';
import { JOB_ITEM, JOB_RECIPE, type JobRecipe } from '../../src/content/jobs';
import { XP } from '../../src/content/data/progression';
import { P, stats, shipValue, cargoFree, installBlock } from '../../src/sim/game/state';
import { galaxy, systemDetail, route, stock, findSite, Site } from '../../src/sim/game/galaxy';
import type { Body } from '../../src/sim/game/galaxy';
import { surveyValue, sellData, buyCommodity, sellCommodity, installModule, buyUnit, sellUnit } from '../../src/sim/game/economy';
import { surveyFirsts, scanSystem, contactsIn, investigate, isInvestigated } from '../../src/sim/game/exploration';
import { offers, accept, acceptBlock } from '../../src/sim/game/missions';
import { FLAG_HOST, hostOf, queueJob, collectJob, settleJobs, isKnown, recipeBlock, crewBonus, sellItem } from '../../src/sim/game/jobs';
import { jobMs } from '../../src/sim/jobs';
import { depthValue } from '../../src/sim/game/market';
import { addXp } from '../../src/sim/progression';
import { gameDay, wallNow, setWallClock } from '../../src/sim/clock';
import { homeSystemId, isScaled, galaxySize } from '../../src/sim/game/galaxyScale';
import { Agent, within, markets, travelDays, jumpDays, type Sample } from '../../scripts/balance-sim';
import { CAREER_SIM, type Career } from './config';

/** One thing a bot did that moved credits (or, for survey and investigation, banked data worth credits). */
export interface Action { h: number; label: string; amount: number }
export interface Purchase { h: number; ship: string }
export interface CareerRun {
  career: Career; size: number; start: number; hours: number;
  samples: Sample[]; actions: Action[]; purchases: Purchase[];
  ledger: Record<string, number>; ships: string[];
  /** Net worth (credits + resale of ship and fit) when the run began; wealth in `samples` is net worth minus this. */
  startWorth: number;
}

// ---------------------------------------------------------------- the three new bots

/** Common footing: label an action the bot took, and let the harness hear about it. */
function note(a: Agent, label: string, amount: number): void { if (amount > 0) a.onBook?.(label, amount); }

/** Surveys, investigates and sells data to the cartographers. */
class Explorer extends Agent {
  constructor(seed: number, start?: number) { super('trader', seed, start, 'real'); this.fit(); }
  ladder() { return CAREER_SIM.ladders.explorer; }
  /** Fills free utility slots with the best affordable scanner or probe launcher (real install rules and prices). */
  fit(): void {
    for (let guard = 0; guard < 12; guard++) {
      const def = SHIP[P.ship];
      const best = Object.values(MODULE).filter(m => m.slot === 'U' && m.s && (m.s.scan || m.s.probes) && m.cost <= P.credits * 0.5 && !installBlock(def, P.mods, m))
        .sort((x, y) => (y.s!.scan ?? 0) + (y.s!.probes ?? 0) * 0.5 - (x.s!.scan ?? 0) - (x.s!.probes ?? 0) * 0.5 || x.cost - y.cost)[0];
      if (!best) return;
      const n = P.mods.length; this.book('outfit', () => installModule(best.id));
      if (P.mods.length === n) return;
    }
  }
  upgrade() { const before = P.ship; super.upgrade(); if (P.ship !== before) this.fit(); }
  private surveyable = (b: Body) => b.kind === 'planet' || b.kind === 'moon' || b.kind === 'field';
  private unsurveyed(sys: number): Body[] { return systemDetail(sys).bodies.filter(b => this.surveyable(b) && !(b.id in P.scanned)); }
  private nextSystem(): number | null {
    const cfg = CAREER_SIM.explorer; let best: { s: number; rate: number } | null = null;
    for (const s of within(P.sys, cfg.range)) {
      const left = this.unsurveyed(s); const open = contactsIn(s).filter(c => !isInvestigated(c.id)).length;
      if (!left.length && !open) continue;
      const value = left.reduce((n, b) => n + surveyValue(b), 0);
      const days = travelDays(P.sys, s) + left.length * cfg.surveyDays + open * cfg.investigateDays;
      const rate = value / Math.max(0.5, days);
      if (!best || rate > best.rate || (rate === best.rate && s < best.s)) best = { s, rate };
    }
    return best?.s ?? null;
  }
  private survey(sys: number): void {
    const cfg = CAREER_SIM.explorer;
    for (const b of this.unsurveyed(sys)) {
      const val = surveyValue(b); const firsts = surveyFirsts(b, val);
      P.scanned[b.id] = stats().scan; P.data += val + firsts.bonus;
      addXp(P, 'exploration', XP.scan);
      note(this, 'survey', val + firsts.bonus);
      this.advance(cfg.surveyDays);
    }
    scanSystem(sys);
    for (const c of contactsIn(sys)) {
      if (isInvestigated(c.id) || !P.looted['xp:seen:' + c.id]) continue;
      const f = investigate(c.id);
      if (f.ok) { note(this, 'investigate', f.data + f.credits); this.advance(cfg.investigateDays); }
    }
  }
  private sellData(): void {
    const cfg = CAREER_SIM.explorer;
    const guilds = within(P.sys, cfg.cartoRange).flatMap(s => markets(s).filter(x => x.services.includes('carto'))).sort((x, y) => travelDays(P.sys, x.sysId) - travelDays(P.sys, y.sysId) || (x.id < y.id ? -1 : 1));
    const where = guilds[0] ?? within(P.sys, 2).flatMap(markets)[0];
    if (!where) return;
    this.dock(where);
    if (where.services.includes('carto') && P.data > 0) this.book('data', () => sellData(where));
  }
  step() {
    const cfg = CAREER_SIM.explorer;
    const to = this.nextSystem();
    if (to === null) { this.sellData(); this.wander(); this.upgrade(); return; }
    if (to !== P.sys) this.travel(to);
    this.survey(to);
    if (P.data >= cfg.sellAt || P.fuel < stats().fuelMax * 0.4) this.sellData();
    this.upgrade();
  }
}

/** Freight contracts from the live board, loaded up to the hold's share and delivered by deadline. */
class Hauler extends Agent {
  constructor(seed: number, start?: number) { super('trader', seed, start, 'real'); }
  ladder() { return CAREER_SIM.ladders.hauler; }
  step() {
    const cfg = CAREER_SIM.hauler;
    if (!this.site.services.includes('missions')) {
      const near = within(P.sys, cfg.range).flatMap(markets).filter(s => s.services.includes('missions')).sort((x, y) => travelDays(P.sys, x.sysId) - travelDays(P.sys, y.sysId) || (x.id < y.id ? -1 : 1))[0];
      if (!near) { this.wander(); return; }
      this.dock(near);
    }
    const held = () => P.missions.reduce((n, m) => n + (m.cargo?.qty ?? 0), 0);
    const board = offers(this.site).filter(m => m.type === 'delivery' && m.destSite && m.cargo && route(P.sys, m.destSys).length <= cfg.range && !acceptBlock(m))
      .sort((x, y) => y.reward / (1 + travelDays(P.sys, y.destSys)) - x.reward / (1 + travelDays(P.sys, x.destSys)) || (x.id < y.id ? -1 : 1));
    for (const m of board) {
      if (P.missions.length >= cfg.maxContracts || acceptBlock(m) || held() + m.cargo!.qty > stats().cargo * cfg.holdShare) continue;
      accept(m);
    }
    // Deliver in deadline order; a contract that cannot make its deadline is left to lapse (arriveAt charges the standing).
    const dests = [...new Set(P.missions.filter(m => m.destSite).sort((x, y) => x.deadline - y.deadline).map(m => m.destSite!))];
    if (!dests.length) { this.wander(); this.upgrade(); return; }
    for (const id of dests) {
      const m = P.missions.find(x => x.destSite === id); if (!m) continue;
      const site = findSite(id)?.site; if (!site) { this.travel(m.destSys); continue; }
      this.dock(site);
    }
    this.upgrade();
  }
}

/** Buys inputs, runs refining and fabrication jobs on the flown ship, sells what comes out. Jobs run on the (virtual) wall clock. */
class Industrialist extends Agent {
  private wall0: number;
  constructor(seed: number, start?: number) {
    super('trader', seed, start, 'real');
    this.wall0 = wallNow();
    setWallClock(() => this.wall0 + this.hours * CAREER_SIM.industrialist.wallMsPerHour);
  }
  ladder() { return CAREER_SIM.ladders.industrialist; }
  /** Credits one run of `r` makes at `site` after its inputs (cargo is priced at that market, items at their flat value), or null when it cannot run there. */
  private economics(r: JobRecipe, site: Site): { cost: number; revenue: number; tonnes: number } | null {
    if (r.pick || r.relay || r.in.data || r.in.items || r.in.credits || r.out.credits || r.out.data || r.out.repair || r.out.xp) return null;
    if (r.kind !== 'refine' && r.kind !== 'fabricate') return null;
    if (recipeBlock(r)) return null;
    let cost = 0, revenue = 0, tonnes = 0; const day = gameDay();
    for (const k in r.in.cargo ?? {}) {
      if (!stock(site).includes(k) || COMMODITY[k].illegal) return null;
      cost += buyUnit(site, k, depthValue(site, k, day)) * r.in.cargo![k]; tonnes += r.in.cargo![k];
    }
    for (const k in r.out.cargo ?? {}) revenue += sellUnit(site, k, depthValue(site, k, day)) * r.out.cargo![k];
    for (const k in r.out.items ?? {}) revenue += JOB_ITEM[k].value * r.out.items![k];
    return { cost, revenue, tonnes };
  }
  private plan(): { site: Site; r: JobRecipe; n: number } | null {
    const host = hostOf(FLAG_HOST); if (!host || host.down) return null;
    let best: { site: Site; r: JobRecipe; n: number; rate: number } | null = null;
    for (const site of [this.site, ...within(P.sys, 1).flatMap(markets)]) {
      for (const r of Object.values(JOB_RECIPE)) {
        if (!isKnown(r) || !host.bays[r.kind] || r.power > host.limits.power) continue;
        const e = this.economics(r, site); if (!e || e.revenue <= e.cost || e.tonnes <= 0) continue;
        const n = Math.min(CAREER_SIM.industrialist.maxBatch, Math.floor(cargoFree() / e.tonnes), Math.floor(P.credits / Math.max(1, e.cost)));
        if (n < 1) continue;
        const hrs = jobMs(r.ms, crewBonus(host, r)) / CAREER_SIM.industrialist.wallMsPerHour;
        const rate = (e.revenue - e.cost) / hrs / (1 + (site === this.site ? 0 : travelDays(P.sys, site.sysId) / BALANCE.daysPerHour / hrs));
        if (!best || rate > best.rate) best = { site, r, n, rate };
      }
    }
    return best;
  }
  step() {
    const plan = this.plan();
    if (!plan) { this.advance(BALANCE.daysPerHour / 4); this.wander(); this.upgrade(); return; }
    const { site, r, n } = plan;
    this.dock(site);
    for (const k in r.in.cargo ?? {}) this.book('inputs', () => buyCommodity(site, k, r.in.cargo![k] * n));
    let queued = 0;
    for (let i = 0; i < n; i++) if (queueJob(FLAG_HOST, r.id).ok) queued++; else break;
    if (!queued) { this.sellLeftovers(site); this.upgrade(); return; }
    const host = hostOf(FLAG_HOST)!;
    this.advance(queued * jobMs(r.ms, crewBonus(host, r)) / CAREER_SIM.industrialist.wallMsPerHour * BALANCE.daysPerHour);
    settleJobs();
    for (const e of [...P.jobs.list]) if (e.state === 'done') collectJob(e.id);
    this.sellLeftovers(site);
    this.upgrade();
  }
  private sellLeftovers(site: Site) {
    for (const id of Object.keys(P.jobs.stock)) this.book('items', () => sellItem(id, P.jobs.stock[id]));
    for (const k of Object.keys(P.cargo)) this.book('goods', () => sellCommodity(site, k, P.cargo[k]));
  }
}

// ---------------------------------------------------------------- running a career

/** Systems a run starts from at this galaxy size: the home system first, then seeded walks away from it that end at a market. */
export function sampleStarts(count: number, size = galaxySize()): number[] {
  const home = isScaled(size) ? homeSystemId() : (galaxyHome());
  const out = [home]; const [lo, hi] = CAREER_SIM.startWalk;
  for (let i = 1; out.length < count && i < 40; i++) {
    let sys = home; const steps = lo + ((i * 7919 + size) % (hi - lo + 1));
    for (let j = 0; j < steps; j++) {
      const links = galaxyLinks(sys); if (!links.length) break;
      sys = links[(i * 31 + j * 17 + size) % links.length];
    }
    if (!out.includes(sys) && markets(sys).length) out.push(sys);
  }
  return out;
}
const galaxyHome = () => galaxy().find(s => s.capital && s.faction === 'concord')!.id;
const galaxyLinks = (s: number) => galaxy()[s].links;

function make(career: Career, seed: number, start: number): Agent {
  switch (career) {
    case 'trader': return new Agent('trader', seed, start, 'real');
    case 'miner': return new Agent('miner', seed, start, 'real');
    case 'hunter': return new Agent('fighter', seed, start, 'real');
    case 'explorer': return new Explorer(seed, start);
    case 'hauler': return new Hauler(seed, start);
    case 'industrialist': return new Industrialist(seed, start);
  }
}

/** Plays one career from `start` for `hours` of play time (plus one sample step so the last stage boundary is sampled). */
export function playCareer(career: Career, start: number, hours = CAREER_SIM.hours, seed = 1): CareerRun {
  const frozen = wallNow();
  try {
    const a = make(career, seed, start);
    const actions: Action[] = []; const purchases: Purchase[] = [];
    a.onBook = (label, amount) => { if (amount > 0) actions.push({ h: a.hours, label, amount }); }; // faucets only: sinks are in the ledger
    const startWorth = P.credits + a.v0; let known = a.run.ships.length; let guard = 0;
    while (a.hours < hours + 0.25 && guard++ < 20000) {
      const c0 = a.clock; a.step();
      if (a.clock === c0) a.advance(0.5); // a bot that found nothing to do idles half a day, so a stuck bot cannot spin without the clock moving
      while (known < a.run.ships.length) purchases.push({ h: a.hours, ship: a.run.ships[known++] });
    }
    a.sample();
    return { career, size: galaxySize(), start, hours, samples: a.run.samples, actions, purchases, ledger: a.run.ledger, ships: a.run.ships, startWorth };
  } finally { setWallClock(() => frozen); }
}

void jumpDays; void shipValue;
