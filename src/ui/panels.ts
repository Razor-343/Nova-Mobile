// Full-screen interfaces: orbit, landing sites, stations, market, outfitter, shipyard, missions, maps, ship menu.
import { app } from './app';
import { WEAPONS, AMMO, MANUFACTURERS } from '../content';
import { WEAPON_MODULE_PREFIX } from '../content/data/weaponModules';
import { FACTION, YARD_VARIANTS, MAKER_MODULES, FACTIONS, COMMODITIES, COMMODITY, MODULES, MODULE, SHIPS, SHIP, ECON, SLOT_NAME, Slot, ModuleDef, ShipDef, autoFit, RANKS } from '../content/tables';
import { Body, Site, galaxy, systemDetail, price, stock, PLANET_TYPES, STATION_TYPES, allSites, route, Sys } from '../sim/game/galaxy';
import { P, stats, computeStats, cargoUsed, cargoFree, addCargo, removeCargo, rep, repLabel, adjustRep, addCredits, installBlock, slotsUsed, shipValue, hasIllegal, logLine, paxUsed, cleanName, shipQuote, buyShip, unfitBlock, skimPass, skimEfficiency, callRescue, strandedFuel } from '../sim/game/state';
import { save, hasSave, wipeSave, saveManual, loadManual, saveManager } from '../save/store';
import { setPlayer } from '../sim/game/state';
import { bus } from '../core/events';
import { t } from '../core/i18n';
import { QUALITIES, getQuality, setQuality } from '../core/quality';
import { buyCommodity, sellCommodity, repairHull, refuelShip, sellData, refine, installModule, sellModule, payLandingFee, customsCheck } from '../sim/game/economy';
import { offers, accept, abandon, acceptBlock, arriveAt, finish, jumpsTo } from '../sim/game/missions';
import { EVENTS, choiceBlock } from '../content/events';
import type { GameEvent, Outcome } from '../content/schema';
import { systemOwner, controlOf } from '../sim/game/war';
import { legalStatus, payFine, bribe, buyFakeTransponder, startCustomsScan, resolveCustomsScan, CustomsScan, ScanOption } from '../sim/game/law';
import { newsFor } from '../sim/game/news';
import { insureShip, deathPayout, settleInsurance } from '../sim/game/insurance';
import { syncWorld } from '../sim/game/worldTick';
import { payWages, candidates, hire, dismiss, hireBlock, repairWingman, repairCost, hullMaxOf, maxFleetNow, xpForLevel } from '../sim/game/fleet';
import { ORDER_LABEL } from './fleetHud';
import { portraitSvg } from './portraits';
import { RNG, cr, fmt, hex, hashStr, clamp, esc } from '../core/util';

const ov = () => document.getElementById('overlay')!;
let render: (() => string) | null = null;
let after: (() => void) | null = null;
const acts: Record<string, (arg: string) => void> = {};

export function isOpen() { return !!render; }
function open(fn: () => string, post: (() => void) | null = null) {
  render = fn; after = post; if (app.world) app.world.paused = true;
  ov().classList.add('open'); refresh(true);
}
export function close() {
  render = null; after = null; ov().classList.remove('open'); ov().innerHTML = '';
  if (app.world) { app.world.paused = false; app.world.input.fire = app.world.input.fire2 = false; }
}
function refresh(top = false) {
  if (!render) return;
  const sc = top ? 0 : (ov().querySelector('.body') as HTMLElement)?.scrollTop || 0;
  ov().innerHTML = render();
  const b = ov().querySelector('.body') as HTMLElement; if (b) b.scrollTop = sc;
  if (after) after();
}
export function initPanels() {
  ov().addEventListener('click', e => {
    const el = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
    if (!el || el.hasAttribute('disabled')) return;
    const fn = acts[el.dataset.a!]; if (!fn) return;
    const before = render;
    fn(el.dataset.v || '');
    if (render && render === before) refresh(); // same screen: keep the scroll position
  });
}

const btn = (label: string, a: string, v: string | number = '', cls = '', off = '') =>
  `<button class="b ${cls}" data-a="${a}" data-v="${v}" ${off ? 'disabled title="' + off + '"' : ''}>${label}${off ? `<small>${off}</small>` : ''}</button>`;
const frame = (title: string, sub: string, body: string, foot: string, tabs = '') =>
  `<div class="panel"><header><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="cred">${cr(P.credits)}<small>Hold ${cargoUsed()}/${stats().cargo} t · Fuel ${P.fuel.toFixed(1)}/${stats().fuelMax}</small></div></header>${tabs}<div class="body">${body}</div><footer>${foot}</footer></div>`;
const bar = (v: number, color: string) => `<span class="meter"><i style="width:${clamp(v * 100, 0, 100)}%;background:${color}"></i></span>`;
const facTag = (f: string) => FACTION[f] ? `<span class="tag" style="border-color:${hex(FACTION[f].color)};color:${hex(FACTION[f].color)}">${FACTION[f].short}</span>` : '<span class="tag">Unclaimed</span>';

// ------------------------------------------------------------------ title

export function titleScreen() {
  render = () => `<div class="panel title"><div class="logo">DRIFTLINE</div><p class="tagline">${t('title.tagline', { n: galaxy().length })}</p>
    <div class="col">${hasSave() ? btn(t('title.continue'), 'continue', '', 'big') : ''}
    <input id="pname" maxlength="18" placeholder="${t('title.namePlaceholder')}" value="Pilot">${btn(t('title.new'), 'new', '', hasSave() ? '' : 'big')}</div>
    <p class="hint">${t('title.hint')}</p></div>`;
  ov().classList.add('open'); ov().innerHTML = render();
}
acts.continue = () => { render = null; ov().classList.remove('open'); ov().innerHTML = ''; app.startGame(null); };
acts.new = () => {
  const name = cleanName((document.getElementById('pname') as HTMLInputElement)?.value);
  if (hasSave() && !confirm(t('title.confirmNew'))) return;
  wipeSave(); render = null; ov().classList.remove('open'); ov().innerHTML = ''; app.startGame(name);
};

export function deathScreen() {
  const payout = deathPayout();
  open(() => `<div class="panel title"><div class="logo dead">${t('death.title')}</div><p class="tagline">${t('death.body', { system: galaxy()[P.sys].name })}</p>
    ${payout > 0 ? `<p class="tagline">Your policy pays ${fmt(payout)} cr.</p>` : ''}
    <div class="col">${payout > 0 ? btn('Collect and respawn', 'respawn', '', 'big') : ''}${hasSave() ? btn(t('death.reload'), 'reload', '', 'big') : ''}${btn(t('death.new'), 'restart')}</div></div>`);
}
acts.respawn = () => {
  settleInsurance(); // pays out and ends the policy; the cargo went down with the ship
  P.hull = stats().hullMax; P.cargo = {}; P.pos = null; P.fuel = Math.max(P.fuel, Math.min(stats().fuelMax, 3));
  logLine('Ship lost; insurance paid out'); save(); location.reload();
};
acts.reload = () => location.reload();
acts.restart = () => { wipeSave(); location.reload(); };

// ------------------------------------------------------------------ orbit / approach

let scan: CustomsScan | null = null; let chase = '';
let body: Body; let site: Site; let tab = 'overview'; let msgs: string[] = []; let slotTab: Slot = 'W';

const RES_NAME: Record<string, string> = { ferrous: 'Ferrous ore', rareearth: 'Rare earths', ice: 'Volatile ice', crystal: 'Lattice crystal', helium: 'Helium-3' };
function resList(b: Body): string {
  if (!P.scanned[b.id]) return '<p class="dim">Not surveyed. Run a scan to reveal deposits.</p>';
  const rows = Object.entries(b.res).filter(([, v]) => v > 0.05).map(([k, v]) => `<div class="row"><span>${RES_NAME[k] || k}</span>${bar(v, '#d0a050')}</div>`).join('');
  return rows || '<p class="dim">Nothing worth extracting.</p>';
}
function landBlock(b: Body, s: Site): string {
  const st = stats();
  if (b.hot && !st.heat) return 'Needs Thermal Plating';
  if (b.grav > 1.6 && !st.grav && b.kind !== 'station') return 'Needs Lift Compensator';
  if (FACTION[s.faction] && rep(s.faction) < s.minRep) return s.minRep > 0 ? 'Restricted: standing too low' : 'Landing denied: hostile';
  return '';
}

