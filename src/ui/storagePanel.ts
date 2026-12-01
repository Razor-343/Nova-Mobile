// The Storage tab (Addendum B1): this station's storage, the ships parked here, and the market's goods bought straight into storage.
// New panel: no existing station-panel code is restructured. The transactions live in sim/game/assets.ts; actions in holdingsActs.ts.
import { COMMODITY, MODULE, SHIP } from '../content/tables';
import { STORAGE } from '../content/data/crew';
import { Site, price, stock } from '../sim/game/galaxy';
import { P, cargoUsed } from '../sim/game/state';
import { crewOn, impoundFee, ownedShipValue, rentPerDay, shipRepairCost, storageCapOf, storageUsed, switchBlock } from '../sim/game/assets';
import { cr, esc, fmt } from '../core/util';
import { bar, btn } from './widgets';
import { modInfo } from './outfitter';
import { gameDay } from '../sim/clock';
import { JOB_ITEM } from '../content/jobs';

export function storageView(site: Site): string {
  const st = P.assets.storage[site.id], used = storageUsed(site.id), cap = storageCapOf(site.id), rent = rentPerDay(site.id);
  let h = `<div class="card"><div class="row"><span>Storage here</span><b>${used}/${cap} units</b></div>${bar(Math.min(1, used / cap), used > cap ? '#ff5a4a' : '#6fe08a')}
    <div class="dim">Free up to ${cap} units (a module is 1, a tonne is 1, a parked ship is ${STORAGE.shipUnits} per hull size). Above that it costs ${STORAGE.rentPerUnit} cr per unit per day${rent ? `: <b>${cr(rent)}/day now</b>` : ''}. Unpaid rent for ${STORAGE.impoundAfter} days impounds your goods. They are never deleted.${st?.owed ? ` Owed: ${cr(st.owed)}.` : ''}</div></div>`;
  if (st?.impound) {
    const fee = impoundFee(site.id);
    h += `<div class="card site"><div><b>Goods impounded</b><div class="dim">Unpaid rent. Pay ${cr(fee)} (rent owed plus ${Math.round(STORAGE.impoundFee * 100)}% of their value) to release them.</div></div>${btn(`Release · ${cr(fee)}`, 'simpound', '', 'sm pri', P.credits < fee ? 'Broke' : '')}</div>`;
  }
  h += '<h3>Modules in storage</h3>';
  const mods = st?.mods ?? [];
  h += mods.length ? mods.map((id, i) => `<div class="card site"><div><b>${esc(MODULE[id].name)}</b><div class="dim">${modInfo(MODULE[id])}</div></div><div class="col r">${btn('Fit', 'sfit', i, 'sm pri')}${btn(`Sell · ${cr(MODULE[id].cost * STORAGE.sellFraction)}`, 'ssellmod', i, 'sm')}</div></div>`).join('') : '<p class="dim">No modules stored. Removing a module in the outfitter sends it here; selling is a separate button.</p>';
  h += '<h3>Cargo</h3>';
  const held = Object.keys(P.cargo).sort(), kept = Object.keys(st?.cargo ?? {}).sort();
  h += `<p class="dim">Hold ${cargoUsed()} t.</p>`;
  for (const k of held) h += `<div class="card site"><div><b>${esc(COMMODITY[k].name)}</b><div class="dim">${P.cargo[k]} t in your hold</div></div><div class="col r">${btn('Store all', 'sstash', `${k}|${P.cargo[k]}`, 'sm')}</div></div>`;
  for (const k of kept) h += `<div class="card site"><div><b>${esc(COMMODITY[k].name)}</b><div class="dim">${st!.cargo[k]} t in storage</div></div><div class="col r">${btn('Load 10', 'sfetch', `${k}|10`, 'sm')}${btn('Load all', 'sfetch', `${k}|${st!.cargo[k]}`, 'sm')}</div></div>`;
  if (!held.length && !kept.length) h += '<p class="dim">No cargo in the hold or in storage.</p>';
  h += '<h3>Ships parked here</h3>';
  const ships = P.assets.ships.filter(s => s.site === site.id);
  h += ships.length ? ships.map(s => {
    const blk = switchBlock(site, s), rc = shipRepairCost(s), cap2 = crewOn(s.id).length;
    return `<div class="card"><div class="site"><div><b>${esc(SHIP[s.ship].name)}</b> <span class="dim">${SHIP[s.ship].cls} · size ${SHIP[s.ship].size}</span>${s.job ? ` <span class="tag">${esc(s.job.role)}</span>` : ''}${s.impounded ? ' <span class="tag">impounded</span>' : ''}
      <div class="dim">${s.mods.map(m => MODULE[m].name).join(', ')} · hull ${fmt(s.hull)} · crew ${cap2} · worth ${cr(ownedShipValue(s))}</div></div></div>
      <div class="btns">${btn('Fly this ship', 'sswitch', s.id, 'sm pri', blk)}${btn(rc ? `Repair · ${cr(rc)}` : 'Repaired', 'srepair', s.id, 'sm', rc ? (P.credits < rc ? 'Broke' : '') : ' ')}${btn(`Sell · ${cr(ownedShipValue(s))}`, 'ssellship', s.id, 'sm', s.job ? 'On a job' : '')}</div></div>`;
  }).join('') : '<p class="dim">No ships parked here. Buy one at the shipyard with “Buy &amp; park”, or switch ships to leave the current one here.</p>';
  if (site.services.includes('market') && Object.keys(P.jobs.stock).length) {
    h += '<h3>Sell fabricated goods</h3>' + Object.keys(P.jobs.stock).map(k => `<div class="card site"><div><b>${esc(JOB_ITEM[k].name)}</b> × ${P.jobs.stock[k]}<div class="dim">${cr(JOB_ITEM[k].value)} each</div></div><div class="col r">${btn('Sell 1', 'sellitem', `${k}|1`, 'sm')}${btn('Sell all', 'sellitem', `${k}|${P.jobs.stock[k]}`, 'sm')}</div></div>`).join('');
  }
  if (site.services.includes('market')) {
    h += '<h3>Buy to storage</h3><p class="dim">The same prices as the market, delivered to storage instead of the hold.</p>';
    h += stock(site).slice(0, 12).map(id => `<div class="card site"><div><b>${esc(COMMODITY[id].name)}</b><div class="dim">${cr(price(site, id, gameDay()))} / t</div></div><div class="col r">${btn('Buy 10', 'sbuy', `${id}|10`, 'sm', P.credits < price(site, id, gameDay()) ? 'Broke' : '')}</div></div>`).join('');
  }
  return h;
}
