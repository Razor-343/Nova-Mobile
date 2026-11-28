// Flight HUD: touch stick, action buttons, status bars, radar, on-screen markers, keyboard.
import { app } from './app';
import { World, isShip, Ship, Roid } from '../render/scene';
import { FACTION } from '../content/tables';
import { Body, galaxy } from '../sim/game/galaxy';
import { P } from '../sim/game/state';
import { approach, galaxyScreen, systemScreen, menuScreen, isOpen } from './panels';
import { clamp, fmt, hex } from '../core/util';
import { t as i18n } from '../core/i18n';

let w: World;
const $ = (id: string) => document.getElementById(id)!;
let radar: CanvasRenderingContext2D;
const labels: HTMLDivElement[] = [];

export function initHud(world: World) {
  w = world;
  $('hud').innerHTML = `
    <div id="touch"></div>
    <div id="stat">
      <div class="bars">
        <div class="hb"><label>SH</label><span><i id="b-sh" style="background:#4fb8ff"></i></span></div>
        <div class="hb"><label>HU</label><span><i id="b-hu" style="background:#ff9a4a"></i></span></div>
        <div class="hb"><label>EN</label><span><i id="b-en" style="background:#b6f04a"></i></span></div>
        <div class="hb"><label>FU</label><span><i id="b-fu" style="background:#c09aff"></i></span></div>
        <div class="hb" title="Delta-v: velocity change left in the reaction-mass tank"><label>ΔV</label><span><i id="b-dv" style="background:#7de0c0"></i></span></div>
      </div>
      <div id="info"><b id="i-sys"></b> · Day <span id="i-day"></span><br><span id="i-cr"></span> cr<br><span id="i-sp"></span> u/s <i class="cz" id="i-cz"></i></div>
    </div>
    <div id="topbtns"><button data-h="galaxy">${i18n('hud.map')}</button><button data-h="system">${i18n('hud.system')}</button><button data-h="menu">${i18n('hud.ship')}</button></div>
    <canvas id="radar" width="240" height="240"></canvas>
    <div id="tgt"><b id="t-name"></b><small id="t-sub"></small><span class="tb" id="t-shb"><i id="t-sh" style="background:#4fb8ff"></i></span><span class="tb"><i id="t-hl"></i></span></div>
    <div id="navbox"><b id="n-name"></b><small id="n-sub"></small></div>
    <div id="labels"></div>
    <div id="arrow-nav" class="arrow"><i>▲</i><span></span></div><div id="arrow-tgt" class="arrow t"><i>▲</i><span></span></div><div id="bracket"></div>
    <div id="stick"><i></i></div><div id="dbg"></div>
    <div id="btns">
      <button id="k-ctx" class="ctx"><span id="k-ctx-l"></span><small id="k-ctx-s"></small></button>
      <div class="rowb"><button data-h="zoomin">+</button><button data-h="zoomout">−</button><button data-h="auto" id="k-auto">${i18n('hud.auto')}</button><button data-h="cruise" id="k-cruise">${i18n('hud.cruise')}</button></div>
      <div class="rowb"><button data-h="assist" id="k-assist" class="on">${i18n('hud.assist')}</button><button data-h="target" class="mid">${i18n('hud.target')}</button><button id="k-msl" class="mid">${i18n('hud.missile')}</button><button id="k-fire" class="fire">${i18n('hud.fire')}</button></div>
    </div>`;
  radar = ($('radar') as HTMLCanvasElement).getContext('2d')!;
  for (let i = 0; i < 14; i++) { const d = document.createElement('div'); d.className = 'lbl'; $('labels').appendChild(d); labels.push(d); }

  const tap: Record<string, () => void> = {
    galaxy: galaxyScreen, system: systemScreen, menu: () => menuScreen('ship'),
    zoomin: () => { w.camH = clamp(w.camH * 0.7, 70, 9000); }, zoomout: () => { w.camH = clamp(w.camH * 1.4, 70, 9000); },
    auto: toggleAuto, cruise: toggleCruise, assist: toggleAssist, target: () => w.cycleTarget(),
  };
  $('hud').addEventListener('click', e => { const el = (e.target as HTMLElement).closest('[data-h]') as HTMLElement; if (el) tap[el.dataset.h!](); });
  $('radar').addEventListener('click', systemScreen);
  $('k-ctx').addEventListener('click', contextAction);
  hold($('k-fire'), v => w.input.fire = v); hold($('k-msl'), v => w.input.fire2 = v);
  initTouch(); initKeys();
}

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
  else if (c.hint) app.toast(c.label === 'JUMP' ? i18n('hud.cannotJump', { reason: c.hint }) : c.hint);
}