/** Entry point from the flight HUD's context button. */
export function approach(b: Body) {
  body = b; msgs = [];
  if (b.kind === 'station') {
    const s = b.sites[0]; const blk = landBlock(b, s);
    if (blk) { app.toast(`${b.name}: ${blk}`); return; }
    land(s); return;
  }
  open(orbitScreen);
}

function orbitScreen(): string {
  const b = body; const st = stats();
  const kind = b.kind === 'field' ? 'Asteroid cluster' : b.kind === 'derelict' ? 'Derelict vessel' : b.kind === 'moon' ? `Moon · ${PLANET_TYPES[b.sub].name}` : PLANET_TYPES[b.sub].name;
  const giant = b.sub === 'gas' || b.sub === 'icegiant';
  let h = `<p>${b.desc}</p><div class="grid2"><div class="card"><h3>Body</h3>
    <div class="row"><span>Radius</span><b>${fmt(b.radius * 22)} km</b></div>
    ${b.kind !== 'derelict' ? `<div class="row"><span>Gravity</span><b>${giant ? 'Crushing' : b.grav.toFixed(2) + ' g'}${b.grav > 1.6 && !giant ? ' (high)' : ''}</b></div>` : ''}
    ${b.hot ? '<div class="row"><span>Hazard</span><b class="warn">Extreme heat</b></div>' : ''}
    <div class="row"><span>Claimed by</span>${facTag(b.faction)}</div></div>`;
  if (b.kind !== 'derelict') h += `<div class="card"><h3>Deposits</h3>${resList(b)}</div>`;
  h += '</div>';
  h += msgs.map(m => `<p class="msg">${m}</p>`).join('');
  h += '<div class="card"><h3>Orbital operations</h3><div class="btns">';
  if (b.kind !== 'derelict') h += btn(P.scanned[b.id] ? 'Surveyed' : 'Run survey scan', 'scan', '', '', P.scanned[b.id] ? ' ' : st.scan ? '' : 'Needs Survey Scanner');
  if (giant) h += btn('Skim the atmosphere', 'skim', '', '', st.scoop ? (P.fuel >= st.fuelMax && cargoFree() <= 0 ? 'Tanks and hold full' : '') : 'Needs Fuel Scoop');
  if (b.kind === 'field') h += btn('Anchor and core-drill', 'drill', '', '', st.drill ? (cargoFree() <= 0 ? 'Hold full' : '') : 'Needs Core Drill');
  if (b.kind === 'derelict') h += btn((P.looted[b.id] || 0) >= 2 ? 'Picked clean' : 'Board the derelict', 'explore', b.id, 'pri', (P.looted[b.id] || 0) >= 2 ? ' ' : '');
  h += '</div></div>';
  if (b.sites.length) {
    h += '<h3>Landing sites</h3>';
    for (const s of b.sites) {
      const blk = landBlock(b, s);
      const svc = s.services.map(x => SVC[x]).join(' · ');
      h += `<div class="card site"><div><b>${s.name}</b> ${s.faction !== 'none' ? facTag(s.faction) : ''}<div class="dim">${SITE_KIND[s.kind]}${s.services.includes('market') ? ' · ' + ECON[s.econ].name : ''}</div><div class="dim">${svc}</div></div>${btn(s.fee ? `Land · ${s.fee} cr` : 'Land', 'land', s.id, 'pri', blk)}</div>`;
    }
  } else if (giant) h += '<p class="dim">No surface. Look for stations in orbit.</p>';
  return frame(b.name, kind, h, btn('Break orbit', 'close', '', 'big'));
}
/** Day ticks from the UI: every place the calendar moves pays the wingmen for the days that passed. */
function wages(from: number) { for (const n of payWages(from)) app.toast(`${n} quit over unpaid wages`); syncWorld(); }
function advance(days: number) { const d0 = P.day; P.day += days; wages(d0); }
const SVC = new Proxy({} as Record<string, string>, { get: (_, k) => t('svc.' + String(k)) });
const SITE_KIND = new Proxy({} as Record<string, string>, { get: (_, k) => t('site.kind.' + String(k)) });

acts.close = () => { save(); close(); };
acts.scan = () => {
  const st = stats(); const b = body; const sys = galaxy()[b.sysId];
  const val = Math.round((180 + b.radius * 1.2 + (b.sites.some(s => s.kind === 'ruins') ? 600 : 0)) * (1 + st.probes * 0.5) * (0.7 + st.scan * 0.3) * (sys.faction === 'none' ? 2.2 : 1));
  P.scanned[b.id] = st.scan; P.data += val;
  msgs = [`Survey complete. Data worth about ${cr(val)} to a cartographer.`];
  for (const m of P.missions) if (m.type === 'survey' && m.bodyId === b.id && !m.done) { m.done = true; msgs.push(finish(m)); }
};
acts.skim = () => {
  const st = stats(); const d0 = P.day; const out = skimPass(st, body.id, new RNG(Date.now())); wages(d0);
  app.world.player.hull = P.hull;
  const dry = skimEfficiency(body.id) <= 0 && !out.helium ? ' The upper atmosphere is stripped of Helium-3 for now.' : '';
  msgs = [`Skimming pass complete (one day): +${out.fuel.toFixed(1)} fuel${out.helium ? `, +${out.helium} t Helium-3` : ''}${out.dmg ? `. Atmospheric heating cost ${out.dmg} hull.` : '.'}${dry}`];
};
acts.drill = () => {
  const st = stats(); const b = body; const r = new RNG(Date.now());
  const key = site && render === siteScreen ? site.id : b.id;
  const runs = P.depleted['d' + key] || 0; const eff = Math.max(0.15, 1 - runs * 0.1);
  const got: string[] = [];
  for (const [id, rich] of Object.entries(b.res)) {
    if (id === 'helium' || rich < 0.05) continue;
    const q = addCargo(id, Math.round(r.range(4, 9) * st.drill * rich * eff)); if (q) got.push(`${q} t ${COMMODITY[id].name}`);
  }
  P.depleted['d' + key] = runs + 1; advance(1);
  msgs = [got.length ? `A day of drilling yields ${got.join(', ')}.${eff < 0.5 ? ' The deposit is thinning out.' : ''}` : 'The bore comes up empty.'];
};
acts.land = (id: string) => { const s = body.sites.find(x => x.id === id)!; land(s); };

function land(s: Site) {
  site = s; tab = 'overview'; msgs = [];
  const p = app.world.player; p.vx = p.vz = 0; app.world.refuel();
  if (s.fee) payLandingFee(s.fee);
  advance(1);
  bus.emit('docked', { stationId: s.id });
  scan = startCustomsScan(s, new RNG(`${s.id}|scan|${P.day}|${P.kills}|${Math.round(P.credits)}`).next()); chase = '';
  if (scan.scanned) { if (!scan.options.length) { msgs.push(scan.text); scan = null; } } // else the scan card takes over until resolved
  else { scan = null; const customs = customsCheck(s, Math.random()); if (customs) msgs.push(customs); } // law module not scanning: the old check
  msgs.push(...arriveAt(s));
  logLine(`Landed at ${s.name}, ${galaxy()[s.sysId].name}`);
  save();
  open(siteScreen);
}

// ------------------------------------------------------------------ site screen

