// Interiors entry point (Addendum E8): switch from the flight view into the player's own ship and back, one interior at a time.
// Game rules stay out of the UI: whether you may go inside is `canEnterInterior`; the view only draws and moves the avatar.
// While inside, the flight simulation is not stepped (main.ts skips world.update); everything the interior allocates is disposed on exit.
// First person (ISL-198): a reticle marks what you look at and the use button acts on it: a counter opens its station tab, a ladder or lift changes deck,
// and the airlock crosses between your docked ship and the station (one interior at a time: the old view is disposed before the next is built).
import './interior.css';
import type { World } from '../render/scene';
import { estimateGpuBytes } from '../render/dispose';
import { P } from '../sim/game/state';
import { t } from '../core/i18n';
import { dockBlock, isOpen, openSiteTab } from '../ui/panels';
import type { Body } from '../sim/game/galaxy';
import { galaxyDays } from '../sim/clock';
import { inputOfShip } from './generate';
import { InteriorView } from './view';
import { dockedStation, stationInputOf, stationLayoutFor } from './dock';
import type { StationInput } from './stations';
import { attachControls, releaseFlightInput, type Controls } from './controls';
import type { Target } from './aim';

let view: InteriorView | null = null, controls: Controls | null = null, overlay: HTMLElement | null = null, hudLabel: HTMLElement | null = null, world: World | null = null;
// Station interiors: the docked body (null for a debug-only station), whether the first counter already did the full landing, and the on-screen use button and note.
let station: Body | null = null, arrived = false, away = false, actBtn: HTMLButtonElement | null = null, noteEl: HTMLElement | null = null, reticle: HTMLElement | null = null, lastPoint = '', lastNote = '';

// Registered at import, before the HUD's own handlers, so while inside the flight keys (E = dock, C = cruise, Esc = menu) never fire.
for (const type of ['keydown', 'keyup'] as const) addEventListener(type, e => { if (!view || isOpen()) return; // a panel over the interior gets the keys itself
    e.stopImmediatePropagation(); controls?.key(e, type === 'keydown'); }, true);

export const interiorActive = (): boolean => view !== null;
/** The live view (tests and debug hooks). */
export const interiorView = (): InteriorView | null => view;
/** Docked = in dock range of a station (artificial gravity). Otherwise, with the drive off (ship at rest), the interior is zero-g. */
export function interiorMode(w: World): 'gravity' | 'zerog' { return w.context.kind === 'body' && w.context.label === 'DOCK' ? 'gravity' : 'zerog'; }
/** Why the player cannot go inside right now, or null when they can. */
export function interiorBlock(w: World): string | null {
  if (view) return 'Already inside.';
  if (w.paused || isOpen()) return 'Close the open panel first.';
  if (w.hostileNear(2200)) return 'Hostiles are too close.';
  if (interiorMode(w) === 'gravity') return null;
  const p = w.player; if (Math.hypot(p.vx, p.vz) > 1) return 'Drive off first: stop the ship.';
  return null;
}

/** Why the player cannot go inside the station they are docked at, or null when they can. */
export function stationBlock(w: World): string | null {
  const b = dockedStation(w); if (!b) return 'No station in dock range.';
  const base = interiorBlock(w); if (base) return base;
  const why = dockBlock(b); return why ? `${b.name}: ${why}` : null;
}

/** `target`: your ship (default), or the station or base you are docked at. */
export function enterInterior(w: World, target: 'ship' | 'station' = 'ship'): boolean {
  if (target === 'station') {
    if (stationBlock(w)) return false;
    const b = dockedStation(w)!, input = stationInputOf(b); if (!input) return false;
    open(w, new InteriorView(stationLayoutFor(input), false, { airlock: true }), b); return true;
  }
  if (interiorBlock(w)) return false;
  const docked = interiorMode(w) === 'gravity' ? dockedStation(w) : null;
  open(w, new InteriorView(inputOfShip(P.ship, P.mods), !docked && interiorMode(w) === 'zerog', { airlock: !!docked && !dockBlock(docked) }), docked); return true;
}
/** Debug/test: walk into a station of any kind, docked or not (screenshots, frame-time and leak checks of every station type). */
export function enterStationSpec(w: World, input: StationInput): boolean {
  if (view) return false; open(w, new InteriorView(stationLayoutFor(input), false), null); return true;
}

