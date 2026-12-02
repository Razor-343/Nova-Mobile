// Wingman HUD: one chip per hired pilot (hull bar, current order) and a command menu opened by tapping a chip or ALL.
// Chips sit under the radar, the menu in the free bottom-centre (landscape) or bottom-left (portrait) strip, clear of the
// combat HUD. Markup is created once; updates use the write-if-changed helpers (dom.ts). Orders go through arena.orderWing.
import type { World } from '../render/scene';
import { P } from '../sim/game/state';
import { WING_ORDERS, WingOrder, hullMaxOf } from '../sim/game/fleet';
import { app } from './app';
import { isOpen } from './panels';
import { attr, cls, css, el, txt } from './dom';
import { registerWindow, requestLayout } from './layout/manager';

export const ORDER_LABEL: Record<WingOrder, string> = { attack: 'ATTACK', defend: 'DEFEND', hold: 'HOLD', mine: 'MINE', formation: 'FORM', dock: 'DOCK' };
export const ORDER_TITLE: Record<WingOrder, string> = {
  attack: 'Attack my target', defend: 'Defend me', hold: 'Hold position', mine: 'Mine nearby rocks', formation: 'Return to formation', dock: 'Dock at the nearest port',
};
const MAX_CHIPS = 4;
const PERIOD_MS = 250;

interface Chip { root: HTMLButtonElement; name: HTMLElement; fill: HTMLElement; ord: HTMLElement }
let w: World, row: HTMLElement, all: HTMLButtonElement, menu: HTMLElement, menuTitle: HTMLElement;
let chips: Chip[] = [];
let orderBtns: HTMLButtonElement[] = [];
let selected = ''; // wingman id, '' for the whole fleet
let last = 0;

export function initFleetHud(world: World) {
  w = world;
  const hud = document.getElementById('hud')!;
  row = el('div', '', '', hud); row.id = 'fleet'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Wingmen');
  all = el('button', 'fl-chip fl-all', 'ALL', row); all.dataset.wing = ''; all.title = 'Command the whole fleet';
  for (let i = 0; i < MAX_CHIPS; i++) {
    const root = el('button', 'fl-chip', '', row); root.dataset.slot = String(i);
    const name = el('b', '', '', root), bar = el('span', 'fl-bar', '', root), fill = el('i', '', '', bar), ord = el('small', '', '', root);
    chips.push({ root, name, fill, ord });
  }
  menu = el('div', '', '', hud); menu.id = 'wingmenu'; menu.setAttribute('role', 'menu');
  const head = el('div', 'wm-head', '', menu); menuTitle = el('b', 'wm-title', '', head); const close = el('button', '', '✕', head);
  const menuBody = el('div', 'wm-body', '', menu);
  registerWindow({ id: 'fleet', title: 'Fleet orders', root: menu, titleBar: head, body: menuBody, closeBtn: close, size: { w: 244, h: 140 }, anchor: 'bc', floorW: 200, rowH: 40, minRows: 2, onClose: () => closeMenu() });
  orderBtns = WING_ORDERS.map(o => { const b = el('button', 'wm-btn', ORDER_LABEL[o], menuBody); b.dataset.order = o; b.title = ORDER_TITLE[o]; b.setAttribute('role', 'menuitem'); return b; });
  row.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button.fl-chip') as HTMLElement | null; if (!b || isOpen()) return;
    const id = b === all ? '' : P.fleet[Number(b.dataset.slot)]?.id; if (id === undefined) return;
    if (menu.classList.contains('open') && selected === id) closeMenu(); else openMenu(id);
  });
  menu.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button[data-order]') as HTMLElement | null; if (!b) return;
    const o = b.dataset.order as WingOrder;
    if (selected) w.arena.orderWing(selected, o); else w.arena.orderAllWings(o);
    app.toast(`${selected ? P.fleet.find(f => f.id === selected)?.name ?? 'Wingman' : 'Fleet'}: ${ORDER_TITLE[o]}`);
    closeMenu();
  });
  window.addEventListener('keydown', e => {
    if (isOpen() || e.repeat || (e.target as HTMLElement).tagName === 'INPUT' || !P.fleet.length) return;
    if (e.code === 'KeyV') { if (menu.classList.contains('open')) closeMenu(); else openMenu(''); }
    else if (menu.classList.contains('open') && e.code === 'Escape') closeMenu();
    else if (menu.classList.contains('open')) { const i = Number(e.key) - 1; if (i >= 0 && i < WING_ORDERS.length) orderBtns[i].click(); }
  });
}

function openMenu(id: string) {
  selected = id; cls(menu, 'open', true);
  txt(menuTitle, id ? P.fleet.find(f => f.id === id)?.name ?? '' : 'Whole fleet'); requestLayout();
}
function closeMenu() { cls(menu, 'open', false); selected = ''; requestLayout(); }

/** Call every frame; refreshes at 4 Hz. */
export function updateFleetHud() {
  const now = performance.now(); if (now - last < PERIOD_MS) return; last = now;
  const n = P.fleet.length;
  css(row, 'display', n ? 'flex' : 'none'); css(all, 'display', n > 1 ? 'block' : 'none');
  if (!n) { if (menu.classList.contains('open')) closeMenu(); return; }
  if (selected && !P.fleet.some(f => f.id === selected)) closeMenu();
  chips.forEach((c, i) => {
    const f = P.fleet[i]; css(c.root, 'display', f ? 'flex' : 'none'); if (!f) return;
    const ship = w.arena.wingShip(f.id), frac = Math.max(0, Math.min(1, f.hull / hullMaxOf(f)));
    txt(c.name, f.name.split(' ')[0].slice(0, 5)); css(c.fill, 'width', Math.round(frac * 100) + '%');
    css(c.fill, 'background', frac > 0.6 ? '#6fe08a' : frac > 0.3 ? '#ffc04a' : '#ff5a4a');
    txt(c.ord, ship || f.order !== 'dock' ? ORDER_LABEL[f.order] : 'DOCKED');
    attr(c.root, 'title', `${f.name} · skill ${f.skill} · lvl ${f.level} · ${ORDER_TITLE[f.order]}`);
    cls(c.root, 'sel', selected === f.id); cls(c.root, 'away', !ship);
  });
  orderBtns.forEach(b => {
    const f = selected ? P.fleet.find(x => x.id === selected) : null; cls(b, 'on', !!f && f.order === b.dataset.order);
  });
}