function siteScreen(): string {
  const s = site; const tabsAvail = ['overview', ...['market', 'outfit', 'shipyard', 'missions', 'bar', 'explore'].filter(t => s.services.includes(t) || (t === 'market' && s.services.includes('black')))];
  if (s.services.some(x => ['repair', 'fuel', 'carto', 'refine', 'drill'].includes(x))) tabsAvail.splice(1, 0, 'services');
  const names = new Proxy({} as Record<string, string>, { get: (_, k) => t('site.tab.' + String(k)) });
  const tabs = `<nav class="tabs">${tabsAvail.map(t => `<button class="${t === tab ? 'on' : ''}" data-a="tab" data-v="${t}">${names[t]}</button>`).join('')}</nav>`;
  const fn: Record<string, () => string> = { overview: tOverview, services: tServices, market: tMarket, outfit: tOutfit, shipyard: tShipyard, missions: tMissions, bar: tBar, explore: tExplore };
  const sys = galaxy()[s.sysId];
  return frame(s.name, `${SITE_KIND[s.kind]} · ${body.name} · ${sys.name} · Day ${P.day}`, msgs.map(m => `<p class="msg">${m}</p>`).join('') + scanCard() + fn[tab](), btn(t('site.depart'), 'depart', '', 'big', scan ? 'Resolve the customs scan first' : ''), tabs);
}
acts.tab = t => { tab = t; msgs = []; refresh(true); };
acts.depart = () => {
  const st = stats();
  if (st.powerFree < 0) { msgs = ['Reactor output is below demand. Remove a module or add power before launch.']; return; }
  save();
  if (chase) { app.world.arena.summonPolice(chase); chase = ''; app.toast('Police are on your tail'); }
  if (body.kind === 'station') close(); else { msgs = []; open(orbitScreen); }
};

function tOverview(): string {
  const s = site; const f = FACTION[s.faction];
  return `<p>${s.desc}</p><div class="card">
    <div class="row"><span>Authority</span>${facTag(s.faction)}</div>
    ${f ? `<div class="row"><span>Your standing</span><b>${repLabel(rep(s.faction))} (${Math.round(rep(s.faction))})</b></div>` : ''}
    ${s.services.includes('market') ? `<div class="row"><span>Economy</span><b>${ECON[s.econ].name}</b></div><div class="row"><span>Exports</span><b>${ECON[s.econ].out.map(c => COMMODITY[c].name).join(', ')}</b></div><div class="row"><span>Pays extra for</span><b>${ECON[s.econ].in.map(c => COMMODITY[c].name).join(', ')}</b></div>` : ''}
    <div class="row"><span>Tech level</span><b>${s.tech}</b></div>
    <div class="row"><span>Facilities</span><b>${s.services.map(x => SVC[x]).join(', ')}</b></div></div>
    ${f ? `<p class="dim">${f.desc}</p>` : ''}${legalCard()}${insuranceCard()}${newsCard()}`;
}

/** Customs scan minigame (8.5): what the scan found, and the four ways out. */
function scanCard(): string {
  if (!scan || !scan.options.length) return '';
  const o = scan.options, lbl: Record<ScanOption, string> = { comply: `Comply · fine ${fmt(scan.fine)} cr`, bribe: `Bribe · ${fmt(scan.bribeCost)} cr (${Math.round(scan.bribeChance * 100)}%)`, run: 'Run for it', dump: 'Dump the cargo' };
  return `<div class="card"><h3>Customs scan · ${facTag(scan.faction)}</h3><p>${scan.text}</p>
    <div class="row"><span>Contraband found</span><b>${scan.illegal} t</b></div>${scan.hidden ? `<div class="row"><span>Kept out of the scan</span><b>${scan.hidden} t</b></div>` : ''}
    <div class="btns">${o.map(k => btn(lbl[k], 'scanpick', k, k === 'comply' ? 'pri sm' : 'sm', k === 'bribe' && P.credits < scan!.bribeCost ? 'Broke' : '')).join('')}</div></div>`;
}
acts.scanpick = v => {
  const r = resolveCustomsScan(v as ScanOption, new RNG(`${site.id}|scanpick|${P.day}|${v}|${Math.round(P.credits)}`).next());
  msgs = [r.text]; if (r.hostile) chase = site.faction; scan = null; app.world.arena.syncWingmen();
};

/** Legal standing with the site's authority (8.5): status, bounty, and the ways to clear it. */
function legalCard(): string {
  const f = site.faction; if (!FACTION[f] || FACTION[f].pirate) return '';
  const st = legalStatus(f), bounty = P.bounty[f] || 0, fake = P.fakeUntil > P.day;
  const tag = st === 'clean' ? '<span class="tag">Clean</span>' : `<span class="tag warn">${st === 'kos' ? 'Kill on sight' : st[0].toUpperCase() + st.slice(1)}</span>`;
  const acts_ = [
    bounty > 0 ? btn(`Pay fine · ${fmt(bounty)} cr`, 'payfine', f, 'pri sm', P.credits < bounty ? 'Broke' : '') : '',
    st !== 'clean' ? btn('Bribe an official', 'bribe', f, 'sm', P.credits < 1 ? 'Broke' : '') : '',
    site.services.includes('black') || site.services.includes('bar') ? btn(fake ? `Transponder active to day ${P.fakeUntil}` : 'Buy fake transponder', 'fake', '', 'sm', fake ? ' ' : '') : '',
  ].join('');
  return `<div class="card"><h3>Legal standing</h3><div class="row"><span>${FACTION[f].short}</span>${tag}</div>${bounty ? `<div class="row"><span>Bounty</span><b>${fmt(bounty)} cr</b></div>` : ''}${acts_ ? `<div class="btns">${acts_}</div>` : ''}</div>`;
}
acts.payfine = f => { msgs = [payFine(f)]; };
acts.bribe = f => { msgs = [bribe(f, site)]; };
acts.fake = () => { msgs = [buyFakeTransponder(site)]; };

/** Ship insurance (10.2): offered wherever ships are repaired or sold. */
function insuranceCard(): string {
  if (!site.services.includes('repair') && !site.services.includes('shipyard')) return '';
  const pay = deathPayout();
  return `<div class="card site"><div><b>Ship insurance</b><div class="dim">${P.insured ? `Policy active: pays ${fmt(pay)} cr if the ship is lost.` : 'No policy. Losing your ship costs you the whole ship.'}</div></div>${btn(P.insured ? 'Insured' : 'Insure ship', 'insure', '', 'sm pri', P.insured ? ' ' : '')}</div>`;
}
acts.insure = () => { msgs = [insureShip(site)]; };

/** The station news board: the last week of procedural headlines about here and the galaxy (8.4). */
function newsCard(): string {
  const items = newsFor(site.sysId).filter(n => n.day >= P.day - 7).slice(0, 6);
  return `<div class="card"><h3>This week's news</h3>${items.length ? items.map(n => `<div class="row"><span class="dim">Day ${n.day}</span><span>${esc(n.text)}</span></div>`).join('') : '<p class="dim">A quiet week. Nothing worth a headline.</p>'}</div>`;
}

function tServices(): string {
  const s = site, st = stats(); let h = '';
  if (s.services.includes('repair')) {
    const dmg = st.hullMax - P.hull; const cost = Math.round(dmg * 5 * SHIP[P.ship].size);
    h += `<div class="card site"><div><b>Hull repair</b><div class="dim">Hull ${Math.round(P.hull)} / ${st.hullMax}</div></div>${btn(dmg > 0.5 ? `Repair · ${cr(cost)}` : 'No damage', 'repair', '', 'pri', dmg <= 0.5 ? ' ' : P.credits < cost ? 'Partial repair' : '')}</div>`;
  }
  if (s.services.includes('fuel')) {
    const need = st.fuelMax - P.fuel; const cost = Math.round(need * 85);
    h += `<div class="card site"><div><b>Jump fuel</b><div class="dim">${P.fuel.toFixed(1)} / ${st.fuelMax} · 85 cr per unit</div></div>${btn(need > 0.05 ? `Refuel · ${cr(cost)}` : 'Tanks full', 'refuel', '', 'pri', need <= 0.05 ? ' ' : '')}</div>`;
  }
  if (s.services.includes('carto')) h += `<div class="card site"><div><b>Cartographers' guild</b><div class="dim">They buy survey scans and expedition records.</div></div>${btn(P.data ? `Sell data · ${cr(P.data)}` : 'No data to sell', 'selldata', '', 'pri', P.data ? '' : ' ')}</div>`;
  if (s.services.includes('refine')) h += refineCard(18);
  if (s.services.includes('drill')) h += `<div class="card site"><div><b>Dig site</b><div class="dim">Sink a bore here. One day per run. ${Object.entries(body.res).filter(([k, v]) => v > 0.2 && k !== 'helium').map(([k]) => RES_NAME[k]).join(', ') || 'Poor ground'}.</div></div>${btn('Drill', 'drill', '', 'pri', st.drill ? (cargoFree() <= 0 ? 'Hold full' : '') : 'Needs Core Drill')}</div>`;
  return h || '<p class="dim">Nothing on offer.</p>';
}
function refineCard(fee: number): string {
  const fe = P.cargo.ferrous || 0, ice = P.cargo.ice || 0, re = P.cargo.rareearth || 0;
  return `<div class="card"><b>Refinery</b><div class="dim">${fee ? `${fee} cr per tonne processed.` : 'Shipboard refinery: no fee.'}</div><div class="btns">
    ${btn(`${fe} t Ferrous → ${Math.floor(fe / 2)} t Alloys`, 'refine', `ferrous|alloys|2|${fee}`, '', fe >= 2 ? '' : ' ')}
    ${btn(`${ice} t Ice → ${Math.floor(ice / 3)} t Helium-3`, 'refine', `ice|helium|3|${fee}`, '', ice >= 3 ? '' : ' ')}
    ${btn(`${re} t Rare earths → ${Math.floor(re / 3)} t Electronics`, 'refine', `rareearth|electronics|3|${fee}`, '', re >= 3 ? '' : ' ')}</div></div>`;
}
acts.repair = () => { repairHull(); app.world.player.hull = P.hull; };
acts.refuel = () => { refuelShip(); };
acts.selldata = () => { msgs = [sellData(site)]; };
acts.refine = v => {
  const [from, to, ratio, fee] = v.split('|');
  const m = refine(from, to, +ratio, +fee); if (m) msgs = [m];
};

