// Transactions: trading, refining, repairs, outfitting, customs. State changes and result messages only, no UI.
import { COMMODITY, MODULE, SHIP } from '../../content/tables';
import { cr } from '../../core/util';
import { bus } from '../../core/events';
import { FACTION } from '../../content/tables';
import { P, addCredits, addCargo, removeCargo, cargoFree, stats, computeStats, installBlock, unfitBlock, adjustRep, hasIllegal } from './state';
import { price, stock, Site } from './galaxy';

/** Buys up to `qty` t. Returns the message to show, or '' on success. */
export function buyCommodity(site: Site, id: string, qty: number): string {
  const pr = price(site, id, P.day); const n = Math.min(qty, cargoFree(), Math.floor(P.credits / pr));
  if (n <= 0) return cargoFree() <= 0 ? 'Your hold is full.' : 'You cannot afford that.';
  addCargo(id, n); addCredits(-n * pr);
  return '';
}

export function sellCommodity(site: Site, id: string, qty: number): void {
  const n = Math.min(qty, P.cargo[id] || 0); if (n <= 0) return;
  const pr = Math.round(price(site, id, P.day) * (stock(site).includes(id) ? 0.93 : 1));
  removeCargo(id, n); addCredits(n * pr);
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
 * Customs on landing at a lawful market. `roll` is a uniform [0,1) number. Returns a message or '' when nothing applies.
 */
export function customsCheck(site: Site, roll: number): string {
  const f = FACTION[site.faction]; const ill = hasIllegal();
  if (!(ill && f && !f.pirate && !site.services.includes('black') && site.services.includes('market'))) return '';
  if (roll < 0.55 * (1 - stats().stealth)) {
    const fine = Math.min(P.credits, 400 * ill);
    for (const k of Object.keys(P.cargo)) if (COMMODITY[k].illegal) delete P.cargo[k];
    bus.emit('cargoChanged', {});
    const failed = P.missions.filter(m => m.type === 'smuggle'); P.missions = P.missions.filter(m => m.type !== 'smuggle');
    for (const m of failed) bus.emit('missionUpdated', { id: m.id, state: 'failed' });
    addCredits(-fine); adjustRep(site.faction, -8);
    return `Customs inspection: contraband seized and a fine of ${cr(fine)} levied.${failed.length ? ' Your smuggling contract is forfeit.' : ''}`;
  }
  return 'Customs waved you through without a second look.';
}

/** A magazine the rearm functions can read: the arena's CombatMount fits this shape. */
export interface RearmMount { rounds: number; readonly maxRounds: number; readonly ammo: { readonly price: number } }
/** Credits to refill `mounts` to full (ISL-39 stub). */
export function rearmCost(mounts: readonly RearmMount[]): number { void mounts; return 0; }
