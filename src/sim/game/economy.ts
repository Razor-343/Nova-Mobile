// Transactions: trading, refining, repairs, outfitting, customs. State changes and result messages only, no UI.
import { COMMODITY, MODULE, SHIP } from '../../content/tables';
import { cr } from '../../core/util';
import { bus } from '../../core/events';
import { FACTION } from '../../content/tables';
import { P, addCredits, addCargo, removeCargo, cargoFree, stats, computeStats, installBlock, unfitBlock, adjustRep, hasIllegal } from './state';
import { undisturbedPrice, stock, Site } from './galaxy';
import { depthFactor, depthValue, recordTrade } from './market';
import { startCustomsScan, resolveCustomsScan } from './law';
import { AMMO_COST } from '../../content/data/world';

/**
 * Prices a trade of up to `qty` t tonne by tonne, walking market depth (10.2): each tonne bought raises the next
 * tonne's price, each tonne sold lowers it. Buying stops at `budget`. Returns the tonnes and the total.
 */
export function tradeQuote(site: Site, id: string, qty: number, side: 'buy' | 'sell', budget = Infinity): { n: number; total: number } {
  let v = depthValue(site, id, P.day), total = 0, n = 0;
  const cut = side === 'sell' && stock(site).includes(id) ? 0.93 : 1;
  const u = undisturbedPrice(site, id, P.day);
  // A bought tonne is priced before it leaves the market, a sold tonne after it arrives, so buying a lot and selling
  // it straight back walks the same prices and can never come out ahead.
  for (; n < qty; n++) {
    if (side === 'sell') v += 1;
    const unit = Math.max(1, Math.round(u * depthFactor(site, id, v)));
    const pr = side === 'sell' ? Math.round(unit * cut) : unit;
    if (side === 'buy' && total + pr > budget) break;
    total += pr; if (side === 'buy') v -= 1;
  }
  return { n, total };
}

/** Buys up to `qty` t. Returns the message to show, or '' on success. */
export function buyCommodity(site: Site, id: string, qty: number): string {
  const q = tradeQuote(site, id, Math.max(0, Math.min(Math.floor(qty), cargoFree())), 'buy', P.credits);
  if (q.n <= 0) return cargoFree() <= 0 ? 'Your hold is full.' : 'You cannot afford that.';
  addCargo(id, q.n); addCredits(-q.total); recordTrade(site, id, q.n, 'buy');
  return '';
}

export function sellCommodity(site: Site, id: string, qty: number): void {
  const n = Math.min(Math.floor(qty), P.cargo[id] || 0); if (n <= 0) return;
  const q = tradeQuote(site, id, n, 'sell');
  removeCargo(id, n); addCredits(q.total); recordTrade(site, id, n, 'sell');
}

/** Hull repair at 5 cr per point per hull size, as far as credits allow. */
export function repairHull(): void {
  const st = stats(); const per = 5 * SHIP[P.ship].size; const can = Math.min(st.hullMax - P.hull, P.credits / per);
  P.hull += can; addCredits(-Math.round(can * per));
}
export function refuelShip(): void {
  const st = stats(); const can = Math.min(st.fuelMax - P.fuel, P.credits / 85);
  P.fuel += can; addCredits(-Math.round(can * 85));
}

/** Sells survey data to the guild; returns the message. */
export function sellData(site: Site): string {
  const amount = P.data; addCredits(amount);
  const msg = `The guild pays ${cr(amount)} for your records.`;
  if (FACTION[site.faction]) adjustRep(site.faction, Math.min(3, amount / 2000));
  P.data = 0;
  return msg;
}

/** Refines `from` into `to` at `ratio` t per output tonne for `fee` per input tonne. Returns a message ('' when nothing happened). */
export function refine(from: string, to: string, ratio: number, fee: number): string {
  const n = Math.floor((P.cargo[from] || 0) / ratio); if (!n) return '';
  const cost = n * ratio * fee; if (P.credits < cost) return 'You cannot cover the refining fee.';
  addCredits(-cost); removeCargo(from, n * ratio); P.cargo[to] = (P.cargo[to] || 0) + n; bus.emit('cargoChanged', {});
  return `Refined ${n * ratio} t into ${n} t of ${COMMODITY[to].name}.`;
}

export function installModule(id: string): boolean {
  const m = MODULE[id]; if (P.credits < m.cost || installBlock(SHIP[P.ship], P.mods, m)) return false;
  P.mods.push(id); addCredits(-m.cost); return true;
}
/** Sells module slot `idx` at 60%. Returns the reason it cannot be sold, or '' on success. */
export function sellModule(idx: number): string {
  const why = unfitBlock(idx); if (why) return why;
  const mods = P.mods.slice(); const [id] = mods.splice(idx, 1); const st = computeStats(SHIP[P.ship], mods);
  P.mods = mods; addCredits(Math.round(MODULE[id].cost * 0.6)); P.fuel = Math.min(P.fuel, st.fuelMax);
  return '';
}

/** Landing fee, in credits actually charged. */
export function payLandingFee(fee: number): number { const f = Math.min(P.credits, fee); addCredits(-f); return f; }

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
