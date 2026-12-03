// Flight HUD: touch stick, action buttons, status bars, radar, on-screen markers, keyboard.
import { createInteriorButton } from '../interior';
import { app } from './app';
import { drawBubble } from './driveBubble';
import { World, isShip, Ship, Roid } from '../render/scene';
import { FACTION } from '../content/tables';
import { Body, galaxy } from '../sim/game/galaxy';
import { routePlotting } from '../sim/game/navigation';
import { P } from '../sim/game/state';
import { approach, galaxyScreen, systemScreen, menuScreen, isOpen } from './panels';
import { clamp, fmt, hex } from '../core/util';
import { t as i18n } from '../core/i18n';
import { txt, css } from './dom';
import { initCombatHud, updateCombatHud } from './combatHud';
import { arcAlpha, avoidRects, combatState, edgePoint, offscreen, popupMotion, screenAngle, Rect } from '../render/hudmath';
import { initFleetHud, updateFleetHud } from './fleetHud';
import { initInvWindows } from './invWindows';
import { RETICLE_R, hullMarkerPx, needsHullMarker, bracketSize, inFiringArc, reticleShape, wedgePath, wrapAngle } from './reticle';
import { TOUCH_GIMBAL, GIMBAL } from '../sim/game/arena';
import { safeRect } from '../render/combatCamera';
import { largestGap } from './layout/geometry';
import { initContactsHud, updateContactsHud, drawRadarContacts } from './contactsHud';
import { frontierAct } from './frontierPanel';
import { save } from '../save/store';
import { syncWorld } from '../sim/game/worldTick';
import { beginBoarding } from '../sim/game/arenaBoarding';
import { clearLayoutRegistry, hudBlocks, initLayout, onLayoutChange, registerFixed, registerFloat, registerObstacle, registerFloatWhenPresent, phoneSheetOpen, portraitSheetBand, requestLayout, runLayout, closePhoneWindows, onWindowOpened } from './layout/manager';
import { clamp as clampN } from './layout/geometry';
import { KM_PER_GU, distanceReadout, formatSpeed, hudDistance } from '../sim/game/scale';
import type { Zone } from '../sim/game/systemGen';
import { gameDay } from '../sim/clock';

const KEY_SEEN = 'driftline.hudkey.seen';
let w: World;
const $ = (id: string) => document.getElementById(id)!;
let radar: CanvasRenderingContext2D;
const labels: HTMLDivElement[] = [];
const edges: Record<string, HTMLElement> = {};
const arcs: HTMLElement[] = [];
const pops: HTMLElement[] = [];
/** Pixels kept clear at the screen edge for edge indicators (status block, radar, buttons). Safe-area insets are added at runtime. */
const EDGE_INSET = { l: 28, t: 76, r: 28, b: 96 };

