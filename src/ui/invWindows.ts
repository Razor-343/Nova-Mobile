// Inventory windows (ISL-149, Addendum E7): every container opens as its own window and stacks are dragged between them, EVE style.
// This file only draws stacks and forwards drops; the rules (capacity, location, docked state) are sim/game/containers.ts.
// Desktop: one movable, resizable window per container (layout/manager.ts remembers each one per orientation).
// Phones: one swap sheet with two panes; drag between the panes or use the arrow button on a row.
import { Site } from '../sim/game/galaxy';
import { lotsOf, parkedAt } from '../sim/game/assets';
import {
  ContainerId, MoveCtx, Stack, containerBlock, containerCapacity, containerStacks, containerTitle, fitId, holdId, lotId, moveItems, parseContainer, shipHoldId, storeId, wreckId,
} from '../sim/game/containers';
import type { ItemKey } from '../sim/game/volume';
import { esc } from '../core/util';
import { save } from '../save/store';
import { el } from './dom';
import { app } from './app';
import { isPhone } from './layout/engine';
import { dockWindow, registerWindow, requestLayout } from './layout/manager';

type Mode = 'list' | 'icon';
type Sort = 'name' | 'size' | 'qty';
type KindF = 'all' | 'cargo' | 'module' | 'ship';
interface View { mode: Mode; sort: Sort; desc: boolean; kind: KindF; q: string }
const VIEW_KEY = 'driftline.settings.invView';
const WRECK_RANGE = 500;

let getSite: () => Site | null = () => null;
export const setInvDocked = (f: () => Site | null): void => { getSite = f; };
const ctx = (): MoveCtx => ({ site: getSite(), nearWreck: id => nearestWreck() === id });

/** The wreck within reach of the ship, as a container id (null when there is none or the ship is docked). */
export function nearestWreck(): string | null {
  const w = app.world; if (!w || getSite()) return null;
  let best: string | null = null, bd = WRECK_RANGE;
  for (const o of w.arena.wrecks) { const d = Math.hypot(o.x - w.player.x, o.z - w.player.z) - o.radius; if (d < bd) { bd = d; best = o.id; } }
  return best;
}

const loadView = (): Partial<View> => { try { return JSON.parse(localStorage.getItem(VIEW_KEY) || '{}'); } catch { return {}; } };
const saveView = (v: View): void => { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ mode: v.mode, sort: v.sort, desc: v.desc })); } catch { /* private mode */ } };

// ------------------------------------------------------------------ one pane: a container's toolbar, stack list and footer