// market
function tMarket(): string {
  const s = site; const st = new Set(stock(s)); const black = s.services.includes('black');
  let h = `<table class="mkt"><tr><th>Commodity</th><th>Price</th><th>Hold</th><th></th></tr>`;
  for (const c of COMMODITIES) {
    const have = P.cargo[c.id] || 0; const inStock = st.has(c.id);
    if (!inStock && !have) continue;
    const pr = price(s, c.id, P.day); const sell = Math.round(pr * (inStock ? 0.93 : 1));
    const canSell = !c.illegal || black;
    const e = ECON[s.econ]; const hint = e.out.includes(c.id) ? '<i class="lo">low</i>' : e.in.includes(c.id) ? '<i class="hi">high</i>' : '';
    h += `<tr><td>${c.name}${c.illegal ? ' <i class="warn">illegal</i>' : ''}</td><td>${fmt(pr)} ${hint}${depthTag(s.id, c.id)}</td><td>${have || ''}</td><td class="acts">
      ${inStock ? btn('Buy', 'buy', c.id + '|1', 'sm') + btn('Buy 10', 'buy', c.id + '|10', 'sm') + btn('Max', 'buy', c.id + '|9999', 'sm') + '<br>' : ''}
      ${have ? (canSell ? btn('Sell', 'sell', c.id + '|1', 'sm') + btn(`Sell all · ${fmt(sell * have)}`, 'sell', c.id + '|9999', 'sm') : '<span class="dim">No buyer here</span>') : ''}</td></tr>`;
  }
  return h + '</table><p class="dim">"low" and "high" mark what this economy exports cheaply and what it pays extra for.</p>';
}
/** Market depth (10.2): what the player has pushed into (+) or out of (-) this market lately moves its price the other way. */
function depthTag(siteId: string, cid: string): string {
  const d = P.depth[`${siteId}|${cid}`]; if (!d || Math.abs(d.v) < 0.5) return '';
  return d.v > 0 ? ` <i class="lo" title="You have been selling here: the price is pushed down">▼ ${Math.round(d.v)} t sold</i>` : ` <i class="hi" title="You have been buying here: the price is pushed up">▲ ${Math.round(-d.v)} t bought</i>`;
}
acts.buy = v => { const [id, q] = v.split('|'); const err = buyCommodity(site, id, +q); msgs = err ? [err] : []; };
acts.sell = v => { const [id, q] = v.split('|'); if ((P.cargo[id] || 0) <= 0 || +q <= 0) return; sellCommodity(site, id, +q); msgs = []; };

// outfitter
const WEAPON = Object.fromEntries(WEAPONS.map(w => [w.id, w]));
const AMMO_BY_ID = Object.fromEntries(AMMO.map(a => [a.id, a]));
export function modInfo(m: ModuleDef): string {
  const parts: string[] = [];
  const rec = m.weaponId ? WEAPON[m.weaponId] : undefined;
  if (rec) {
    const ammo = AMMO_BY_ID[m.ammoId ?? rec.defaultAmmo ?? ''];
    parts.push(`${rec.hardpoint} ${rec.family} · ${fmt(rec.calibreMm)} mm`, `range ${fmt(rec.rangeM / 1000)} km`, `${fmt(rec.rpm)} rpm`);
    if (ammo) parts.push(`loaded ${ammo.name}`);
  }
  if (m.w) {
    const w = m.w; const dps = w.kind === 'beam' ? w.dmg : w.dmg * w.rate;
    parts.push(`${dps.toFixed(0)} dmg/s`, `range ${fmt(w.range)}`, `shield ×${w.shield} hull ×${w.hull}`);
    if (w.mining) parts.push(`mining ×${w.mining}`);
  }
  const L: Record<string, (v: number) => string> = {
    shield: v => `+${fmt(v)} shield`, regen: v => `+${v.toFixed(1)} shield/s`, hull: v => `+${fmt(v)} hull`, resist: v => `-${Math.round(v * 100)}% hull damage`, pd: v => `point defence ${v}`,
    eregen: v => `+${v.toFixed(0)} energy/s`, ecap: v => `+${fmt(v)} energy`, thrust: v => `+${Math.round(v * 100)}% thrust`, turn: v => `+${Math.round(v * 100)}% turn`, speed: v => `+${Math.round(v * 100)}% speed`,
    jump: v => `-${Math.round(v * 100)}% jump fuel`, fuel: v => `+${v} fuel`, cruise: v => `+${Math.round(v * 100)}% cruise`, cargo: v => `+${v} t hold`, scan: v => `scanner level ${v}`, scoop: v => `scoop level ${v}`,
    tractor: v => `tractor range ${v}`, refine: () => 'refine ore aboard', cabins: v => `${v} berths`, heat: v => `heat rating ${v}`, repair: v => `+${v.toFixed(1)} hull/s`, stealth: v => `${Math.round(v * 100)}% scan evasion`,
    probes: v => `probes level ${v}`, salvage: v => `salvage level ${v}`, drill: v => `drill level ${v}`, grav: () => 'high-gravity landings',
  };
  for (const k in m.s) if (L[k]) parts.push(L[k](m.s[k]));
  parts.push(m.power > 0 ? `+${m.power} power` : m.power < 0 ? `${m.power} power` : 'no power draw', `${m.mass} t`);
  return parts.join(' · ');
}
function fitSummary(): string {
  const def = SHIP[P.ship], st = stats(), u = slotsUsed(P.mods);
  return `<div class="card"><b>${def.name}</b> <span class="dim">${def.cls} · size ${def.size}</span><div class="slots">${(['W', 'T', 'D', 'C', 'U'] as Slot[]).map(s => `<span>${SLOT_NAME[s]} ${u[s]}/${def.slots[s]}</span>`).join('')}<span class="${st.powerFree < 0 ? 'warn' : ''}">Power ${st.powerFree >= 0 ? '+' : ''}${st.powerFree}</span></div>
  <div class="dim">Hull ${st.hullMax} · Shield ${Math.round(st.shieldMax)} · Speed ${Math.round(st.speed)} · Thrust ${Math.round(st.accel)} · Turn ${st.turn.toFixed(1)} · Hold ${st.cargo} t</div></div>`;
}
/** Manufacturer variants are stocked by about a third of the outfitters (fixed per site); a maker tied to a faction sells only at that faction's sites. */
const MAKER_FACTION: Record<string, string | undefined> = Object.fromEntries(MANUFACTURERS.map(mk => [mk.id, mk.faction]));
const makerStocks = (m: ModuleDef, s: { id: string; faction: string }): boolean =>
  (!MAKER_FACTION[m.maker ?? ''] || MAKER_FACTION[m.maker!] === s.faction) && hashStr(s.id + m.id) % 100 < 35;
