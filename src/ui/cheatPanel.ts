// Developer cheat menu screen (ISL-142, Addendum E1.4). Markup and form handling only: every action calls a function in
// src/sim/game/cheats.ts, which holds the rules. Reached from Settings once the version number has been tapped seven times.
import { P } from '../sim/game/state';
import { allSites, galaxy } from '../sim/game/galaxy';
import {
  SystemHit, Entry, searchSystems, catalogue, bodiesHere, teleport, setCredits, setHull, installAnyModule, addCommodity, addItem, addModuleToStorage,
  setRep, setRank, setCrewLevel, advanceClock, revealMap, setInvulnerable, setInfiniteFuel, startCampaignMission, startChainNow, completeObjective, startAnomaly, markDev, CheatResult,
} from '../sim/game/cheats';
import { godMode, infiniteFuel, mapRevealed } from '../sim/game/devFlags';
import { MODULE } from '../content/tables';
import { MAX_RANK } from '../sim/progression';
import { esc } from '../core/util';
import { btn } from './widgets';

export interface CheatHooks {
  /** The ship or position changed: rebuild the scene from the player state. */
  reload(): void;
  save(): void;
  /** Plays a one-step event or a chain (the expedition screen owns those). */
  playEvent(id: string): void; playChain(id: string): void;
}

const SECTIONS = ['travel', 'ship', 'goods', 'pilot', 'world', 'story'] as const;
type Section = typeof SECTIONS[number];
const LABEL: Record<Section, string> = { travel: 'Travel', ship: 'Ship', goods: 'Goods', pilot: 'Pilot', world: 'World', story: 'Story' };

let sec: Section = 'travel';
let msg = '';
let hits: SystemHit[] = [];
let picked: number | null = null;
/** Values of the form fields (`data-cz`), kept so a redraw after an action does not wipe what was typed. */
const form: Record<string, string> = {};
const snapshot = (): void => { document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('#overlay [data-cz]').forEach(e => { form[e.dataset.cz!] = e.value; }); };
const val = (k: string, d = ''): string => form[k] ?? d;
const numOf = (k: string): number => Number(val(k));

const options = (list: Entry[], key: string, blank = ''): string =>
  `<select data-cz="${key}" aria-label="${key}">${blank ? `<option value="">${esc(blank)}</option>` : ''}${list.map(e => `<option value="${esc(e.id)}"${val(key) === e.id ? ' selected' : ''}>${esc(e.name)}${e.note ? ` (${esc(e.note)})` : ''}</option>`).join('')}</select>`;
const field = (k: string, d: string, attrs = 'type="number" inputmode="decimal"'): string => `<input data-cz="${k}" ${attrs} value="${esc(val(k, d))}" aria-label="${k}">`;
const row = (label: string, ...cells: string[]): string => `<div class="row"><span>${label}</span><span>${cells.join(' ')}</span></div>`;
const toggle = (label: string, on: boolean, a: string): string => row(label, btn(on ? 'On' : 'Off', a, '', 'sm' + (on ? ' pri' : '')));

export function cheatTabs(): string {
  return `<nav class="tabs">${SECTIONS.map(s => `<button class="${s === sec ? 'on' : ''}" data-a="czsec" data-v="${s}">${LABEL[s]}</button>`).join('')}</nav>`;
}