function initTouch() {
  const t = $('touch'), stick = $('stick'), knob = stick.firstElementChild as HTMLElement;
  const pts = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; moved: boolean }>();
  let joy = -1, pinch = 0;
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
      if (pinch > 0 && d > 0) w.camH = clamp(w.camH * pinch / d, 70, 9000); pinch = d; return;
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
    else if (!p.moved && performance.now() - p.t < 400) w.pick(e.clientX, e.clientY);
  };
  t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  t.addEventListener('wheel', e => { e.preventDefault(); w.camH = clamp(w.camH * (e.deltaY > 0 ? 1.12 : 0.89), 70, 9000); }, { passive: false });
}

function initKeys() {
  const map: Record<string, keyof World['input']> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'fire', KeyF: 'fire2' };
  window.addEventListener('keydown', e => {
    if (isOpen() || (e.target as HTMLElement).tagName === 'INPUT') return;
    const k = map[e.code]; if (k) { (w.input as any)[k] = true; e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.code === 'Tab') { w.cycleTarget(); e.preventDefault(); }
    else if (e.code === 'KeyC') toggleCruise();
    else if (e.code === 'KeyZ') toggleAssist();
    else if (e.code === 'KeyG') toggleAuto();
    else if (e.code === 'KeyE' || e.code === 'Enter') contextAction();
    else if (e.code === 'KeyM') galaxyScreen();
    else if (e.code === 'KeyN') systemScreen();
    else if (e.code === 'Escape') menuScreen('ship');
  });
  window.addEventListener('keyup', e => { const k = map[e.code]; if (k) (w.input as any)[k] = false; });
}

// The HUD markup is built once in initHud. Per frame we only write values that changed, and never innerHTML.
const last = new WeakMap<Element, Record<string, string>>();
function put(el: Element, key: string, v: string, write: () => void) {
  let m = last.get(el); if (!m) last.set(el, m = {});
  if (m[key] !== v) { m[key] = v; write(); }
}
const txt = (el: Element, v: string) => put(el, 'text', v, () => { el.textContent = v; });
const css = (el: HTMLElement, prop: 'color' | 'background' | 'width' | 'display' | 'transform' | 'borderColor', v: string) => put(el, prop, v, () => { el.style[prop] = v; });