function tOutfit(): string {
  const s = site, def = SHIP[P.ship]; const black = s.services.includes('black');
  const chips = (['W', 'T', 'D', 'C', 'U'] as Slot[]).map(x => `<button class="${x === slotTab ? 'on' : ''}" data-a="slot" data-v="${x}">${SLOT_NAME[x]}</button>`).join('');
  let h = fitSummary() + `<nav class="chips">${chips}</nav><h3>Installed</h3>`;
  const inst = P.mods.map((id, i) => ({ m: MODULE[id], i })).filter(x => x.m.slot === slotTab);
  h += inst.length ? inst.map(({ m, i }) => `<div class="card site"><div><b>${m.name}</b><div class="dim">${modInfo(m)}</div></div>${btn(`Sell · ${cr(m.cost * 0.6)}`, 'unfit', i, 'sm')}</div>`).join('') : '<p class="dim">Empty.</p>';
  h += '<h3>For sale</h3>';
  const list = [...MODULES, ...MAKER_MODULES.filter(m => makerStocks(m, s))].filter(m => m.slot === slotTab && m.tech <= s.tech + (s.kind === 'station' ? 1 : 0) && (!m.pirateOnly || black))
    .sort((a, b) => (a.weaponId && b.weaponId ? a.fam.localeCompare(b.fam) || a.size - b.size || a.cost - b.cost : 0));
  let lastFam = '';
  for (const m of list) {
    if (m.weaponId && m.fam !== lastFam) h += `<h3>${m.fam.slice(WEAPON_MODULE_PREFIX.length)}</h3>`;
    lastFam = m.fam;
    const blk = P.credits < m.cost ? 'Cannot afford' : installBlock(def, P.mods, m);
    h += `<div class="card site"><div><b>${m.name}</b> <span class="dim">size ${m.size}</span><div class="dim">${m.desc}</div><div class="dim">${modInfo(m)}</div></div>${btn(cr(m.cost), 'fit', m.id, 'sm pri', blk)}</div>`;
  }
  return h + (list.length ? '' : '<p class="dim">Nothing in this category at this tech level.</p>');
}
acts.slot = v => { slotTab = v as Slot; };
acts.fit = id => { if (!installModule(id)) return; app.world.refit(); msgs = []; };
acts.unfit = i => {
  const why = sellModule(+i); if (why) { msgs = [why]; return; }
  app.world.refit(); msgs = [];
};

// shipyard
function shipCard(d: ShipDef, foot: string): string {
  return `<div class="card"><div class="site"><div><b>${d.name}</b> <span class="dim">${d.cls} · size ${d.size}</span> ${d.faction ? facTag(d.faction) : ''}<div class="dim">${d.desc}</div></div>${foot}</div>
    <div class="slots"><span>Hull ${d.hull}</span><span>Hold ${d.cargo} t</span><span>Fuel ${d.fuel}</span><span>Speed ${d.speed}</span><span>Thrust ${d.accel}</span><span>Turn ${d.turn}</span></div>
    <div class="slots">${(['W', 'T', 'D', 'C', 'U'] as Slot[]).map(s => `<span>${SLOT_NAME[s]} ×${d.slots[s]}</span>`).join('')}</div></div>`;
}
function tShipyard(): string {
  const s = site; const trade = shipValue(); const pirateYard = s.services.includes('black');
  const list = [...SHIPS, ...YARD_VARIANTS].filter(d => d.id !== P.ship && d.tech <= s.tech && (!d.faction || (d.faction === s.faction) || (pirateYard && FACTION[d.faction].pirate)));
  let h = `<p class="dim">Trade-in value of your ${SHIP[P.ship].name} with fittings: ${cr(trade)}. New ships come with a standard fit, included in the price. Hull damage and fuel level carry over.</p>`;
  for (const d of list.sort((a, b) => a.cost - b.cost)) {
    const net = shipQuote(d, s.tech).net;
    const blk = d.faction && !FACTION[d.faction].pirate && rep(d.faction) < 20 ? `Needs Friendly standing` : P.credits < net ? 'Cannot afford' : '';
    h += shipCard(d, btn(net >= 0 ? cr(net) : `+${cr(-net)}`, 'buyship', d.id, 'sm pri', blk));
  }
  return h;
}
acts.buyship = id => {
  const d = SHIP[id];
  if (!confirm(`Trade in your ${SHIP[P.ship].name} for the ${d.name}?`)) return;
  const r = buyShip(id, site.tech); msgs = [r.msg];
  if (r.ok) { app.world.refit(); save(); }
};

// missions
function missionCard(m: ReturnType<typeof offers>[0], foot: string): string {
  const j = jumpsTo(m.destSys);
  return `<div class="card site"><div><b>${m.title}</b> ${facTag(m.faction)}<div class="dim">${m.desc}</div><div class="dim">${m.destName} · ${j} jump${j === 1 ? '' : 's'} · due day ${m.deadline}</div></div><div class="col r"><b class="pay">${cr(m.reward)}</b>${foot}</div></div>`;
}
function tMissions(): string {
  const list = offers(site);
  return (list.length ? list.map(m => missionCard(m, btn('Accept', 'accept', m.id, 'sm pri', acceptBlock(m)))).join('') : '<p class="dim">The board is empty. New postings appear every few days.</p>')
    + (P.missions.length ? '<h3>Your contracts</h3>' + P.missions.map(m => missionCard(m, '')).join('') : '');
}
acts.accept = id => { const m = offers(site).find(x => x.id === id); if (m && !acceptBlock(m)) { accept(m); msgs = [`Contract accepted: ${m.title}`]; } };

