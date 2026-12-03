// Full-screen interfaces: orbit, landing sites, stations, market, outfitter, shipyard, missions, maps, ship menu.
import { app } from './app';
import { WEAPONS, AMMO, MANUFACTURERS } from '../content';
import { WEAPON_MODULE_PREFIX } from '../content/data/weaponModules';
import { FACTION, YARD_VARIANTS, MAKER_MODULES, FACTIONS, COMMODITIES, COMMODITY, MODULES, MODULE, SHIPS, SHIP, ECON, SLOT_NAME, Slot, ModuleDef, ShipDef, autoFit, RANKS } from '../content/tables';
import {
  Batch, DOT_K, ICON_K, LabelGrid, beginRedraw, buildNext, clearWanted, darkInView, detailAlpha, drawOverview, facCol, haloText, labelAlpha, laneStyle, lodOf, markRadius, posX, posY,
  sectorAtScreen, smooth, systemMix, textWidth, visibleSectors, wantSector, wantedSectors, zoomIntoSector, zoomRange,
} from './galaxyLod';
import { GALAXY_SIZES, LEGACY_SIZE, SIZE_LABEL, galaxySize, isScaled, sectorBuilt, sectorOf, sectorSystems } from '../sim/game/galaxyScale';
import { Body, Site, galaxy, systemDetail, price, stock, PLANET_TYPES, STATION_TYPES, allSites, route, Sys } from '../sim/game/galaxy';
import { starOf } from '../sim/game/starView';
import { P, stats, computeStats, cargoUsed, cargoFree, addCargo, removeCargo, rep, repLabel, adjustRep, addCredits, installBlock, slotsUsed, shipValue, flagCrewFx, hasIllegal, logLine, paxUsed, cleanName, shipQuote, buyShip, unfitBlock, skimPass, skimEfficiency, callRescue, strandedFuel } from '../sim/game/state';
import { save, hasSave, wipeSave, saveManual, loadManual, saveManager } from '../save/store';
import { setPlayer } from '../sim/game/state';
import { bus } from '../core/events';
import { t } from '../core/i18n';
import { QUALITIES, getQuality, setQuality } from '../core/quality';
import { resetHudLayout } from './layout/manager';
import { surveyValue, bankSurvey, buyCommodity, sellCommodity, repairHull, refuelShip, sellData, refine, installModule, payLandingFee, customsCheck } from '../sim/game/economy';
import { genScan, wantsScan } from '../sim/game/missionGen';
import { offers, accept, abandon, acceptBlock, arriveAt, finish, jumpsTo, missionPay } from '../sim/game/missions';
import { EVENTS, choiceBlock } from '../content/events';
import { nextChain, startChain, chooseChain, chainView, OutcomeReport, ChainView } from '../sim/game/chains';
import { exploreWhere, startExpedition } from '../sim/game/expedition';
import { activeMissions, campaignExpedition, expeditionChain, expeditionOpen, objectiveView } from '../sim/game/campaign';
import type { GameEvent, Outcome } from '../content/schema';
import { systemOwner, controlOf } from '../sim/game/war';
import { coverageOf, bandOf, bandOfSystem, coverageText, BAND_COLOUR, BAND_LABEL } from '../sim/game/patrol';
import { PATROL } from '../content/data/patrol';
import { legalStatus, payFine, bribe, buyFakeTransponder, startCustomsScan, resolveCustomsScan, CustomsScan, ScanOption } from '../sim/game/law';
import { newsFor } from '../sim/game/news';
import { insureShip, deathPayout, settleInsurance } from '../sim/game/insurance';
import { syncWorld } from '../sim/game/worldTick';
import { candidates, hire, dismiss, hireBlock, repairWingman, repairCost, hullMaxOf, maxFleetNow, xpForLevel } from '../sim/game/fleet';
import { ORDER_LABEL } from './fleetHud';
import { portraitSvg } from './portraits';
import { RNG, cr, fmt, hex, hashStr, clamp, esc } from '../core/util';
import { btn, bar, facTag, accentOf, tabIcon } from './widgets';
import { marketView, noteMarketVisit } from './market';
import { outfitView, modInfo, fitSummary } from './outfitter';
import { storageView } from './storagePanel';
import { crewView } from './crewPanel';
import { jobsTab, jobsBadge, initJobsActs } from './jobsPanel';
import { initInterstellarActs, interstellarActive, interstellarRender, selectDestination, tickInterstellar } from './interstellarPanel';
import { knownDarkSystems, lyBetween, placeOf, type PlaceRef } from '../sim/game/interstellar';
import { pilotMarks } from '../sim/game/mapNotable';
import { LY } from '../content/data/interstellar';
import { fmtLy } from './interstellarModel';
import { settleJobs } from '../sim/game/jobs';
import { assetsView } from './assetsPanel';
import { initHoldingsActs } from './holdingsActs';
import { claimCard, holdingView } from './basesPanel';
import { facilitiesText } from './holdingSteps';
import { initBasesActs } from './basesActs';
import { initGatewayActs } from './gatewayActs';
import { holdingAtBody, holdingOfSite, isOrbitalSite } from '../sim/game/bases';
import { shipyardView, syncTurntable, disposeTurntable } from './shipyard';
import { rankCard, skillsView, standingView, unlockList } from './progressView';
import { repTier, REP_TIER_NAME } from '../sim/progression';
import { engageRoute, cancelRoute } from './routeAuto';
import { beginTalk, endTalk, pick, talkScreen, campaignBoard, campaignLog, giveUp } from './dialoguePanel';
import { codexTab, newCodexCount, openCodex } from './codexPanel';
import { frontierTab, frontierAct } from './frontierPanel';
import { rangeText } from '../sim/game/sensors';
import { surveyFirsts } from '../sim/game/exploration';
import { bodySizeRows } from '../sim/game/bodySize';
import { hailScreen, spare } from './rivalHail';
import { boardingScreen, boardPick, beginBoardingCard } from './boardingPanel';
import type { BoardingEncounter } from '../sim/game/boarding';
import type { Hail } from './storyModel';
import { planRoute, reachable, bestMargin } from './routeModel';
import { event as tutEvent, hintTab, mentorBanner, tutorialOffers, tutorialBlock, acceptTutorial, showTip, setTips } from './tutorial/runtime';
import { KM_PER_GU, hudDistance } from '../sim/game/scale';
import { boundaryRows } from './systemChart';
import { drawSystemMap3d, initSystemMapActs, systemMapCard } from './systemMap3d';
import { beltEntries, navPointGu } from '../sim/game/navPoints';
import { galaxyNow } from '../sim/game/clock';
import { mapLandmarks } from '../sim/game/galaxyScale';
import { gameDay, deadlineText } from '../sim/clock';
import { mapRevealed } from '../sim/game/devFlags';
import { cheatsEnabled, versionTap, setCheatsEnabled } from '../sim/game/cheats';
import { cheatBody, cheatTabs, registerCheatActs } from './cheatPanel';
import { APP_VERSION } from '../core/version';
import { siteTabs } from './siteTabs';

const ov = () => document.getElementById('overlay')!;
let render: (() => string) | null = null;
let after: (() => void) | null = null;
const acts: Record<string, (arg: string) => void> = {};

export function isOpen() { return !!render; }
let mapOpen = false;
function openMap(fn: () => string, post?: () => void) { open(fn, post ?? null); if (!mapOpen) { mapOpen = true; bus.emit('mapToggled', { open: true }); } }
function open(fn: () => string, post: (() => void) | null = null) {
  render = fn; after = post; if (app.world) app.world.paused = true;
  ov().classList.add('open'); refresh(true);
}
export function close() {
  if (mapOpen) { mapOpen = false; bus.emit('mapToggled', { open: false }); }
  render = null; after = null; disposeTurntable(); ov().classList.remove('open'); ov().innerHTML = '';
  if (app.world) { app.world.paused = interstellarActive(); app.world.input.fire = app.world.input.fire2 = false; }
}
let lastHtml = '';
function refresh(top = false) {
  if (!render) return;
  const sc = top ? 0 : (ov().querySelector('.body') as HTMLElement)?.scrollTop || 0;
  lastHtml = render(); ov().innerHTML = lastHtml;
  const b = ov().querySelector('.body') as HTMLElement; if (b) b.scrollTop = sc;
  if (after) after();
}
/** How long a press must be held to act on `data-lpv` instead of `data-v` (buy or sell the maximum). */
export const LONG_PRESS_MS = 450;
function runAct(el: HTMLElement, v: string) {
  const fn = acts[el.dataset.a!]; if (!fn) return;
  const before = render;
  fn(v);
  if (render && render === before) refresh(); // same screen: keep the scroll position
}
export function initPanels() {
  const o = ov(); let press: { timer: number } | null = null, swallow = false;
  const clear = () => { if (press) clearTimeout(press.timer); press = null; setTimeout(() => { swallow = false; }, 0); };
  o.addEventListener('pointerdown', e => {
    const el = (e.target as HTMLElement).closest('[data-lpv]') as HTMLElement | null; if (!el || el.hasAttribute('disabled')) return;
    press = { timer: window.setTimeout(() => { press = null; swallow = true; el.classList.add('lp'); runAct(el, el.dataset.lpv!); }, LONG_PRESS_MS) };
  });
  o.addEventListener('pointerup', clear); o.addEventListener('pointercancel', clear); o.addEventListener('pointerleave', clear);
  o.addEventListener('contextmenu', e => { if ((e.target as HTMLElement).closest('[data-lpv]')) e.preventDefault(); });
  o.addEventListener('click', e => {
    if (swallow) { swallow = false; return; } // the long press already acted
    const el = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
    if (!el || el.hasAttribute('disabled')) return;
    runAct(el, el.dataset.v || '');
  });
  // SVG slot nodes are role=button: Enter and Space press them like a button.
  o.addEventListener('keydown', e => {
    const el = (e.target as Element).closest?.('[role="button"][data-a]') as HTMLElement | null;
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); runAct(el, el.dataset.v || ''); }
  });
}

const frame = (title: string, sub: string, body: string, foot: string, tabs = '', accent = '') =>
  `<div class="panel"${accent ? ` style="--fac:${accent}"` : ''}><header><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="cred">${cr(P.credits)}<small>Hold ${cargoUsed()}/${stats().cargo} t · Fuel ${P.fuel.toFixed(1)}/${stats().fuelMax}</small></div></header>${tabs}<div class="body">${body}</div><footer>${foot}</footer></div>`;

// ------------------------------------------------------------------ title