let frame = 0;
export function updateHud() {
  const p = w.player, st = p.st; frame++;
  const setW = (id: string, v: number) => css($(id), 'width', clamp(v * 100, 0, 100) + '%');
  setW('b-sh', st.shieldMax ? p.shield / st.shieldMax : 0); setW('b-hu', p.hull / st.hullMax); setW('b-en', p.energy / st.ecap); setW('b-fu', P.fuel / st.fuelMax); setW('b-dv', w.deltaV() / w.deltaVFull());
  const sys = w.det.sys;
  if (frame % 6 === 0) {
    const sp = Math.hypot(p.vx, p.vz);
    txt($('i-sys'), sys.name); txt($('i-day'), String(P.day)); txt($('i-cr'), fmt(P.credits)); txt($('i-sp'), fmt(sp));
    txt($('i-cz'), w.jumping > 0 ? 'JUMP' : p.cruiseF > 0.1 ? 'CRUISE' : '');
    $('k-assist').classList.toggle('on', w.assist); $('b-dv').parentElement!.parentElement!.title = `Delta-v ${fmt(w.deltaV())} u/s`; $('k-auto').classList.toggle('on', w.autopilot); $('k-cruise').classList.toggle('on', w.cruise);
    // context button
    const c = w.context, cb = $('k-ctx');
    if (c.label) { css(cb, 'display', 'block'); txt($('k-ctx-l'), c.label); txt($('k-ctx-s'), c.kind === 'body' ? c.body!.name : c.hint || ''); cb.classList.toggle('off', !c.kind); } else css(cb, 'display', 'none');
    // target panel
    const t = w.target;
    if (t) {
      const d = Math.hypot(t.x - p.x, t.z - p.z), hl = $('t-hl'), ship = isShip(t);
      if (ship) {
        const host = w.hostile(p, t);
        css($('t-name'), 'color', host ? '#ff6a5a' : hex(FACTION[t.faction].color)); txt($('t-name'), t.name);
        txt($('t-sub'), `${t.def.cls} · ${host ? 'HOSTILE' : FACTION[t.faction].short} · ${fmt(d)} u`);
        css($('t-sh'), 'width', (t.st.shieldMax ? t.shield / t.st.shieldMax * 100 : 0) + '%');
        css(hl, 'width', Math.max(0, t.hull / t.st.hullMax * 100) + '%'); css(hl, 'background', '#ff9a4a');
      } else {
        const r = t as Roid; css($('t-name'), 'color', ''); txt($('t-name'), i18n('hud.asteroid')); txt($('t-sub'), `${r.type} · ${fmt(d)} u`);
        css(hl, 'width', r.hp / (r.r * 9) * 100 + '%'); css(hl, 'background', '#c0b0a0');
      }
      css($('t-shb'), 'display', ship ? 'block' : 'none');
      css($('tgt'), 'display', 'block');
    } else css($('tgt'), 'display', 'none');
    const n = w.nav, hop = w.nextHop();
    if (n) { css($('navbox'), 'display', 'block'); txt($('n-name'), n.name); txt($('n-sub'), `${fmt(Math.max(0, Math.hypot(n.x - p.x, n.z - p.z) - n.radius))} u${w.autopilot ? ' · AUTOPILOT' : ''}`); }
    else if (hop >= 0) { css($('navbox'), 'display', 'block'); txt($('n-name'), `Route: ${galaxy()[P.routeTo!].name}`); txt($('n-sub'), `next jump ${galaxy()[hop].name}`); }
    else css($('navbox'), 'display', 'none');
    if (debugOn) txt($('dbg'), (() => { const c = w.gpuCounts(); return `geo ${c.geometries} tex ${c.textures} prog ${c.programs} freed ${c.disposed}`; })());
  }
  drawRadar(); drawMarkers();
}
const debugOn = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');

function drawRadar() {
  const x = radar, S = 240, p = w.player;
  const range = clamp(w.camHNow * 7, 2600, 300000); const k = (S / 2 - 6) / range;
  x.clearRect(0, 0, S, S);
  x.fillStyle = 'rgba(6,12,24,0.72)'; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 2, 0, 7); x.fill();
  x.strokeStyle = 'rgba(110,160,230,0.5)'; x.lineWidth = 2; x.stroke();
  x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 3, 0, 7); x.clip();
  const pt = (wx: number, wz: number): [number, number, boolean] => {
    let dx = (wx - p.x) * k, dz = (wz - p.z) * k; const d = Math.hypot(dx, dz), max = S / 2 - 10; const out = d > max;
    if (out) { dx *= max / d; dz *= max / d; } return [S / 2 + dx, S / 2 + dz, out];
  };
  for (const b of w.det.bodies) {
    const [bx, bz, out] = pt(b.x, b.z);
    if (out && b !== w.nav && b.kind !== 'star' && b.kind !== 'planet') continue;
    x.globalAlpha = out ? 0.45 : 1;
    if (b.kind === 'star') { x.fillStyle = hex(b.color); x.beginPath(); x.arc(bx, bz, Math.max(5, b.radius * k), 0, 7); x.fill(); }
    else if (b.kind === 'station') { x.fillStyle = hex(b.color); x.fillRect(bx - 4, bz - 4, 8, 8); }
    else if (b.kind === 'field') { x.fillStyle = '#a09080'; for (let i = 0; i < 3; i++) x.fillRect(bx - 4 + i * 3, bz - 2 + (i % 2) * 3, 2.5, 2.5); }
    else if (b.kind === 'derelict') { x.strokeStyle = '#8890a0'; x.lineWidth = 2; x.strokeRect(bx - 3, bz - 3, 6, 6); }
    else { x.strokeStyle = hex(b.color); x.lineWidth = 2.5; x.beginPath(); x.arc(bx, bz, Math.max(b.kind === 'moon' ? 3 : 5, b.radius * k), 0, 7); x.stroke(); }
    if (b === w.nav) { x.strokeStyle = '#40e0ff'; x.lineWidth = 2; x.beginPath(); x.arc(bx, bz, 11, 0, 7); x.stroke(); }
  }
  x.globalAlpha = 1;
  for (const s of w.ships) {
    if (s === p) continue; const [sx, sz, out] = pt(s.x, s.z); if (out) continue;
    x.fillStyle = w.hostile(p, s) ? '#ff5040' : hex(FACTION[s.faction].color); x.beginPath(); x.arc(sx, sz, s === w.target ? 5 : 3.2, 0, 7); x.fill();
  }
  // own ship heading
  x.translate(S / 2, S / 2); x.rotate(p.rot); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(8, 0); x.lineTo(-5, -5); x.lineTo(-5, 5); x.fill();
  x.restore();
}