// cantina
function tBar(): string {
  const s = site; const r = new RNG(`${s.id}|bar|${Math.floor(P.day / 3)}`);
  const tips: string[] = [];
  // A real trade tip computed from the economy.
  const here = stock(s).filter(c => !COMMODITY[c].illegal);
  let best = { gain: 0, text: '' };
  for (const n of galaxy()[s.sysId].links.concat(s.sysId)) for (const o of allSites(n)) {
    if (o.id === s.id || !o.services.includes('market')) continue;
    for (const c of here) { const gain = price(o, c, P.day) - price(s, c, P.day); if (gain > best.gain) best = { gain, text: `"${COMMODITY[c].name} is cheap here. ${o.name} in ${galaxy()[n].name} pays about ${fmt(gain)} more per tonne."` }; }
  }
  if (best.text) tips.push(best.text);
  const g = galaxy(); const near = g[s.sysId].links.map(l => g[l]);
  const wild = near.find(x => x.danger > 0.6); if (wild) tips.push(`"Stay sharp around ${wild.name}. Ships go in and the transponders stop."`);
  const ruins = near.concat(g[s.sysId]).find(x => systemDetail(x.id).bodies.some(b => b.sites.some(z => z.kind === 'ruins')));
  if (ruins) tips.push(`"There are old ruins somewhere in ${ruins.name}. The Covenant pays for anything carried out of them."`);
  tips.push(r.pick(['"A survey scanner pays for itself. Scan every rock you orbit and sell the data to a cartographer."', '"Gas giants are free fuel if you fit a scoop. Bring thermal plating or it costs you hull."',
    '"Crystal belts are where the money is. Lock a rock, use a mining laser, and bring a tractor beam."', '"The Hegemony and the Free Holds shoot each other on sight. Pick a side or stay off the border."',
    '"A core drill turns any dead moon into a pay cheque. Land on unclaimed ground and bore."']));
  return `<p>Low light, recycled air, and a dozen conversations that stop when you sit down and start again when you buy a round.</p>${tips.map(t => `<div class="card"><p>${t}</p></div>`).join('')}
    ${crewSection(s)}
    <div class="card site"><div><b>Buy a round</b><div class="dim">People here remember who is generous.</div></div>${btn('50 cr', 'round', '', 'sm', P.credits < 50 ? 'Broke' : (P.looted['bar' + s.id] === P.day ? 'Already did' : ''))}</div>`;
}
/** Wingmen (8.1): the current crew with repair and dismiss, then the pilots on offer this 3-day epoch. */
function crewSection(s: Site): string {
  const cap = maxFleetNow();
  let h = `<h3>Your wingmen · ${P.fleet.length}/${cap}</h3>`;
  if (!P.fleet.length) h += '<p class="dim">Nobody flies with you yet. Hire a pilot below and they bring their own ship.</p>';
  for (const w of P.fleet) {
    const max = hullMaxOf(w), rc = repairCost(w), ship = SHIP[w.ship];
    h += `<div class="card"><div class="crew">${portraitSvg(w.portrait)}<div class="who"><b>${esc(w.name)}</b> <span class="tag">Lvl ${w.level}</span> <span class="tag">${ORDER_LABEL[w.order]}</span>
      <div class="dim">${esc(ship.name)} · skill ${w.skill}/10 · ${w.kills} kills · ${fmt(w.wage)} cr/day</div>
      <div class="row"><span>Hull</span>${bar(w.hull / max, w.hull / max > 0.6 ? '#6fe08a' : w.hull / max > 0.3 ? '#ffc04a' : '#ff5a4a')}</div>
      <div class="dim">XP ${Math.floor(w.xp)}/${xpForLevel(w.level)}</div></div></div>
      <div class="btns">${btn(rc ? `Repair · ${fmt(rc)} cr` : 'Repaired', 'wrepair', w.id, 'sm', rc ? (P.credits < rc ? 'Broke' : '') : ' ')}${btn('Dismiss', 'wdismiss', w.id, 'sm')}</div></div>`;
  }
  const pool = candidates(s).filter(c => !P.fleet.some(w => w.id === c.id));
  h += '<h3>Pilots for hire</h3>';
  if (!pool.length) h += '<p class="dim">Nobody here is looking for work today.</p>';
  for (const c of pool) {
    const ship = SHIP[c.ship], blk = hireBlock(c);
    h += `<div class="card"><div class="crew">${portraitSvg(c.portrait)}<div class="who"><b>${esc(c.name)}</b> <span class="tag">Skill ${c.skill}</span>
      <div class="dim">${esc(ship.name)} (${ship.cls}) · ${fmt(c.wage)} cr/day · ${fmt(c.hullMax)} hull</div><p>${esc(c.line)}</p></div></div>
      <div class="btns">${btn(`Hire · ${fmt(c.fee)} cr`, 'whire', c.id, 'pri sm', blk)}</div></div>`;
  }
  return h;
}
const crewChanged = () => app.world?.arena.syncWingmen();
acts.whire = id => { const c = candidates(site).find(x => x.id === id); if (!c) return; const r = hire(c); msgs = [r.msg]; if (r.ok) crewChanged(); };
acts.wdismiss = id => { msgs = [dismiss(id).msg]; crewChanged(); };
acts.wrepair = id => { msgs = [repairWingman(id).msg]; crewChanged(); };
acts.round = () => { addCredits(-50); P.looted['bar' + site.id] = P.day; if (FACTION[site.faction]) adjustRep(site.faction, 0.5); msgs = ['The room warms to you a little.']; };

// expeditions
let ev: GameEvent | null = null; let evResult = ''; let evKey = '';
function exploreState(key: string, where: string) {
  const n = P.looted[key] || 0;
  const max = where === 'derelict' ? 2 : where === 'ruins' ? 3 : 99;
  const cool = where === 'wild' && P.looted[key + 'd'] && P.day - P.looted[key + 'd'] < 6;
  return { n, done: n >= max, cool };
}
function tExplore(): string {
  const s = site; const stt = exploreState(s.id, s.kind); const st = stats();
  let h = `<p>${s.kind === 'ruins' ? 'The structures run deep. Each expedition goes further in, and there is only so much to find.' : 'Open country. Your crew can range out from the ship and see what is here.'}</p>`;
  h += `<div class="card site"><div><b>Mount an expedition</b><div class="dim">${stt.done ? 'This site has given up everything it had.' : stt.cool ? 'Your crew has covered this ground recently. Come back in a few days.' : s.kind === 'ruins' ? `Level ${stt.n + 1} of 3.` : 'Takes most of a day.'}</div></div>${btn('Go', 'explore', s.id, 'pri', stt.done || stt.cool ? ' ' : '')}</div>`;
  h += `<div class="card site"><div><b>Sink a bore</b><div class="dim">One day per run. ${Object.entries(body.res).filter(([k, v]) => v > 0.2 && k !== 'helium').map(([k]) => RES_NAME[k]).join(', ') || 'Poor ground'}.</div></div>${btn('Drill', 'drill', '', '', st.drill ? (cargoFree() <= 0 ? 'Hold full' : '') : 'Needs Core Drill')}</div>`;
  return h;
}
acts.explore = key => {
  const where = body.kind === 'derelict' ? 'derelict' : site.kind === 'ruins' ? 'ruins' : 'wild';
  const pool = EVENTS.filter(e => e.where === where);
  const n = P.looted[key] || 0;
  ev = pool[(hashStr(key) + n) % pool.length]; evResult = ''; evKey = key;
  const back = render!;
  open(() => eventScreen(back));
};
let evBack: () => string;
function eventScreen(back: () => string): string {
  evBack = back; const e = ev!; const st = stats() as any;
  let h = `<p class="story">${e.text}</p>`;
  if (evResult) h += `<div class="card"><p class="story">${evResult}</p></div>`;
  else h += '<div class="col">' + e.choices.map((c, i) => btn(c.label, 'choose', i, 'wide', choiceBlock(c, P.credits, st))).join('') + '</div>';
  return frame(e.title, body.name, h, evResult ? btn('Continue', 'evdone', '', 'big') : '');
}
acts.choose = i => {
  const c = ev!.choices[+i]; if (choiceBlock(c, P.credits, stats() as any)) return; let x = Math.random(); let o: Outcome = c.outcomes[0];
  for (const oc of c.outcomes) { x -= oc.p; if (x <= 0) { o = oc; break; } }
  const r = new RNG(Date.now()); const st = stats(); const fx: string[] = [];
  if (o.credits) { const v = Math.max(-P.credits, r.int(o.credits[0], o.credits[1])); addCredits(v); fx.push(`${v >= 0 ? '+' : ''}${cr(v)}`); }
  if (o.cargo) { const want = r.int(o.cargo[1], o.cargo[2]) + (st.salvage && ev!.where === 'derelict' ? st.salvage : 0); const got = addCargo(o.cargo[0], want); fx.push(`+${got} t ${COMMODITY[o.cargo[0]].name}${got < want ? ' (hold full)' : ''}`); }
  if (o.hull) { const d = Math.round(st.hullMax * o.hull * (st.probes ? 0.7 : 1)); P.hull = Math.max(1, P.hull - d); app.world.player.hull = P.hull; fx.push(`-${d} hull`); }
  if (o.data) { const v = Math.round(r.int(o.data[0], o.data[1]) * (1 + st.probes * 0.25)); P.data += v; fx.push(`+${cr(v)} of survey data`); }
  if (o.rep) { const f = o.rep[0] === 'local' ? galaxy()[P.sys].faction : o.rep[0]; if (FACTION[f]) { adjustRep(f, o.rep[1]); fx.push(`${FACTION[f].short} standing ${o.rep[1] > 0 ? '+' : ''}${o.rep[1]}`); } }
  if (o.days) { advance(o.days); fx.push(`${o.days} day${o.days > 1 ? 's' : ''} pass`); }
  if (o.fuel) { P.fuel = Math.min(st.fuelMax, P.fuel + o.fuel); fx.push(`+${o.fuel} fuel`); }
  P.looted[evKey] = (P.looted[evKey] || 0) + 1; P.looted[evKey + 'd'] = P.day; advance(1);
  evResult = o.text + (fx.length ? `<br><b class="pay">${fx.join(' · ')}</b>` : '');
  save();
};
acts.evdone = () => { msgs = []; open(evBack); };

// ------------------------------------------------------------------ in-flight menu