class Pane {
  root: HTMLElement; list: HTMLElement; head: HTMLElement; foot: HTMLElement; capTxt: HTMLElement; msg: HTMLElement; amount: HTMLInputElement; picker: HTMLSelectElement | null = null;
  view: View; sel = new Set<ItemKey>(); sig = ''; stacks: Stack[] = []; anchor = ''; focusKey = '';
  constructor(parent: HTMLElement, public container: ContainerId, readonly swap: boolean, readonly win: InvWin) {
    this.view = { mode: 'list', sort: 'name', desc: false, kind: 'all', q: '', ...loadView() };
    this.root = el('section', 'inv-pane', '', parent); this.root.setAttribute('role', 'group');
    this.head = el('div', 'inv-head', '', this.root);
    if (swap) { this.picker = el('select', 'inv-pick', '', this.head); this.picker.setAttribute('aria-label', 'Container'); this.picker.addEventListener('change', () => { this.container = this.picker!.value; this.sel.clear(); this.sig = ''; this.win.partnerFix(this); render(); }); }
    const bar = el('div', 'inv-tools', '', this.root);
    const q = el('input', 'inv-q', '', bar); q.type = 'search'; q.placeholder = 'Search'; q.setAttribute('aria-label', 'Search items');
    q.addEventListener('input', () => { this.view.q = q.value; this.sig = ''; render(); });
    const kind = el('select', 'inv-kind', '', bar); kind.setAttribute('aria-label', 'Filter by type');
    for (const [v, n] of [['all', 'All'], ['cargo', 'Cargo'], ['module', 'Modules'], ['ship', 'Ships']]) { const o = el('option', '', n, kind); o.value = v; }
    kind.addEventListener('change', () => { this.view.kind = kind.value as KindF; this.sig = ''; render(); });
    const sort = el('select', 'inv-sort', '', bar); sort.setAttribute('aria-label', 'Sort by');
    for (const [v, n] of [['name', 'Name'], ['size', 'Volume'], ['qty', 'Amount']]) { const o = el('option', '', n, sort); o.value = v; }
    sort.value = this.view.sort;
    sort.addEventListener('change', () => { this.view.sort = sort.value as Sort; saveView(this.view); this.sig = ''; render(); });
    const dir = el('button', 'inv-btn', '↑', bar); dir.type = 'button'; dir.setAttribute('aria-label', 'Reverse sort order'); dir.dataset.inv = 'dir';
    const mode = el('button', 'inv-btn', '', bar); mode.type = 'button'; mode.dataset.inv = 'mode';
    this.list = el('div', 'inv-list', '', this.root); this.list.setAttribute('role', 'listbox'); this.list.setAttribute('aria-multiselectable', 'true'); this.list.tabIndex = 0;
    this.list.dataset.container = container;
    this.foot = el('div', 'inv-foot', '', this.root);
    this.capTxt = el('span', 'inv-cap', '', this.foot);
    const lab = el('label', 'inv-amt', 'Move ', this.foot); this.amount = el('input', '', '', lab); this.amount.type = 'number'; this.amount.min = '1'; this.amount.placeholder = 'all';
    this.amount.setAttribute('aria-label', 'Amount to move (empty moves the whole stack)');
    this.msg = el('div', 'inv-msg', '', this.root); this.msg.setAttribute('role', 'status'); this.msg.setAttribute('aria-live', 'polite');
    this.root.addEventListener('click', e => this.click(e));
    this.root.addEventListener('dblclick', e => { const it = (e.target as HTMLElement).closest<HTMLElement>('.inv-item'); if (it) this.quick([it.dataset.key as ItemKey]); });
    this.list.addEventListener('keydown', e => this.key(e));
    dir.addEventListener('click', () => { this.view.desc = !this.view.desc; saveView(this.view); this.sig = ''; render(); });
    mode.addEventListener('click', () => { this.view.mode = this.view.mode === 'list' ? 'icon' : 'list'; saveView(this.view); this.sig = ''; render(); });
    this.bar = { dir, mode, kind, q };
  }
  bar: { dir: HTMLElement; mode: HTMLElement; kind: HTMLSelectElement; q: HTMLInputElement };

  say(m: string, ok: boolean): void { this.msg.textContent = m; this.msg.dataset.ok = ok ? '1' : '0'; }

  visibleStacks(): Stack[] {
    const v = this.view, q = v.q.trim().toLowerCase();
    const s = containerStacks(this.container).filter(x => (v.kind === 'all' || x.kind === v.kind) && (!q || x.name.toLowerCase().includes(q) || x.detail.toLowerCase().includes(q)));
    const k = v.sort === 'name' ? (a: Stack, b: Stack) => a.name.localeCompare(b.name) : v.sort === 'size' ? (a: Stack, b: Stack) => b.m3 - a.m3 || a.name.localeCompare(b.name) : (a: Stack, b: Stack) => b.qty - a.qty || a.name.localeCompare(b.name);
    s.sort(k); if (v.desc) s.reverse();
    return s;
  }