function drawMarkers() {
  const p = w.player, W = window.innerWidth, H = window.innerHeight;
  // labels for the nearest on-screen bodies
  const on: { b: Body; s: { x: number; y: number }; d: number }[] = [];
  for (const b of w.det.bodies) {
    const s = w.project(b.x, b.kind === 'star' ? 0 : w.bodyY(b), b.z); if (!s || s.x < 0 || s.y < 30 || s.x > W || s.y > H - 20) continue;
    on.push({ b, s, d: Math.hypot(b.x - p.x, b.z - p.z) });
  }
  on.sort((a, b) => a.d - b.d);
  labels.forEach((el, i) => {
    const o = on[i]; if (!o) { css(el, 'display', 'none'); return; }
    css(el, 'display', 'block'); css(el, 'transform', `translate(${o.s.x}px,${o.s.y}px) translate(-50%,8px)`);
    txt(el, o.b.name); el.classList.toggle('nav', o.b === w.nav);
  });
  const edge = (el: HTMLElement, tx: number, tz: number, show: boolean, text: string) => {
    const s = show ? w.project(tx, 0, tz) : null;
    const off = show && (!s || s.x < 30 || s.y < 60 || s.x > W - 30 || s.y > H - 60);
    if (!off) { css(el, 'display', 'none'); return; }
    const a = Math.atan2(tz - p.z, tx - p.x); const R = Math.min(W, H) * 0.36;
    css(el, 'display', 'block'); css(el, 'transform', `translate(${W / 2 + Math.cos(a) * R}px,${H / 2 + Math.sin(a) * R}px) translate(-50%,-50%)`);
    css(el.firstElementChild as HTMLElement, 'transform', `rotate(${a + Math.PI / 2}rad)`); txt(el.lastElementChild!, text);
  };
  const n = w.nav; edge($('arrow-nav'), n ? n.x : 0, n ? n.z : 0, !!n, n ? `${n.name} ${fmt(Math.hypot(n.x - p.x, n.z - p.z))}` : '');
  const t = w.target as Ship | Roid | null; edge($('arrow-tgt'), t ? t.x : 0, t ? t.z : 0, !!t, t ? fmt(Math.hypot(t.x - p.x, t.z - p.z)) : '');
  const br = $('bracket');
  const ts = t ? w.project(t.x, 0, t.z) : null;
  if (t && ts) {
    const size = clamp((isShip(t) ? t.radius : (t as Roid).r) * 2.6 * (H / w.camHNow) * 0.9, 26, 220);
    css(br, 'display', 'block'); css(br, 'width', size + 'px'); css(br, 'transform', `translate(${ts.x - size / 2}px,${ts.y - size / 2}px)`);
    br.style.height = size + 'px'; css(br, 'borderColor', isShip(t) && w.hostile(p, t) ? '#ff5040' : '#40e0ff');
  } else css(br, 'display', 'none');
}
