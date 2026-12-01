// The Holding tab of a player outpost or station (ISL-27, design 8.6 and Addendum B5), and the claim cards.
// Markup only: the rules are in sim/game/bases.ts and the buttons in basesActs.ts.
import { COMMODITY } from '../content/tables';
import { BASE_LIMITS, BASE_MODULE, BASE_MODULES, BASE_RULES } from '../content/data/bases';
import { Body, Site } from '../sim/game/galaxy';
import { gameDay } from '../sim/clock';
import { P } from '../sim/game/state';
import { FLAGSHIP } from '../sim/game/holdings';
import { crewRoleName, storageCapOf, storageUsed } from '../sim/game/assets';
import {
  claimBlock, claimCost, convertBlock, defenceOf, holdingLimitsText, holdingOfSite, materialsNeeded, moduleLimit, orderBlock, oreOf, powerOf, raidChance,
  runStates, staffOf, upkeepOf, upgradeBlock, upgradeCostOf,
} from '../sim/game/bases';
import { findBody } from '../sim/game/galaxy';
import { cr, esc } from '../core/util';
import { bar, btn } from './widgets';
import { gateView } from './gatewayPanel';

const matText = (m: Record<string, number>): string => Object.keys(m).map(k => `${m[k]} t ${COMMODITY[k].name}`).join(', ') || 'none';
const crewText = (m: Partial<Record<string, number>>): string => Object.keys(m).map(k => `${m[k]} ${k}`).join(', ') || 'no crew';

/** The claim card on an orbit screen (any planet, moon or asteroid cluster) and on a wild ground site. */
export function claimCard(b: Body, mode: 'ground' | 'orbit'): string {
  const blk = claimBlock(b, mode);
  const what = mode === 'ground'
    ? 'Stake this ground and build an outpost: a mining rig, refinery, depot and hab. It produces goods over time, and can grow into a station.'
    : 'Claim this orbit and build a station: a core, then modules bolted to it. Needs materials hauled in and crew ashore.';
  const have = blk === 'You already hold a claim here.';
  return `<div class="card site"><div><b>${mode === 'ground' ? 'Claim this ground' : 'Claim this orbit'}</b><div class="dim">${what} ${holdingLimitsText()}.</div></div>${have ? '' : btn(`Claim · ${cr(claimCost(b))}`, 'bclaim', mode, 'pri', blk)}</div>`;
}

