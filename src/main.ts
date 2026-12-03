// Entry point: boot, game loop, wiring between the simulation and the interfaces.
import './style.css';
import { app } from './ui/app';
import { World } from './render/scene';
import { galaxy, hubStart, route, systemDetail } from './sim/game/galaxy';
import { LEGACY_SIZE, extendRoute, generatedSectors, galaxySize, homeSystemId, isScaled, plotRoute, routeScaled, setGalaxySize } from './sim/game/galaxyScale';
import { P, newPlayer } from './sim/game/state';
import { syncWorld, lastCatchUp, registerWorldHandlers } from './sim/game/worldTick';
import { formatReal, realMs } from './sim/clock';
import { loadBest, save, initSaves } from './save/store';
import { t } from './core/i18n';
import { initQuality } from './core/quality';
import { initPanels, titleScreen, deathScreen, isOpen, openHail, openBoarding, pumpInterstellar } from './ui/panels';
import { interstellarActive } from './ui/interstellarPanel';
import { takeEncounter } from './sim/game/arenaBoarding';
import { pollRivalHail } from './ui/rivalHail';
import { initHud, updateHud } from './ui/hud';
import { stopLayout } from './ui/layout/manager';
import { finish } from './sim/game/missions';
import { genKilled } from './sim/game/missionGen';
import { initAudio } from './audio';
import { beginTutorial, initTutorial, setPersist, tickTutorial } from './ui/tutorial/runtime';
import { tickRoute } from './ui/routeAuto';
import { interiorActive, interiorBlock, interiorStats, tickInterior, interiorView, enterInterior, enterStationSpec, exitInterior, stationBlock, useNearest } from './interior';
import type { StationInput } from './interior/stations';
import { dockedStation } from './interior/dock';

function safeStorage(): Storage | null { try { return localStorage; } catch { return null; } }
const toastEl = document.getElementById('toast')!;
app.toast = (msg: string) => {
  const d = document.createElement('div'); d.textContent = msg; d.title = msg; toastEl.appendChild(d);
  // The toast lane has a fixed box (layout system, ISL-72): drop the oldest toasts until the newest fit.
  const full = () => [...toastEl.children].reduce((h, c) => h + (c as HTMLElement).offsetHeight + 4, -4) > toastEl.clientHeight + 0.5;
  while (toastEl.children.length > 1 && (toastEl.children.length > 4 || full())) toastEl.firstChild!.remove();
  setTimeout(() => d.classList.add('out'), 3200); setTimeout(() => d.remove(), 3800);
};

