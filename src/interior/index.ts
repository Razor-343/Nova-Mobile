// Interiors entry point (Addendum E8): switch from the flight view into the player's own ship and back, one interior at a time.
// Game rules stay out of the UI: whether you may go inside is `canEnterInterior`; the view only draws and moves the avatar.
// While inside, the flight simulation is not stepped (main.ts skips world.update); everything the interior allocates is disposed on exit.
import './interior.css';
import type { World } from '../render/scene';
import { estimateGpuBytes } from '../render/dispose';
import { P } from '../sim/game/state';
import { t } from '../core/i18n';
import { isOpen } from '../ui/panels';
import { inputOfShip } from './generate';
import { InteriorView } from './view';
import { attachControls, releaseFlightInput, type Controls } from './controls';

let view: InteriorView | null = null, controls: Controls | null = null, overlay: HTMLElement | null = null, hudLabel: HTMLElement | null = null, world: World | null = null;

// Registered at import, before the HUD's own handlers, so while inside the flight keys (E = dock, C = cruise, Esc = menu) never fire.
for (const type of ['keydown', 'keyup'] as const) addEventListener(type, e => { if (!view) return; e.stopImmediatePropagation(); controls?.key(e, type === 'keydown'); }, true);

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

export function enterInterior(w: World): boolean {
  if (interiorBlock(w)) return false;
  releaseFlightInput(w.input); world = w; view = new InteriorView(inputOfShip(P.ship, P.mods), interiorMode(w) === 'zerog');
  overlay = document.createElement('div'); overlay.id = 'interior';
  overlay.innerHTML = `<div class="i-bar"><button id="i-exit">${t('interior.exit')}</button><span id="i-where"></span></div><div class="i-stick"><i class="i-knob"></i></div><div class="i-hint">${t('interior.hint')}</div>`;
  document.body.appendChild(overlay); hudLabel = overlay.querySelector('#i-where');
  overlay.querySelector('#i-exit')!.addEventListener('click', exitInterior);
  controls = attachControls(overlay, view, exitInterior);
  document.body.classList.add('interior'); return true;
}

export function exitInterior(): void {
  if (!view) return;
  controls?.dispose(); controls = null; overlay?.remove(); overlay = null; hudLabel = null;
  view.dispose(); view = null; if (world) releaseFlightInput(world.input); world?.resize(); world = null; document.body.classList.remove('interior');
}

/** One frame inside; call from the main loop. Returns true while the interior owns the frame (the flight view is skipped). */
export function tickInterior(dt: number): boolean {
  if (!view || !world) return false;
  view.update(dt); view.render(world.renderer);
  if (hudLabel) { const s = `${view.roomName()} · ${view.zeroG ? t('interior.zerog') : t('interior.gravity')}`; if (hudLabel.textContent !== s) hudLabel.textContent = s; }
  return true;
}

/** The HUD entry button. Create once per HUD build; the caller registers it with the layout system (hud.ts). */
export function createInteriorButton(hud: HTMLElement, w: World): HTMLButtonElement {
  const b = document.createElement('button'); b.id = 'k-interior'; b.textContent = t('interior.enter'); b.hidden = true; hud.appendChild(b);
  b.addEventListener('click', () => { if (!enterInterior(w)) { const why = interiorBlock(w); if (why) import('../ui/app').then(m => m.app.toast(why)); } });
  const sync = () => { const ok = !interiorBlock(w); if (b.hidden === ok) { b.hidden = !ok; } };
  const id = setInterval(() => { if (!b.isConnected) { clearInterval(id); return; } sync(); }, 400);
  return b;
}

/** Debug/test: estimated GPU bytes of the live interior plus frame buffers, and the draw calls and triangles of its last frame. */
export function interiorStats(): { bytes: number; calls: number; triangles: number } | null {
  if (!view || !world) return null; const r = world.renderer;
  return { bytes: estimateGpuBytes(r, view.scene).total, calls: r.info.render.calls, triangles: r.info.render.triangles };
}