let mtab = 'ship';
export function menuScreen(t = 'ship') { mtab = t; open(menuRender); }
function menuRender(): string {
  const names = Object.fromEntries(['ship', 'cargo', 'missions', 'factions', 'log', 'game'].map(k => [k, t('menu.tab.' + k)]));
  const tabs = `<nav class="tabs">${Object.keys(names).map(t => `<button class="${t === mtab ? 'on' : ''}" data-a="mtab" data-v="${t}">${names[t]}</button>`).join('')}</nav>`;
  let h = '';
  const st = stats();
  if (mtab === 'ship') {
    h = fitSummary() + `<div class="card"><div class="row"><span>Hull</span>${bar(P.hull / st.hullMax, '#e08040')}</div><div class="row"><span>Fuel</span>${bar(P.fuel / st.fuelMax, '#60b0ff')}</div>
      <div class="row"><span>Combat rating</span><b>${RANKS[Math.min(RANKS.length - 1, Math.floor(Math.log2(P.kills + 1)))]} (${P.kills} kills)</b></div><div class="row"><span>Unsold survey data</span><b>${cr(P.data)}</b></div></div>${strandedFuel() ? `<div class="card site"><div><b>Out of fuel</b><div class="dim">Too little fuel for a jump. A tanker will bring enough for a few jumps for a fee, taking two days.</div></div>${btn('Distress call', 'rescue', '', 'sm pri')}</div>` : ''}<h3>Fitted modules</h3>`
      + P.mods.map(id => `<div class="card"><b>${MODULE[id].name}</b> <span class="dim">${SLOT_NAME[MODULE[id].slot]}</span><div class="dim">${modInfo(MODULE[id])}</div></div>`).join('');
  } else if (mtab === 'cargo') {
    const ids = Object.keys(P.cargo);
    h = (ids.length ? ids.map(id => `<div class="card site"><div><b>${COMMODITY[id].name}</b><div class="dim">${P.cargo[id]} t · base value ${cr(COMMODITY[id].base * P.cargo[id])}</div></div>${btn('Jettison', 'jett', id, 'sm')}</div>`).join('') : '<p class="dim">The hold is empty.</p>')
      + P.missions.filter(m => m.cargo && m.type !== 'mining').map(m => `<div class="card"><b>${COMMODITY[m.cargo!.id].name}</b><div class="dim">${m.cargo!.qty} t · contract cargo for ${m.destName}</div></div>`).join('')
      + (st.refine >= 0 ? refineCard(0) : '');
  } else if (mtab === 'missions') {
    h = P.missions.length ? P.missions.map(m => missionCard(m, btn('Plot route', 'plot', m.destSys, 'sm pri', m.destSys === P.sys ? 'In this system' : '') + btn('Abandon', 'abandon', m.id, 'sm'))).join('') : '<p class="dim">No active contracts. Mission boards are at cities and stations.</p>';
  } else if (mtab === 'factions') {
    h = FACTIONS.map(f => `<div class="card"><div class="row"><span>${facTag(f.id)} <b>${f.name}</b></span><b>${repLabel(rep(f.id))} (${Math.round(rep(f.id))})</b></div><div class="dim">${f.desc}</div></div>`).join('');
  } else if (mtab === 'log') {
    h = P.log.length ? P.log.map(l => `<p class="dim">${l}</p>`).join('') : '<p class="dim">Nothing logged yet.</p>';
  } else {
    h = `<div class="col">${btn(t('menu.save'), 'savenow', '', 'wide')}${btn(t('menu.saveManual'), 'savemanual', '', 'wide')}${btn(t('menu.loadManual'), 'loadmanual', '', 'wide')}${btn(t('menu.quit'), 'quit', '', 'wide')}</div>
      <div class="row"><span>${t('quality.label')}</span><span>${QUALITIES.map(q => btn(t('quality.' + q), 'quality', q, 'sm' + (q === getQuality() ? ' pri' : ''))).join('')}</span></div>
      <p class="hint">${t('menu.autosaveNote')}</p>
      <h3>${t('menu.transfer')}</h3>
      <div class="col">${btn(t('menu.export'), 'exportsave', '', 'wide')}
      ${saveText ? `<textarea id="savebox" readonly rows="4" style="width:100%">${esc(saveText)}</textarea>${btn(t('menu.copy'), 'copysave', '', 'sm')}` : ''}
      <textarea id="impbox" rows="3" placeholder="${t('menu.importPlaceholder')}" style="width:100%"></textarea>${btn(t('menu.import'), 'importsave', '', 'wide')}</div>
      <p class="hint">Touch: drag on the left side of the screen to steer and thrust. Tap a ship or asteroid to target it; tap a world or station to set it as your destination. Pinch or use + and − to zoom.<br><br>Keyboard: arrows or WASD fly, Space fires, F launches missiles, Tab cycles targets, C toggles cruise, G toggles autopilot, E docks or jumps, M opens the galaxy map, N the system map.</p>`;
  }
  return frame(esc(P.name), `${galaxy()[P.sys].name} · Day ${P.day}`, msgs.map(m => `<p class="msg">${m}</p>`).join('') + h, btn(t('menu.resume'), 'close', '', 'big'), tabs);
}
acts.rescue = () => { const d0 = P.day; msgs = [callRescue().msg]; wages(d0); };
acts.mtab = t => { mtab = t; msgs = []; refresh(true); };
acts.jett = id => { delete P.cargo[id]; bus.emit('cargoChanged', {}); };
acts.abandon = id => { const m = P.missions.find(x => x.id === id); if (m && confirm('Abandon this contract?')) abandon(m); };
acts.plot = v => { P.routeTo = +v; msgs = [`Route plotted to ${galaxy()[+v].name}.`]; };
let saveText = '';
acts.savenow = () => { save(); msgs = [t('menu.saved')]; };
acts.savemanual = () => { saveManual().then(ok => { msgs = [ok ? t('menu.savedManual') : t('menu.saveManualFailed')]; refresh(true); }); };
acts.loadmanual = () => {
  if (!confirm(t('menu.loadManualConfirm'))) return;
  loadManual().then(p => { if (!p) { msgs = [t('menu.manualEmpty')]; refresh(true); } else { save(); location.reload(); } });
};
acts.quality = q => { setQuality(q as any, (() => { try { return localStorage; } catch { return null; } })()); msgs = []; };
acts.exportsave = () => { const m = saveManager(); saveText = m ? m.exportString(P) : ''; msgs = m ? [t('menu.exportNote')] : [t('menu.savingUnavailable')]; };
acts.copysave = () => { const b = document.getElementById('savebox') as HTMLTextAreaElement | null; if (b) { b.select(); navigator.clipboard?.writeText(b.value).catch(() => { }); } };
acts.importsave = () => {
  const m = saveManager(); const box = document.getElementById('impbox') as HTMLTextAreaElement | null; if (!m || !box) return;
  const r = m.importString(box.value);
  if ('error' in r) { msgs = [r.error]; return; }
  if (!confirm(t('menu.importConfirm', { name: r.player.name }))) return;
  setPlayer(r.player); save(); saveManual().finally(() => location.reload());
};
acts.quit = () => { save(); location.reload(); };

// ------------------------------------------------------------------ system map