app.startGame = async (name: string | null, skipTutorial = false, size: number = LEGACY_SIZE) => {
  const fresh = !!name;
  if (name) {
    setGalaxySize(size);
    const home = isScaled(size) ? galaxy()[homeSystemId()] : galaxy().find(s => s.capital && s.faction === 'concord')!;
    // New games fly the real star-system layout (ISL-63) at every galaxy size; saves from before it keep the legacy one (layout.ts).
    newPlayer(name, home.id, 'real'); if (isScaled(size)) P.galaxySize = size;
    beginTutorial(home.id, skipTutorial);
    // Start beside the capital's trade hub so the first dock is seconds away.
    const start = hubStart(home.id); P.pos = start.pos; P.frame = start.frame;
    save();
  } else if (!await loadBest()) { titleScreen(); return; }
  const world = new World(document.getElementById('gl') as HTMLCanvasElement);
  app.world = world;
  world.on.toast = app.toast;
  world.on.dead = () => setTimeout(deathScreen, 1400);
  world.on.jumped = () => { save(); app.toast(t('start.arrived', { system: galaxy()[P.sys].name })); };
  world.on.missionDone = m => { const msg = m.type === 'gen' ? genKilled(m) : finish(m); if (msg) app.toast(msg); };
  registerWorldHandlers();
  world.load(P.sys);
  initHud(world);
  setPersist(save); initTutorial();
  document.body.classList.add('playing');
  if (fresh && skipTutorial) {
    const hub = world.det.bodies.find(b => b.sub === 'tradehub'); if (hub) world.nav = hub;
    setTimeout(() => app.toast(t('start.welcome', { name: P.name })), 600);
    setTimeout(() => app.toast(t('start.dockHint')), 4200);
  }
  // Reopening a save: the galaxy clock kept running, so the world catches up now (sim/game/worldTick.ts).
  syncWorld(); pumpInterstellar(app.toast); // a trip that ended, or a hold that began, while the game was closed
  if (lastCatchUp.away > 0) setTimeout(() => app.toast(t('start.awayReturn', { days: String(lastCatchUp.away), time: formatReal(realMs(lastCatchUp.away)) })), 900);
  let last = performance.now(), lastSync = last;
  let stopped = false;
  const loop = (now: number) => {
    if (stopped) return;
    if (now - lastSync >= 1000) { lastSync = now; syncWorld(); pumpInterstellar(app.toast); } // the galaxy day rolls over on the wall clock, not on player actions (ISL-65)
    const dt = Math.min(0.25, (now - last) / 1000); last = now; // the sim steps at a fixed 60 Hz; a long stall is clamped by FixedStep
    // Docked (ISL-195): the dock clamp holds the ship while the station screen or an interior is up; back in the flight view the ship is free.
    if (world.arena.docked && !isOpen() && !interiorActive()) world.arena.undock();
    if (interiorActive() && !world.arena.docked) { const b = dockedStation(world); if (b) world.arena.dock(b); } // walked in from dock range: docked while inside
    if (interiorActive()) {
      // Inside: the system keeps running at the normal rate (docked, or stopped in open space); only the flight view is not drawn.
      world.update(dt); world.skipFrame(); tickInterior(dt);
      if (!world.arena.docked && world.hostileNear(2200)) { exitInterior(); app.toast(t('station.hostileExit')); } // undocked, nothing protects the ship: back to the controls
    } else if (world.arena.docked) { world.update(dt); world.skipFrame(); } // the station screen is up: the system runs behind it
    else if (!world.paused && !interstellarActive()) { world.update(dt); world.render(Math.min(dt, 0.05)); updateHud(); tickTutorial(dt); tickRoute(world); const hail = pollRivalHail(world.arena); if (hail) openHail(hail); const board = takeEncounter(world.arena); if (board) openBoarding(board); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  /** Test teardown: stops the render loop, the HUD layout tick and every CSS animation / backdrop blur, and releases the WebGL context, so a software-GL page with a huge canvas closes promptly
   *  (an infinite tab-hint pulse over the blurred overlay kept the software compositor busy at 2552x1351). */
  const stop = () => { stopped = true; document.documentElement.classList.add('stopped'); stopLayout(); const r = world.renderer; r.dispose(); r.forceContextLoss(); };
  // Background tabs get no animation frames; save when the app is hidden so progress survives.
  document.addEventListener('visibilitychange', () => { if (document.hidden && !isOpen()) save(); });
  if (import.meta.env.DEV) (window as any).__game = { world, P: () => P, galaxy, systemDetail, route, generatedSectors, syncWorld, stop, interior: { enter: (target?: 'ship' | 'station') => enterInterior(world, target), enterSpec: (i: StationInput) => enterStationSpec(world, i), use: useNearest, exit: exitInterior, view: interiorView, stats: interiorStats, block: () => interiorBlock(world), stationBlock: () => stationBlock(world) }, plotRoute, extendRoute, routeFull: (a: number, b: number) => isScaled(galaxySize()) ? routeScaled(a, b) : route(a, b) }; // debug handle, dev server only
};

// Quality tier: the player's stored choice, else a hint from the device. Must be set before the renderer is created.
initQuality(safeStorage(), {
  cores: navigator.hardwareConcurrency, memoryGB: (navigator as any).deviceMemory, devicePixelRatio: window.devicePixelRatio,
  mobile: matchMedia('(pointer: coarse)').matches,
});
initAudio(); // subscribes to the event bus; unlocks on the first tap (title Start); a no-op without Web Audio
initPanels();
// Open storage and find the best save before the title screen so Continue is accurate; never block the title on a failure.
initSaves().then(r => {
  if (r.quarantined.length) setTimeout(() => app.toast(t('start.saveRestored')), 800);
}).catch(() => { }).finally(titleScreen);
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => { });
