// Transactions: trading, refining, repairs, outfitting, customs. State changes and result messages only, no UI.
import { bodyRadiusKm } from './bodySize';
import { COMMODITY, MODULE, SHIP, ModuleDef } from '../../content/tables';
import { cr } from '../../core/util';
import { bus } from '../../core/events';
import { FACTION } from '../../content/tables';
import { P, addCredits, addCargo, removeCargo, cargoFree, stats, computeStats, installBlock, unfitBlock, adjustRep, hasIllegal, rep, localPriceMul, flagCrewFx } from './state';
import { price, priceAt, stock, Body, Site, galaxy, allSites } from './galaxy';
import { galaxySize, isScaled, neighbourhood } from './galaxyScale';
import { depthValue, recordTrade } from './market';
import { startCustomsScan, resolveCustomsScan } from './law';
import { AMMO_COST } from '../../content/data/world';
import { perkFx, repUnlocks, moduleAccess, addXp } from '../progression';
import { XP } from '../../content/data/progression';
import { noteRelicSale, noteScan, noteCodex } from './codex';
import { gameDay } from '../clock';
import { constructionBlock } from './bases';

/** Multiplier the site faction's reputation tier puts on what the player buys there (1 at unaligned sites). */
const tierMul = (faction: string) => (FACTION[faction] ? repUnlocks(rep(faction)).priceMul : 1);

/** One tonne bought at `site` with the market pushed by `v` t: the depth price, the faction's tier discount or markup, and the Trade buy perk. */
export function buyUnit(site: Site, id: string, v: number): number {
  return Math.max(1, Math.round(priceAt(site, id, gameDay(), v) * tierMul(site.faction) * perkFx(P).buy));
}
/**
 * One tonne sold to `site` with the market pushed by `v` t: 7% less for goods it stocks, plus the Trade sell perk. For
 * stocked goods never at or above the buy price at the same depth, so no discount or perk makes a round trip pay.
 */
export function sellUnit(site: Site, id: string, v: number): number {
  const inStock = stock(site).includes(id);
  const pr = Math.round(priceAt(site, id, gameDay(), v) * (inStock ? 0.93 : 1) * perkFx(P).sell);
  return Math.max(1, inStock ? Math.min(pr, buyUnit(site, id, v) - 1) : pr);
}

/** What the player pays for the next tonne at `site`. */
export function buyPrice(site: Site, id: string): number { return buyUnit(site, id, depthValue(site, id, gameDay())); }
/** What `site` pays the player for a tonne at today's depth (the market's spot price). */
export function sellPrice(site: Site, id: string): number { return sellUnit(site, id, depthValue(site, id, gameDay())); }

/**
 * Prices a trade of up to `qty` t tonne by tonne, walking market depth (10.2): each tonne bought raises the next
 * tonne's price, each tonne sold lowers it. Buying stops at `budget`. Returns the tonnes and the total.
 */
export function tradeQuote(site: Site, id: string, qty: number, side: 'buy' | 'sell', budget = Infinity): { n: number; total: number } {
  let v = depthValue(site, id, gameDay()), total = 0, n = 0;
  // A bought tonne is priced before it leaves the market, a sold tonne after it arrives, so buying a lot and selling
  // it straight back walks the same prices and can never come out ahead.
  for (; n < qty; n++) {
    if (side === 'sell') v += 1;
    const pr = side === 'sell' ? sellUnit(site, id, v) : buyUnit(site, id, v);
    if (side === 'buy' && total + pr > budget) break;
    total += pr; if (side === 'buy') v -= 1;
  }
  return { n, total };
}

/** Buys up to `qty` t. Returns the message to show, or '' on success. */
export function buyCommodity(site: Site, id: string, qty: number): string {
  const cb = constructionBlock(site.id); if (cb) return cb;
  const q = tradeQuote(site, id, Math.max(0, Math.min(Math.floor(qty), cargoFree())), 'buy', P.credits);
  if (q.n <= 0) return cargoFree() <= 0 ? 'Your hold is full.' : 'You cannot afford that.';
  addCargo(id, q.n, q.total / q.n); addCredits(-q.total); recordTrade(site, id, q.n, 'buy'); noteCodex('visit', [id]);
  return '';
}

/** Sells up to `qty` t. Profit over the price paid earns Trade XP. */
export function sellCommodity(site: Site, id: string, qty: number): void {
  if (constructionBlock(site.id)) return;
  const n = Math.min(Math.floor(qty), P.cargo[id] || 0); if (n <= 0) return;
  const q = tradeQuote(site, id, n, 'sell'); const basis = P.paid[id] ?? COMMODITY[id]?.base ?? q.total / n;
  const total = Math.round(q.total * flagCrewFx().tradeMargin); // a quartermaster aboard improves the margin
  removeCargo(id, n); addCredits(total); recordTrade(site, id, n, 'sell'); noteCodex('visit', [id]);
  if (id === 'relics') noteRelicSale(site.faction);
  addXp(P, 'trade', (total - basis * n) * XP.tradePerProfit);
}

const avgCache = new Map<string, number>();
/** Mean price of a commodity over every market in the galaxy on `day`. */
export function averagePrice(cid: string, day: number): number {
  const scaled = isScaled(galaxySize()); // a scaled galaxy averages the markets within 4 jumps, not all 10,000 systems' worth
  const key = `${cid}|${day}${scaled ? '|' + P.sys : ''}`; const hit = avgCache.get(key); if (hit !== undefined) return hit;
  if (avgCache.size > 256) avgCache.clear();
  let sum = 0, n = 0;
  for (const s of scaled ? neighbourhood(P.sys, 4, 60) : galaxy()) if (s.faction !== 'none') for (const site of allSites(s.id)) if (site.services.includes('market')) { sum += price(site, cid, day); n++; }
  const avg = n ? Math.round(sum / n) : COMMODITY[cid].base;
  avgCache.set(key, avg); return avg;
}
/** The galaxy average price, or null until the player has the Trade III perk (Market Sense). */
export function knownAveragePrice(cid: string): number | null { return perkFx(P).avgPrice ? averagePrice(cid, gameDay()) : null; }

/**
 * Records a survey scan of `bodyId` at scanner level `scan` worth `value` cr of data. Only a better scan than before
 * adds data and Exploration XP. Returns the data value added.
 */
export function recordSurvey(bodyId: string, scan: number, value: number): number {
  if (bodyId in P.scanned && P.scanned[bodyId] >= scan) return 0;
  P.scanned[bodyId] = scan; P.data += value; noteScan(bodyId);
  addXp(P, 'exploration', XP.scan + value * XP.scanPerCredit);
  return value;
}

/** Hull repair at 5 cr per point per hull size (less with the Command repair perk), as far as credits allow. */
export function repairHull(): void {
  const st = stats(); const per = 5 * SHIP[P.ship].size * perkFx(P).repairCost; const can = Math.min(st.hullMax - P.hull, P.credits / per);
  P.hull += can; addCredits(-Math.round(can * per));
}
export function refuelShip(): void {
  const st = stats(); const can = Math.min(st.fuelMax - P.fuel, P.credits / 85);
  P.fuel += can; addCredits(-Math.round(can * 85));
}

/** Survey data per body (ISL-139): a log curve of the physical radius, flat per segment for belt fields. Credits, before the pilot's multipliers. */
export const SURVEY = { base: 180, perDecade: 140, field: 320, ruins: 600, baseCeiling: 900, ceiling: 12000 };
/**
 * Base survey value of one body: planets, moons, stars and comets by the log of their radius in km (Earth ~430, Jupiter ~580,
 * the Sun ~720); an asteroid field is one dense segment of a belt and pays a flat amount, whatever the belt's orbit or extent.
 */
export function surveyBase(b: Body): number {
  if (b.kind === 'field' && (b as { realKind?: string }).realKind !== 'comet') return SURVEY.field;
  return Math.min(SURVEY.baseCeiling, SURVEY.base + SURVEY.perDecade * Math.log10(1 + bodyRadiusKm(b) / 100));
}
/** Data value of surveying a body. A scientist aboard the flown ship raises it. Pure: records nothing. Never above SURVEY.ceiling. */
export function surveyValue(b: Body): number {
  const st = stats(); const sys = galaxy()[b.sysId];
  const v = (surveyBase(b) + (b.sites.some(s => s.kind === 'ruins') ? SURVEY.ruins : 0)) * (1 + st.probes * 0.5) * (0.7 + st.scan * 0.3) * flagCrewFx().scan * (sys.faction === 'none' ? 2.2 : 1);
  return Math.max(1, Math.min(SURVEY.ceiling, Math.round(v)));
}
/** Records the scan and banks `val` of survey data. */
export function bankSurvey(b: Body, val: number): void { P.scanned[b.id] = stats().scan; P.data += val; }
/** Surveys a body: value, record and bank. Returns the data value. */
export function surveyBody(b: Body): number { const val = surveyValue(b); bankSurvey(b, val); return val; }