let titleSize: number = LEGACY_SIZE;
export function titleScreen() {
  const sizes = () => `<div class="gopts" role="group" aria-label="${t('title.size')}">${GALAXY_SIZES.map(n => `<button class="tg${titleSize === n ? ' on' : ''}" data-a="gsize" data-v="${n}" aria-pressed="${titleSize === n}">${SIZE_LABEL[n]} ${n.toLocaleString('en-US')}</button>`).join('')}</div>`;
  render = () => `<div class="panel title"><div class="logo">DRIFTLINE</div><p class="tagline">${t('title.tagline', { n: titleSize.toLocaleString('en-US') })}</p>${sizes()}
    <div class="col">${hasSave() ? btn(t('title.continue'), 'continue', '', 'big') : ''}
    <input id="pname" maxlength="18" placeholder="${t('title.namePlaceholder')}" value="Pilot">${btn(t('title.new'), 'new', '', hasSave() ? '' : 'big')}${btn(t('tut.skip'), 'newskip', '', 'sm')}</div>
    <p class="hint">${t('title.hint')}</p></div>`;
  ov().classList.add('open'); ov().innerHTML = render();
}
acts.continue = () => { render = null; ov().classList.remove('open'); ov().innerHTML = ''; app.startGame(null); };
const newGame = (skip: boolean) => {
  const name = cleanName((document.getElementById('pname') as HTMLInputElement)?.value);
  if (hasSave() && !confirm(t('title.confirmNew'))) return;
  wipeSave(); render = null; ov().classList.remove('open'); ov().innerHTML = ''; app.startGame(name, skip, titleSize);
};
acts.gsize = v => { titleSize = +v; };
acts.new = () => newGame(false);
acts.newskip = () => newGame(true);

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
  const surface = !isOrbitalSite(s);  // an orbital station docks in orbit: the host's heat and gravity do not reach it
  if (surface && b.hot && !st.heat) return 'Needs Thermal Plating';
  if (surface && b.grav > 1.6 && !st.grav && b.kind !== 'station') return 'Needs Lift Compensator';
  if (FACTION[s.faction] && rep(s.faction) < s.minRep) return s.minRep > 0 ? 'Restricted: standing too low' : 'Landing denied: hostile';
  return '';
}

/** Why the player may not dock at this station body right now, or '' (the interior button asks too: you cannot walk in where you cannot dock). */
export function dockBlock(b: Body): string { const s = b.sites[0]; return b.kind === 'station' && s ? landBlock(b, s) : 'Nothing to dock at.'; }
/** Open the station screen of a docked station body on one tab, as the interiors do from an interactive point (ISL-186).
 *  `arrive`: the full landing (customs, arrival news, deliveries); false when the player is already docked and just walked to another counter. */