const icon = (name: string, cls = 'ic') => `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
const bar = (id: string, ic: string, color: string, title: string) => `<div class="hb" title="${title}">${icon(ic)}<span class="bl">${i18n('hud.bar.' + ic)}</span><span class="bar"><i id="${id}" style="background:${color}"></i></span></div>`;

export function initHud(world: World) {
  w = world; clearLayoutRegistry();
  $('hud').innerHTML = `
    <div id="touch"></div>
    <div id="dmg"></div>
    <div id="lcol">
    <div id="stat">
      <div class="bars">
        ${bar('b-sh', 'shield', '#4fb8ff', 'Shield')}${bar('b-hu', 'hull', '#ff9a4a', 'Hull')}${bar('b-en', 'energy', '#b6f04a', 'Energy')}${bar('b-fu', 'fuel', '#c09aff', 'Jump fuel')}${bar('b-dv', 'deltav', '#7de0c0', 'Delta-v: velocity change left in the reaction-mass tank')}
      </div>
      <div id="info"><b id="i-sys"></b> <i class="dev" id="i-dev" title="Developer menu used in this game" hidden>DEV</i><br>Day <span id="i-day"></span> · <span id="i-cr"></span> cr<br><span id="i-sp"></span> <i class="cz" id="i-cz"></i><small id="i-zone"></small></div>
    </div>
    <div id="mrow">
    <div id="menu">
      <button id="menu-btn" aria-label="${i18n('hud.menu')}" aria-expanded="false" aria-controls="radial">${icon('menu', 'ic lg')}</button>
      <div id="radial" role="menu" aria-hidden="true">
        <button role="menuitem" class="rb r0" data-h="galaxy" tabindex="-1">${icon('map')}<span>${i18n('hud.map')}</span></button>
        <button role="menuitem" class="rb r1" data-h="system" tabindex="-1">${icon('system')}<span>${i18n('hud.system')}</span></button>
        <button role="menuitem" class="rb r2" data-h="menu" tabindex="-1">${icon('ship')}<span>${i18n('hud.ship')}</span></button>
        <button role="menuitemcheckbox" class="rb r3 tog" id="k-shake" data-h="shake" tabindex="-1">${icon('shake')}<span>${i18n('hud.shake')}</span></button>
        <button role="menuitemcheckbox" class="rb r4 tog" id="k-dmg" data-h="dmgnum" tabindex="-1">${icon('number')}<span>${i18n('hud.damageNumbers')}</span></button>
        <button role="menuitemcheckbox" class="rb r5 tog" id="k-frame" data-h="frame" tabindex="-1">${icon('target')}<span>${i18n('hud.frame')}</span></button>
      </div>

    </div>
    </div>
    </div>
    <canvas id="radar" width="240" height="240"></canvas>
    <div id="readouts"><div id="tgt"><button id="t-x" class="tx" data-h="untarget" aria-label="${i18n('hud.untarget')}">✕</button><b id="t-name"></b><small id="t-sub"></small><span class="tb" id="t-shb"><i id="t-sh" style="background:#4fb8ff"></i></span><span class="tb"><i id="t-hl"></i></span></div>
    <div id="navbox"><b id="n-name"></b><small id="n-sub"></small></div></div>
    <div id="wclip"><svg id="reticle" width="120" height="120" viewBox="-60 -60 120 120" aria-hidden="true"><path id="rt-cone"/><circle id="rt-ring" r="${RETICLE_R}"/><path id="rt-hull" d="M0 -.5L.36 .5L0 .28L-.36 .5Z"/><path id="rt-nose" d="M0 -8L7 5L0 1L-7 5Z"/><circle id="rt-pro" r="4.5"/><path id="rt-retro" d="M-4 -4L4 4M4 -4L-4 4"/></svg></div><div id="lead"></div><div id="labels"></div><div id="edges"></div><div id="popups"></div><div id="bracket"></div>
    <div id="stick"><i></i></div><div id="dbg"></div>
    <div id="btns">
      <button id="k-dock" data-h="dock" aria-label="${i18n('hud.controls')}" title="${i18n('hud.controls')}">${icon('controls', 'ic lg')}</button>
      <button id="k-ctx" class="ctx"><span id="k-ctx-l"></span><small id="k-ctx-s"></small></button>
      <div class="rowb"><button class="zb" data-h="zoomin" aria-label="${i18n('hud.zoomIn')}">${icon('plus')}</button><button class="zb" data-h="zoomout" aria-label="${i18n('hud.zoomOut')}">${icon('minus')}</button><button class="fc" data-h="face" id="k-face" aria-pressed="false">${i18n('hud.face')}</button><button class="nc" data-h="auto" id="k-auto">${icon('auto')}${i18n('hud.auto')}</button><button class="nc" data-h="cruise" id="k-cruise">${icon('cruise')}${i18n('hud.cruise')}</button></div>
      <div class="rowb"><button data-h="assist" id="k-assist" class="on">${i18n('hud.assist')}</button><button data-h="target" class="mid">${icon('target')}<span>${i18n('hud.target')}</span></button><button id="k-msl" class="mid">${icon('missile')}<span>${i18n('hud.missile')}</span></button><button id="k-fire" class="fire">${icon('fire')}<span>${i18n('hud.fire')}</span></button></div>
    </div>`;
  radar = ($('radar') as HTMLCanvasElement).getContext('2d')!;
  // The combat panel fills the space under the left column, which grows with the real layout's readouts and the sensor
  // row: publish where it ends (CSS --lcol-b) so the panel never climbs over the menu buttons.
  const lcol = $('lcol'), lcolB = () => document.documentElement.style.setProperty('--lcol-b', `${Math.ceil(lcol.getBoundingClientRect().bottom)}px`);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(lcolB).observe(lcol);
  addEventListener('resize', lcolB); lcolB();
  for (let i = 0; i < 14; i++) { const d = document.createElement('div'); d.className = 'lbl'; $('labels').appendChild(d); labels.push(d); }
  // Edge indicators, damage arcs and popups are pooled: created here, only restyled afterwards.
  for (const [k, cls] of [['nav', 'nav'], ['tgt', 'tgt'], ['m0', 'msl'], ['m1', 'msl'], ['m2', 'msl'], ['m3', 'msl']]) {
    const e = document.createElement('div'); e.className = `edge ${cls}`; e.innerHTML = `${icon('arrow')}<span></span>`; $('edges').appendChild(e); edges[k] = e;
  }
  for (let i = 0; i < 4; i++) { const a = document.createElement('div'); a.className = 'arc'; $('dmg').appendChild(a); arcs.push(a); }
  for (let i = 0; i < 12; i++) { const p = document.createElement('div'); p.className = 'pop'; $('popups').appendChild(p); pops.push(p); }
  frame = 0; combat = false;
  syncToggles();

  const tap: Record<string, () => void> = {
    galaxy: () => { closeRadial(); galaxyScreen(); }, system: () => { closeRadial(); systemScreen(); }, menu: () => { closeRadial(); menuScreen('ship'); },
    shake: () => { w.setFeel({ shake: !w.feel.shake }); syncToggles(); app.toast(i18n(w.feel.shake ? 'hud.shakeOn' : 'hud.shakeOff')); },
    dmgnum: () => { w.setFeel({ damageNumbers: !w.feel.damageNumbers }); syncToggles(); app.toast(i18n(w.feel.damageNumbers ? 'hud.dmgOn' : 'hud.dmgOff')); },
    zoomin: () => w.zoomBy(0.7), zoomout: () => w.zoomBy(1.4),
    face: () => { w.face = !w.face; syncToggles(); app.toast(i18n(w.face ? 'hud.faceOn' : 'hud.faceOff')); },
    frame: () => { w.setFeel({ combatFraming: !w.feel.combatFraming }); syncToggles(); app.toast(i18n(w.feel.combatFraming ? 'hud.frameOn' : 'hud.frameOff')); },
    dock: closePhoneWindows, untarget: tap_untarget, auto: toggleAuto, cruise: toggleCruise, assist: toggleAssist, target: () => w.cycleTarget(),
  };
  $('hud').addEventListener('click', e => { const el = (e.target as HTMLElement).closest('[data-h]') as HTMLElement; if (el) tap[el.dataset.h!](); });
  $('radar').addEventListener('click', systemScreen);
  // Touch input switches on aim assist (wider gimbal, auto-lock on FIRE, lead marker); the latest mouse or key input switches it off again.
  window.addEventListener('pointerdown', e => { w.input.touchAim = e.pointerType !== 'mouse'; }, true);
  window.addEventListener('keydown', () => { w.input.touchAim = false; }, true);
  $('stat').addEventListener('click', () => app.toast(i18n('hud.key')));
  // First run: explain the bars once the tutorial coach line is out of the way (they share the same screen area in portrait).
  if (!localStorage.getItem(KEY_SEEN)) {
    const wait = setInterval(() => {
      const c = document.getElementById('coach');
      if (c && !c.classList.contains('hide')) return;
      clearInterval(wait);
      try { localStorage.setItem(KEY_SEEN, '1'); } catch { /* private mode */ }
      app.toast(i18n('hud.key'));
    }, 1500);
  }
  $('menu-btn').addEventListener('click', () => setRadial(!$('menu').classList.contains('open')));
  // Tapping the play field or pressing Escape closes the radial menu.
  $('touch').addEventListener('pointerdown', () => closeRadial());
  $('k-ctx').addEventListener('click', contextAction);
  hold($('k-fire'), v => w.input.fire = v); hold($('k-msl'), v => w.input.fire2 = v);
  initTouch(); initKeys(); initCombatHud(w); initFleetHud(w); initContactsHud(w); initInvWindows();
  initHudLayout();
}

/** Registers every HUD element with the layout system (ISL-72). Fixed clusters are anchored by CSS and reserve their rects; the rest are placed
 *  into the free space, in priority order. New HUD elements join here: registerFixed for a corner cluster, registerFloat for anything movable. */
function initHudLayout() {
  initLayout($('hud')); onWindowOpened(closeRadial, () => $('menu').classList.contains('open')); // phones: one panel at a time
  registerFixed($('lcol'), 'status', 'top-left');
  registerFixed($('radar'), 'radar', 'top-right'); registerFixed($('btns'), 'buttons', 'bottom-right');
  registerObstacle(document.getElementById('rt-ring') as unknown as SVGElement, 'reticle'); registerObstacle($('bracket'), 'bracket'); // world-anchored: reserved, never moved
  registerFloat($('radial'), 'radial', 'top-left', 'tl', { below: 'status', phoneSheet: true }); // the context (radial) menu opens under the menu row; on phones it is a sheet like the windows
  registerFloat($('fleet'), 'wing-chips', 'top-right', 'tr');
  registerFloat(createInteriorButton($('hud'), w), 'interior', 'bottom-right', 'br', { below: 'buttons' }); // enter your own ship's interior (ISL-154)
  registerFloat($('readouts'), 'readouts', 'top-center', 'tc'); // target readout over the destination box: one stacked block, so the two can never overlap or swap sides
  registerFloat($('cmb'), 'combat', 'bottom-left', 'bl', { elastic: document.getElementById('cmb-body')! });
  registerFloatWhenPresent('coach', 'coach', 'top-center', 'tc', { widths: [420, 300, 200] }); // tutorial coach line, created after the HUD
  // Toasts have their own lane at the bottom centre: one row is always reserved, and the lane grows upward into whatever space the windows leave
  // (newest at the bottom, oldest dropped when it is full).
  registerFloat($('toast'), 'toasts', 'lane', 'bc', { box: (vw, vh) => ({ w: Math.min(380, vw - 16), h: Math.round(clampN(vh * 0.3, 140, 170)), minH: 48 }) });
  onLayoutChange(() => updateContactsHud(insetCache)); // edge markers re-avoid the HUD the moment it moves
  runLayout();
}
/** Called whenever HUD state that changes sizes flips (panels opening, toasts, menus). */
export const relayout = requestLayout;
let lastReadoutSig = '';

function tap_untarget() { if (!w.target) return; w.clearTarget(); app.toast(i18n('hud.untargeted')); }

function hold(el: HTMLElement, set: (v: boolean) => void) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); set(true); el.classList.add('down'); });
  const up = () => { set(false); el.classList.remove('down'); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
}

function toggleAuto() {
  if (!w.nav) { app.toast(i18n('hud.noDestination')); return; }
  w.autopilot = !w.autopilot; if (!w.autopilot) w.cruise = false;
}
function toggleAssist() { w.assist = !w.assist; app.toast(i18n(w.assist ? 'hud.assistOn' : 'hud.assistOff')); }
function toggleCruise() {
  if (w.cruise) { w.cruise = false; return; }
  if (w.hostileNear(2200)) { app.toast(i18n('hud.cruiseBlocked')); return; }
  w.cruise = true;
}
function contextAction() {
  const c = w.context;
  if (c.kind === 'body' && c.body) { w.autopilot = false; w.cruise = false; approach(c.body); }
  else if (c.kind === 'jump') w.startJump();
  else if (c.kind === 'drive') app.toast(w.engageDrive());   // ISL-145: spool (or cancel) the flown interstellar drive
  else if (c.kind === 'board') { const why = beginBoarding(w.arena); if (why) app.toast(why); }
  else if (c.kind === 'contact' && c.contact) investigateContact(c.contact);
  else if (c.hint) app.toast(c.label === 'GATE' ? i18n('hud.cannotJump', { reason: c.hint }) : c.hint);
}

/** The context button next to an anomaly, drifting derelict or scan site: investigate it (the Frontier tab's action, from the cockpit). */
function investigateContact(id: string) {
  const r = frontierAct('finvest', id);
  w.player.hull = P.hull;
  app.toast(r.msgs.join(' ')); save();
}

function initTouch() {
  const t = $('touch'), stick = $('stick'), knob = stick.firstElementChild as HTMLElement;
  const pts = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; moved: boolean }>();
  let joy = -1, pinch = 0, lastTap = 0;
  const setJoy = (dx: number, dy: number) => {
    const m = Math.hypot(dx, dy), R = 56, k = m > R ? R / m : 1;
    w.input.jx = dx / (m || 1); w.input.jy = dy / (m || 1); w.input.jmag = Math.min(1, m / R);
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  };
  const endJoy = () => { joy = -1; w.input.jmag = 0; stick.style.display = 'none'; };
  t.addEventListener('pointerdown', e => {
    t.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
    if (pts.size === 2) { endJoy(); const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  t.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 10) p.moved = true;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && d > 0) w.zoomBy(pinch / d); pinch = d; return;
    }
    // Any drag steers. It starts as a stick wherever the thumb first lands.
    if (p.moved && joy < 0 && (e.pointerType !== 'mouse' || e.buttons === 1)) {
      joy = e.pointerId; stick.style.display = 'block'; stick.style.left = p.sx + 'px'; stick.style.top = p.sy + 'px';
    }
    if (joy === e.pointerId) setJoy(p.x - p.sx, p.y - p.sy);
  });
  const up = (e: PointerEvent) => {
    const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); pinch = 0;
    if (joy === e.pointerId) endJoy();
    else if (!p.moved && performance.now() - p.t < 400) {
      // A second tap on the ship already selected toggles face-target assist.
      const before = w.target, now = performance.now();
      if (w.pick(e.clientX, e.clientY) && before && w.target === before && isShip(before) && now - lastTap < 350) { w.face = !w.face; syncToggles(); app.toast(i18n(w.face ? 'hud.faceOn' : 'hud.faceOff')); }
      lastTap = now;
    }
  };
  t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  t.addEventListener('wheel', e => { e.preventDefault(); w.zoomBy(e.deltaY > 0 ? 1.12 : 0.89); }, { passive: false });
}

function initKeys() {
  const map: Record<string, keyof World['input']> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'fire', KeyF: 'fire2' };
  window.addEventListener('keydown', e => {
    if (isOpen() || (e.target as HTMLElement).tagName === 'INPUT') return;
    const k = map[e.code]; if (k) { (w.input as any)[k] = true; e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.code === 'Tab') { w.cycleTarget(); e.preventDefault(); }
    else if (e.code === 'KeyX') tap_untarget();
    else if (e.code === 'KeyC') toggleCruise();
    else if (e.code === 'KeyZ') toggleAssist();
    else if (e.code === 'KeyG') toggleAuto();
    else if (e.code === 'KeyE' || e.code === 'Enter') contextAction();
    else if (e.code === 'KeyM') galaxyScreen();
    else if (e.code === 'KeyN') systemScreen();
    else if (e.code === 'Escape') { if ($('menu').classList.contains('open')) closeRadial(); else menuScreen('ship'); }
  });
  window.addEventListener('keyup', e => { const k = map[e.code]; if (k) (w.input as any)[k] = false; });
}

function setRadial(open: boolean) {
  if (open) closePhoneWindows(); // phones: one panel at a time
  $('menu').classList.toggle('open', open); requestLayout(); $('menu-btn').setAttribute('aria-expanded', String(open)); $('radial').setAttribute('aria-hidden', String(!open));
  $('radial').querySelectorAll('button').forEach(b => b.setAttribute('tabindex', open ? '0' : '-1'));
}
const closeRadial = () => { if ($('menu').classList.contains('open')) setRadial(false); };
function syncToggles() {
  $('k-shake').classList.toggle('on', w.feel.shake); $('k-shake').setAttribute('aria-checked', String(w.feel.shake));
  $('k-dmg').classList.toggle('on', w.feel.damageNumbers); $('k-dmg').setAttribute('aria-checked', String(w.feel.damageNumbers));
  $('k-frame').classList.toggle('on', w.feel.combatFraming); $('k-frame').setAttribute('aria-checked', String(w.feel.combatFraming));
  $('k-face').classList.toggle('on', w.face); $('k-face').setAttribute('aria-pressed', String(w.face));
}

// The HUD markup is built once in initHud. Per frame we only write values that changed, never innerHTML. Bars update every frame;
// text, panels and button states are throttled to 10 Hz (design 6.2).
const SLOW_MS = 100;
let frame = 0, lastSlow = 0, combat = false;

export function updateHud() {
  const p = w.player, st = p.st; frame++;
  const setW = (id: string, v: number) => css($(id), 'width', clamp(v * 100, 0, 100).toFixed(1) + '%');
  setW('b-sh', st.shieldMax ? p.shield / st.shieldMax : 0); setW('b-hu', p.hull / st.hullMax); setW('b-en', p.energy / st.ecap); setW('b-fu', P.fuel / st.fuelMax); setW('b-dv', w.deltaV() / w.deltaVFull());
  const now = performance.now();
  if (drawBubble(w)) return;   // ISL-145: in the drive bubble the system left behind is not shown
  if (now - lastSlow >= SLOW_MS) { lastSlow = now; slowUpdate(); }
  drawRadar(); drawMarkers(); updateContactsHud(insetCache); drawArcs(); drawPopups();
}

function slowUpdate() {
  const p = w.player;
  const sys = w.det.sys;
  const sp = Math.hypot(p.vx, p.vz), rs = w.arena.real;
  txt($('i-sys'), sys.name); { const dv = $('i-dev'); if (dv.hidden === !!P.dev) dv.hidden = !P.dev; } txt($('i-day'), String(gameDay())); txt($('i-cr'), fmt(P.credits));
  if (rs) {
    // Real layout (ISL-63): km/s or c, the cruise drive's state, and where in the system you are.
    const cz = rs.cruise.mode;
    txt($('i-sp'), formatSpeed(cz === 'cruise' ? rs.cruise.speedKms : sp * KM_PER_GU));
    txt($('i-cz'), w.jumping > 0 ? 'JUMP' : cz === 'cruise' ? 'CRUISE' : cz === 'charging' ? 'CHARGING' : '');
    const v = rs.view(p.x, p.z), r = distanceReadout(v.starKm);
    txt($('i-zone'), `${ZONE_NAME[v.zone]} · ${r.au || r.main} · ${r.light}${v.belt ? ` · ${v.belt.name}` : ''}`);
  } else {
    txt($('i-sp'), `${fmt(sp)} u/s`);
    txt($('i-cz'), w.jumping > 0 ? 'JUMP' : p.cruiseF > 0.1 ? 'CRUISE' : '');
  }
  $('k-assist').classList.toggle('on', w.assist); $('b-dv').parentElement!.parentElement!.title = `Delta-v ${fmt(w.deltaV())} u/s`; $('k-auto').classList.toggle('on', w.autopilot); $('k-cruise').classList.toggle('on', w.cruise);
  // Combat declutter: AUTO, CRUISE and zoom hide while hostiles are near and return when the area is clear.
  const c2 = combatState(combat, w.nearestHostile()); if (c2 !== combat) { combat = c2; $('hud').classList.toggle('combat', combat); }
  // context button
  const c = w.context, cb = $('k-ctx');
  if (c.label) { css(cb, 'display', 'block'); txt($('k-ctx-l'), c.label); txt($('k-ctx-s'), c.kind === 'body' ? c.body!.name : c.hint || ''); cb.classList.toggle('off', !c.kind); } else css(cb, 'display', 'none');
  // target panel
  const t = w.target;
  if (t) {
    const d = Math.hypot(t.x - p.x, t.z - p.z), hl = $('t-hl'), ship = isShip(t);
    if (ship) {
      const host = w.hostile(p, t);
      css($('t-name'), 'color', host ? '#ff6a5a' : t.ally ? '#6fe08a' : hex(FACTION[t.faction].color)); txt($('t-name'), t.name);
      txt($('t-sub'), `${t.def.cls} · ${host ? 'HOSTILE' : t.ally ? 'WINGMAN' : FACTION[t.faction].short} · ${dist(d)}`);
      css($('t-sh'), 'width', (t.st.shieldMax ? t.shield / t.st.shieldMax * 100 : 0).toFixed(0) + '%');
      css(hl, 'width', Math.max(0, t.hull / t.st.hullMax * 100).toFixed(0) + '%'); css(hl, 'background', '#ff9a4a');
    } else {
      const r = t as Roid; css($('t-name'), 'color', ''); txt($('t-name'), i18n('hud.asteroid')); txt($('t-sub'), `${r.type} · ${dist(d)}`);
      css(hl, 'width', (r.hp / (r.r * 9) * 100).toFixed(0) + '%'); css(hl, 'background', '#c0b0a0');
    }
    css($('t-shb'), 'display', ship ? 'block' : 'none');
    css($('tgt'), 'display', 'block');
  } else css($('tgt'), 'display', 'none');
  const n = w.nav, hop = w.nextHop();
  if (n) { css($('navbox'), 'display', 'block'); txt($('n-name'), n.name); txt($('n-sub'), `${dist(Math.max(0, Math.hypot(n.x - p.x, n.z - p.z) - n.radius))}${w.autopilot ? ' · AUTOPILOT' : ''}`); }
  else if (hop >= 0) { css($('navbox'), 'display', 'block'); txt($('n-name'), `Route: ${galaxy()[P.routeTo!].name}`); txt($('n-sub'), `next jump ${galaxy()[hop].name}`); }
  else if (routePlotting(P.sys, P.routeTo)) { css($('navbox'), 'display', 'block'); txt($('n-name'), `Route: ${galaxy()[P.routeTo!].name}`); txt($('n-sub'), i18n('route.plotting')); }
  else css($('navbox'), 'display', 'none');
  css($('readouts'), 'display', $('tgt').style.display === 'block' || $('navbox').style.display === 'block' ? 'flex' : 'none');
  // The readouts' size and visibility change here; re-lay out now rather than on the 120 ms safety tick, or a freshly shown #tgt sits over #navbox until then.
  const readoutSig = [$('tgt').style.display, $('navbox').style.display, $('t-name').textContent, $('t-sub').textContent, $('n-name').textContent, $('n-sub').textContent].join('|');
  if (readoutSig !== lastReadoutSig) { lastReadoutSig = readoutSig; requestLayout(); }
  if (debugOn) txt($('dbg'), (() => { const c = w.gpuCounts(), s = w.stats, v = w.vfxCounts(); return `geo ${c.geometries} tex ${c.textures} prog ${c.programs} freed ${c.disposed} · ${s.calls} calls ${(s.triangles / 1000).toFixed(0)}k tri ${s.frameMs.toFixed(1)} ms · fx ${v.particles}/${v.cap}`; })());
  updateCombatHud(); updateFleetHud();
}
const debugOn = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
/** A distance in gu as the HUD shows it: game units on the legacy layout, km / AU / light-time on the real one. */
const dist = (gu: number) => (w.arena.real ? hudDistance(gu * KM_PER_GU) : `${fmt(gu)} u`);
const ZONE_NAME: Record<Zone, string> = { planetary: 'Planetary zone', heliosphere: 'Heliosphere', oort: 'Oort cloud', interstellar: 'Interstellar space' };

function drawRadar() {
  const x = radar, S = 240, p = w.player, rs = w.arena.real;
  // In real-layout cruise the radar opens out with speed, so the destination and the bodies you pass stay on it.
  const range = rs?.cruise.mode === 'cruise' ? clamp(rs.cruise.speedKms / KM_PER_GU * 20, 2600, 1e15) : clamp(w.camHNow * 7, 2600, 300000); const k = (S / 2 - 6) / range;
  let enlarged = 1;
  x.clearRect(0, 0, S, S);
  x.fillStyle = 'rgba(6,12,24,0.72)'; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 2, 0, 7); x.fill();
  x.strokeStyle = 'rgba(110,160,230,0.5)'; x.lineWidth = 2; x.stroke();
  x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 3, 0, 7); x.clip();
  const pt = (wx: number, wz: number): [number, number, boolean] => {
    let dx = (wx - p.x) * k, dz = (wz - p.z) * k; const d = Math.hypot(dx, dz), max = S / 2 - 10; const out = d > max;
    if (out) { dx *= max / d; dz *= max / d; } return [S / 2 + dx, S / 2 + dz, out];
  };
  for (const b of w.det.bodies) {
    if (!w.arena.bodyKnown(b)) continue;
    const [bx, bz, out] = pt(b.x, b.z);
    if (out && b !== w.nav && b.kind !== 'star' && b.kind !== 'planet') continue;
    x.globalAlpha = out ? 0.45 : 1;
    if (b.kind === 'star' || b.kind === 'planet' || b.kind === 'moon') enlarged = Math.max(enlarged, (b.kind === 'moon' ? 3 : 5) / Math.max(b.radius * k, 1e-12));
    if (b.kind === 'star') { x.fillStyle = hex(b.color); x.beginPath(); x.arc(bx, bz, Math.max(5, b.radius * k), 0, 7); x.fill(); }
    else if (b.kind === 'station') { x.fillStyle = hex(b.color); x.fillRect(bx - 4, bz - 4, 8, 8); }
    else if (b.kind === 'field') { x.fillStyle = '#a09080'; for (let i = 0; i < 3; i++) x.fillRect(bx - 4 + i * 3, bz - 2 + (i % 2) * 3, 2.5, 2.5); }
    else if (b.kind === 'derelict') { x.strokeStyle = '#8890a0'; x.lineWidth = 2; x.strokeRect(bx - 3, bz - 3, 6, 6); }
    else { x.strokeStyle = hex(b.color); x.lineWidth = 2.5; x.beginPath(); x.arc(bx, bz, Math.max(b.kind === 'moon' ? 3 : 5, b.radius * k), 0, 7); x.stroke(); }
    if (b === w.nav) { x.strokeStyle = '#40e0ff'; x.lineWidth = 2; x.beginPath(); x.arc(bx, bz, 11, 0, 7); x.stroke(); }
  }
  x.globalAlpha = 1;
  drawRadarContacts(x, pt, k);
  for (const s of w.ships) {
    if (s === p || !w.arena.shipKnown(s)) continue; const [sx, sz, out] = pt(s.x, s.z); if (out) continue; // unidentified returns come from the sensor picture only
    x.fillStyle = w.hostile(p, s) ? '#ff5040' : s.ally ? '#6fe08a' : hex(FACTION[s.faction].color); x.beginPath(); x.arc(sx, sz, s === w.target ? 5 : 3.2, 0, 7); x.fill();
  }
  // Real layout (AC5): bodies are drawn at a minimum size, far larger than true scale at range; say so.
  if (rs && enlarged > 1.5) {
    x.font = '600 15px system-ui, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(200,220,255,0.85)';
    x.fillText(`NOT TO SCALE ×${enlarged < 1e3 ? enlarged.toFixed(0) : enlarged < 1e6 ? (enlarged / 1e3).toFixed(0) + 'k' : (enlarged / 1e6).toFixed(0) + 'M'}`, S / 2, S - 22);
  }
  // own ship heading
  x.translate(S / 2, S / 2); x.rotate(p.rot); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(8, 0); x.lineTo(-5, -5); x.lineTo(-5, 5); x.fill();
  x.restore();
}

/** Edge indicator inset plus the device's safe-area insets, read through a hidden probe element (env() cannot be read directly). */
function safeInset() {
  let pr = document.getElementById('safe-probe'); if (!pr) { pr = document.createElement('div'); pr.id = 'safe-probe'; $('hud').appendChild(pr); }
  const cs = getComputedStyle(pr), px = (v: string) => parseFloat(v) || 0;
  return { l: EDGE_INSET.l + px(cs.paddingLeft), t: EDGE_INSET.t + px(cs.paddingTop), r: EDGE_INSET.r + px(cs.paddingRight), b: EDGE_INSET.b + px(cs.paddingBottom) };
}
let insetCache = EDGE_INSET, insetAt = 0;
/** Blocks edge indicators must not land on: status, menu, radar and button cluster. Re-measured about once a second. */
let blocks: Rect[] = [];
const SAFE_GAP_MIN = 24;
function measureBlocks() {
  blocks = hudBlocks(14);
  // The camera steers the ship centre, so pad by the ring radius: the ring then clears every HUD block, not just the ship's centre point.
  const W = window.innerWidth, H = window.innerHeight, pad = RETICLE_R + 6, band = portraitSheetBand(pad);
  // Portrait sheet open: only the band above the sheet, kept a ring radius inside the screen, and only the HUD that cannot give way to the ring.
  // Measuring the floats too made the ring and the floats chase each other, and on a crowded band the largest gap could fall under the sheet.
  const cam = band ? band.blocks : hudBlocks(pad);
  const area = band ? { l: Math.max(insetCache.l, pad), t: pad, r: Math.max(insetCache.r, pad), b: H - (band.top - pad) } : { l: insetCache.l, t: 8, r: insetCache.r, b: 8 };
  const safe = safeRect(W, H, cam, area);
  // On a crowded screen safeRect gives up and returns the whole inset screen: steer into the largest free gap instead, so the ring still clears the HUD.
  const whole = { l: area.l, t: area.t, r: W - area.r, b: H - area.b };
  const full = safe.l === whole.l && safe.t === whole.t && safe.r === whole.r && safe.b === whole.b;
  const gap = full ? largestGap(whole, cam, SAFE_GAP_MIN) : null;
  // A phone sheet covers the middle of the screen: tell the scene, which slides the ship into the free rect even outside combat framing.
  const sheet = phoneSheetOpen();
  w.panelOpen = sheet;
  const r = gap ?? safe;
  // Portrait sheet: keep the ring low in the band, just above the sheet, so the floats (readouts, combat block) stack above it at full width.
  // Mid-band, the ring split the band and squeezed the combat block into a sliver at 360x780 with the sheet at full height.
  w.safeRect = band ? { ...r, t: Math.max(r.t, r.b - RETICLE_R) } : r;
}

function drawMarkers() {
  const p = w.player, W = window.innerWidth, H = window.innerHeight;
  if (performance.now() - insetAt > 1000) { insetAt = performance.now(); insetCache = safeInset(); }
  measureBlocks();
  // labels for the nearest on-screen bodies
  const on: { b: Body; s: { x: number; y: number }; d: number }[] = [];
  for (const b of w.det.bodies) {
    if (!w.arena.bodyKnown(b)) continue;
    const s = w.project(b.x, b.kind === 'star' ? 0 : w.bodyY(b), b.z); if (!s || s.x < 0 || s.y < 30 || s.x > W || s.y > H - 20) continue;
    on.push({ b, s, d: Math.hypot(b.x - p.x, b.z - p.z) });
  }
  on.sort((a, b) => a.d - b.d);
  labels.forEach((el, i) => {
    const o = on[i]; if (!o) { css(el, 'display', 'none'); return; }
    css(el, 'display', 'block'); css(el, 'transform', `translate(${o.s.x}px,${o.s.y}px) translate(-50%,8px)`);
    txt(el, o.b.name); el.classList.toggle('nav', o.b === w.nav); el.classList.toggle('own', o.b.holding !== undefined);
  });
  // Off-screen edge indicators: target, destination and incoming missiles, clamped to the inset screen rectangle.
  const edge = (el: HTMLElement, tx: number, tz: number, show: boolean, text: string, color = '') => {
    const s = show ? w.project(tx, 0, tz) : null;
    if (!show || !offscreen(s, W, H, insetCache)) { css(el, 'display', 'none'); return; }
    // direction on screen: toward the projected point, or (behind the camera) along the world direction from the ship
    const c = w.project(p.x, 0, p.z), a = w.project(p.x + (tx - p.x) * 1e-3, 0, p.z + (tz - p.z) * 1e-3);
    const dx = s ? s.x - W / 2 : a && c ? a.x - c.x : tx - p.x, dy = s ? s.y - H / 2 : a && c ? a.y - c.y : tz - p.z;
    const e = edgePoint(dx, dy, W, H, insetCache);
    const q = avoidRects(e, blocks, { l: insetCache.l, t: insetCache.t, r: W - insetCache.r, b: H - insetCache.b });
    txt(el.lastElementChild!, text); css(el, 'display', 'block');
    const hw = el.offsetWidth / 2, qx = Math.min(Math.max(q.x, hw), Math.max(hw, W - hw)); // the label is centred on the point, so keep its whole width on screen
    css(el, 'transform', `translate(${qx.toFixed(0)}px,${q.y.toFixed(0)}px) translate(-50%,-50%)`);
    css(el.firstElementChild as HTMLElement, 'transform', `rotate(${(e.angle + Math.PI / 2).toFixed(3)}rad)`); if (color) css(el, 'color', color);
  };
  const n = w.nav; edge(edges.nav, n ? n.x : 0, n ? n.z : 0, !!n, n ? `${n.name} ${w.arena.real ? distanceReadout(Math.hypot(n.x - p.x, n.z - p.z) * KM_PER_GU).main : fmt(Math.hypot(n.x - p.x, n.z - p.z))}` : '');
  const t = w.target as Ship | Roid | null;
  edge(edges.tgt, t ? t.x : 0, t ? t.z : 0, !!t, t ? fmt(Math.hypot(t.x - p.x, t.z - p.z)) : '', t && isShip(t) ? (w.hostile(p, t) ? '#ff6a5a' : hex(FACTION[t.faction].color)) : '#c0b0a0');
  const inc = w.incoming();
  for (let i = 0; i < 4; i++) { const m = inc[i]; edge(edges['m' + i], m ? m.x : 0, m ? m.z : 0, !!m, m ? '!' : ''); }
  const ld = $('lead'), lp = t && isShip(t) ? w.leadPoint() : null, ls = lp ? w.project(lp.x, 0, lp.z) : null;
  if (ls && lp) {
    css(ld, 'display', 'block'); css(ld, 'transform', `translate(${ls.x.toFixed(0)}px,${ls.y.toFixed(0)}px) translate(-50%,-50%)`);
    ld.classList.toggle('arc', inFiringArc(p.rot, p, lp, w.input.touchAim ? TOUCH_GIMBAL : GIMBAL));
  } else css(ld, 'display', 'none');
  drawReticle();
  const br = $('bracket');
  const ts = t ? w.project(t.x, 0, t.z) : null;
  if (t && ts) {
    const size = Math.ceil(bracketSize(isShip(t) ? t.radius : (t as Roid).r, H, w.camHNow)); // whole px: a fractional transform measures 33.99998 and fails the >=34 floor
    css(br, 'display', 'block'); css(br, 'width', size + 'px'); css(br, 'transform', `translate(${Math.round(ts.x - size / 2)}px,${Math.round(ts.y - size / 2)}px)`);
    br.style.height = size + 'px'; css(br, 'borderColor', isShip(t) && w.hostile(p, t) ? '#ff5040' : '#40e0ff');
  } else css(br, 'display', 'none');
}

/** The fixed-size ring around the player's hull: nose chevron, prograde / retrograde markers and the firing cone. Shown in combat or when the hull is tiny. */
function drawReticle() {
  const el = $('reticle'), p = w.player, [px, pz, rot] = w.playerPose(), c = w.project(px, 0, pz);
  if (!c || !(combat || w.framing)) { css(el, 'display', 'none'); return; }
  const g = w.input.touchAim ? TOUCH_GIMBAL : GIMBAL, sp = Math.hypot(p.vx, p.vz);
  // Screen angle of a world heading: project the hull and a point 200 u along that heading (the view is tilted, so angles are not preserved).
  const ang = (a: number) => { const q = w.project(px + Math.cos(a) * 200, 0, pz + Math.sin(a) * 200); return q ? screenAngle(c, q) : 0; };
  const nose = ang(rot), coneLo = ang(rot - g);
  const s = reticleShape({ nose, vel: ang(Math.atan2(p.vz, p.vx)), speed: sp, assist: w.assist, coneLo, coneHi: ang(rot + g) });
  css(el, 'display', 'block'); css(el, 'transform', `translate(${(c.x - 60).toFixed(1)}px,${(c.y - 60).toFixed(1)}px)`);
  const set = (id: string, k: string, v: string) => { const n = $(id); if (n.getAttribute(k) !== v) n.setAttribute(k, v); };
  // Hull marker: when the real hull projects under MIN_HULL_PX, draw a fixed-size silhouette along the projected nose so the ship stays readable.
  const hl = p.radius * 2, ha = w.project(px - Math.cos(rot) * hl / 2, 0, pz - Math.sin(rot) * hl / 2), hb = w.project(px + Math.cos(rot) * hl / 2, 0, pz + Math.sin(rot) * hl / 2);
  const hullPx = ha && hb ? Math.hypot(hb.x - ha.x, hb.y - ha.y) : 0, hullOn = needsHullMarker(hullPx);
  set('rt-hull', 'visibility', hullOn ? 'visible' : 'hidden');
  if (hullOn) set('rt-hull', 'transform', `rotate(${((nose * 180 / Math.PI) + 90).toFixed(1)}) scale(${hullMarkerPx(hullPx).toFixed(1)})`);
  set('rt-cone', 'd', wedgePath(s.wedge.from, s.wedge.to, RETICLE_R * 1.9));
  set('rt-nose', 'transform', `translate(${s.chevron.x.toFixed(1)} ${s.chevron.y.toFixed(1)}) rotate(${((s.chevron.rot * 180 / Math.PI) + 90).toFixed(1)})`);
  const mk = (id: string, m: { x: number; y: number } | null, extra = '') => { if (m) { set(id, 'transform', `translate(${m.x.toFixed(1)} ${m.y.toFixed(1)})${extra}`); set(id, 'visibility', 'visible'); } else set(id, 'visibility', 'hidden'); };
  mk('rt-pro', s.prograde); mk('rt-retro', s.retro);
}

/** Red arcs at the screen edge pointing at where recent hits came from. */
function drawArcs() {
  const p = w.player, W = window.innerWidth, H = window.innerHeight, dirs = w.damageDirs;
  const c = w.project(p.x, 0, p.z);
  for (let i = 0; i < arcs.length; i++) {
    const d = dirs[dirs.length - 1 - i], el = arcs[i];
    if (!d || !c) { css(el, 'opacity', '0'); continue; }
    const a = w.project(p.x + Math.cos(d.angle) * 200, 0, p.z + Math.sin(d.angle) * 200); if (!a) { css(el, 'opacity', '0'); continue; }
    const ang = screenAngle(c, a), e = edgePoint(Math.cos(ang), Math.sin(ang), W, H, { l: 6, t: 6, r: 6, b: 6 });
    css(el, 'transform', `translate(${e.x.toFixed(0)}px,${e.y.toFixed(0)}px) rotate(${ang.toFixed(3)}rad) translate(-100%,-50%)`);
    css(el, 'opacity', arcAlpha(d.age).toFixed(2));
  }
}

/** Floating "+340 cr" and damage numbers: world-anchored, rising and fading. */
function drawPopups() {
  const list = w.popups.list;
  for (let i = 0; i < pops.length; i++) {
    const el = pops[i], pu = list[i];
    if (!pu) { css(el, 'display', 'none'); continue; }
    const s = w.project(pu.x, 0, pu.z); if (!s) { css(el, 'display', 'none'); continue; }
    const m = popupMotion(pu.age, pu.life);
    css(el, 'display', 'block'); txt(el, pu.text); if (el.dataset.k !== pu.kind) { el.dataset.k = pu.kind; el.className = 'pop ' + pu.kind; }
    css(el, 'transform', `translate(${s.x.toFixed(0)}px,${(s.y + m.dy - 30).toFixed(0)}px) translate(-50%,-50%)`); css(el, 'opacity', m.alpha.toFixed(2));
  }
}