export function cheatBody(): string {
  const cat = catalogue(); const sites = allSites(P.sys).map(s => ({ id: s.id, name: s.name }));
  let h = msg ? `<p class="msg">${esc(msg)}</p>` : '';
  if (sec === 'travel') {
    const bodies = picked !== null ? bodiesHere(picked) : [];
    h += `<div class="card"><b>Find a system</b> <span class="dim">name or id (blank lists the neighbourhood)</span>
      <div class="row">${field('q', '', 'type="text" placeholder="Name or id" autocomplete="off"')}${btn('Search', 'czsearch', '', 'sm pri')}</div>
      <div class="col">${hits.map(x => btn(`${esc(x.name)} <small>#${x.id}</small>`, 'czpick', x.id, 'sm' + (x.id === picked ? ' pri' : ''))).join('') || '<p class="dim">No results yet.</p>'}</div></div>`;
    if (picked !== null) {
      h += `<div class="card"><b>${esc(galaxy()[picked]?.name ?? '#' + picked)}</b> <span class="dim">#${picked}</span>
        <div class="col">${btn('Go to the system', 'czgo', '', 'wide')}</div>
        ${row('Body or station', options(bodies, 'body'), btn('Go', 'czgo', 'body', 'sm pri'))}
        ${row('Coordinate x, z', field('cx', '0'), field('cz', '0'), btn('Go', 'czgo', 'xy', 'sm pri'))}</div>`;
    }
  } else if (sec === 'ship') {
    h += `<div class="card">${row('Credits', field('credits', String(P.credits)), btn('Set', 'czcredits', '', 'sm pri'))}</div>
      <div class="card">${row('Hull', options(cat.ships, 'hull'), btn('Switch', 'czhull', '', 'sm pri'))}
      ${row('Module', options(cat.modules, 'module'))}
      ${row('Slot', `<select data-cz="slot" aria-label="slot"><option value="">Free slot, else replace one of its kind</option>${P.mods.map((m, i) => `<option value="${i}"${val('slot') === String(i) ? ' selected' : ''}>${i + 1}: ${esc(MODULE[m].name)}</option>`).join('')}</select>`, btn('Install', 'czmodule', '', 'sm pri'))}</div>`;
  } else if (sec === 'goods') {
    h += `<div class="card"><b>Commodity</b>${row('Which', options(cat.commodities, 'commodity'), field('cqty', '10'))}
      ${row('Put it in', `<select data-cz="where" aria-label="where"><option value="hold">The hold</option>${sites.map(s => `<option value="${esc(s.id)}"${val('where') === s.id ? ' selected' : ''}>Storage: ${esc(s.name)}</option>`).join('')}</select>`, btn('Add', 'czcommodity', '', 'sm pri'))}</div>
      <div class="card"><b>Item</b>${row('Which', options(cat.items, 'item'), field('iqty', '1'), btn('Add', 'czitem', '', 'sm pri'))}</div>
      <div class="card"><b>Module to storage</b>${row('Which', options(cat.modules, 'smodule'))}
      ${row('Where', `<select data-cz="swhere" aria-label="swhere">${sites.map(s => `<option value="${esc(s.id)}"${val('swhere') === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`, btn('Store', 'czstore', '', 'sm pri'))}</div>`;
  } else if (sec === 'pilot') {
    h += `<div class="card">${row('Reputation', options(cat.factions, 'faction'), field('rep', '50'), btn('Set', 'czrep', '', 'sm pri'))}
      ${row(`Pilot rank (1-${MAX_RANK})`, field('rank', '5'), btn('Set', 'czrank', '', 'sm pri'))}
      ${row('Crew level (1-10)', field('crew', '5'), btn('Set all', 'czcrew', '', 'sm pri'))}</div>`;
  } else if (sec === 'world') {
    h += `<div class="card">${row('Advance the clock', field('amount', '1'), `<select data-cz="unit" aria-label="unit"><option value="1">hours</option><option value="24"${val('unit') === '24' ? ' selected' : ''}>days</option></select>`, btn('Advance', 'czclock', '', 'sm pri'))}</div>
      <div class="card">${toggle('Reveal the whole map', mapRevealed(), 'czreveal')}${toggle('Invulnerable', godMode(), 'czgod')}${toggle('Infinite fuel', infiniteFuel(), 'czfuel')}</div>`;
  } else {
    h += `<div class="card">${row('Campaign mission', options(cat.missions, 'mission'), btn('Start', 'czmission', '', 'sm pri'))}
      ${row('Event chain', options(cat.chains, 'chain'), btn('Play', 'czchain', '', 'sm pri'))}
      ${row('Event', options(cat.events, 'event'), btn('Play', 'czevent', '', 'sm pri'))}
      ${row('Anomaly', options(cat.anomalies, 'anomaly'), btn('Find', 'czanomaly', '', 'sm pri'))}</div>
      <div class="card">${row('Current objective', btn('Complete it', 'czcomplete', '', 'sm pri'))}</div>`;
  }
  return h;
}

export function registerCheatActs(acts: Record<string, (arg: string) => void>, hooks: CheatHooks): void {
  const done = (r: CheatResult, reload = false): void => { msg = r.msg; if (r.ok) { hooks.save(); if (reload) hooks.reload(); } };
  const act = (name: string, f: (v: string) => void): void => { acts[name] = v => { snapshot(); f(v); }; };
  act('czsec', v => { sec = v as Section; msg = ''; });
  act('czsearch', () => { hits = searchSystems(val('q')); picked = null; msg = hits.length ? '' : 'No system matches.'; });
  act('czpick', v => { picked = Number(v); msg = ''; });
  act('czgo', v => {
    if (picked === null) return;
    if (v === 'body') { if (!val('body')) { msg = 'Pick a body first.'; return; } done(teleport({ sys: picked, body: val('body') }), true); }
    else if (v === 'xy') done(teleport({ sys: picked, x: numOf('cx'), z: numOf('cz') }), true);
    else done(teleport({ sys: picked }), true);
  });
  act('czcredits', () => done(setCredits(numOf('credits'))));
  act('czhull', () => done(val('hull') ? setHull(val('hull')) : { ok: false, msg: 'Pick a hull first.' }, true));
  act('czmodule', () => done(val('module') ? installAnyModule(val('module'), val('slot') === '' ? undefined : Number(val('slot'))) : { ok: false, msg: 'Pick a module first.' }, true));
  act('czcommodity', () => done(val('commodity') ? addCommodity(val('commodity'), numOf('cqty'), val('where', 'hold')) : { ok: false, msg: 'Pick a commodity first.' }));
  act('czitem', () => done(val('item') ? addItem(val('item'), numOf('iqty')) : { ok: false, msg: 'Pick an item first.' }));
  act('czstore', () => done(val('smodule') ? addModuleToStorage(val('smodule'), val('swhere') || allSites(P.sys)[0]?.id || '') : { ok: false, msg: 'Pick a module first.' }));
  act('czrep', () => done(val('faction') ? setRep(val('faction'), numOf('rep')) : { ok: false, msg: 'Pick a faction first.' }));
  act('czrank', () => done(setRank(numOf('rank'))));
  act('czcrew', () => done(setCrewLevel(numOf('crew'))));
  act('czclock', () => done(advanceClock(numOf('amount') * Number(val('unit', '1')))));
  act('czreveal', () => done(revealMap()));
  act('czgod', () => done(setInvulnerable()));
  act('czfuel', () => done(setInfiniteFuel()));
  act('czmission', () => done(val('mission') ? startCampaignMission(val('mission')) : { ok: false, msg: 'Pick a mission first.' }));
  act('czchain', () => { if (!val('chain')) { msg = 'Pick a chain first.'; return; } const r = startChainNow(val('chain')); done(r); if (r.ok) hooks.playChain(val('chain')); });
  act('czevent', () => { if (!val('event')) { msg = 'Pick an event first.'; return; } markDev(); hooks.save(); hooks.playEvent(val('event')); });
  act('czanomaly', () => done(val('anomaly') ? startAnomaly(val('anomaly')) : { ok: false, msg: 'Pick an anomaly first.' }, true));
  act('czcomplete', () => done(completeObjective()));
}