  /** Redraws when something visible changed (a signature of the stacks and the view), so a tap never lands on a row that was just replaced. */
  draw(): void {
    const blocked = containerBlock(this.container, ctx()), cap = containerCapacity(this.container);
    this.stacks = this.visibleStacks();
    const keep = new Set(this.stacks.map(s => s.key)); for (const k of [...this.sel]) if (!keep.has(k)) this.sel.delete(k);
    const sig = JSON.stringify([this.container, blocked, this.view, [...this.sel], this.stacks.map(s => [s.key, s.qty]), cap.used, cap.cap, this.picker ? pickOptions().join() : '']);
    if (sig === this.sig) return; this.sig = sig;
    const v = this.view;
    this.root.dataset.container = this.container; this.list.dataset.container = this.container; this.list.dataset.view = v.mode; this.root.dataset.blocked = blocked ? '1' : '0';
    this.root.setAttribute('aria-label', containerTitle(this.container));
    this.bar.dir.textContent = v.desc ? '↓' : '↑'; this.bar.mode.textContent = v.mode === 'list' ? '▦' : '☰';
    this.bar.mode.setAttribute('aria-label', v.mode === 'list' ? 'Show icons' : 'Show list'); this.bar.mode.title = this.bar.mode.getAttribute('aria-label')!;
    if (this.picker) {
      const opts = pickOptions(); this.picker.replaceChildren(...opts.map(id => { const o = el('option', '', containerTitle(id)); o.value = id; return o; })); this.picker.value = this.container;
    }
    this.head.querySelector('.inv-wreck')?.remove();
    if (parseContainer(this.container)?.kind === 'hold') { const w = nearestWreck(); if (w) { const b = el('button', 'inv-btn inv-wreck', 'Wreck', this.head); b.type = 'button'; b.dataset.inv = 'wreck'; b.dataset.v = wreckId(w); } }
    const cp = cap.cap === null ? `${fmtN(cap.used)} ${cap.unit}` : `${fmtN(cap.used)} / ${fmtN(cap.cap)} ${cap.unit}`;
    this.capTxt.textContent = cp; this.capTxt.dataset.full = cap.cap !== null && cap.used >= cap.cap - 1e-9 ? '1' : '0';
    const rows = this.stacks.map(s => {
      const on = this.sel.has(s.key), q = s.kind === 'ship' ? '' : `<span class="inv-qty">${s.qty.toLocaleString()}${s.unit === 't' ? ' t' : ''}</span>`;
      return `<div class="inv-item" role="option" tabindex="${s.key === this.focusKey ? 0 : -1}" aria-selected="${on}" data-key="${esc(s.key)}" data-kind="${s.kind}" title="${esc(s.name)} · ${fmtN(s.m3)} m³">`
        + `<span class="inv-grip" aria-hidden="true">⠿</span><span class="inv-ico" aria-hidden="true">${esc(s.name.slice(0, 2).toUpperCase())}</span>`
        + `<span class="inv-name">${esc(s.name)}<small>${esc(s.detail)}</small></span>${q}<span class="inv-vol">${fmtN(s.m3)} m³</span>`
        + `<button type="button" class="inv-go" data-inv="go" aria-label="Move ${esc(s.name)} to the other window" tabindex="-1">⇄</button></div>`;
    }).join('');
    this.list.innerHTML = blocked ? `<p class="inv-empty">${esc(blocked)}</p>` : rows || `<p class="inv-empty">${this.view.q || this.view.kind !== 'all' ? 'Nothing matches.' : 'Empty.'}</p>`;
    for (const it of this.list.querySelectorAll<HTMLElement>('.inv-item')) if (this.sel.has(it.dataset.key as ItemKey)) it.classList.add('on');
    if (!this.list.querySelector('.inv-item[tabindex="0"]')) this.list.querySelector('.inv-item')?.setAttribute('tabindex', '0');
    if (this.focusKey && this.list.contains(document.activeElement) === false && this.root.contains(document.activeElement)) { /* focus is elsewhere in the pane: leave it */ }
  }

  click(e: MouseEvent): void {
    const t = e.target as HTMLElement, b = t.closest<HTMLElement>('[data-inv]');
    if (b?.dataset.inv === 'wreck') { openInv(b.dataset.v!); return; }
    const it = t.closest<HTMLElement>('.inv-item'); if (!it) return;
    const key = it.dataset.key as ItemKey;
    if (b?.dataset.inv === 'go') { this.quick(this.sel.has(key) ? [...this.sel] : [key]); return; }
    if (e.shiftKey && this.anchor) {
      const keys = this.stacks.map(s => s.key), a = keys.indexOf(this.anchor as ItemKey), z = keys.indexOf(key);
      if (a >= 0 && z >= 0) { this.sel = new Set(keys.slice(Math.min(a, z), Math.max(a, z) + 1)); }
    } else if (e.ctrlKey || e.metaKey || (t.closest('.inv-ico') && this.sel.size)) { if (!this.sel.delete(key)) this.sel.add(key); this.anchor = key; }
    else { this.sel = new Set([key]); this.anchor = key; }
    this.focusKey = key; this.sig = ''; this.draw(); this.list.querySelector<HTMLElement>(`.inv-item[data-key="${CSS.escape(key)}"]`)?.focus();
  }

