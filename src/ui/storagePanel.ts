// The Storage tab (Addendum B1): this station's storage, the ships parked here, and the market's goods bought straight into storage.
// New panel: no existing station-panel code is restructured. The transactions live in sim/game/assets.ts; actions in holdingsActs.ts.
import { COMMODITY, MODULE, SHIP } from '../content/tables';
import { PROPERTY, PROPERTY_KINDS, STORAGE_RULES } from '../content/data/volumes';
import { Site, price, stock } from '../sim/game/galaxy';
import { P, cargoUsed } from '../sim/game/state';
import { constructionBlock } from '../sim/game/bases';
import { crewOn, lotBlock, lotPrice, ownsStationAt, lotSellValue, ownedShipValue, shipRepairCost, storageCapOf, storageUsed, switchBlock } from '../sim/game/assets';
import { commodityM3, moduleM3, shipM3 } from '../sim/game/volume';
import { cr, esc, fmt } from '../core/util';
import { bar, btn } from './widgets';
import { modInfo } from './outfitter';
import { gameDay } from '../sim/clock';
import { JOB_ITEM } from '../content/jobs';
import { fitId, holdId, lotId, shipHoldId, storeId } from '../sim/game/containers';

export function storageView(site: Site): string {
  const st = P.assets.storage[site.id], used = storageUsed(site.id), cap = storageCapOf(site.id);
  const m3 = (n: number) => `${fmt(Math.round(n))} m³`;
  const cb = constructionBlock(site.id), own = ownsStationAt(site.id);
  let h = (cb ? `<div class="card" data-locked="storage"><b>Storage opens when the core hub is built.</b><div class="dim">${esc(cb)} Until then nothing can be stored here except the materials the build needs (deliver them from the Holding tab).</div></div>` : '') + `<div class="card"><div class="row"><span>Storage here</span><b>${m3(used)} / ${m3(cap)}</b></div>${bar(Math.min(1, cap ? used / cap : 1), used >= cap ? '#ff5a4a' : '#6fe08a')}
    <div class="dim">${own ? `Your station gives you ${m3(STORAGE_RULES.freeM3)} free once its core is built, plus what its modules add.` : `Every station gives you ${m3(STORAGE_RULES.freeM3)} free.`} Goods take their real volume (a tonne of ${COMMODITY.food.name.toLowerCase()} is ${commodityM3('food')} m³, a parked ship takes its hangar floor). There are no time-based fees: to store more, ${own ? 'build storage modules.' : 'buy property below.'}</div></div>`;
  h += `<h3>Windows</h3><p class="dim">Each container opens in its own window. Drag items between windows, or tick several and use the arrow on a row.</p><div class="btns">${btn('Hold', 'invopen', holdId, 'sm')}${btn('Storage', 'invopen', storeId(site.id), 'sm pri')}${btn('Fitting', 'invopen', fitId, 'sm')}`
    + (st?.lots ?? []).map((l, i) => btn(`Lot ${i + 1} · ${m3(l.m3)}`, 'invopen', lotId(site.id, l.id), 'sm')).join('')
    + P.assets.ships.filter(s => s.site === site.id && !s.job).map(s => btn(`${SHIP[s.ship].name} hold`, 'invopen', shipHoldId(s.id), 'sm')).join('') + '</div>';
  if (!own) {
    h += '<h3>Property here</h3><p class="dim">A one-time purchase, priced by size and this station\'s economy. You can sell it back for ' + Math.round(STORAGE_RULES.sellFraction * 100) + '% of the price paid, once what you store still fits.</p>';
    for (const l of st?.lots ?? []) h += `<div class="card site"><div><b>${esc(PROPERTY[l.kind].name)}</b><div class="dim">${m3(l.m3)} · paid ${cr(l.paid)}</div></div><div class="col r">${btn(`Sell · ${cr(lotSellValue(l))}`, 'slotsell', l.id, 'sm')}</div></div>`;
    for (const k of PROPERTY_KINDS) {
      const d = PROPERTY[k], why = lotBlock(site, k);
      h += `<div class="card site"><div><b>${esc(d.name)}</b><div class="dim">${esc(d.desc)} +${m3(d.m3)}</div></div><div class="col r">${btn(`Buy · ${cr(lotPrice(site, k))}`, 'slotbuy', k, 'sm pri', why)}</div></div>`;
    }
  }
  h += '<h3>Modules in storage</h3>';
  const mods = st?.mods ?? [];
  h += mods.length ? mods.map((id, i) => `<div class="card site"><div><b>${esc(MODULE[id].name)}</b><div class="dim">${m3(moduleM3(id))} · ${modInfo(MODULE[id])}</div></div><div class="col r">${btn('Fit', 'sfit', i, 'sm pri', cb)}${btn(`Sell · ${cr(MODULE[id].cost * STORAGE_RULES.moduleSellFraction)}`, 'ssellmod', i, 'sm', cb)}</div></div>`).join('') : '<p class="dim">No modules stored. Removing a module in the outfitter sends it here; selling is a separate button.</p>';
  h += '<h3>Cargo</h3>';
  const held = Object.keys(P.cargo).sort(), kept = Object.keys(st?.cargo ?? {}).sort();
  h += `<p class="dim">Hold ${cargoUsed()} t.</p>`;
  for (const k of held) h += `<div class="card site"><div><b>${esc(COMMODITY[k].name)}</b><div class="dim">${P.cargo[k]} t in your hold</div></div><div class="col r">${btn('Store all', 'sstash', `${k}|${P.cargo[k]}`, 'sm', cb)}</div></div>`;
  for (const k of kept) h += `<div class="card site"><div><b>${esc(COMMODITY[k].name)}</b><div class="dim">${st!.cargo[k]} t in storage · ${m3(st!.cargo[k] * commodityM3(k))}</div></div><div class="col r">${btn('Load 10', 'sfetch', `${k}|10`, 'sm')}${btn('Load all', 'sfetch', `${k}|${st!.cargo[k]}`, 'sm')}</div></div>`;
  if (!held.length && !kept.length) h += '<p class="dim">No cargo in the hold or in storage.</p>';
  h += '<h3>Ships parked here</h3>';
  const ships = P.assets.ships.filter(s => s.site === site.id);
  h += ships.length ? ships.map(s => {
    const blk = switchBlock(site, s), rc = shipRepairCost(s), cap2 = crewOn(s.id).length;
    return `<div class="card"><div class="site"><div><b>${esc(SHIP[s.ship].name)}</b> <span class="dim">${SHIP[s.ship].cls} · size ${SHIP[s.ship].size} · ${m3(shipM3(s.ship))}</span>${s.job ? ` <span class="tag">${esc(s.job.role)}</span>` : ''}
      <div class="dim">${s.mods.map(m => MODULE[m].name).join(', ')} · hull ${fmt(s.hull)} · crew ${cap2} · worth ${cr(ownedShipValue(s))}</div></div></div>
      <div class="btns">${btn('Fly this ship', 'sswitch', s.id, 'sm pri', blk)}${btn(rc ? `Repair · ${cr(rc)}` : 'Repaired', 'srepair', s.id, 'sm', cb || (rc ? (P.credits < rc ? 'Broke' : '') : ' '))}${btn(`Sell · ${cr(ownedShipValue(s))}`, 'ssellship', s.id, 'sm', cb || (s.job ? 'On a job' : ''))}</div></div>`;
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
