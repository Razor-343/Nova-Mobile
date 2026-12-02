// ISL-62 (addendum C1): the sensor HUD. Ping and contacts buttons, fixed-size contact markers (flight view), the contact list
// with filters, and the contact dots on the radar. Markup is built once; frames only restyle (ISL-18 rule). Rules are in
// sim/game/sensors.ts; this file reads the arena's SensorSuite and calls Arena.ping() / selectContact().
import { app } from './app';
import type { World } from '../render/scene';
import { FILTERS, FILTER_LABEL, MARKER_MIN_PX, type FilterId } from '../content/data/sensors';
import { rangeText, type ContactView, type LivePos } from '../sim/game/sensors';
import { livePos } from '../sim/game/sensorObjects';
import type { Arena } from '../sim/game/arena';
import { P } from '../sim/game/state';
import { edgePoint, offscreen, spreadOnEdge, EdgeSmoother, type Rect } from '../render/hudmath';
import { css, txt, cls, attr, el } from './dom';
import { hudBlocks, registerWindow, requestLayout } from './layout/manager';
import { RETICLE_R } from './reticle';

const MARKERS = 24, ROWS = 24;
let w: World;
const $ = (id: string) => document.getElementById(id)!;
const marks: HTMLButtonElement[] = [];
const rows: HTMLButtonElement[] = [];
let pingBtn: HTMLElement, contBtn: HTMLElement, list: HTMLElement, listBody: HTMLElement, chips: HTMLButtonElement[] = [];
let open = false, pulse: HTMLElement;
let frameViews: ContactView[] = [];
let liveFn: LivePos | null = null, liveFor: Arena | null = null;
// Per-marker last placed point, so an edge marker that would jump (avoidRects snapping between HUD blocks) eases instead.
const edgeSmooth = new EdgeSmoother(14);
let lastT = 0;
/** Edge-marker moves above this many px in one frame are treated as a discontinuity and eased; smaller ones follow exactly. */
const EDGE_TAU_S = 0.07;

const GLYPH: Record<string, string> = { stations: 'c-station', ships: 'c-ship', derelicts: 'c-derelict', anomalies: 'c-anomaly', resources: 'c-resource', mission: 'c-mission', unknown: 'c-unknown' };
const icon = (g: string, c = 'ic') => `<svg class="${c}" aria-hidden="true" focusable="false"><use href="#i-${g}"/></svg>`;

/** Contacts the HUD shows this frame (filters applied), nearest first. Refreshed by updateContactsHud. */
export const contactViews = (): readonly ContactView[] => frameViews;

export function initContactsHud(world: World): void {
  w = world; open = false; marks.length = 0; rows.length = 0; chips = [];
  const hud = $('hud');
  // Buttons sit beside the menu button.
  const row = $('mrow');
  const sens = el('div', '', '', row); sens.id = 'sens';
  sens.innerHTML = `<button id="k-ping" data-s="ping" aria-label="Ping: active scan">${icon('ping', 'ic lg')}<i class="cd"></i></button><button id="k-cont" data-s="list" aria-label="Contacts" aria-expanded="false" aria-controls="clist">${icon('contacts', 'ic lg')}<b id="k-cont-n"></b></button>`;
  pingBtn = $('k-ping'); contBtn = $('k-cont');
  pulse = el('div', '', '', hud); pulse.id = 'pulse'; el('i', '', '', pulse);
  const layer = el('div', '', '', hud); layer.id = 'cmarks';
  for (let i = 0; i < MARKERS; i++) {
    const b = el('button', 'cm', '', layer); b.type = 'button'; b.tabIndex = -1;
    b.innerHTML = `${icon('c-unknown', 'ic')}<span class="cl"></span>`; marks.push(b);
  }
  list = el('div', 'clist', '', hud); list.id = 'clist'; list.setAttribute('role', 'dialog'); list.setAttribute('aria-label', 'Contacts'); list.hidden = true;
  const head = el('div', 'ch', '', list); el('b', '', 'Contacts', head);
  const x = el('button', 'cx', '✕', head); x.type = 'button'; x.setAttribute('aria-label', 'Close contacts'); x.dataset.s = 'close';
  const fil = el('div', 'cf', '', list);
  for (const f of FILTERS) { const c = el('button', 'chip', FILTER_LABEL[f], fil); c.type = 'button'; c.dataset.f = f; c.setAttribute('aria-pressed', 'true'); chips.push(c); }
  listBody = el('div', 'cb', '', list);
  registerWindow({ id: 'contacts', title: 'Contacts', root: list, titleBar: head, body: listBody, closeBtn: x, size: { w: 300, h: 340 }, anchor: 'tl', floorW: 236, rowH: 44, minRows: 2, onClose: () => setList(false) });
  for (let i = 0; i < ROWS; i++) {
    const r = el('button', 'crow', '', listBody); r.type = 'button'; r.style.display = 'none';
    r.innerHTML = `${icon('c-unknown', 'ic')}<span class="cn"><b></b><small></small></span><span class="cs"></span><span class="cg" data-go="1">Go</span>`; rows.push(r);
  }
  el('p', 'dim cmore', '', listBody).id = 'cmore';
  sens.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-s]') as HTMLElement | null; if (!b) return;
    if (b.dataset.s === 'ping') pingNow(); else setList(!open);
  });
  list.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const c = t.closest('.chip') as HTMLElement | null;
    if (c) { const f = c.dataset.f as FilterId, s = w.arena.sensors; s.setFilter(f, !s.filters[f]); return; }
    if (t.closest('[data-s="close"]')) { setList(false); return; }
    const r = t.closest('.crow') as HTMLElement | null; if (r?.dataset.id) { pick(r.dataset.id, !!t.closest('[data-go]')); }
  });
  layer.addEventListener('click', e => { const m = (e.target as HTMLElement).closest('.cm') as HTMLElement | null; if (m?.dataset.id) pick(m.dataset.id, false); });
  window.addEventListener('keydown', e => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || document.getElementById('overlay')?.classList.contains('open')) return;
    if (e.repeat) return;
    if (e.code === 'KeyP') pingNow(); else if (e.code === 'KeyL') setList(!open);
  });
}