  key(e: KeyboardEvent): void {
    const keys = this.stacks.map(s => s.key); if (!keys.length) return;
    const cur = keys.indexOf((document.activeElement as HTMLElement)?.dataset?.key as ItemKey);
    const focus = (i: number, extend: boolean) => {
      const k = keys[Math.max(0, Math.min(keys.length - 1, i))]; this.focusKey = k;
      if (extend) { const a = keys.indexOf((this.anchor || k) as ItemKey); this.sel = new Set(keys.slice(Math.min(a, keys.indexOf(k)), Math.max(a, keys.indexOf(k)) + 1)); } else if (!e.ctrlKey) { this.sel = new Set([k]); this.anchor = k; }
      this.sig = ''; this.draw(); this.list.querySelector<HTMLElement>(`.inv-item[data-key="${CSS.escape(k)}"]`)?.focus(); e.preventDefault();
    };
    if (e.key === 'ArrowDown') focus(cur + 1, e.shiftKey); else if (e.key === 'ArrowUp') focus(cur - 1, e.shiftKey);
    else if (e.key === 'Home') focus(0, e.shiftKey); else if (e.key === 'End') focus(keys.length - 1, e.shiftKey);
    else if (e.key === ' ' && cur >= 0) { const k = keys[cur]; if (!this.sel.delete(k)) this.sel.add(k); this.anchor = k; this.sig = ''; this.draw(); this.list.querySelector<HTMLElement>(`.inv-item[data-key="${CSS.escape(k)}"]`)?.focus(); e.preventDefault(); }
    else if ((e.key === 'a' || e.key === 'A') && (e.ctrlKey || e.metaKey)) { this.sel = new Set(keys); this.sig = ''; this.draw(); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === 'm' || e.key === 'M') { this.quick(this.sel.size ? [...this.sel] : cur >= 0 ? [keys[cur]] : []); e.preventDefault(); }
    else if (e.key === 'Escape' && this.sel.size) { this.sel.clear(); this.sig = ''; this.draw(); e.stopPropagation(); }
  }

  /** The amount typed in the footer, for a single stack; whole stacks otherwise. */
  amountFor(keys: ItemKey[]): number | undefined {
    const n = Math.floor(Number(this.amount.value)); return keys.length === 1 && this.amount.value !== '' && Number.isFinite(n) ? n : undefined;
  }
  /** Move to the other window (keyboard and tap), picking the partner the same way a drop would. */
  quick(keys: ItemKey[]): void {
    if (!keys.length) return;
    const to = partnerOf(this); if (!to) { this.say('Open a second container to move things.', false); return; }
    transfer(this, to, keys);
  }
}

const fmtN = (n: number): string => (Math.round(n * 100) / 100).toLocaleString();

// ------------------------------------------------------------------ windows

class InvWin {
  root: HTMLElement; panes: Pane[] = []; title: HTMLElement; id: string;
  constructor(id: string, readonly swap: boolean, containers: ContainerId[]) {
    this.id = id;
    const hud = document.getElementById('hud')!;
    this.root = el('div', 'inv-win', '', hud); this.root.dataset.inv = id; this.root.setAttribute('role', 'dialog');
    const head = el('div', 'inv-title', '', this.root); this.title = el('b', 'wm-title', '', head);
    const dockL = el('button', 'inv-btn', '⇤', head); dockL.type = 'button'; dockL.setAttribute('aria-label', 'Dock to the left'); dockL.title = 'Dock left';
    const dockR = el('button', 'inv-btn', '⇥', head); dockR.type = 'button'; dockR.setAttribute('aria-label', 'Dock to the right'); dockR.title = 'Dock right';
    const close = el('button', '', '✕', head);
    const body = el('div', 'inv-panes', '', this.root);
    for (const c of containers) this.panes.push(new Pane(body, c, swap, this));
    registerWindow({
      id: 'inv-' + id, title: 'Inventory', root: this.root, titleBar: head, body, closeBtn: close, size: swap ? { w: 420, h: 460 } : { w: 340, h: 360 }, anchor: swap ? 'bc' : 'tl',
      floorW: 260, rowH: 40, minRows: 4, onClose: () => { this.root.classList.remove('open'); requestLayout(); },
    });
    dockL.addEventListener('click', () => dockWindow('inv-' + id, 'left')); dockR.addEventListener('click', () => dockWindow('inv-' + id, 'right'));
  }
  get isOpen(): boolean { return this.root.classList.contains('open'); }
  /** Keeps the two swap panes on different containers. */
  partnerFix(p: Pane): void { if (this.panes.length === 2) { const o = this.panes.find(x => x !== p)!; if (o.container === p.container) { o.container = pickOptions().find(x => x !== p.container) ?? o.container; o.sig = ''; } } }
  draw(): void { this.title.textContent = this.swap ? 'Inventory' : containerTitle(this.panes[0].container); for (const p of this.panes) p.draw(); }
}

