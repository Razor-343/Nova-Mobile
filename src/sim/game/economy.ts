// Transactions: trading, refining, repairs, outfitting, customs. State changes and result messages only, no UI.
import { COMMODITY, MODULE, SHIP, ModuleDef } from '../../content/tables';
import { cr } from '../../core/util';
import { bus } from '../../core/events';
import { FACTION } from '../../content/tables';
import { P, addCredits, addCargo, removeCargo, cargoFree, stats, computeStats, installBlock, unfitBlock, adjustRep, hasIllegal, rep, localPriceMul } from './state';
import { price, stock, Site, galaxy, allSites } from './galaxy';
import { perkFx, repUnlocks, moduleAccess, addXp } from '../progression';
import { XP } from '../../content/data/progression';

/** Multiplier the site faction's reputation tier puts on what the player buys there (1 at unaligned sites). */
const tierMul = (faction: string) => (FACTION[faction] ? repUnlocks(rep(faction)).priceMul : 1);

/** What the player pays per tonne at `site`: the market price, the faction's tier discount or markup, and the Trade buy perk. */
export function buyPrice(site: Site, id: string): number {
  return Math.max(1, Math.round(price(site, id, P.day) * tierMul(site.faction) * perkFx(P).buy));
}
/**
 * What `site` pays the player per tonne: 7% less for goods it stocks, plus the Trade sell perk. Never at or above the
 * site's own buy price, so buying and selling back in one place can never make money, whatever the discounts.
 */
export function sellPrice(site: Site, id: string): number {
  const inStock = stock(site).includes(id);
  const pr = Math.round(price(site, id, P.day) * (inStock ? 0.93 : 1) * perkFx(P).sell);
  return Math.max(1, inStock ? Math.min(pr, buyPrice(site, id) - 1) : pr);
}

/** Buys up to `qty` t. Returns the message to show, or '' on success. */
export function buyCommodity(site: Site, id: string, qty: number): string {
  const pr = buyPrice(site, id); const n = Math.min(qty, cargoFree(), Math.floor(P.credits / pr));
  if (n <= 0) return cargoFree() <= 0 ? 'Your hold is full.' : 'You cannot afford that.';
  addCargo(id, n, pr); addCredits(-n * pr);
  return '';
}

/** Sells up to `qty` t. Profit over the price paid earns Trade XP. */
export function sellCommodity(site: Site, id: string, qty: number): void {
  const n = Math.min(qty, P.cargo[id] || 0); if (n <= 0) return;
  const pr = sellPrice(site, id); const basis = P.paid[id] ?? COMMODITY[id]?.base ?? pr;
  removeCargo(id, n); addCredits(n * pr);
  addXp(P, 'trade', (pr - basis) * n * XP.tradePerProfit);
}

const avgCache = new Map<string, number>();
/** Mean price of a commodity over every market in the galaxy on `day`. */
export function averagePrice(cid: string, day: number): number {
  const key = `${cid}|${day}`; const hit = avgCache.get(key); if (hit !== undefined) return hit;
  if (avgCache.size > 256) avgCache.clear();
  let sum = 0, n = 0;
  for (const s of galaxy()) if (s.faction !== 'none') for (const site of allSites(s.id)) if (site.services.includes('market')) { sum += price(site, cid, day); n++; }
  const avg = n ? Math.round(sum / n) : COMMODITY[cid].base;
  avgCache.set(key, avg); return avg;
}
/** The galaxy average price, or null until the player has the Trade III perk (Market Sense). */
export function knownAveragePrice(cid: string): number | null { return perkFx(P).avgPrice ? averagePrice(cid, P.day) : null; }

/**
 * Records a survey scan of `bodyId` at scanner level `scan` worth `value` cr of data. Only a better scan than before
 * adds data and Exploration XP. Returns the data value added.
 */
export function recordSurvey(bodyId: string, scan: number, value: number): number {
  if (bodyId in P.scanned && P.scanned[bodyId] >= scan) return 0;
  P.scanned[bodyId] = scan; P.data += value;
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
  P.mods.push(id); addCredits(-moduleCost(MODULE[id])); return true;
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
 * Customs on landing at a lawful market. `roll` is a uniform [0,1) number. Returns a message or '' when nothing applies.
 */
export function customsCheck(site: Site, roll: number): string {
  const f = FACTION[site.faction]; const ill = hasIllegal();
  if (!(ill && f && !f.pirate && !site.services.includes('black') && site.services.includes('market'))) return '';
  if (roll < 0.55 * (1 - stats().stealth)) {
    const fine = Math.min(P.credits, 400 * ill);
    for (const k of Object.keys(P.cargo)) if (COMMODITY[k].illegal) { delete P.cargo[k]; delete P.paid[k]; }
    bus.emit('cargoChanged', {});
    const failed = P.missions.filter(m => m.type === 'smuggle'); P.missions = P.missions.filter(m => m.type !== 'smuggle');
    for (const m of failed) bus.emit('missionUpdated', { id: m.id, state: 'failed' });
    addCredits(-fine); adjustRep(site.faction, -8);
    return `Customs inspection: contraband seized and a fine of ${cr(fine)} levied.${failed.length ? ' Your smuggling contract is forfeit.' : ''}`;
  }
  return 'Customs waved you through without a second look.';
}