export function pingNow(): void {
  const r = w.arena.ping();
  app.toast(r.msg || (r.ok ? 'Ping' : 'Cannot ping'));
  if (r.ok) { const i = pulse.firstElementChild as HTMLElement; i.classList.remove('go'); void i.offsetWidth; i.classList.add('go'); } // screen-space ripple: the world ring is usually off-screen when zoomed in
}

export function setList(on: boolean): void {
  open = on; list.hidden = !on; attr(contBtn, 'aria-expanded', String(on)); contBtn.classList.toggle('on', on);
  if (on) updateList();
  requestLayout();
}
export const listOpen = (): boolean => open;

/** Tap on a contact: a ship is targeted, anything else becomes the destination; a second tap (or Go) flies there. */
export function pick(id: string, go: boolean): void {
  const a = w.arena; const again = a.nav && a.navContactId() === id;
  app.toast(a.selectContact(id, go || !!again));
}

// ---------------------------------------------------------------- per frame

const LABEL_MAX = 112;
const LABEL_CHARS = 22; // the label is cut here in text, not by CSS clipping, so the marker never scrolls horizontally
const ICON_OF = (v: ContactView) => GLYPH[v.filter] ?? GLYPH.unknown;
let blocks: Rect[] = [];
/** Everything the layout system has placed, grown by half a marker so an edge marker never touches the HUD, plus the player's reticle ring (world-anchored, so not a layout block). */
function measure(ship: { x: number; y: number } | null): void {
  blocks = hudBlocks(17);
  if (ship) { const r = RETICLE_R + 15; blocks.push({ l: ship.x - r, t: ship.y - r, r: ship.x + r, b: ship.y + r }); }
}