function open(w: World, v: InteriorView, at: Body | null): void {
  releaseFlightInput(w.input); world = w; view = v; station = at; arrived = false; away = false; lastPoint = lastNote = '';
  overlay = document.createElement('div'); overlay.id = 'interior';
  const fp = v.firstPerson, float = fp && v.zeroG;
  overlay.innerHTML = `<div class="i-bar"><button id="i-exit">${t('interior.exit')}</button><span id="i-where"></span></div><div class="i-note" id="i-note" role="status" hidden></div>`
    + (fp ? '<div class="i-reticle" id="i-reticle" aria-hidden="true"></div>' : '')
    + (float ? `<div class="i-float"><button data-hold="rise:1" aria-label="${t('interior.rise')}">▲</button><button data-hold="rise:-1" aria-label="${t('interior.sink')}">▼</button><button data-hold="roll:-1" aria-label="${t('interior.rollLeft')}">⟲</button><button data-hold="roll:1" aria-label="${t('interior.rollRight')}">⟳</button></div>` : '')
    + `<button class="i-act" id="i-act" hidden></button><div class="i-stick"><i class="i-knob"></i></div><div class="i-hint">${t(fp ? (float ? 'interior.hintFloat' : 'interior.hintFirst') : 'interior.hint')}</div>`;
  overlay.classList.toggle('fp', fp);
  document.body.appendChild(overlay); hudLabel = overlay.querySelector('#i-where'); noteEl = overlay.querySelector('#i-note'); actBtn = overlay.querySelector('#i-act');
  overlay.querySelector('#i-exit')!.addEventListener('click', exitInterior); reticle = overlay.querySelector('#i-reticle');
  actBtn!.addEventListener('click', useNearest);
  controls = attachControls(overlay, v, exitInterior, useNearest);
  document.body.classList.add('interior');
}

/** Act on what you look at (or stand at): a counter opens the existing station screen on its tab (closing it, Depart, returns here),
 *  a ladder or lift changes deck, the airlock crosses between ship and station. */
export function useNearest(): boolean {
  const tg = view?.target(); if (!view || !tg || away) return false;
  if (tg.kind === 'lift') return view.climb(tg);
  if (tg.kind === 'airlock') return crossAirlock();
  if (!station) { import('../ui/app').then(m => m.app.toast(t('interior.notDocked'))); return false; }
  if (!openSiteTab(station, tg.point.tab, !arrived)) return false;
  arrived = true; return true;
}

/** Through the airlock: from your docked ship into the station, or from the station back aboard. The galaxy clock keeps running throughout. */
export function crossAirlock(): boolean {
  if (!view || !world || !station) return false;
  const w = world, b = station, toStation = view.layout.kind === 'ship';
  const input = toStation ? stationInputOf(b) : null; if (toStation && (!input || dockBlock(b))) return false;
  const was = arrived; exitInterior();
  const next = toStation ? new InteriorView(stationLayoutFor(input!), false, { airlock: true }) : new InteriorView(inputOfShip(P.ship, P.mods), false, { airlock: true });
  open(w, next, b); arrived = was; return true;
}

const liftGoesUp = (q: { from: number; to: number }, deck: number): boolean => (q.from === deck ? q.to : q.from) > deck;
const targetLabel = (tg: Target): string => tg.kind === 'point' ? t('interior.use', { what: tg.point.label })
  : tg.kind === 'lift' ? t(liftGoesUp(tg.lift, view?.avatar.deck ?? 0) ? 'interior.up' : 'interior.down', { kind: t(tg.lift.kind === 'lift' ? 'interior.lift' : 'interior.ladder') })
  : t(view?.layout.kind === 'ship' ? 'interior.toStation' : 'interior.toShip', { name: station?.name ?? '' });