const wins = new Map<string, InvWin>();
let swapWin: InvWin | null = null;
const phone = (): boolean => isPhone(window.innerWidth, window.innerHeight);

/** Every container the player can open right now (what the swap sheet's pickers offer). */
export function openableContainers(): ContainerId[] {
  const s = getSite(), out: ContainerId[] = [holdId, fitId];
  if (s) {
    out.push(storeId(s.id)); for (const l of lotsOf(s.id)) out.push(lotId(s.id, l.id));
    for (const sh of parkedAt(s.id)) out.push(shipHoldId(sh.id));
  }
  const w = nearestWreck(); if (w) out.push(wreckId(w));
  return out;
}
const pickOptions = (): ContainerId[] => openableContainers();
/** What a freshly opened container is paired with on a phone: storage here when docked, else the hold. */
function defaultPartner(id: ContainerId): ContainerId | undefined {
  const s = getSite(), want = s && id !== storeId(s.id) ? storeId(s.id) : holdId;
  return pickOptions().includes(want) && want !== id ? want : pickOptions().find(x => x !== id);
}

export function openInv(id: ContainerId): void {
  if (!parseContainer(id)) return;
  if (phone()) {
    if (!swapWin) { swapWin = new InvWin('swap', true, [holdId, storeId('?')]); }
    const w = swapWin, a = w.panes[0], b = w.panes[1];
    a.container = id; a.sel.clear(); a.sig = '';
    if (b.container === id || !pickOptions().includes(b.container)) { b.container = defaultPartner(id) ?? b.container; b.sel.clear(); b.sig = ''; }
    w.root.classList.add('open'); render(); requestLayout(); return;
  }
  let w = wins.get(id);
  if (!w) { w = new InvWin(id.replace(/[^a-z0-9]+/gi, '-'), false, [id]); wins.set(id, w); }
  w.root.classList.add('open'); render(); requestLayout();
}
export const closeInv = (): void => { for (const w of [...wins.values(), ...(swapWin ? [swapWin] : [])]) w.root.classList.remove('open'); requestLayout(); render(); };
export const openInvIds = (): ContainerId[] => [...wins.values()].filter(w => w.isOpen).map(w => w.panes[0].container);

function allPanes(): Pane[] { return [...wins.values(), ...(swapWin ? [swapWin] : [])].filter(w => w.isOpen).flatMap(w => w.panes); }

/** Quick-move target: the other pane of a swap sheet; else another open window; else storage when docked (from the hold) or the hold. */
function partnerOf(p: Pane): ContainerId | null {
  if (p.win.swap) return p.win.panes.find(x => x !== p)?.container ?? null;
  const other = allPanes().filter(x => x !== p && x.container !== p.container).sort((a, b) => Number(b.win.root.dataset.front === '1') - Number(a.win.root.dataset.front === '1'))[0];
  if (other) return other.container;
  const s = getSite(); return p.container === holdId ? (s ? storeId(s.id) : null) : holdId;
}

function transfer(from: Pane, to: ContainerId, keys: ItemKey[]): void {
  const amount = from.amountFor(keys);
  const r = moveItems(from.container, to, keys.map(k => ({ key: k, qty: amount })), ctx());
  from.say(r.msg, r.ok);
  for (const p of allPanes()) if (p.container === to) p.say(r.msg, r.ok);
  if (r.ok) {
    from.sel.clear(); from.amount.value = '';
    if (parseContainer(from.container)?.kind === 'fit' || parseContainer(to)?.kind === 'fit') app.world?.refit();
    save();
  }
  render();
}