export function holdingView(site: Site): string {
  const h = holdingOfSite(site.id); if (!h) return '<p class="dim">This is not one of your holdings.</p>';
  const body = findBody(h.body)!, st = staffOf(h), pw = powerOf(h), rs = runStates(h);
  const used = storageUsed(site.id), cap = storageCapOf(site.id), ore = oreOf(body);
  const besieged = gameDay() < h.besiegedUntil;
  let out = `<div class="card"><div class="row"><span>${h.kind === 'station' ? 'Station' : 'Outpost'} on</span><b>${esc(body.name)}</b></div>
    <div class="row"><span>Modules</span><b>${h.modules.length}/${moduleLimit(h)}</b></div>
    <div class="row"><span>Power</span><b class="${pw.draw > pw.supply ? 'warn' : ''}">${pw.draw}/${pw.supply}</b></div>
    <div class="row"><span>Staff / berths</span><b>${st.crew.length}/${st.berths}${st.idle ? ` (${st.idle} without a berth)` : ''}</b></div>
    <div class="row"><span>Store</span><b>${used}/${cap} units</b></div>${bar(Math.min(1, used / cap), used >= cap ? '#ff5a4a' : '#6fe08a')}
    <div class="row"><span>Defence</span><b>${defenceOf(h)}</b></div>
    <div class="row"><span>Raid chance</span><b>${(raidChance(h) * 100).toFixed(1)}% a day</b></div>
    <div class="row"><span>Upkeep</span><b>${cr(upkeepOf(h))} a day</b></div>
    ${ore ? `<div class="row"><span>Ground yields</span><b>${esc(COMMODITY[ore.id].name)} (${Math.round(ore.rich * 100)}%)</b></div>` : ''}
    ${besieged ? `<div class="row"><span>Besieged</span><b class="warn">until day ${h.besiegedUntil}</b></div>` : ''}
    <div class="row"><span>Raids</span><b>${h.raidsHeld} repelled, ${h.raidsLost} lost</b></div>
    <div class="dim">${esc(h.last)}</div></div>`;

  // materials
  const need = materialsNeeded(h), store = P.assets.storage[site.id]?.cargo ?? {};
  if (Object.keys(need).length) {
    out += '<h3>Materials needed</h3><p class="dim">Haul these here in your hold, or send a hauler to this station (Crew tab of another station). Work starts when every material is on site.</p>';
    for (const k of Object.keys(need).sort()) {
      const inStore = store[k] || 0, inHold = P.cargo[k] || 0;
      out += `<div class="card site"><div><b>${esc(COMMODITY[k].name)}</b><div class="dim">${need[k]} t still needed · ${inStore} t in the store · ${inHold} t in your hold</div></div>${btn(`Deliver ${Math.min(need[k], inHold) || ''}`, 'bdeliver', `${k}|${Math.min(need[k], inHold)}`, 'sm pri', inHold > 0 ? '' : 'None in your hold')}</div>`;
    }
  }

  // modules
  out += `<h3>${h.kind === 'station' ? 'Station modules' : 'Structures'}</h3>`;
  out += h.modules.length ? rs.map((r, i) => {
    const m = r.mod, d = BASE_MODULE[m.id];
    const status = m.state === 'building' ? `Building: ${Object.keys(m.need).length ? `needs ${matText(m.need)}` : `${m.days} day${m.days === 1 ? '' : 's'} of work left`}` : r.running ? 'Running' : r.why;
    const up = m.state === 'built' && m.level < d.maxLevel;
    return `<div class="card site"><div><b>${esc(d.name)}</b> ${d.maxLevel > 1 ? `<span class="tag">level ${m.level}</span>` : ''} <span class="tag ${r.running ? '' : 'warn'}">${esc(status)}</span>
      <div class="dim">${esc(d.desc)}</div></div>${up ? btn(`Upgrade · ${cr(upgradeCostOf(m))}`, 'bupgrade', i, 'sm', upgradeBlock(h, i)) : ''}</div>`;
  }).join('') : '<p class="dim">Nothing built yet.</p>';

  out += gateView(h);

  // convert
  if (h.kind === 'outpost') out += `<div class="card site"><div><b>Upgrade to a station</b><div class="dim">Needs ${BASE_RULES.upgradeNeeds} built structures. Stations take up to ${BASE_LIMITS.stationModules} modules, host a market and can be raided and besieged. You hold ${holdingLimitsText()}.</div></div>${btn(`Upgrade · ${cr(BASE_RULES.upgradeCost2)}`, 'bconvert', '', 'sm', convertBlock(h))}</div>`;
  if (h.modules.some(m => m.id === 'market')) out += `<div class="card site"><div><b>Sell surplus goods</b><div class="dim">The market sells up to ${BASE_RULES.tradePerDay} t a day of what is not needed for building or production.</div></div>${btn(h.sell ? 'On' : 'Off', 'bsell', '', 'sm')}</div>`;

  // order
  out += '<h3>Build</h3>';
  const avail = BASE_MODULES.filter(d => d.where === 'both' || d.where === h.kind);
  out += avail.map(d => {
    const blk = orderBlock(h, d.id);
    return `<div class="card site"><div><b>${esc(d.name)}</b><div class="dim">${esc(d.desc)}</div>
      <div class="dim">${cr(d.cost)} · ${matText(d.materials)} · ${d.days} days · power ${d.power > 0 ? '+' : ''}${d.power} · ${crewText(d.crew)}${d.berths ? ` · +${d.berths} berths` : ''}${d.storage ? ` · +${d.storage} storage` : ''}</div></div>${btn('Order', 'border', d.id, 'sm pri', blk)}</div>`;
  }).join('');
  if (h.kind === 'outpost') out += '<p class="dim">Station modules (core, dock, market, turrets and more) unlock when this outpost becomes a station.</p>';

  // crew
  out += '<h3>Staff</h3><p class="dim">Crew ashore at this site run the modules. Station your own crew here from your ship, or hire at the cantina once a habitat ring is built (Crew tab).</p>';
  const ashore = P.assets.crew.filter(c => c.ship === null && c.at === site.id), flag = P.assets.crew.filter(c => c.ship === FLAGSHIP);
  out += ashore.map((c, i) => `<div class="card site"><div><b>${esc(c.name)}</b> <span class="tag">${esc(crewRoleName(c.role))} ${c.skill}</span>${i >= st.berths ? ' <span class="tag warn">no berth</span>' : ''}</div>${btn('Take aboard', 'bunstaff', c.id, 'sm')}</div>`).join('');
  out += flag.map(c => `<div class="card site"><div><b>${esc(c.name)}</b> <span class="tag">${esc(crewRoleName(c.role))} ${c.skill}</span> <span class="dim">aboard your ship</span></div>${btn('Station here', 'bstaff', c.id, 'sm pri')}</div>`).join('');
  if (!ashore.length && !flag.length) out += '<p class="dim">Nobody. Hire crew at a cantina, then station them here.</p>';
  return out;
}