export function updateContactsHud(inset: { l: number; t: number; r: number; b: number }): void {
  const a = w.arena, p = w.player, s = a.sensors, W = window.innerWidth, H = window.innerHeight;
  if (liveFor !== a) { liveFor = a; liveFn = livePos(a); }
  frameViews = s.view(p.x, p.z, true, liveFn!);
  const now = performance.now(), dt = Math.min(0.1, Math.max(0.001, (now - lastT) / 1000)); lastT = now;
  const ease = 1 - Math.exp(-dt / EDGE_TAU_S);
  // buttons (cheap writes)
  const cd = s.cooldown > 0 ? s.cooldown / 8 : 0;
  css(pingBtn.querySelector('.cd') as HTMLElement, 'height', (Math.min(1, cd) * 100).toFixed(0) + '%');
  cls(pingBtn, 'wait', s.cooldown > 0); cls(pingBtn, 'ringing', s.sweepR >= 0);
  txt($('k-cont-n'), frameViews.length ? String(Math.min(99, frameViews.length)) : '');
  const ps = w.project(p.x, 0, p.z); if (ps) { pulse.style.setProperty('--px', ps.x.toFixed(0) + 'px'); pulse.style.setProperty('--py', ps.y.toFixed(0) + 'px'); }
  measure(ps);
  const area: Rect = { l: inset.l, t: inset.t, r: W - inset.r, b: H - inset.b };
  const nav = a.nav, tgt = a.target;
  let used = 0; const edgeSpots: { x: number; y: number }[] = [], edgePlaced: { x: number; y: number }[] = []; // off-screen markers already placed this frame
  // Edge markers also keep clear of the on-screen markers (a labelled one is up to LABEL_MAX wide; only the nearest few carry a label). Conservative: every eligible on-screen contact reserves label width.
  const edgeBlocks: Rect[] = blocks.slice();
  frameViews.forEach(v => {
    const q = w.project(v.x, 0, v.z); if (!q || offscreen(q, W, H, inset) || blocks.some(b => q.x >= b.l && q.x <= b.r && q.y >= b.t && q.y <= b.b)) return;
    const hw = LABEL_MAX / 2 + 17; // `used` (which gates the label) can be below the view index when earlier contacts are skipped, so reserve label width for every eligible on-screen contact
    edgeBlocks.push({ l: q.x - hw, r: q.x + hw, t: q.y - 15 - 17, b: q.y + 22 + 17 });
  });
  edgeSmooth.begin();
  // On-screen markers sit at their contact's position, so two close contacts would stack: a marker that would overlap one already placed is left
  // out (the list shows it). The selected target / nav contact goes first, so it is never the one left out.
  const isSel = (v: ContactView) => (!!nav && nav.x === v.x && nav.z === v.z) || (!!tgt && 'id' in tgt && v.shipId === (tgt as { id: number }).id);
  const placed: Rect[] = [];
  for (const v of [...frameViews].sort((a, b) => +isSel(b) - +isSel(a))) {
    if (used >= MARKERS) break;
    const m = marks[used];
    const s2 = w.project(v.x, 0, v.z); const off = offscreen(s2, W, H, inset);
    // Off-screen markers are limited to what matters, so a busy system does not ring the screen in icons.
    const keep = !off || v.mission || (nav && nav.x === v.x && nav.z === v.z) || (tgt && 'id' in tgt && v.shipId === (tgt as { id: number }).id) || used < 5;
    if (!keep) continue;
    let x: number, y: number, ang = 0;
    if (!off && s2) { x = s2.x; y = s2.y; if (blocks.some(b => x >= b.l && x <= b.r && y >= b.t && y <= b.b)) continue; /* behind a HUD panel: the list shows it; a marker over a panel would overlap it */ }
    else {
      const c = w.project(p.x, 0, p.z); const q = w.project(p.x + (v.x - p.x) * 1e-3, 0, p.z + (v.z - p.z) * 1e-3);
      const dx = s2 ? s2.x - W / 2 : q && c ? q.x - c.x : v.x - p.x, dy = s2 ? s2.y - H / 2 : q && c ? q.y - c.y : v.z - p.z;
      const e = edgePoint(dx, dy, W, H, inset); const tg = Math.abs(Math.cos(e.angle)) > Math.abs(Math.sin(e.angle)) ? { x: 0, y: 1 } : { x: 1, y: 0 };
      const f = spreadOnEdge(e, tg, edgeSpots, edgeBlocks, area); if (!f) continue; /* the whole edge is covered by HUD: leave this marker out rather than overlap */ x = f.x; y = f.y; ang = e.angle; edgeSpots.push(f); // fanned out along the edge, clear of the HUD
    }
    const sm = edgeSmooth.apply(v.id, x, y, off, ease);
    // Easing must never carry a marker across a HUD block: if the eased point is inside one, snap to the placed (clear) point.
    if (sm.x !== x || sm.y !== y) { const ex = sm.x, ey = sm.y; if (!(off ? edgeBlocks : blocks).some(b => ex >= b.l && ex <= b.r && ey >= b.t && ey <= b.b) && !(off && edgePlaced.some(q => Math.abs(q.x - ex) < 31 && Math.abs(q.y - ey) < 31))) { x = ex; y = ey; } else { sm.x = x; sm.y = y; } }
    // Labels: icon-only for system bodies (their own labels exist), for the crowd and for edge arrows; name and range for the nearest few on screen.
    const lab = m.lastElementChild as HTMLElement;
    const text = off ? '' : used < 6 || v.mission ? (v.resolved ? `${v.bodyIdx !== undefined && !v.mission ? '' : v.label + ' '}${rangeText(v)}` : `? ${rangeText(v)} ${v.signalPct}%`) : '';
    txt(lab, text.length > LABEL_CHARS ? `${text.slice(0, LABEL_CHARS - 1)}…` : text);
    // The label is part of the marker's box (centred under the icon), so keep the whole box inside the screen.
    const half = Math.max(15, Math.min(LABEL_MAX / 2, Math.min(text.length, LABEL_CHARS) * 3 + 3));
    x = Math.min(Math.max(x, half), W - half);
    if (off && edgeBlocks.some(b => x >= b.l && x <= b.r && y >= b.t && y <= b.b)) continue; // the label clamp pushed it into a HUD block
    const box = { l: x - Math.max(17, half), r: x + Math.max(17, half), t: y - 15, b: y + 22 };
    if (!off && placed.some(b => box.l < b.r && box.r > b.l && box.t < b.b && box.b > b.t)) continue;
    placed.push(box);
    if (off) edgePlaced.push({ x, y });
    css(m, 'transform', `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-15px)`); css(m, 'display', 'flex');
    m.dataset.id = v.id; cls(m, 'off', off); cls(m, 'mis', v.mission); cls(m, 'hos', v.hostile); cls(m, 'unk', !v.resolved);
    cls(m, 'sel', isSel(v));
    const g = ICON_OF(v); const use = m.querySelector('use') as SVGUseElement; attr(use, 'href', `#i-${g}`);
    css(m.firstElementChild as unknown as HTMLElement, 'transform', off ? `rotate(${(ang + Math.PI / 2).toFixed(2)}rad)` : '');
    attr(m, 'aria-label', `${v.label}, ${rangeText(v)}`);
    used++;
  }
  edgeSmooth.end();
  for (let i = used; i < MARKERS; i++) css(marks[i], 'display', 'none');
  if (open) updateList();
}