export function openSiteTab(b: Body, tabName: string, arrive: boolean): boolean {
  const s = b.sites[0]; if (b.kind !== 'station' || !s || dockBlock(b)) return false;
  body = b; if (arrive) land(s, tabName); else { site = s; tab = tabName; msgs = []; open(siteScreen, siteAfter); }
  return true;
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
    ${bodySizeRows(b).map(r => `<div class="row"><span>${r.label}</span><b>${r.value}</b></div>`).join('')}
    ${b.kind !== 'derelict' ? `<div class="row"><span>Gravity</span><b>${giant ? 'Crushing' : b.grav.toFixed(2) + ' g'}${b.grav > 1.6 && !giant ? ' (high)' : ''}</b></div>` : ''}
    ${b.hot ? '<div class="row"><span>Hazard</span><b class="warn">Extreme heat</b></div>' : ''}
    <div class="row"><span>Claimed by</span>${facTag(b.faction)}</div></div>`;
  if (b.kind !== 'derelict') h += `<div class="card"><h3>Deposits</h3>${resList(b)}</div>`;
  h += '</div>';
  h += msgs.map(m => `<p class="msg">${m}</p>`).join('');
  h += '<div class="card"><h3>Orbital operations</h3><div class="btns">';
  if (b.kind !== 'derelict') h += btn(P.scanned[b.id] ? 'Surveyed' : 'Run survey scan', 'scan', '', '', P.scanned[b.id] ? ' ' : st.scan ? '' : 'Needs Survey Scanner');
  if (b.kind !== 'derelict' && P.scanned[b.id] && wantsScan(b.id)) h += btn('Log scan for contract', 'genscan', '', 'pri', st.scan ? '' : 'Needs Survey Scanner');
  if (giant) h += btn('Skim the atmosphere', 'skim', '', '', st.scoop ? (P.fuel >= st.fuelMax && cargoFree() <= 0 ? 'Tanks and hold full' : '') : 'Needs Fuel Scoop');
  if (b.kind === 'field') h += btn('Anchor and core-drill', 'drill', '', '', st.drill ? (cargoFree() <= 0 ? 'Hold full' : '') : 'Needs Core Drill');
  if (b.kind === 'derelict') h += btn((P.looted[b.id] || 0) >= 2 && !expeditionOpen('derelict') ? 'Picked clean' : 'Board the derelict', 'explore', b.id, 'pri', (P.looted[b.id] || 0) >= 2 && !expeditionOpen('derelict') ? ' ' : '');
  h += '</div></div>';
  if (b.kind === 'planet' || b.kind === 'moon' || b.kind === 'field') h += claimCard(b, 'orbit', holdingAtBody(b.id) ? landBlock(b, b.sites.find(x => x.holding) ?? b.sites[0]) : '');
  if (b.sites.length) {
    h += '<h3>Landing sites</h3>';
    for (const s of b.sites) {
      const blk = landBlock(b, s);
      const svc = s.services.map(x => SVC[x]).join(' · ');
      h += `<div class="card site"><div><b>${s.name}</b> ${s.holding ? '<span class="tag good">Yours</span>' : s.faction !== 'none' ? facTag(s.faction) : ''}<div class="dim">${SITE_KIND[s.kind]}${s.services.includes('market') ? ' · ' + ECON[s.econ].name : ''}</div><div class="dim">${svc}</div></div>${btn(s.fee ? `Land · ${s.fee} cr` : 'Land', 'land', s.id, 'pri', blk)}</div>`;
    }
  } else if (giant) h += '<p class="dim">No surface. Look for stations in orbit.</p>';
  return frame(b.name, kind, h, btn('Break orbit', 'close', '', 'big'));
}
const SVC = new Proxy({} as Record<string, string>, { get: (_, k) => t('svc.' + String(k)) });
const SITE_KIND = new Proxy({} as Record<string, string>, { get: (_, k) => t('site.kind.' + String(k)) });

acts.close = () => { save(); close(); };
acts.scan = () => {
  const b = body; const val = surveyValue(b);
  const firsts = surveyFirsts(b, val); // cartographer bonuses for firsts (ISL-60); before the scan is recorded
  bankSurvey(b, val + firsts.bonus);
  bus.emit('scannerPing', { x: app.world.player.x, z: app.world.player.z });
  msgs = [`Survey complete. Data worth about ${cr(val)} to a cartographer.`, ...firsts.lines];
  for (const m of P.missions) if (m.type === 'survey' && m.bodyId === b.id && !m.done) { m.done = true; msgs.push(finish(m)); }
  msgs.push(...genScan(b.id));
};
/** A generated contract that wants a scan of a body already surveyed: log it without banking the data twice (ISL-144). */
acts.genscan = () => { msgs = genScan(body.id); };
acts.skim = () => {
  bus.emit('skimStarted', {});
  const st = stats(); const out = skimPass(st, body.id, new RNG(Date.now())); syncWorld();
  app.world.player.hull = P.hull;
  const dry = skimEfficiency(body.id) <= 0 && !out.helium ? ' The upper atmosphere is stripped of Helium-3 for now.' : '';
  msgs = [`Skimming pass complete: +${out.fuel.toFixed(1)} fuel${out.helium ? `, +${out.helium} t Helium-3` : ''}${out.dmg ? `. Atmospheric heating cost ${out.dmg} hull.` : '.'}${dry}`];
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
  P.depleted['d' + key] = runs + 1; syncWorld();
  msgs = [got.length ? `Drilling yields ${got.join(', ')}.${eff < 0.5 ? ' The deposit is thinning out.' : ''}` : 'The bore comes up empty.'];
};
acts.land = (id: string) => {
  const s = body.sites.find(x => x.id === id); if (s) { land(s); return; }
  // An orbit holding is a station in space (ISL-120), not a site on this body: set course for it instead.
  const w = app.world, st = w.det.bodies.find(b => b.sites.some(x => x.id === id && x.holding));
  if (st) { w.nav = st; w.autopilot = true; close(); app.toast(`Autopilot: ${st.name}`); }
};

function land(s: Site, startTab = 'overview') {
  site = s; tab = startTab; msgs = [];
  const p = app.world.player; p.vx = p.vz = 0; app.world.refuel();
  if (s.fee) payLandingFee(s.fee);
  bus.emit('docked', { stationId: s.id });
  scan = startCustomsScan(s, new RNG(`${s.id}|scan|${gameDay()}|${P.kills}|${Math.round(P.credits)}`).next()); chase = '';
  if (scan.scanned) { showTip({ customs: true }); if (!scan.options.length) { msgs.push(scan.text); scan = null; } } // else the scan card takes over until resolved
  else { scan = null; const customs = customsCheck(s, Math.random()); if (customs) { msgs.push(customs); showTip({ customs: true }); } } // law module not scanning: the old check
  if (s.kind === 'ruins') showTip({ ruins: true });
  msgs.push(...arriveAt(s));
  logLine(`Landed at ${s.name}, ${galaxy()[s.sysId].name}`);
  noteMarketVisit(s);
  save();
  open(siteScreen, siteAfter);
}

// ------------------------------------------------------------------ site screen

function siteScreen(): string {
  const s = site; const mine = holdingOfSite(s.id); const tabsAvail: string[] = siteTabs(s.services, mine ? (mine.kind === 'station' ? 'station' : 'outpost') : null);
  const names = new Proxy({} as Record<string, string>, { get: (_, k) => t('site.tab.' + String(k)) });
  const hint = hintTab();
  const tabs = `<nav class="tabs">${tabsAvail.map(t => `<button class="${t === tab ? 'on' : ''}${t === hint && t !== tab ? ' hint' : ''}" data-a="tab" data-v="${t}">${tabIcon(t)}<span>${names[t]}</span></button>`).join('')}</nav>`;
  const fn: Record<string, () => string> = { overview: tOverview, services: tServices, market: () => marketView(s), outfit: () => outfitView(s, slotTab), shipyard: tShipyard, missions: tMissions, bar: tBar, explore: tExplore, storage: () => storageView(s), crew: () => crewView(s), base: () => holdingView(s) };
  const sys = galaxy()[s.sysId];
  return frame(s.name, `${SITE_KIND[s.kind]} · ${body.name} · ${sys.name} · Day ${gameDay()}`, mentorBanner(s) + branchCards(s) + msgs.map(m => `<p class="msg">${m}</p>`).join('') + scanCard() + fn[tab](), enterButton() + btn(t('site.depart'), 'depart', '', 'big', scan ? 'Resolve the customs scan first' : ''), tabs, accentOf(s.faction));
}
/** Walk into the station you are docked at (ISL-186). Not offered when this screen was opened from inside the interior: Depart returns there. */
function enterButton(): string {
  if (body.kind !== 'station' || document.body.classList.contains('interior')) return '';
  return btn(t('site.enter'), 'enterstation', '', 'big', scan ? 'Resolve the customs scan first' : '');
}
acts.enterstation = () => {
  if (scan) return;
  save(); disposeTurntable(); close(); // leaving through the door, not the launch bay: no police chase, the ship stays docked
  import('../interior').then(m => { if (!m.enterInterior(app.world, 'station')) app.toast(m.stationBlock(app.world) ?? ''); });
};
/** After each render of the station screen: keep the shipyard turntable alive on its tab and free it everywhere else. */
function siteAfter() { if (tab === 'shipyard') syncTurntable(yardPreview, site); else disposeTurntable(); }
let yardPreview: ShipDef | null = null;
acts.tab = t => { tab = t; msgs = []; refresh(true); };
acts.depart = () => {
  const st = stats();
  if (st.powerFree < 0) { msgs = ['Reactor output is below demand. Remove a module or add power before launch.']; return; }
  save(); disposeTurntable();
  if (chase) { app.world.arena.summonPolice(chase); chase = ''; app.toast('Police are on your tail'); }
  if (body.kind === 'station') close(); else { msgs = []; open(orbitScreen); }
};

function tOverview(): string {
  const s = site; const f = FACTION[s.faction], mine = holdingOfSite(s.id);
  return `<p>${s.desc}</p><div class="card">
    ${mine ? '<div class="row"><span>Owner</span><span class="tag good">You</span></div>' : `<div class="row"><span>Authority</span>${facTag(s.faction)}</div>`}
    ${f ? `<div class="row"><span>Your standing</span><b>${REP_TIER_NAME[repTier(rep(s.faction))]} (${Math.round(rep(s.faction))})</b></div><div class="chipsrow">${unlockList(s.faction, repTier(rep(s.faction))).map(x => `<span class="chip good">${esc(x)}</span>`).join('')}</div>` : ''}
    ${s.services.includes('market') ? `<div class="row"><span>Economy</span><b>${ECON[s.econ].name}</b></div><div class="row"><span>Exports</span><b>${ECON[s.econ].out.map(c => COMMODITY[c].name).join(', ')}</b></div><div class="row"><span>Pays extra for</span><b>${ECON[s.econ].in.map(c => COMMODITY[c].name).join(', ')}</b></div>` : ''}
    <div class="row"><span>Tech level</span><b>${s.tech}</b></div>
    <div class="row"><span>Facilities</span><b>${mine ? esc(facilitiesText(mine)) : s.services.map(x => SVC[x]).join(', ')}</b></div></div>
    ${f ? `<p class="dim">${f.desc}</p>` : ''}${s.kind === 'wild' ? claimCard(body, 'ground', holdingAtBody(body.id) ? landBlock(body, body.sites.find(x => x.holding) ?? s) : '') : ''}${legalCard()}${insuranceCard()}${newsCard()}`;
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
  const r = resolveCustomsScan(v as ScanOption, new RNG(`${site.id}|scanpick|${gameDay()}|${v}|${Math.round(P.credits)}`).next());
  msgs = [r.text]; if (r.hostile) chase = site.faction; scan = null; app.world.arena.syncWingmen();
};

/** Legal standing with the site's authority (8.5): status, bounty, and the ways to clear it. */
function legalCard(): string {
  const f = site.faction; if (!FACTION[f] || FACTION[f].pirate) return '';
  const st = legalStatus(f), bounty = P.bounty[f] || 0, fake = P.fakeUntil > gameDay();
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
  const items = newsFor(site.sysId).filter(n => n.day >= gameDay() - 7).slice(0, 6);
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

// market: see market.ts
acts.buy = v => { const [id, q] = v.split('|'); const err = buyCommodity(site, id, +q); msgs = err ? [err] : []; if (!err) tutEvent('bought'); };
acts.sell = v => { const [id, q] = v.split('|'); if ((P.cargo[id] || 0) <= 0 || +q <= 0) return; sellCommodity(site, id, +q); msgs = []; tutEvent('sold'); };

// outfitter: see outfitter.ts
acts.slot = v => { slotTab = v as Slot; };
acts.fit = id => { if (!installModule(id)) return; app.world.refit(); msgs = []; };
// unfit, sellfit, storage, crew and assets actions: see holdingsActs.ts (unfit now moves the module to storage; selling is explicit)
initBasesActs(acts, { site: () => site, body: () => body, say: m => { msgs = [m]; }, save, refresh: () => { systemDetail(body.sysId); site = body.sites.find(x => x.id === site?.id) ?? site; } });
initGatewayActs(acts, { say: m => { msgs = [m]; }, save, refresh: () => { systemDetail(body.sysId); site = body.sites.find(x => x.id === site?.id) ?? site; }, arrived: from => { app.world.load(P.sys, from); close(); app.toast(`Through the gate: ${galaxy()[P.sys].name}`); } });
initJobsActs(acts, { say: m => { msgs = m ? [m] : []; }, save, hullChanged: () => { if (app.world) app.world.player.hull = P.hull; } });
initHoldingsActs(acts, { site: () => site, say: m => { msgs = [m]; }, refit: () => app.world.refit(), wingsChanged: () => crewChanged(), save });

// shipyard: see shipyard.ts
function tShipyard(): string { const y = shipyardView(site, yardPreview?.id ?? null); yardPreview = y.preview; return y.html; }
acts.yprev = id => { yardPreview = SHIP[id] ?? yardPreview; };
acts.buyship = id => {
  const d = SHIP[id];
  if (!confirm(`Trade in your ${SHIP[P.ship].name} for the ${d.name}?`)) return;
  const r = buyShip(id, site.tech); msgs = [r.msg];
  if (r.ok) { app.world.refit(); save(); }
};

// missions
/** Steps of a generated contract: done ones struck through, the current one marked (ISL-144). */
function genSteps(m: ReturnType<typeof offers>[0]): string {
  const g = m.gen; if (!g) return '';
  const steps = g.steps.map((s, i) => `<li class="${i < g.at ? 'dim' : i === g.at ? 'cur' : ''}">${i < g.at ? '✓ ' : i === g.at ? '▶ ' : ''}${s.txt}</li>`).join('');
  const arc = g.arc ? `<div class="dim">Thread: part ${g.arc.n} of ${g.arc.of}</div>` : '';
  return `<div class="dim">${g.role} ${g.patron}${g.c.length ? ' · ' + g.c.join(', ') : ''}</div>${arc}<ol class="steps">${steps}</ol>`;
}
function missionCard(m: ReturnType<typeof offers>[0], foot: string): string {
  const j = jumpsTo(m.destSys);
  return `<div class="card site"><div><b>${m.title}</b> ${facTag(m.faction)}<div class="dim">${m.desc}</div>${genSteps(m)}<div class="dim">${m.destName} · ${j} jump${j === 1 ? '' : 's'} · ${deadlineText(m.deadline)}</div></div><div class="col r"><b class="pay">${cr(missionPay(m))}</b>${foot}</div></div>`;
}
const boardOffers = (s: Site) => [...tutorialOffers(s), ...offers(s)];
function branchCards(s: Site): string {
  const m = P.tut.mentor; if (!m || P.tut.step !== 'branch') return '';
  return `<h3>${t('tut.branch.title', { name: m.name })}</h3>` + P.tut.intro.map(x => missionCard(x, btn(t('tut.accept'), 'accept', x.id, 'sm pri', tutorialBlock(x)))).join('');
}
function tMissions(): string {
  const list = boardOffers(site); const intro = new Set(P.tut.intro.map(x => x.id));
  return campaignBoard() + (list.length ? list.map(m => (intro.has(m.id) && m === list.find(x => intro.has(x.id)) ? `<h3>${t('tut.introBoard')}</h3>` : '') + missionCard(m, btn('Accept', 'accept', m.id, 'sm pri', m.id.startsWith('tut|') ? tutorialBlock(m) : acceptBlock(m)))).join('') : '<p class="dim">The board is empty. New postings appear every few days.</p>')
    + (P.missions.length ? '<h3>Your contracts</h3>' + P.missions.map(m => missionCard(m, '')).join('') : '');
}
acts.accept = id => {
  const m = boardOffers(site).find(x => x.id === id); if (!m) return;
  const why = m.id.startsWith('tut|') ? acceptTutorial(m) : acceptBlock(m) || (accept(m), '');
  msgs = why ? [why] : [`Contract accepted: ${m.title}`];
};

// cantina
function tBar(): string {
  const s = site; const r = new RNG(`${s.id}|bar|${Math.floor(gameDay() / 3)}`);
  const tips: string[] = [];
  // A real trade tip computed from the economy.
  const here = stock(s).filter(c => !COMMODITY[c].illegal);
  let best = { gain: 0, text: '' };
  for (const n of galaxy()[s.sysId].links.concat(s.sysId)) for (const o of allSites(n)) {
    if (o.id === s.id || !o.services.includes('market')) continue;
    for (const c of here) { const gain = price(o, c, gameDay()) - price(s, c, gameDay()); if (gain > best.gain) best = { gain, text: `"${COMMODITY[c].name} is cheap here. ${o.name} in ${galaxy()[n].name} pays about ${fmt(gain)} more per tonne."` }; }
  }
  if (best.text) tips.push(best.text);
  const g = galaxy(); const near = g[s.sysId].links.map(l => g[l]);
  const wild = near.find(x => bandOf(coverageOf(x.id)) === 'lawless'); if (wild) tips.push(`"Stay sharp around ${wild.name}. Ships go in and the transponders stop."`);
  const ruins = near.concat(g[s.sysId]).find(x => systemDetail(x.id).bodies.some(b => b.sites.some(z => z.kind === 'ruins')));
  if (ruins) tips.push(`"There are old ruins somewhere in ${ruins.name}. The Covenant pays for anything carried out of them."`);
  tips.push(r.pick(['"A survey scanner pays for itself. Scan every rock you orbit and sell the data to a cartographer."', '"Gas giants are free fuel if you fit a scoop. Bring thermal plating or it costs you hull."',
    '"Crystal belts are where the money is. Lock a rock, use a mining laser, and bring a tractor beam."', '"The Hegemony and the Free Holds shoot each other on sight. Pick a side or stay off the border."',
    '"A core drill turns any dead moon into a pay cheque. Land on unclaimed ground and bore."']));
  return `<p>Low light, recycled air, and a dozen conversations that stop when you sit down and start again when you buy a round.</p>${tips.map(t => `<div class="card"><p>${t}</p></div>`).join('')}
    ${crewSection(s)}
    <div class="card site"><div><b>Buy a round</b><div class="dim">People here remember who is generous.</div></div>${btn('50 cr', 'round', '', 'sm', P.credits < 50 ? 'Broke' : (P.looted['bar' + s.id] === gameDay() ? 'Already did' : ''))}</div>`;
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
acts.round = () => { addCredits(-50); P.looted['bar' + site.id] = gameDay(); if (FACTION[site.faction]) adjustRep(site.faction, 0.5); msgs = ['The room warms to you a little.']; };

// expeditions
let ev: GameEvent | null = null; let evResult = ''; let evKey = '';
function exploreState(key: string, where: string) {
  const n = P.looted[key] || 0;
  const max = where === 'derelict' ? 2 : where === 'ruins' ? 3 : 99;
  const cool = where === 'wild' && P.looted[key + 'd'] && gameDay() - P.looted[key + 'd'] < 6;
  const open = expeditionOpen(where as 'derelict' | 'ruins' | 'wild'); // the campaign's own expedition is never locked out by earlier runs
  return { n, done: n >= max && !open, cool: !!cool && !open };
}
function tExplore(): string {
  const s = site; const stt = exploreState(s.id, s.kind); const st = stats();
  let h = `<p>${s.kind === 'ruins' ? 'The structures run deep. Each expedition goes further in, and there is only so much to find.' : 'Open country. Your crew can range out from the ship and see what is here.'}</p>`;
  h += `<div class="card site"><div><b>Mount an expedition</b><div class="dim">${stt.done ? 'This site has given up everything it had.' : stt.cool ? 'Your crew has covered this ground recently. Come back in a few days.' : s.kind === 'ruins' ? `Level ${stt.n + 1} of 3.` : 'Takes most of a day.'}</div></div>${btn('Go', 'explore', s.id, 'pri', stt.done || stt.cool ? ' ' : '')}</div>`;
  h += `<div class="card site"><div><b>Sink a bore</b><div class="dim">One day per run. ${Object.entries(body.res).filter(([k, v]) => v > 0.2 && k !== 'helium').map(([k]) => RES_NAME[k]).join(', ') || 'Poor ground'}.</div></div>${btn('Drill', 'drill', '', '', st.drill ? (cargoFree() <= 0 ? 'Hold full' : '') : 'Needs Core Drill')}</div>`;
  return h;
}
acts.explore = key => {
  const where = exploreWhere(body.kind, site?.kind);
  const n = P.looted[key] || 0; evResult = ''; evNote = ''; evKey = key; cv = null; cvDone = false; ev = null;
  // Event chains first (the one an expedition objective wants, else a chain already running, else the next offer); the one-step events after.
  cv = startExpedition(where); // a chain's own steps count toward a campaign expedition (campaign.ts), not the run
  if (!cv) { const pool = EVENTS.filter(e => e.where === where); ev = pool[(hashStr(key) + n) % pool.length]; expeditionRun(); }
  const back = render!;
  open(() => eventScreen(back));
};
/** One expedition run counts toward an active campaign expedition objective. */
function expeditionRun() { for (const m of campaignExpedition(P.sys)) { logLine(m); evNote += `<br><b class="pay">${m}</b>`; } }
let evNote = '';
const metCount = () => Object.values(P.story.obj).filter(o => o.met).length;
let cv: ChainView | null = null; let cvDone = false;
let evBack: () => string;
function outcomeHtml(o: OutcomeReport): string {
  const fx: string[] = [];
  if (o.credits) fx.push(`${o.credits >= 0 ? '+' : ''}${cr(o.credits)}`);
  if (o.cargo) fx.push(`+${o.cargo.got} t ${COMMODITY[o.cargo.id].name}${o.cargo.got < o.cargo.want ? ' (hold full)' : ''}`);
  if (o.hull) fx.push(`-${o.hull} hull`);
  if (o.data) fx.push(`+${cr(o.data)} of survey data`);
  if (o.rep) fx.push(`${FACTION[o.rep.faction].short} standing ${o.rep.delta > 0 ? '+' : ''}${o.rep.delta}`);
  if (o.fuel) fx.push(`+${o.fuel} fuel`);
  return o.text + (fx.length ? `<br><b class="pay">${fx.join(' · ')}</b>` : '');
}
function eventScreen(back: () => string): string {
  evBack = back;
  if (cv || cvDone) {
    const v = chainView(cv?.chain ?? '') ?? cv; let h = '';
    if (evResult) h += `<div class="card"><p class="story">${evResult}</p></div>`;
    if (!cvDone && v) h += `<p class="story">${v.text}</p><div class="col">` + v.choices.map(c => btn(c.label, 'cchoose', c.index, 'wide', c.available ? '' : ' ')).join('') + '</div>';
    return frame(v?.title ?? 'Expedition', body?.name ?? 'Developer menu', h, cvDone ? btn('Continue', 'evdone', '', 'big') : '');
  }
  const e = ev!; const st = stats() as any;
  let h = `<p class="story">${e.text}</p>`;
  if (evResult) h += `<div class="card"><p class="story">${evResult}${evNote}</p></div>`;
  else h += '<div class="col">' + e.choices.map((c, i) => btn(c.label, 'choose', i, 'wide', choiceBlock(c, P.credits, st))).join('') + '</div>';
  return frame(e.title, body?.name ?? 'Developer menu', h, evResult ? btn('Continue', 'evdone', '', 'big') : '');
}
acts.cchoose = i => {
  if (!cv) return;
  const before = metCount(); const r = chooseChain(cv.chain, +i); if (!r) return;
  evResult = outcomeHtml(r.outcome);
  app.world.player.hull = P.hull;
  if (r.finished) {
    if (metCount() > before) { logLine('Expedition objective complete. Report back.'); evNote += '<br><b class="pay">Expedition objective complete. Report back.</b>'; }
    evResult += evNote;
    cvDone = true; P.looted[evKey] = (P.looted[evKey] || 0) + 1; P.looted[evKey + 'd'] = gameDay(); syncWorld();
    bus.emit('expeditionOutcome', { outcome: r.outcome.hull ? 'injury' : r.outcome.data ? 'discovery' : 'success' });
  } else cv = r.view;
  save();
};
acts.choose = i => {
  const c = ev!.choices[+i]; if (choiceBlock(c, P.credits, stats() as any)) return; let x = Math.random(); let o: Outcome = c.outcomes[0];
  for (const oc of c.outcomes) { x -= oc.p; if (x <= 0) { o = oc; break; } }
  const r = new RNG(Date.now()); const st = stats(); const fx: string[] = [];
  if (o.credits) { const v = Math.max(-P.credits, r.int(o.credits[0], o.credits[1])); addCredits(v); fx.push(`${v >= 0 ? '+' : ''}${cr(v)}`); }
  if (o.cargo) { const want = r.int(o.cargo[1], o.cargo[2]) + (st.salvage && ev!.where === 'derelict' ? st.salvage : 0); const got = addCargo(o.cargo[0], want); fx.push(`+${got} t ${COMMODITY[o.cargo[0]].name}${got < want ? ' (hold full)' : ''}`); }
  if (o.hull) { const d = Math.round(st.hullMax * o.hull * (st.probes ? 0.7 : 1)); P.hull = Math.max(1, P.hull - d); app.world.player.hull = P.hull; fx.push(`-${d} hull`); }
  if (o.data) { const v = Math.round(r.int(o.data[0], o.data[1]) * (1 + st.probes * 0.25)); P.data += v; fx.push(`+${cr(v)} of survey data`); }
  if (o.rep) { const f = o.rep[0] === 'local' ? galaxy()[P.sys].faction : o.rep[0]; if (FACTION[f]) { adjustRep(f, o.rep[1]); fx.push(`${FACTION[f].short} standing ${o.rep[1] > 0 ? '+' : ''}${o.rep[1]}`); } }
  if (o.fuel) { P.fuel = Math.min(st.fuelMax, P.fuel + o.fuel); fx.push(`+${o.fuel} fuel`); }
  if (c.need === 'probes') bus.emit('probeLaunched', { x: app.world.player.x, z: app.world.player.z });
  bus.emit('expeditionOutcome', { outcome: o.hull ? 'injury' : o.data ? 'discovery' : o.credits && o.credits[1] < 0 ? 'loss' : 'success' });
  P.looted[evKey] = (P.looted[evKey] || 0) + 1; P.looted[evKey + 'd'] = gameDay(); syncWorld();
  evResult = o.text + (fx.length ? `<br><b class="pay">${fx.join(' · ')}</b>` : '');
  save();
};
acts.evdone = () => { msgs = []; cv = null; cvDone = false; open(evBack); };

// ------------------------------------------------------------------ in-flight menu

let mtab = 'ship';
// Industry jobs (ISL-66) run on the wall clock: while the Jobs tab is up, redraw once a second, and only when something on it changed (so a tap never lands on a button that was just replaced).
setInterval(() => { if (render && render === menuRender && mtab === 'jobs') { settleJobs(); const html = menuRender(); if (html !== lastHtml) refresh(); } }, 1000);
bus.on('jobsFinished', e => app.toast(t('jobs.done', { n: e.n })));
export function menuScreen(t = 'ship') { mtab = t; if (t === 'codex') openCodex(); open(menuRender); }
function menuRender(): string {
  const names = Object.fromEntries(['ship', 'skills', 'cargo', 'assets', 'jobs', 'missions', 'factions', 'codex', 'frontier', 'log', 'game'].map(k => [k, t('menu.tab.' + k) + (k === 'codex' && newCodexCount() ? ` (${t('codex.newN', { n: newCodexCount() })})` : '') + (k === 'jobs' && jobsBadge() ? ` (${t('jobs.ready', { n: jobsBadge() })})` : '')]));
  const tabs = `<nav class="tabs">${Object.keys(names).map(t => `<button class="${t === mtab ? 'on' : ''}" data-a="mtab" data-v="${t}">${names[t]}</button>`).join('')}</nav>`;
  let h = '';
  const st = stats();
  if (mtab === 'ship') {
    h = rankCard() + fitSummary(slotTab, null) + `<div class="card"><div class="row"><span>Hull</span>${bar(P.hull / st.hullMax, '#e08040')}</div><div class="row"><span>Fuel</span>${bar(P.fuel / st.fuelMax, '#60b0ff')}</div>
      <div class="row"><span>Combat rating</span><b>${RANKS[Math.min(RANKS.length - 1, Math.floor(Math.log2(P.kills + 1)))]} (${P.kills} kills)</b></div><div class="row"><span>Unsold survey data</span><b>${cr(P.data)}</b></div></div>${strandedFuel() ? `<div class="card site"><div><b>Out of fuel</b><div class="dim">Too little fuel for a jump. A tanker will bring enough for a few jumps for a fee, taking two days.</div></div>${btn('Distress call', 'rescue', '', 'sm pri')}</div>` : ''}<h3>Fitted modules</h3>`
      + P.mods.map(id => `<div class="card"><b>${MODULE[id].name}</b> <span class="dim">${SLOT_NAME[MODULE[id].slot]}</span><div class="dim">${modInfo(MODULE[id])}</div></div>`).join('');
  } else if (mtab === 'skills') {
    h = rankCard() + skillsView();
  } else if (mtab === 'cargo') {
    const ids = Object.keys(P.cargo);
    h = (ids.length ? ids.map(id => `<div class="card site"><div><b>${COMMODITY[id].name}</b><div class="dim">${P.cargo[id]} t · base value ${cr(COMMODITY[id].base * P.cargo[id])}</div></div>${btn('Jettison', 'jett', id, 'sm')}</div>`).join('') : '<p class="dim">The hold is empty.</p>')
      + P.missions.filter(m => m.cargo && m.type !== 'mining').map(m => `<div class="card"><b>${COMMODITY[m.cargo!.id].name}</b><div class="dim">${m.cargo!.qty} t · contract cargo for ${m.destName}</div></div>`).join('')
      + (st.refine >= 0 ? refineCard(0) : '');
  } else if (mtab === 'assets') {
    h = assetsView();
  } else if (mtab === 'jobs') {
    h = jobsTab();
  } else if (mtab === 'missions') {
    h = campaignLog() + (P.missions.length ? P.missions.map(m => missionCard(m, btn('Plot route', 'plot', m.destSys, 'sm pri', m.destSys === P.sys ? 'In this system' : '') + btn('Abandon', 'abandon', m.id, 'sm'))).join('') : '<p class="dim">No active contracts. Mission boards are at cities and stations.</p>');
  } else if (mtab === 'factions') {
    h = standingView();
  } else if (mtab === 'codex') {
    h = codexTab();
  } else if (mtab === 'frontier') {
    h = frontierTab();
  } else if (mtab === 'log') {
    h = P.log.length ? P.log.map(l => `<p class="dim">${l}</p>`).join('') : '<p class="dim">Nothing logged yet.</p>';
  } else {
    h = `<div class="col">${btn(t('menu.save'), 'savenow', '', 'wide')}${btn(t('menu.saveManual'), 'savemanual', '', 'wide')}${btn(t('menu.loadManual'), 'loadmanual', '', 'wide')}${btn(t('menu.quit'), 'quit', '', 'wide')}</div>
      <div class="row"><span>${t('tips.label')}</span>${btn(t(P.tut.tips ? 'tips.on' : 'tips.off'), 'tips', '', 'sm' + (P.tut.tips ? ' pri' : ''))}</div>
      <div class="row"><span>${t('quality.label')}</span><span>${QUALITIES.map(q => btn(t('quality.' + q), 'quality', q, 'sm' + (q === getQuality() ? ' pri' : ''))).join('')}</span></div>
      <div class="row"><span>${t('hudLayout.label')}</span>${btn(t('hudLayout.reset'), 'resethud', '', 'sm')}</div>
      <p class="hint">${t('menu.autosaveNote')}</p>
      <p class="hint ver" data-a="vertap" id="ver">Driftline ${APP_VERSION}</p>
      ${cheatsEnabled() ? `<div class="col">${btn('Developer menu', 'cheatopen', '', 'wide')}</div>` : ''}
      <h3>${t('menu.transfer')}</h3>
      <div class="col">${btn(t('menu.export'), 'exportsave', '', 'wide')}
      ${saveText ? `<textarea id="savebox" readonly rows="4" style="width:100%">${esc(saveText)}</textarea>${btn(t('menu.copy'), 'copysave', '', 'sm')}` : ''}
      <textarea id="impbox" rows="3" placeholder="${t('menu.importPlaceholder')}" style="width:100%"></textarea>${btn(t('menu.import'), 'importsave', '', 'wide')}</div>
      <p class="hint">Touch: drag on the left side of the screen to steer and thrust. Tap a ship or asteroid to target it; tap a world or station to set it as your destination. Pinch or use + and − to zoom.<br><br>Keyboard: arrows or WASD fly, Space fires, F launches missiles, Tab cycles targets, C toggles cruise, G toggles autopilot, E docks or jumps, M opens the galaxy map, N the system map.</p>`;
  }
  return frame(esc(P.name), `${galaxy()[P.sys].name} · Day ${gameDay()}`, msgs.map(m => `<p class="msg">${m}</p>`).join('') + h, btn(t('menu.resume'), 'close', '', 'big'), tabs);
}
for (const a of ['fprobe', 'finvest', 'fgoal']) acts[a] = v => { const r = frontierAct(a, v); msgs = r.msgs; app.world.player.hull = P.hull; save(); };
acts.rescue = () => { msgs = [callRescue().msg]; syncWorld(); };
acts.mtab = t => { mtab = t; msgs = []; if (t === 'codex') openCodex(); refresh(true); };

// story: dialogue, campaign board and rival hails (ISL-56). The screens live in dialoguePanel / rivalHail; this wires their actions.
let talkBack: (() => void) | null = null;
acts.cmtalk = id => {
  const r = render, p = after;
  if (!beginTalk(id)) { msgs = [t('story.cannotTalk')]; return; }
  talkBack = r ? () => open(r, p) : null; open(talkScreen);
};
acts.dlgpick = v => { pick(Number(v)); refresh(true); };
acts.dlgend = () => { endTalk(); save(); const b = talkBack; talkBack = null; if (b) b(); else close(); };
acts.cmabandon = id => { if (confirm(t('story.confirmAbandon'))) { giveUp(id); msgs = []; } };
/** A rival hail (rivalHail.ts) pauses the game on a card; either answer returns to flight. */
export function openHail(h: Hail) { open(() => hailScreen(h)); }
acts.hailfight = () => close();
acts.hailspare = id => { spare(id); app.toast(t('hail.spared')); close(); };
/** Boarding (boardingPanel.ts, design 8.2): the clamp locked; the card pauses the game until the encounter ends. */
export function openBoarding(e: BoardingEncounter) { beginBoardingCard(e); open(boardingScreen); }
acts.boardpick = v => boardPick(v);
acts.boardend = () => { save(); close(); };
acts.jett = id => { delete P.cargo[id]; bus.emit('cargoChanged', {}); };
acts.abandon = id => { const m = P.missions.find(x => x.id === id); if (m && confirm('Abandon this contract?')) abandon(m); };
let saveText = '';
acts.savenow = () => { save(); msgs = [t('menu.saved')]; };
acts.savemanual = () => { saveManual().then(ok => { msgs = [ok ? t('menu.savedManual') : t('menu.saveManualFailed')]; refresh(true); }); };
acts.loadmanual = () => {
  if (!confirm(t('menu.loadManualConfirm'))) return;
  loadManual().then(p => { if (!p) { msgs = [t('menu.manualEmpty')]; refresh(true); } else { save(); location.reload(); } });
};
acts.tips = () => { setTips(!P.tut.tips); msgs = []; };
acts.resethud = () => { resetHudLayout(); msgs = [t('hudLayout.done')]; };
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
// Developer menu (ISL-142): hidden until the version number is tapped seven times; the choice is kept in this browser, not in the save.
const DEV_KEY = 'driftline.dev';
try { setCheatsEnabled(localStorage.getItem(DEV_KEY) === '1'); } catch { /* storage unavailable: the menu stays hidden */ }
acts.vertap = () => {
  const r = versionTap(Date.now()); if (!r.toggled) return;
  try { localStorage.setItem(DEV_KEY, cheatsEnabled() ? '1' : '0'); } catch { /* ignore */ }
  msgs = [cheatsEnabled() ? 'Developer menu unlocked.' : 'Developer menu hidden.'];
};
acts.cheatopen = () => { if (cheatsEnabled()) open(cheatRender); };
const cheatRender = (): string => frame('Developer menu', `${galaxy()[P.sys].name} · Day ${gameDay()}${P.dev ? ' · DEV save' : ''}`, cheatBody(), btn('Back', 'cheatback', '', 'big'), cheatTabs());
acts.cheatback = () => menuScreen('game');
registerCheatActs(acts, {
  reload: () => { app.world.load(P.sys); },
  save: () => { save(); },
  playEvent: id => { const e = EVENTS.find(x => x.id === id); if (e) { ev = e; evResult = ''; evNote = ''; evKey = 'dev:event'; cv = null; cvDone = false; open(() => eventScreen(cheatRender)); } },
  playChain: id => { const v = chainView(id); if (v) { ev = null; evResult = ''; evNote = ''; evKey = 'dev:chain'; cv = v; cvDone = false; open(() => eventScreen(cheatRender)); } },
});

// ------------------------------------------------------------------ system map

export function systemScreen() { openMap(systemRender, () => { if (app.world.arena.real) drawSystemMap3d(app.world.arena, () => refresh()); }); }
// The 3D system map (ISL-147): runAct re-renders after each of its actions, so its own refresh is a no-op here.
initSystemMapActs(acts, { arena: () => app.world.arena, refresh: () => {}, close, say: m => app.toast(m) });
/** Faction war (8.4): the owner's hold on a system, 0..100, with the original owner when it has changed hands. */
function controlRow(id: number): string {
  const owner = systemOwner(id), c = controlOf(id, owner), orig = galaxy()[id].faction;
  if (owner === 'none') return '';
  const col = FACTION[owner] ? hex(FACTION[owner].color) : '#566070';
  return `<div class="row"><span>Control</span>${bar(c / 100, col)}<b>${Math.round(c)}%</b></div>${orig !== owner ? `<div class="row"><span>Formerly held by</span>${facTag(orig)}</div>` : ''}`;
}
/** Patrol coverage as a percentage in its band colour (Patrolled green, Frontier amber, Lawless red), with the band as a tooltip. */
function coverageTag(id: number): string { const v = coverageOf(id), b = bandOf(v); return `<b class="cov cov-${b}" style="color:${BAND_COLOUR[b]}" title="${BAND_LABEL[b]} space">${coverageText(v)}</b>`; }
/** What the three coverage bands mean, in their colours (shown under the system's coverage on the map). */
const COVERAGE_LEGEND = (['patrolled', 'frontier', 'lawless'] as const).map(b => `<span class="cov-key" style="color:${BAND_COLOUR[b]}">${BAND_LABEL[b]} ${b === 'patrolled' ? `${PATROL.patrolledMin}%+` : b === 'frontier' ? `${PATROL.frontierMin}-${PATROL.patrolledMin - 1}%` : `under ${PATROL.frontierMin}%`}</span>`).join(' · ');
/** Warning line when the plotted route leaves Patrolled space. */
function routeCoverageWarn(legs: { to: number }[]): string {
  const risky = legs.filter(l => bandOfSystem(l.to) !== 'patrolled'); if (!risky.length) return '';
  const worst = risky.reduce((m, l) => coverageOf(l.to) < coverageOf(m.to) ? l : m);
  const g = galaxy(), v = coverageOf(worst.to), b = bandOf(v);
  return `<div class="warn">Route enters ${BAND_LABEL[b]} space: ${risky.length} of ${legs.length} jumps (thinnest patrol coverage ${esc(g[worst.to].name)}, ${coverageText(v)}). Pirates are likely.</div>`;
}
function systemRender(): string {
  const w = app.world, det = w.det, p = w.player, sys = det.sys, real = w.arena.real;
  const dist = (b: Body) => Math.hypot(b.x - p.x, b.z - p.z);
  // Real layout (ISL-63): kilometres, AU and light-time; the star's own class; mining patches are stretches of a belt.
  const distTxt = (b: Body) => (real ? hudDistance(Math.max(0, dist(b) - b.radius) * KM_PER_GU) : `${fmt(dist(b))} u`);
  const kindName = (b: Body) => b.kind === 'star' ? starOf(sys).cls : b.kind === 'station' ? (b.holding !== undefined ? 'Your station' : STATION_TYPES[b.sub].name) : b.kind === 'field' ? (real ? `Dense belt patch (${b.sub})` : `Asteroid cluster (${b.sub})`) : b.kind === 'derelict' ? 'Derelict' : PLANET_TYPES[b.sub].name;
  const rowFor = (b: Body, indent: boolean) => `<div class="card site ${indent ? 'ind' : ''} ${w.nav === b ? 'sel' : ''}"><div><b>${b.name}</b> ${b.sites.some(s => s.faction !== 'none') ? facTag(b.faction) : ''}<div class="dim">${kindName(b)} · ${distTxt(b)}${b.sites.length ? ' · ' + b.sites.filter(s => s.kind !== 'wild').map(s => SITE_KIND[s.kind]).filter((v, i, a) => a.indexOf(v) === i).join(', ') : ''}</div></div>${b.kind === 'star' ? '' : btn('Set course', 'course', b.idx, 'sm pri')}</div>`;
  let h = `<div class="card"><div class="row"><span>Star</span><b>${starOf(sys).cls}</b></div><div class="row"><span>Controlled by</span>${facTag(systemOwner(sys.id))}</div>${controlRow(sys.id)}${sys.minors.length ? `<div class="row"><span>Local groups</span><span>${sys.minors.map(facTag).join(' ')}</span></div>` : ''}<div class="row"><span>Patrol coverage</span>${coverageTag(sys.id)}</div><div class="row"><span>Contacts on scope</span><b>${w.arena.sensors.view(p.x, p.z, false).length}</b></div>${real ? boundaryRows(real.det) : ''}</div>`;
  const known = (b: Body) => w.arena.bodyKnown(b);
  if (real) {
    h += systemMapCard(w.arena);
    // Bodies orbit the star (parent 0) or a world; the companion star and planets are top-level rows, moons and stations under
    // their world, sub-moons under their moon (ISL-147).
    const rows = (b: Body, depth: number) => { h += rowFor(b, depth > 0); if (depth < 2) for (const c of det.bodies) if (c.parent === b.idx && c.idx !== b.idx && known(c)) rows(c, depth + 1); };
    for (const b of det.bodies) { if (b.idx === 0 || (b.parent > 0 && det.bodies[b.parent].kind !== 'star') || !known(b)) continue; rows(b, 0); }
    // Belts and rings (ISL-147): each row flies to the belt's named entry point; any other point on it can be picked on the map.
    const entries = beltEntries(real.det);
    if (entries.length) h += '<h3>Belts and rings</h3>' + entries.map((e, i) => { const [ex, ez] = navPointGu(real.det, e, galaxyNow()), d = Math.hypot(ex - p.x, ez - p.z);
      return `<div class="card site ${w.arena.activeNavPoint?.id === e.id ? 'sel' : ''}"><div><b>${esc(e.name)}</b><div class="dim">Entry point · ${hudDistance(d * KM_PER_GU)}</div></div>${btn('Set course', 'bcourse', i, 'sm pri')}</div>`; }).join('');
  } else for (const b of det.bodies) { if (b.parent >= 0) continue; if (b.kind === 'star' || !known(b)) continue; h += rowFor(b, false); for (const c of det.bodies) if (c.parent === b.idx && known(c)) h += rowFor(c, true); }
  h += gateRows(w) + contactRows(w);
  return frame(`${sys.name} system`, 'Setting a course engages the autopilot, which uses cruise drive on long legs.', h, btn('Close', 'close', '', 'big'));
}
/** ISL-145: the system's Antecedent gates, each with its bearing (the same as the destination's direction on the galaxy map). Fly into one to jump. */
function gateRows(w: typeof app.world): string {
  const p = w.player, real = !!w.arena.real; if (!w.gates.length) return '<p class="dim">No Antecedent gate stands here: only the interstellar drive leaves this system.</p>';
  const deg = (b: number) => Math.round(((-b * 180 / Math.PI) % 360 + 360) % 360);   // compass on the map: east 0, counter-clockwise
  return '<h3>Gates</h3>' + w.gates.map(g => { const at = w.arena.gatePos(g), d = Math.hypot(at.x - p.x, at.z - p.z);
    return `<div class="card site"><div><b>${esc(g.name)}</b> ${g.trunk ? '<span class="tag">Trunk</span>' : ''}<div class="dim">Bearing ${deg(g.bearing)}° · ${real ? hudDistance(d * KM_PER_GU) : `${fmt(d)} u`}</div></div>${btn('Set course', 'gcourse', g.to, 'sm pri')}</div>`; }).join('');
}
acts.gcourse = to => { const w = app.world, g = w.arena.gateTo(+to); if (!g) return; w.nav = w.arena.gateBody(g); w.autopilot = true; close(); app.toast(`Autopilot: ${g.name}`); };
/** System-map rows for contacts that are not system bodies: wrecks, anomalies and scan sites, mission sites, unidentified returns. */
function contactRows(w: typeof app.world): string {
  const p = w.player, vs = w.arena.sensors.view(p.x, p.z).filter(v => v.kind === 'mission' || (v.bodyIdx === undefined && v.shipId === undefined));
  if (!vs.length) return '<p class="dim">No other contacts. Ping from the flight view to search.</p>';
  return '<h3>Contacts</h3>' + vs.map(v => `<div class="card site ${w.arena.navContactId() === v.id ? 'sel' : ''}"><div><b>${esc(v.label)}</b> ${v.mission ? '<span class="tag">Mission</span>' : ''}<div class="dim">${v.resolved ? v.kind : 'Faint return'} · ${rangeText(v, ' u')}${v.resolved ? '' : ` · signal ${v.signalPct}%`}</div></div>${btn('Set course', 'ccourse', v.id, 'sm pri')}</div>`).join('');
}
acts.ccourse = id => { const w = app.world; const m = w.arena.selectContact(String(id), true); close(); app.toast(m); };
acts.bcourse = i => { const w = app.world, rs = w.arena.real; if (!rs) return; const e = beltEntries(rs.det)[+i]; if (!e) return; const m = w.arena.navToPoint(e, true); close(); app.toast(m); };
acts.course = i => { const w = app.world; w.nav = w.det.bodies[+i]; w.autopilot = true; close(); app.toast(`Autopilot: ${w.nav.name}`); };

// ------------------------------------------------------------------ interstellar (ISL-64)

/** Opens the interstellar planner, with `dest` as the chosen destination when given. While a trip runs, or the ship is adrift in deep space, it stays up. */
export function interstellarScreen(dest?: PlaceRef) { if (dest) selectDestination(dest); open(interstellarRender); }
initInterstellarActs(acts, { say: m => { msgs = [m]; }, open: () => interstellarScreen(), close, menu: () => menuScreen('ship'), back: () => close() });
setInterval(() => { if (render === interstellarRender) { const html = interstellarRender(); if (html !== lastHtml) refresh(); } }, 1000);
/** Once a second from the game loop: settles any trip, announces contacts and arrivals, and re-opens the panel if something closed it mid-trip. */
export function pumpInterstellar(say: (m: string) => void) {
  const ev = tickInterstellar(() => interstellarScreen(), isOpen, say);
  if (ev.some(e => e.type === 'arrived') && !interstellarActive() && render === interstellarRender) close();
  else if (ev.length && render === interstellarRender) refresh();
}

// ------------------------------------------------------------------ galaxy map

let gsel = -1; const gv = { x: 0, y: 0, k: 0.55, init: false };
/** Map overlays (design 6.3): fuel range, best trade run from here, faction territory. */
const gopt = { range: true, trade: false, terr: false };
let darkKnown: { id: number; charted: boolean }[] = [];
export function galaxyScreen() { darkKnown = knownDarkSystems(); gsel = P.routeTo ?? P.sys; if (!gv.init) { gv.x = galaxy()[P.sys].x; gv.y = galaxy()[P.sys].y; gv.init = true; } openMap(galaxyRender, galaxyDraw); }
const fx = (n: number) => n.toFixed(1);
/** Where the running campaign missions want the player (objective not yet met): shown on the galaxy map and in the route planner. */
function campaignTargets(): { sys: number; title: string; text: string }[] {
  return activeMissions().map(m => ({ m, o: objectiveView(m.id) })).filter(x => x.o && !x.o.met).map(x => ({ sys: x.o!.sys, title: x.m.title, text: x.o!.text }));
}
function galaxyRender(): string {
  const g = galaxy(); const s = g[gsel]; const seen = P.visited.includes(s.id), dk = !!s.dark;
  const known = seen || mapRevealed() || s.links.some(l => P.visited.includes(l)) || (dk && darkKnown.some(k => k.id === s.id && k.charted));
  const hereP = placeOf(P.deep ? { k: 'deep', id: P.deep.id } : { k: 'sys', id: P.sys }), lyHere = hereP ? lyBetween(hereP, s) : 0;
  const cost = app.world.jumpCost(), plan = planRoute(P.sys, s.id, cost, P.fuel), here = s.id === P.sys;
  const chain = plan.legs.length ? `<div class="gchain"><b>${t('map.chain')}</b>${plan.legs.map(l => `<div class="leg${l.left < -1e-9 ? ' out' : ''}">${t('map.leg', { from: esc(g[l.from].name), to: esc(g[l.to].name), fuel: fx(l.fuel), left: fx(Math.max(0, l.left)) })}</div>`).join('')}</div>` : '';
  const fuelLine = here ? t('map.here') : plan.jumps ? `${plan.plotting ? '~' : ''}${plan.jumps} jump${plan.jumps === 1 ? '' : 's'}${plan.plotting ? ` · ${t('route.plotting')}` : ''} · ${t('map.fuel', { need: fx(plan.fuel), have: fx(P.fuel) })}` : '';
  const targets = campaignTargets().filter(x => x.sys === s.id).map(x => `<div class="dim pay">${esc(x.title)}: ${esc(x.text)}</div>`).join('');
  const covWarn = routeCoverageWarn(plan.legs);
  const short = plan.short > 0 ? `<div class="warn">${t('map.short', { n: fx(plan.short) })}</div>` : '';
  const bm = gopt.trade ? bestMargin(P.sys, gameDay(), 3, new Set(reachable(P.sys, cost, P.fuel).keys())) : null;
  const trade = gopt.trade ? `<div class="dim">${bm ? t('map.bestTrade', { good: esc(COMMODITY[bm.commodity].name), dest: esc(g[bm.toSys].name), gain: Math.round(bm.gain) }) : t('map.noTrade')}</div>` : '';
  const tog = (k: keyof typeof gopt, label: string) => `<button class="tg${gopt[k] ? ' on' : ''}" data-a="gopt" data-v="${k}" aria-pressed="${gopt[k]}">${label}</button>`;
  const distLine = here ? '' : `<div class="dim">${t('map.dist', { ly: fmtLy(lyHere).replace(' ly', '') })}</div>`;
  const istl = btn(t('map.interstellar'), 'istl', s.id, 'sm' + (dk ? ' pri' : ''), here ? ' ' : '');
  const info = `<div class="ginfo"><div class="gtxt"><div><b>${esc(known || !dk ? s.name : 'Unlit star')}</b> ${dk ? '<span class="tag">Dark</span>' : facTag(systemOwner(s.id))} ${s.capital ? '<span class="tag">Capital</span>' : ''}${known && !dk ? `<span class="tag">Control ${Math.round(controlOf(s.id, systemOwner(s.id)))}%</span>` : ''}</div>
    <div class="dim">Patrol coverage ${coverageTag(s.id)} · ${known ? `${starOf(s).cls} · tech ${s.tech}${seen ? ' · visited' : ''}` : t('map.unexplored')}</div>
    <div class="dim">${COVERAGE_LEGEND}</div>${distLine}${dk ? `<div class="dim">${t('map.dark')}</div>` : `<div class="dim">${fuelLine}</div>`}${targets}${dk ? '' : short + covWarn + chain}${trade}${gopt.range && !dk ? `<div class="dim">${t('map.rangeNote')}</div>` : ''}</div>
    <div class="col r">${dk ? '' : btn(P.routeTo === s.id ? t('map.routeSet') : t('map.plot'), 'plot', s.id, 'sm pri', here || P.routeTo === s.id ? ' ' : '')}${dk ? '' : btn(t('map.autopilot'), 'autoroute', s.id, 'sm pri', plan.jumps ? (P.fuel < cost ? t('route.noFuel') : '') : ' ')}${istl}${btn('−', 'gz', '0.7', 'sm') + btn('+', 'gz', '1.4', 'sm')}</div></div>
    <div class="gopts">${tog('range', t('map.range'))}${tog('trade', t('map.trade'))}${tog('terr', t('map.territory'))}</div>`;
  return `<div class="panel"><header><div><h1>${t('map.title')}</h1><div class="sub">${t('map.hint')}</div></div><div class="cred">Day ${gameDay()}<small>Fuel ${fx(P.fuel)}/${fx(stats().fuelMax)}</small></div></header><div class="mapwrap"><canvas id="gmap"></canvas></div>${info}<footer>${btn('Close', 'close', '', 'big')}</footer></div>`;
}
acts.istl = id => interstellarScreen({ k: 'sys', id: +id });
acts.gz = v => { gv.k = clamp(gv.k * +v, ...zoomRange()); };
acts.gopt = k => { if (k in gopt) gopt[k as keyof typeof gopt] = !gopt[k as keyof typeof gopt]; };
acts.plot = v => { cancelRoute(); P.routeTo = +v; msgs = [`Route plotted to ${galaxy()[+v].name}.`]; };
acts.autoroute = v => {
  cancelRoute(); P.routeTo = +v;
  const why = engageRoute(); if (why) { app.toast(why); return; }
  save(); close(); app.toast(t('route.engaged'));
};
/** Opacity of a system's star point once systems show: unvisited systems and, with the range overlay, systems out of fuel range are dimmer. */
const DIM = [1, 0.55, 0.6, 0.33];
const mapRings = new Batch(), mapTerr = new Batch(), mapLabels = new LabelGrid();
/** Dark stars drawn in the last frame, with their screen positions: what a tap can select (and the e2e reads). */
const darkDrawn: { id: number; x: number; y: number; inRange: boolean }[] = [];
if (import.meta.env.DEV && typeof window !== 'undefined') Object.assign(window as any, { __mapLabels: mapLabels, __mapDark: darkDrawn, __mapView: gv }); // e2e: placed label boxes, dark stars and the view of the last frame
function galaxyDraw() {
  const c = document.getElementById('gmap') as HTMLCanvasElement; if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1); const W = c.clientWidth, H = c.clientHeight; c.width = W * dpr; c.height = H * dpr;
  const x = c.getContext('2d')!; x.scale(dpr, dpr);
  // Zoom-aware drawing (galaxyLod.ts, ISL-83): the overview cross-fades into systems and lanes, marks grow from dots to icons, and
  // labels appear where they fit. Scaled galaxies visit only the sectors on screen; sectors not generated yet show their star dots
  // and are built one per animation frame, never inside a zoom or pan event.
  const g = galaxy(), scaled = isScaled(galaxySize());
  const sx = (wx: number) => (wx - gv.x) * gv.k + W / 2, sy = (wy: number) => (wy - gv.y) * gv.k + H / 2;
  const cost = app.world.jumpCost(), reach = reachable(P.sys, cost, P.fuel);
  const bm = gopt.trade ? bestMargin(P.sys, gameDay(), 3, new Set(reach.keys())) : null;
  const planOf = (to: number | null) => to !== null && to !== P.sys ? planRoute(P.sys, to, cost, P.fuel) : null;
  let plan = planOf(P.routeTo);
  // a far crossing is plotted a slice per frame (ISL-117): keep drawing until it is known, then redraw the panel with the real jump count
  let selPlan = gsel !== P.routeTo && gsel >= 0 ? planOf(gsel) : null;
  const visited: { has(id: number): boolean } = mapRevealed() ? { has: () => true } : new Set(P.visited), targets = campaignTargets(), marks = pilotMarks();
  const dests = new Set([...P.missions.map(m => m.destSys), ...targets.map(t => t.sys)]);
  const inRange = new Map(darkKnown.map(d => [d.id, d.charted]));
  // Labels that always show, at every zoom: the player, the selection, the route target, mission targets and the best trade run.
  const pri = new Map<number, string>();
  const named = (id: number | null | undefined, name?: string) => { if (id != null && id >= 0 && !pri.has(id)) pri.set(id, name ?? g[id].name); };
  named(P.sys); named(gsel); named(P.routeTo); named(bm?.toSys); for (const m of P.missions) named(m.destSys, m.destName); for (const ct of targets) named(ct.sys);
  const vis: Sys[] = [], secs: number[] = [], built = new Set<number>();
  let raf = 0, wasPlotting = false;
  const kick = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!c.isConnected) return; buildNext(12); draw(); }); };
  const draw = () => {
    if (plan?.plotting) plan = planOf(P.routeTo); if (selPlan?.plotting) selPlan = planOf(gsel); // one more slice each frame
    const t0 = performance.now(), k = gv.k, mix = systemMix(k), grow = smooth(DOT_K, ICON_K, k);
    x.fillStyle = '#04060c'; x.fillRect(0, 0, W, H); x.textAlign = 'center';
    mapLabels.reset(W, H); beginRedraw();
    const off = markRadius(k, true) + 6;
    for (const [id, name] of pri) mapLabels.place(sx(posX(id)), sy(posY(id)) - off + 3, textWidth(name, 11), 13, true);
    // stars (ISL-141): the galaxy image, the star field and the star points, each point dimmed by visit and fuel range as systems show
    const dim = (id: number) => 1 - mix * (1 - DIM[(visited.has(id) ? 0 : 1) + (gopt.range && !reach.has(id) ? 2 : 0)]);
    let more = drawOverview(x, W, H, gv, { alpha: 1 - mix, me: P.sys, day: gameDay(), diff: P.diff.owner, labels: mapLabels, deadline: t0 + 10, stars: { dim }, terr: gopt.terr });
    vis.length = 0; built.clear();
    if (mix > 0.004) {
      if (scaled) {
        clearWanted();
        for (const si of visibleSectors(gv, W, H, 40, secs)) { if (sectorBuilt(si)) { built.add(si); for (const s of sectorSystems(si)) vis.push(s); } else wantSector(si); }
        if (wantedSectors().length) more = true;
      } else for (let i = 0; i < g.length; i++) vis.push(g[i]);
      const inView = (px: number, py: number, m: number) => px > -m && py > -m && px < W + m && py < H + m;
      if (gopt.terr) { for (const s of vis) { const o = systemOwner(s.id), px = sx(s.x), py = sy(s.y); if (FACTION[o] && inView(px, py, 60)) mapTerr.dot(facCol(o), px, py, 30 * k + 12); } mapTerr.fill(x, 0.13 * mix); }
      if (gopt.range) { for (const id of reach.keys()) { const px = sx(posX(id)), py = sy(posY(id)); if (inView(px, py, 60)) mapTerr.dot('#40e0ff', px, py, 26 * k + 10); } mapTerr.fill(x, 0.13 * mix); }
      // lanes: one stroke for lanes inside a sector, one for the brighter gate lanes between sectors
      const lanes = new Path2D(), gates = new Path2D();
      for (const s of vis) {
        const ax = sx(s.x), ay = sy(s.y), ss = scaled ? sectorOf(s.id) : 0;
        for (const l of s.links) {
          const ls = scaled ? sectorOf(l) : 0;
          if (l < s.id && built.has(ls)) continue;               // the other end draws it
          const bx = sx(posX(l)), by = sy(posY(l));
          if ((ax < 0 && bx < 0) || (ay < 0 && by < 0) || (ax > W && bx > W) || (ay > H && by > H)) continue;
          const p = ls === ss ? lanes : gates; p.moveTo(ax, ay); p.lineTo(bx, by);
        }
      }
      const la = laneStyle(k, false), ga = laneStyle(k, true);
      x.globalAlpha = la.alpha * mix; x.lineWidth = la.width; x.strokeStyle = 'rgb(120,150,200)'; x.stroke(lanes);
      x.globalAlpha = ga.alpha * mix; x.lineWidth = ga.width; x.strokeStyle = 'rgb(150,180,235)'; x.stroke(gates); x.globalAlpha = 1;
    }
    // the route and the trade run show at every zoom
    if (plan) { x.lineWidth = 1.5 + grow; for (const l of plan.legs) { x.strokeStyle = l.left >= -1e-9 ? '#40e0ff' : '#ff7a5a'; x.beginPath(); x.moveTo(sx(posX(l.from)), sy(posY(l.from))); x.lineTo(sx(posX(l.to)), sy(posY(l.to))); x.stroke(); } }
    if (bm) { x.strokeStyle = '#6fe08a'; x.lineWidth = 1 + grow; x.setLineDash([6, 5]); x.beginPath(); x.moveTo(sx(posX(P.sys)), sy(posY(P.sys))); x.lineTo(sx(posX(bm.toSys)), sy(posY(bm.toSys))); x.stroke(); x.setLineDash([]); }
    // who holds a system: a ring in the faction's colour around its star (capitals wider), part of a ring while a war has its control below 100%
    const ringA = smooth(0.16, 0.3, k) * mix;
    if (vis.length && ringA > 0.004) {
      const det = detailAlpha(k);
      for (const s of vis) {
        const px = sx(s.x), py = sy(s.y); if (px < -40 || py < -40 || px > W + 40 || py > H + 40) continue;
        const owner = systemOwner(s.id); if (!FACTION[owner]) continue;
        const cv = det > 0.004 ? controlOf(s.id, owner) : 100, rr = markRadius(k, !!s.capital) + 2.5;
        mapRings.arc(facCol(owner), px, py, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(100, cv) / 100);
      }
      mapRings.stroke(x, ringA * 0.8, 1.2);
    }
    // markers, at every zoom: mission targets, the player, the selection
    const mk = 0.6 + 0.4 * grow;
    x.lineWidth = 2; x.strokeStyle = '#ffd24a'; for (const id of dests) { const px = sx(posX(id)), py = sy(posY(id)); x.strokeRect(px - 8 * mk, py - 8 * mk, 16 * mk, 16 * mk); }
    // your holdings (a diamond) and your gateways (a double diamond), at every zoom
    x.lineWidth = 1.5; x.strokeStyle = '#7fe0a0'; x.beginPath();
    for (const id of marks.holdings) { const px = sx(posX(id)), py = sy(posY(id)), d = 7 * mk; x.moveTo(px, py - d); x.lineTo(px + d, py); x.lineTo(px, py + d); x.lineTo(px - d, py); x.closePath(); }
    for (const id of marks.gates) { const px = sx(posX(id)), py = sy(posY(id)), d = 10 * mk; x.moveTo(px, py - d); x.lineTo(px + d, py); x.lineTo(px, py + d); x.lineTo(px - d, py); x.closePath(); }
    x.stroke();
    x.strokeStyle = '#fff'; x.beginPath(); x.arc(sx(posX(P.sys)), sy(posY(P.sys)), 10 * mk, 0, 7); x.stroke();
    if (gsel >= 0) { x.strokeStyle = '#40e0ff'; x.lineWidth = 1.5; x.beginPath(); x.arc(sx(posX(gsel)), sy(posY(gsel)), 14 * mk, 0, 7); x.stroke(); }
    // names: ordinary systems where they fit (capitals first), then the always-on ones reserved at the start
    x.font = '11px system-ui';
    if (vis.length) for (const capitals of [true, false]) {
      const a = labelAlpha(k, capitals ? 'capital' : 'system') * mix; if (a < 0.02) continue;
      x.globalAlpha = a; x.fillStyle = 'rgba(200,215,240,0.75)'; const lo = markRadius(k, capitals) + 6;
      for (const s of vis) {
        if (!s.capital !== !capitals || pri.has(s.id)) continue;
        const px = sx(s.x), py = sy(s.y) - lo; if (mapLabels.place(px, py + 3, textWidth(s.name, 11), 13)) haloText(x, s.name, px, py);
      }
    }
    x.globalAlpha = 1;
    // dark systems (ISL-64, ISL-141): every one within interstellar range and the charted ones at every zoom, as rings with no lanes
    // (notable stars: interstellar targets); zoomed in, every other dark star on screen too, a fainter ring. Each is its own star
    // point first, in its star's colour, so a gate-less star reads as a star.
    darkDrawn.length = 0;
    const dv = darkInView(gv, W, H); if (dv.more) more = true;
    const drawDark = (id: number, charted: boolean, near: boolean) => {
      const d = g[id]; if (!d) return; const px = sx(d.x), py = sy(d.y); if (px < -40 || py < -40 || px > W + 40 || py > H + 40) return;
      darkDrawn.push({ id, x: px, y: py, inRange: near });
      x.globalAlpha = near ? 1 : 0.7; x.fillStyle = hex(starOf(d).color); x.beginPath(); x.arc(px, py, Math.max(1, markRadius(k, false) * 0.8), 0, 7); x.fill();
      x.strokeStyle = charted ? '#c9a0ff' : near ? 'rgba(190,170,225,0.8)' : 'rgba(170,150,200,0.45)'; x.lineWidth = near ? 1.5 : 1; x.setLineDash(charted ? [] : [2, 3]);
      x.beginPath(); x.arc(px, py, 3.5 + 3 * grow, 0, 7); x.stroke(); x.setLineDash([]); x.globalAlpha = 1;
      if (charted && !pri.has(id) && mapLabels.place(px, py - 10 + 3, textWidth(d.name, 11), 13)) { x.fillStyle = 'rgba(201,160,255,0.9)'; haloText(x, d.name, px, py - 10); }
    };
    for (const id of dv.ids) if (!inRange.has(id)) drawDark(id, false, false);
    for (const dk of darkKnown) drawDark(dk.id, dk.charted, true);
    // galactic landmarks (ISL-145): the halo's globular clusters and the central black hole of a formed galaxy
    for (const l of mapLandmarks()) {
      const px = sx(l.x), py = sy(l.y); if (px < -60 || py < -60 || px > W + 60 || py > H + 60) continue;
      if (l.kind === 'core') { x.fillStyle = '#000'; x.strokeStyle = '#ff9a4a'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 6 + 4 * grow, 0, 7); x.fill(); x.stroke(); }
      else { const gr = x.createRadialGradient(px, py, 0, px, py, 9 + 5 * grow); gr.addColorStop(0, 'rgba(255,236,190,0.9)'); gr.addColorStop(1, 'rgba(255,236,190,0)'); x.fillStyle = gr; x.beginPath(); x.arc(px, py, 9 + 5 * grow, 0, 7); x.fill(); }
      if (mapLabels.place(px, py - 14 + 3, textWidth(l.name, 11), 13)) { x.fillStyle = l.kind === 'core' ? 'rgba(255,170,110,0.9)' : 'rgba(255,236,190,0.85)'; haloText(x, l.name, px, py - 14); }
    }
    // the scale: how far a light-year is at this zoom (ISL-64, Addendum C3)
    { const target = 90 / (gv.k * LY.perUnit), steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]; let ly = steps[0]; for (const v of steps) if (v <= target * 1.2) ly = v;
      const len = ly / LY.perUnit * gv.k; x.strokeStyle = 'rgba(200,215,240,0.8)'; x.fillStyle = 'rgba(200,215,240,0.85)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(12, H - 14); x.lineTo(12 + len, H - 14); x.moveTo(12, H - 18); x.lineTo(12, H - 10); x.moveTo(12 + len, H - 18); x.lineTo(12 + len, H - 10); x.stroke();
      x.textAlign = 'left'; x.fillText(`${ly} ly`, 14, H - 22); x.textAlign = 'center'; }
    for (const [id, name] of pri) { x.fillStyle = id === gsel ? '#fff' : id === P.sys ? '#e8eefc' : 'rgba(200,215,240,0.85)'; haloText(x, name, sx(posX(id)), sy(posY(id)) - off); }
    if (plan?.plotting || selPlan?.plotting) { wasPlotting = true; kick(); } else if (wasPlotting) { wasPlotting = false; refresh(); }
    if (more) kick();
  };
  draw();
  const ptrs = new Map<number, { x: number; y: number }>();
  let down: { x: number; y: number; ox: number; oy: number; moved: boolean } | null = null, pinch = 0, pinchK = 1;
  const span = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  c.onpointerdown = e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.setPointerCapture(e.pointerId);
    if (ptrs.size === 2) { pinch = span(); pinchK = gv.k; down = null; } else down = { x: e.clientX, y: e.clientY, ox: gv.x, oy: gv.y, moved: false };
  };
  c.onpointermove = e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2 && pinch > 0) { gv.k = clamp(pinchK * span() / pinch, ...zoomRange()); draw(); return; }
    if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 8) down.moved = true; gv.x = down.ox - dx / gv.k; gv.y = down.oy - dy / gv.k; draw();
  };
  const end = (e: PointerEvent) => {
    const was = ptrs.size; ptrs.delete(e.pointerId); if (was === 2) { pinch = 0; down = null; return; }
    if (down && !down.moved && e.type === 'pointerup') {
      const r = c.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; let best = -1, bd = 30 * 30;
      if (lodOf(gv.k) !== 'sector') { const si = sectorAtScreen(gv, W, H, mx, my); down = null; if (si >= 0) { zoomIntoSector(gv, si); draw(); } return; }
      for (const s of vis) { const d = (sx(s.x) - mx) ** 2 + (sy(s.y) - my) ** 2; if (d < bd) { bd = d; best = s.id; } }
      for (const q of darkDrawn) { const d = (q.x - mx) ** 2 + (q.y - my) ** 2; if (d < bd) { bd = d; best = q.id; } }
      if (best >= 0) { gsel = best; down = null; refresh(); return; }
    }
    down = null;
  };
  c.onpointerup = end; c.onpointercancel = end;
  c.onwheel = e => { e.preventDefault(); gv.k = clamp(gv.k * (e.deltaY < 0 ? 1.15 : 0.87), ...zoomRange()); draw(); };
}