/** Sells survey data to the guild; returns the message. */
export function sellData(site: Site): string {
  const amount = Math.round(P.data * perkFx(P).dataPay); addCredits(amount);
  const msg = `The guild pays ${cr(amount)} for your records.`;
  if (FACTION[site.faction]) adjustRep(site.faction, Math.min(3, amount / 2000));
  P.data = 0;
  return msg;
}

/** Refines `from` into `to` at `ratio` t per output tonne for `fee` per input tonne. Returns a message ('' when nothing happened). */
export function refine(from: string, to: string, ratio: number, fee: number): string {
  const n = Math.floor((P.cargo[from] || 0) / ratio); if (!n) return '';
  const cost = Math.round(n * ratio * fee * perkFx(P).refineFee); if (P.credits < cost) return 'You cannot cover the refining fee.';
  addCredits(-cost); removeCargo(from, n * ratio); P.cargo[to] = (P.cargo[to] || 0) + n; bus.emit('cargoChanged', {});
  return `Refined ${n * ratio} t into ${n} t of ${COMMODITY[to].name}.`;
}

/** What module `m` costs the player here: list price with the local faction's tier discount or markup. */
export function moduleCost(m: ModuleDef): number { return Math.round(m.cost * localPriceMul()); }
/** Returns '' if module `id` can be bought and fitted, otherwise the reason (faction standing, slot, power, credits). */
export function buyModuleBlock(id: string): string {
  const m = MODULE[id]; if (!m) return 'Unknown module';
  return moduleAccess(P, m) || installBlock(SHIP[P.ship], P.mods, m) || (P.credits < moduleCost(m) ? 'Not enough credits' : '');
}
export function installModule(id: string): boolean {
  if (buyModuleBlock(id)) return false;
  P.mods.push(id); addCredits(-moduleCost(MODULE[id])); if (MODULE[id].maker) noteCodex('visit', [MODULE[id].maker!]); return true;
}
/** Sells module slot `idx` at 60%. Returns the reason it cannot be sold, or '' on success. */
export function sellModule(idx: number): string {
  const why = unfitBlock(idx); if (why) return why;
  const mods = P.mods.slice(); const [id] = mods.splice(idx, 1); const st = computeStats(SHIP[P.ship], mods);
  P.mods = mods; addCredits(Math.round(MODULE[id].cost * 0.6)); P.fuel = Math.min(P.fuel, st.fuelMax);
  return '';
}

/** Landing fee, in credits actually charged. */
export function payLandingFee(fee: number): number { const f = Math.min(P.credits, Math.round(fee * perkFx(P).landingFee)); addCredits(-f); return f; }

/**
 * Customs on landing at a lawful market, for callers that do not show the scan choice (law.ts startCustomsScan is
 * the minigame): a flagged ship complies. `roll` is a uniform [0,1) number. Returns a message or '' when nothing applies.
 */
export function customsCheck(site: Site, roll: number): string {
  if (!hasIllegal()) return '';
  const scan = startCustomsScan(site, roll);
  return scan.options.length ? resolveCustomsScan('comply', roll).text : scan.text;
}

/** A magazine the rearm functions can read: the arena's CombatMount fits this shape (lasers carry maxRounds = Infinity). */
export interface RearmMount { rounds: number; readonly maxRounds: number; readonly ammo: { readonly price: number } }
/** Credits to refill `mounts` to full: every missing round at its ammo record's price (10.2: ammunition is a sink). */
export function rearmCost(mounts: readonly RearmMount[]): number {
  let n = 0; for (const m of mounts) if (Number.isFinite(m.maxRounds)) n += Math.max(0, m.maxRounds - m.rounds) * m.ammo.price * AMMO_COST.mult;
  return Math.round(n);
}
/**
 * Refills `mounts` (in order) as far as credits allow, charging per round. Rounds are free only when their price is 0.
 * Returns what was paid and the message to show.
 */
export function rearm(mounts: RearmMount[]): { paid: number; msg: string } {
  let paid = 0, short = false;
  for (const m of mounts) {
    if (!Number.isFinite(m.maxRounds)) continue; // lasers: no magazine
    const miss = Math.max(0, m.maxRounds - m.rounds); if (!miss) continue;
    const per = m.ammo.price * AMMO_COST.mult;
    const k = per > 0 ? Math.min(miss, Math.floor((P.credits - paid) / per)) : miss;
    m.rounds += k; paid += k * per; if (k < miss) short = true;
  }
  paid = Math.round(paid); addCredits(-Math.min(paid, P.credits));
  return { paid, msg: paid ? `Magazines refilled for ${cr(paid)}.${short ? ' Some stay short: you cannot cover the rest.' : ''}` : short ? 'You cannot afford any ammunition.' : 'Magazines are full.' };
}