export function systemScreen() { open(systemRender); }
/** Faction war (8.4): the owner's hold on a system, 0..100, with the original owner when it has changed hands. */
function controlRow(id: number): string {
  const owner = systemOwner(id), c = controlOf(id, owner), orig = galaxy()[id].faction;
  if (owner === 'none') return '';
  const col = FACTION[owner] ? hex(FACTION[owner].color) : '#566070';
  return `<div class="row"><span>Control</span>${bar(c / 100, col)}<b>${Math.round(c)}%</b></div>${orig !== owner ? `<div class="row"><span>Formerly held by</span>${facTag(orig)}</div>` : ''}`;
}
function systemRender(): string {
  const w = app.world, det = w.det, p = w.player, sys = det.sys;
  const dist = (b: Body) => Math.hypot(b.x - p.x, b.z - p.z);
  const kindName = (b: Body) => b.kind === 'star' ? sys.star.cls : b.kind === 'station' ? STATION_TYPES[b.sub].name : b.kind === 'field' ? `Asteroid cluster (${b.sub})` : b.kind === 'derelict' ? 'Derelict' : PLANET_TYPES[b.sub].name;
  const rowFor = (b: Body, indent: boolean) => `<div class="card site ${indent ? 'ind' : ''} ${w.nav === b ? 'sel' : ''}"><div><b>${b.name}</b> ${b.sites.some(s => s.faction !== 'none') ? facTag(b.faction) : ''}<div class="dim">${kindName(b)} · ${fmt(dist(b))} u${b.sites.length ? ' · ' + b.sites.filter(s => s.kind !== 'wild').map(s => SITE_KIND[s.kind]).filter((v, i, a) => a.indexOf(v) === i).join(', ') : ''}</div></div>${b.kind === 'star' ? '' : btn('Set course', 'course', b.idx, 'sm pri')}</div>`;
  let h = `<div class="card"><div class="row"><span>Star</span><b>${sys.star.cls}</b></div><div class="row"><span>Controlled by</span>${facTag(systemOwner(sys.id))}</div>${controlRow(sys.id)}${sys.minors.length ? `<div class="row"><span>Local groups</span><span>${sys.minors.map(facTag).join(' ')}</span></div>` : ''}<div class="row"><span>Threat</span>${bar(sys.danger, sys.danger > 0.6 ? '#e04040' : sys.danger > 0.3 ? '#e0a040' : '#50c070')}</div><div class="row"><span>Ships on scope</span><b>${w.ships.length - 1}</b></div></div>`;
  for (const b of det.bodies) { if (b.parent >= 0) continue; if (b.kind === 'star') continue; h += rowFor(b, false); for (const c of det.bodies) if (c.parent === b.idx) h += rowFor(c, true); }
  return frame(`${sys.name} system`, 'Setting a course engages the autopilot, which uses cruise drive on long legs.', h, btn('Close', 'close', '', 'big'));
}
acts.course = i => { const w = app.world; w.nav = w.det.bodies[+i]; w.autopilot = true; close(); app.toast(`Autopilot: ${w.nav.name}`); };

// ------------------------------------------------------------------ galaxy map

let gsel = -1; const gv = { x: 0, y: 0, k: 0.55, init: false };
export function galaxyScreen() { gsel = P.routeTo ?? P.sys; if (!gv.init) { gv.x = galaxy()[P.sys].x; gv.y = galaxy()[P.sys].y; gv.init = true; } open(galaxyRender, galaxyDraw); }
function galaxyRender(): string {
  const g = galaxy(); const s = g[gsel]; const seen = P.visited.includes(s.id);
  const known = seen || s.links.some(l => P.visited.includes(l));
  const r = s.id === P.sys ? [] : route(P.sys, s.id);
  const fuel = r.length * app.world.jumpCost();
  const info = `<div class="ginfo"><div><b>${s.name}</b> ${facTag(systemOwner(s.id))} ${s.capital ? '<span class="tag">Capital</span>' : ''}${known ? `<span class="tag">Control ${Math.round(controlOf(s.id, systemOwner(s.id)))}%</span>` : ''}
    <div class="dim">${known ? `${s.star.cls} · tech ${s.tech} · threat ${s.danger > 0.6 ? 'high' : s.danger > 0.3 ? 'moderate' : 'low'}${seen ? ' · visited' : ''}` : 'Unexplored'}</div>
    <div class="dim">${s.id === P.sys ? 'You are here' : `${r.length} jump${r.length === 1 ? '' : 's'} · ${fuel.toFixed(1)} fuel (you have ${P.fuel.toFixed(1)})`}</div></div>
    <div class="col r">${btn(P.routeTo === s.id ? 'Route set' : 'Plot route', 'plot', s.id, 'sm pri', s.id === P.sys || P.routeTo === s.id ? ' ' : '')}${btn('−', 'gz', '0.7', 'sm') + btn('+', 'gz', '1.4', 'sm')}</div></div>`;
  return `<div class="panel"><header><div><h1>Galaxy map</h1><div class="sub">Drag to pan. Tap a system to select it.</div></div><div class="cred">Day ${P.day}</div></header><div class="mapwrap"><canvas id="gmap"></canvas></div>${info}<footer>${btn('Close', 'close', '', 'big')}</footer></div>`;
}
acts.gz = v => { gv.k = clamp(gv.k * +v, 0.25, 3); };
function galaxyDraw() {
  const c = document.getElementById('gmap') as HTMLCanvasElement; if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1); const W = c.clientWidth, H = c.clientHeight; c.width = W * dpr; c.height = H * dpr;
  const x = c.getContext('2d')!; x.scale(dpr, dpr);
  const g = galaxy(); const tx = (s: { x: number }) => (s.x - gv.x) * gv.k + W / 2, ty = (s: { y: number }) => (s.y - gv.y) * gv.k + H / 2;
  const draw = () => {
    x.fillStyle = '#04060c'; x.fillRect(0, 0, W, H);
    const rt = P.routeTo !== null && P.routeTo !== P.sys ? [P.sys, ...route(P.sys, P.routeTo)] : [];
    x.lineWidth = 1;
    for (const s of g) for (const l of s.links) if (l > s.id) { x.strokeStyle = 'rgba(120,150,200,0.22)'; x.beginPath(); x.moveTo(tx(s), ty(s)); x.lineTo(tx(g[l]), ty(g[l])); x.stroke(); }
    x.strokeStyle = '#40e0ff'; x.lineWidth = 2.5; x.beginPath(); rt.forEach((id, i) => i ? x.lineTo(tx(g[id]), ty(g[id])) : x.moveTo(tx(g[id]), ty(g[id]))); x.stroke();
    const dests = new Set(P.missions.map(m => m.destSys));
    x.font = '11px system-ui'; x.textAlign = 'center';
    for (const s of g) {
      const px = tx(s), py = ty(s); if (px < -40 || py < -40 || px > W + 40 || py > H + 40) continue;
      const owner = systemOwner(s.id), col = FACTION[owner] ? hex(FACTION[owner].color) : '#566070';
      x.fillStyle = col; x.globalAlpha = P.visited.includes(s.id) ? 1 : 0.55; x.beginPath(); x.arc(px, py, s.capital ? 6 : 4, 0, 7); x.fill(); x.globalAlpha = 1;
      if (FACTION[owner]) { const c = controlOf(s.id, owner); if (c < 100) { x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c / 100); x.stroke(); } } // war: control below 100% shows as a partial ring
      if (dests.has(s.id)) { x.strokeStyle = '#ffd24a'; x.lineWidth = 2; x.strokeRect(px - 8, py - 8, 16, 16); }
      if (s.id === P.sys) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 10, 0, 7); x.stroke(); }
      if (s.id === gsel) { x.strokeStyle = '#40e0ff'; x.lineWidth = 1.5; x.beginPath(); x.arc(px, py, 14, 0, 7); x.stroke(); }
      if (gv.k > 0.45 || s.capital || s.id === gsel || s.id === P.sys) { x.fillStyle = s.id === gsel ? '#fff' : 'rgba(200,215,240,0.75)'; x.fillText(s.name, px, py - 12); }
    }
  };
  draw();
  let down: { x: number; y: number; ox: number; oy: number; moved: boolean } | null = null;
  c.onpointerdown = e => { down = { x: e.clientX, y: e.clientY, ox: gv.x, oy: gv.y, moved: false }; c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 8) down.moved = true; gv.x = down.ox - dx / gv.k; gv.y = down.oy - dy / gv.k; draw(); };
  c.onpointerup = e => {
    if (down && !down.moved) {
      const r = c.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; let best = -1, bd = 30 * 30;
      for (const s of g) { const d = (tx(s) - mx) ** 2 + (ty(s) - my) ** 2; if (d < bd) { bd = d; best = s.id; } }
      if (best >= 0) { gsel = best; down = null; refresh(); return; }
    }
    down = null;
  };
  c.onwheel = e => { e.preventDefault(); gv.k = clamp(gv.k * (e.deltaY < 0 ? 1.15 : 0.87), 0.25, 3); draw(); };
}
void (0 as unknown as Sys);