/** Bearing relative to the ship's nose: "ahead", "40\u00b0 R", "120\u00b0 L". */
export function relBearing(bearing: number, rot: number): string {
  let d = (bearing - rot) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
  const deg = Math.round(Math.abs(d) * 180 / Math.PI);
  return deg < 5 ? 'ahead' : deg > 175 ? 'astern' : `${deg}\u00b0 ${d > 0 ? 'R' : 'L'}`;
}

function updateList(): void {
  for (const c of chips) { const on = w.arena.sensors.filters[c.dataset.f as FilterId]; attr(c, 'aria-pressed', String(on)); cls(c, 'on', on); }
  const vs = frameViews;
  for (let i = 0; i < ROWS; i++) {
    const r = rows[i], v = vs[i];
    if (!v) { css(r, 'display', 'none'); continue; }
    css(r, 'display', 'flex'); r.dataset.id = v.id;
    cls(r, 'mis', v.mission); cls(r, 'hos', v.hostile); cls(r, 'unk', !v.resolved);
    attr(r.querySelector('use')!, 'href', `#i-${ICON_OF(v)}`);
    txt(r.querySelector('b')!, v.label);
    txt(r.querySelector('small')!, `${rangeText(v, ' gu')} · ${relBearing(v.bearing, w.player.rot)}${v.resolved ? '' : ' · faint'}`);
    txt(r.querySelector('.cs')!, v.resolved ? (v.via === 'mission' ? 'MISSION' : v.via === 'transponder' ? 'TRANSP' : '') : `${v.signalPct}%`);
    css(r.querySelector('.cg') as HTMLElement, 'display', v.resolved && v.shipId !== undefined ? 'none' : '');
    attr(r, 'aria-label', `${v.label}, ${rangeText(v)}`);
  }
  txt($('cmore'), vs.length > ROWS ? `${vs.length - ROWS} more not shown` : vs.length ? '' : 'Nothing on the scanner. Press Ping to search.');
}

/** Contact dots for the radar canvas. `pt` maps world to canvas (returns clamped flag). */
export function drawRadarContacts(x: CanvasRenderingContext2D, pt: (wx: number, wz: number) => [number, number, boolean], ringK: number): void {
  const s = w.arena.sensors;
  if (s.sweepR >= 0) {
    x.strokeStyle = `rgba(64,224,255,${(0.8 * (1 - s.sweepR / s.sweepMax)).toFixed(2)})`; x.lineWidth = 2; x.beginPath();
    const [cx, cz] = pt(s.sweepX, s.sweepZ); x.arc(cx, cz, Math.max(1, s.sweepR * ringK), 0, 7); x.stroke();
  }
  for (const v of frameViews) {
    const [px, pz, out] = pt(v.x, v.z); if (out && !v.mission) continue;
    x.globalAlpha = out ? 0.6 : 1;
    x.strokeStyle = x.fillStyle = v.mission ? '#ffd24a' : v.hostile ? '#ff5040' : v.resolved ? '#7fe8ff' : '#ffb060'; x.lineWidth = 1.6;
    if (!v.resolved) { x.beginPath(); x.arc(px, pz, 6, 0, 7); x.setLineDash([3, 3]); x.stroke(); x.setLineDash([]); }
    else if (v.mission) { x.beginPath(); x.moveTo(px, pz - 6); x.lineTo(px + 5, pz); x.lineTo(px, pz + 6); x.lineTo(px - 5, pz); x.closePath(); x.stroke(); }
    else { x.fillRect(px - 2.5, pz - 2.5, 5, 5); }
  }
  x.globalAlpha = 1;
}
export { MARKER_MIN_PX, P };