export function exitInterior(): void {
  if (!view) return;
  controls?.dispose(); controls = null; overlay?.remove(); overlay = null; hudLabel = null; actBtn = noteEl = reticle = null; station = null;
  view.dispose(); view = null; if (world) releaseFlightInput(world.input); world?.resize(); world = null; document.body.classList.remove('interior');
}

/** One frame inside; call from the main loop. Returns true while the interior owns the frame (the flight view is skipped). */
export function tickInterior(dt: number): boolean {
  if (!view || !world) return false;
  const panel = isOpen();
  if (panel !== away) { away = panel; overlay?.classList.toggle('away', panel); controls?.reset(); lastPoint = lastNote = ''; } // the station screen is open over us: the avatar stands still
  if (!panel) { view.hours = (galaxyDays() % 1) * 24; view.update(dt); }
  view.render(world.renderer);
  if (!panel) {
    const tg = view.target(), id = tg ? `${tg.id}@${view.avatar.deck}` : '';
    if (id !== lastPoint && actBtn) { lastPoint = id; actBtn.hidden = !tg; if (tg) actBtn.textContent = targetLabel(tg); }
    const aimed = !!view.aimed(); if (reticle && reticle.classList.contains('on') !== aimed) reticle.classList.toggle('on', aimed);
    const note = view.lockNear()?.reason ?? ''; if (note !== lastNote && noteEl) { lastNote = note; noteEl.textContent = note; noteEl.hidden = !note; }
  }
  if (hudLabel) { const s = `${view.roomName()} · ${view.zeroG ? t('interior.zerog') : t('interior.gravity')}`; if (hudLabel.textContent !== s) hudLabel.textContent = s; }
  return true;
}

/** The HUD entry button. Create once per HUD build; the caller registers it with the layout system (hud.ts).
 *  Docked at a station you may enter, it asks whether to go into your ship or the station; otherwise it goes straight to your ship. */
export function createInteriorButton(hud: HTMLElement, w: World): HTMLButtonElement {
  const b = document.createElement('button'); b.id = 'k-interior'; b.textContent = t('interior.enter'); b.hidden = true; hud.appendChild(b);
  const toast = (why: string | null) => { if (why) import('../ui/app').then(m => m.app.toast(why)); };
  b.addEventListener('click', () => {
    const ship = !interiorBlock(w), stn = !stationBlock(w);
    if (ship && stn) { choose(w); return; }
    if (ship) { enterInterior(w); return; }
    toast(interiorBlock(w));
  });
  const sync = () => { const ok = !interiorBlock(w); if (b.hidden === ok) { b.hidden = !ok; } };
  const id = setInterval(() => { if (!b.isConnected) { clearInterval(id); return; } sync(); }, 400);
  return b;
}

/** The ship-or-station chooser (a modal over the game; the HUD layout is not involved). */
function choose(w: World): void {
  if (document.getElementById('i-pick')) return;
  const name = dockedStation(w)?.name ?? '';
  const d = document.createElement('div'); d.id = 'i-pick'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', t('interior.pickTitle'));
  d.innerHTML = `<div class="i-pick-box"><h3>${t('interior.pickTitle')}</h3><button id="i-pick-ship">${t('interior.pickShip')}</button><button id="i-pick-station"></button><button id="i-pick-cancel" class="dim">${t('interior.pickCancel')}</button></div>`;
  d.querySelector('#i-pick-station')!.textContent = name;
  const done = () => d.remove();
  d.querySelector('#i-pick-ship')!.addEventListener('click', () => { done(); enterInterior(w, 'ship'); });
  d.querySelector('#i-pick-station')!.addEventListener('click', () => { done(); enterInterior(w, 'station'); });
  d.querySelector('#i-pick-cancel')!.addEventListener('click', done);
  d.addEventListener('click', e => { if (e.target === d) done(); });
  document.body.appendChild(d);
}

/** Debug/test: estimated GPU bytes of the live interior plus frame buffers, and the draw calls and triangles of its last frame. */
export function interiorStats(): { bytes: number; calls: number; triangles: number } | null {
  if (!view || !world) return null; const r = world.renderer;
  return { bytes: estimateGpuBytes(r, view.scene).total, calls: r.info.render.calls, triangles: r.info.render.triangles };
}