export function render(): void {
  let any = false; for (const w of [...wins.values(), ...(swapWin ? [swapWin] : [])]) if (w.isOpen) { w.draw(); any = true; }
  document.body.classList.toggle('inv-open', any); // lifts the HUD (and so the windows) above the station overlay, which would otherwise cover and swallow their pointer events
}

// ------------------------------------------------------------------ drag and drop (pointer events: mouse, pen and touch)

interface Drag { pane: Pane; keys: ItemKey[]; sx: number; sy: number; pid: number; ghost: HTMLElement | null; over: Pane | null }
let drag: Drag | null = null;

function paneAt(x: number, y: number): Pane | null {
  for (const e of document.elementsFromPoint(x, y)) {
    const r = (e as HTMLElement).closest?.('.inv-pane') as HTMLElement | null; if (!r) continue;
    return allPanes().find(p => p.root === r) ?? null;
  }
  return null;
}
function endDrag(): void { if (!drag) return; drag.ghost?.remove(); drag.over?.root.classList.remove('drop-ok', 'drop-no'); document.body.classList.remove('inv-dragging'); drag = null; }

function initDrag(): void {
  document.addEventListener('pointerdown', e => {
    const t = e.target as HTMLElement; if (e.button > 0) return;
    const it = t.closest?.('.inv-item') as HTMLElement | null; if (!it || t.closest('button')) return;
    if (e.pointerType === 'touch' && !t.closest('.inv-grip')) return; // touch scrolls the list; the grip starts a drag
    const pane = allPanes().find(p => p.root.contains(it)); if (!pane) return;
    const key = it.dataset.key as ItemKey;
    drag = { pane, keys: pane.sel.has(key) ? [...pane.sel] : [key], sx: e.clientX, sy: e.clientY, pid: e.pointerId, ghost: null, over: null };
  });
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
      const g = el('div', 'inv-ghost', '', document.body); const first = drag.pane.stacks.find(s => s.key === drag!.keys[0]);
      g.textContent = drag.keys.length > 1 ? `${drag.keys.length} stacks` : `${first?.name ?? ''}${drag.pane.amountFor(drag.keys) ? ` × ${drag.pane.amountFor(drag.keys)}` : first && first.kind !== 'ship' ? ` × ${first.qty}` : ''}`;
      drag.ghost = g; document.body.classList.add('inv-dragging');
    }
    drag.ghost.style.transform = `translate(${e.clientX + 12}px,${e.clientY + 12}px)`; e.preventDefault();
    const over = paneAt(e.clientX, e.clientY);
    if (over !== drag.over) { drag.over?.root.classList.remove('drop-ok', 'drop-no'); drag.over = over; }
    if (over) over.root.classList.add(over.container !== drag.pane.container && over.root.dataset.blocked !== '1' ? 'drop-ok' : 'drop-no');
  });
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag, moved = !!d.ghost, over = moved ? paneAt(e.clientX, e.clientY) : null; endDrag();
    if (moved && over && over.container !== d.pane.container) transfer(d.pane, over.container, d.keys);
    else if (moved && over) d.pane.say('That is already there.', false);
    if (moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); } // the click that follows a drag is not a tap
  };
  document.addEventListener('pointerup', up); document.addEventListener('pointercancel', () => endDrag());
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && drag) { endDrag(); e.stopPropagation(); } }, true);
  document.addEventListener('click', e => { if (suppressClick) { suppressClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
let suppressClick = false;

// ------------------------------------------------------------------ setup

export function initInvWindows(): void {
  initDrag();
  window.addEventListener('keydown', e => {
    if (e.target instanceof HTMLElement && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.code === 'KeyI' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && document.body.classList.contains('playing')) {
      const open = [...wins.values(), ...(swapWin ? [swapWin] : [])].some(w => w.isOpen);
      if (open) closeInv(); else openInv(holdId); e.preventDefault();
    }
  });
  window.addEventListener('resize', () => { render(); });
  setInterval(render, 400); // docked state, wrecks in reach and hold contents change from outside the windows (the game is paused while docked, so not per frame)
}
