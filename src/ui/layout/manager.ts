// HUD layout manager (ISL-72): the DOM side of the layout system. Fixed clusters, floating elements and windows register here;
// every layout pass measures them, runs the pure solver (engine.ts) and writes the result back. See docs/hud-layout.md.
import { Rect, rectOf, clamp } from './geometry';
import { Anchor, SizeOption } from './place';
import { Insets, LayoutInput, WindowItem, GAP, computeLayoutSoft, isPhone, isSheetMode, usableArea } from './engine';
import { HUD_LAYOUT_KEY, StoredLayout, clampWindow, parseStored, resizeFrom, serializeStored, wantedFor, windowMin, withWindow } from './windows';

export type Region = 'top-left' | 'top-right' | 'top-center' | 'bottom-left' | 'bottom-right' | 'lane' | 'window';

interface Base { id: string; el: HTMLElement; region: Region; }
interface Late { id: string; domId: string; region: Region; anchor: Anchor; opts: Parameters<typeof registerFloat>[4]; }
const late: Late[] = [];
interface FixedReg extends Base { kind: 'fixed'; }
interface ObstacleReg { id: string; el: HTMLElement | SVGElement; }
interface FloatReg extends Base { kind: 'float'; anchor: Anchor; /** Widths to try, widest first; default is the element's own CSS width. */ widths?: number[]; /** Fixed box (lane): used as is, not measured. */ box?: (vw: number, vh: number) => { w: number; h: number; minW?: number; minH?: number }; dx?: number; dy?: number; /** Element whose height is elastic: the float may shrink until only ELASTIC_KEEP px of it remain (it then scrolls). */ elastic?: HTMLElement; /** Prefer the spot just under the fixed element with this id. */ below?: string; /** Phones: CSS lays the element out as a sheet (see style.css); the layout only reserves its measured rect. */ phoneSheet?: boolean; /** Phone portrait: the height the sheet was dragged to (css px); clamped to half..free height on every pass. */ sheetH?: number; }
export interface WindowOptions {
  id: string; title: string; root: HTMLElement; titleBar: HTMLElement; body: HTMLElement; closeBtn: HTMLElement;
  /** Starting size and anchor before the player has moved or resized it. */
  size: { w: number; h: number }; anchor: Anchor;
  /** Never narrower than this even when every row can truncate. */
  floorW: number; rowH: number; minRows: number;
  onClose: () => void;
}
interface WinReg { id: string; o: WindowOptions; grip: HTMLElement; front: number; opened: number; min: { w: number; h: number }; shown: boolean; /** Phone portrait: least sheet height (half the screen). */ snapLo: number; }

/** An elastic body keeps at least this much height (it scrolls vertically) before the float counts as cramped. */
const ELASTIC_KEEP = 56;
const fixed: FixedReg[] = [], obstacles: ObstacleReg[] = [], floats: FloatReg[] = [], wins: WinReg[] = [];
let tick = 0;
let hud: HTMLElement | null = null, probe: HTMLElement | null = null, stored: StoredLayout = {}, frontSeq = 1, pending = false;
/** Wanted rect of the window being dragged/resized right now (css px), before it is saved. */
const live = new Map<string, { x: number; y: number; w: number; h: number }>();
let lastPlaced: Record<string, { l: number; t: number; w: number; h: number }> = {};
let lastBounds: Rect = { l: 0, t: 0, r: 0, b: 0 };
let lastFixed: Rect[] = [];
/** Phone portrait with a sheet open: the sheet's top edge (css px), else null. */
let lastSheetTop: number | null = null;
/** Rects of the hard items (fixed clusters, phone sheets, windows), as opposed to floats, which give way to the reticle on phones. */
let lastHard: Rect[] = [];
let lastSig = '';
const listeners = new Set<() => void>();
/** Called after a layout pass whenever some HUD rect moved or resized (world-anchored indicators re-avoid the HUD at once, not on the next frame). */
export function onLayoutChange(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

const storage = (): Storage | null => { try { return localStorage; } catch { return null; } };
const visible = (el: HTMLElement) => el.getClientRects().length > 0;
const num = (v: string) => parseFloat(v) || 0;

/** Safe-area insets in css px, read through a hidden probe (env() cannot be read directly). */
function insets(): Insets {
  if (!probe) { probe = document.getElementById('safe-probe'); if (!probe) { probe = document.createElement('div'); probe.id = 'safe-probe'; (hud ?? document.body).appendChild(probe); } }
  const cs = getComputedStyle(probe);
  return { l: num(cs.paddingLeft), t: num(cs.paddingTop), r: num(cs.paddingRight), b: num(cs.paddingBottom) };
}

// ---------------------------------------------------------------- registration (the layout API for HUD elements)

/** A cluster anchored by CSS (status block, radar, flight/fire cluster, open radial menu). Its measured rect is reserved: nothing else is placed over it. */
export function registerFixed(el: HTMLElement, id: string, region: Region): void {
  el.dataset.hud = id; el.dataset.hudRegion = region; fixed.push({ kind: 'fixed', id, el, region });
}
/** Grid the moving obstacles are snapped to (outward), so a bracket sliding across the screen re-lays the HUD per cell, not per pixel. */
const OBSTACLE_CELL = 32;
/** A world-anchored indicator (reticle ring, target bracket): the layout never moves it, but its measured rect is re-read on every pass and reserved
 *  so windows, floaters and the toast lane are placed around it. Kept out of `hudBlocks`, so the combat camera does not frame around its own reticle. */
export function registerObstacle(el: HTMLElement | SVGElement, id: string): void { obstacles.push({ id, el }); }
/** An element the layout places: it gets the nearest free spot to `anchor`. `widths` lists widths to try (widest first) for text boxes. */
export function registerFloat(el: HTMLElement, id: string, region: Region, anchor: Anchor, opts: { widths?: number[]; box?: FloatReg['box']; dx?: number; dy?: number; below?: string; elastic?: HTMLElement; phoneSheet?: boolean } = {}): void {
  el.dataset.hud = id; el.dataset.hudRegion = region; el.classList.add('hud-placed');
  const reg: FloatReg = { kind: 'float', id, el, region, anchor, ...opts }; floats.push(reg);
  if (opts.phoneSheet) sheetDrag(reg);
}
/** Portrait phone sheets that are not windows (the radial menu) are dragged like the window sheets: from half height up to the free height, by a top handle.
 *  The bottom edge stays; the top edge follows the finger. */
function sheetDrag(f: FloatReg) {
  const grip = document.createElement('div'); grip.className = 'sheet-grip'; grip.setAttribute('aria-hidden', 'true'); f.el.insertBefore(grip, f.el.firstChild);
  let pid = -1, sy = 0, h0 = 0;
  grip.addEventListener('pointerdown', e => {
    if (e.button > 0 || hud?.dataset.orient !== 'portrait') return;
    pid = e.pointerId; sy = e.clientY; h0 = f.el.getBoundingClientRect().height; grip.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation();
  });
  grip.addEventListener('pointermove', e => { if (e.pointerId !== pid) return; f.sheetH = h0 - (e.clientY - sy); runLayout(); });
  const end = (e: PointerEvent) => { if (e.pointerId !== pid) return; pid = -1; try { grip.releasePointerCapture(e.pointerId); } catch { /* already released */ } };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
}
/** Like registerFloat for an element that does not exist yet (the tutorial coach line is created after the HUD): joins the layout once it is in the DOM. */
export function registerFloatWhenPresent(domId: string, id: string, region: Region, anchor: Anchor, opts: Parameters<typeof registerFloat>[4] = {}): void {
  late.push({ id, domId, region, anchor, opts });
}

/** A movable, resizable window (docked as a sheet on phones). The caller owns open/closed state (hidden or display:none = closed). */
export function registerWindow(o: WindowOptions): void {
  const { root } = o;
  root.dataset.hud = 'win-' + o.id; root.dataset.hudRegion = 'window'; root.dataset.hudWindow = o.id; root.classList.add('hud-win', 'hud-placed');
  o.titleBar.classList.add('win-title'); o.body.classList.add('win-body'); o.closeBtn.classList.add('win-close');
  o.closeBtn.setAttribute('aria-label', `Close ${o.title}`); o.closeBtn.setAttribute('type', 'button');
  const grip = document.createElement('div'); grip.className = 'win-grip'; grip.setAttribute('aria-hidden', 'true'); root.appendChild(grip);
  const reg: WinReg = { id: o.id, o, grip, front: frontSeq++, opened: 0, min: { w: o.floorW, h: 120 }, shown: false, snapLo: 0 };
  wins.push(reg);
  o.closeBtn.addEventListener('click', e => { e.stopPropagation(); o.onClose(); });
  root.addEventListener('pointerdown', () => bringToFront(reg), true);
  dragHandlers(reg);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => requestLayout()) : null; ro?.observe(o.body);
}

function bringToFront(w: WinReg) { if (w.front === frontSeq - 1) return; w.front = frontSeq++; requestLayout(); }

// ---------------------------------------------------------------- drag / resize

function dragHandlers(w: WinReg) {
  const { root, titleBar } = w.o;
  let mode: 'move' | 'size' | null = null, sx = 0, sy = 0, start = { x: 0, y: 0, w: 0, h: 0 }, pid = -1, cap: HTMLElement | null = null, fromTop = false;
  const begin = (m: 'move' | 'size', target: HTMLElement) => (e: PointerEvent) => {
    const wm = root.dataset.winMode;
    if (e.button > 0 || (m === 'move' && wm === 'side') || (m === 'size' && wm === 'side') || (e.target as HTMLElement).closest('.win-close')) return;
    const p = lastPlaced[w.id]; if (!p) return;
    // A phone portrait sheet is dragged by its title bar or top handle: the bottom edge stays, the top edge follows the finger (height only).
    fromTop = wm === 'sheet' && root.dataset.phone === '1';
    if (wm === 'sheet' && !fromTop && m === 'move') return;
    mode = fromTop ? 'size' : m; pid = e.pointerId; sx = e.clientX; sy = e.clientY; start = { x: p.l, y: p.t, w: p.w, h: p.h }; cap = target;
    target.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); root.classList.add('dragging');
  };
  const move = (e: PointerEvent) => {
    if (!mode || e.pointerId !== pid) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (mode === 'move') live.set(w.id, { ...start, x: start.x + dx, y: start.y + dy });
    else if (fromTop) { const h = clamp(start.h - dy, Math.min(w.snapLo, lastBounds.b - lastBounds.t), lastBounds.b - lastBounds.t); live.set(w.id, { x: start.x, y: start.y + start.h - h, w: start.w, h }); }
    else { const s = resizeFrom(start, dx, dy, w.min, lastBounds, root.dataset.winMode === 'sheet'); live.set(w.id, { x: start.x, y: start.y, w: s.w, h: s.h }); }
    runLayout();
  };
  const end = (e: PointerEvent) => {
    if (!mode || e.pointerId !== pid) return;
    mode = null; root.classList.remove('dragging'); try { cap?.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    const p = lastPlaced[w.id]; live.delete(w.id);
    if (p) save(w.id, { x: p.l, y: p.t, w: p.w, h: p.h });
    runLayout();
  };
  for (const [m, el] of [['move', titleBar], ['size', w.grip]] as const) {
    el.addEventListener('pointerdown', begin(m, el)); el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
}

// ---------------------------------------------------------------- persistence (local settings, not the save file)

function load() { try { stored = parseStored(storage()?.getItem(HUD_LAYOUT_KEY)); } catch { stored = {}; } }
function save(id: string, r: { x: number; y: number; w: number; h: number }) {
  stored = withWindow(stored, window.innerWidth, window.innerHeight, id, r);
  try { storage()?.setItem(HUD_LAYOUT_KEY, serializeStored(stored)); } catch { /* private mode: layout still holds for this session */ }
}
/** Snaps a window to the left or right edge of the free area, full height, keeping its width; saved like any other move. */
export function dockWindow(id: string, side: 'left' | 'right'): void {
  const p = lastPlaced[id]; if (!p) return;
  const b = lastBounds, w = Math.min(p.w, (b.r - b.l) / 2);
  save(id, { x: side === 'left' ? b.l : b.r - w, y: b.t, w, h: b.b - b.t }); runLayout();
}
/** "Reset HUD layout": forget every stored window position and size and re-lay out. */
export function resetHudLayout(): void {
  stored = {}; live.clear(); try { storage()?.removeItem(HUD_LAYOUT_KEY); } catch { /* ignore */ }
  runLayout();
}

// ---------------------------------------------------------------- layout pass

export function requestLayout(): void {
  if (pending) return; pending = true;
  queueMicrotask(() => { pending = false; runLayout(); }); // after the caller's DOM writes, independent of the render loop's frame rate
}

function measureWindow(w: WinReg, vw: number, vh: number, area: Rect) {
  const { root, body } = w.o;
  const saved = { w: root.style.width, h: root.style.height, mw: root.style.minWidth, mh: root.style.minHeight };
  root.style.minWidth = '0'; root.style.minHeight = '0'; root.style.width = 'min-content'; root.style.height = '';
  const contentMinW = root.offsetWidth;
  root.style.width = saved.w; const naturalW = parseFloat(saved.w) || root.offsetWidth;
  void naturalW;
  const row = body.querySelector<HTMLElement>(':scope > *:not([hidden])');
  const rowH = (row && row.offsetHeight) || w.o.rowH;
  root.style.height = saved.h;
  const headerH = root.offsetHeight - body.clientHeight;
  root.style.minWidth = saved.mw; root.style.minHeight = saved.mh;
  w.min = windowMin({ contentMinW, chromeW: 0, floorW: w.o.floorW, headerH, rowH: Math.max(w.o.rowH, Math.min(rowH, w.o.rowH * 2)), minRows: w.o.minRows }, area.r - area.l, area.b - area.t);
  void vw; void vh;
}

const phoneNow = () => isPhone(window.innerWidth, window.innerHeight);
let exclusive: () => void = () => { }, extraOpen: () => boolean = () => false;
/** Phones show one panel at a time: `close` closes the panels that are not windows (the radial menu) when a window opens; `isOpen` says whether one is open
 *  (it counts as a panel for the dock, like a window does). */
export function onWindowOpened(close: () => void, isOpen: () => boolean = () => false): void { exclusive = close; extraOpen = isOpen; }
/** Closes every open panel on a phone, windows and the radial menu (a panel that is about to open, or the dock, wants the screen to itself). */
export function closePhoneWindows(): void { if (!phoneNow()) return; for (const w of wins) if (visible(w.o.root)) w.o.onClose(); exclusive(); requestLayout(); }
/** One panel at a time on phones: the window that has just opened (else the front-most) stays, the rest close. */
function enforceOnePanel(): void {
  const open = wins.filter(w => visible(w.o.root));
  const fresh = open.filter(w => !w.shown);
  if (fresh.length) exclusive();
  if (open.length < 2) return;
  const keep = fresh.length ? fresh[fresh.length - 1] : open.reduce((a, b) => (b.front > a.front ? b : a));
  for (const w of open) if (w !== keep) w.o.onClose();
}
const flag = (el: HTMLElement, k: string, on: boolean) => { if (on) { if (el.dataset[k] !== '1') el.dataset[k] = '1'; } else if (k in el.dataset) delete el.dataset[k]; };

export function runLayout(): void {
  if (!hud) return;
  for (let i = late.length - 1; i >= 0; i--) { const l = late[i], el = document.getElementById(l.domId); if (el) { late.splice(i, 1); registerFloat(el, l.id, l.region, l.anchor, l.opts); } }
  const vw = window.innerWidth, vh = window.innerHeight;
  if (!visible(hud)) return;
  const inset = insets(), area = usableArea({ w: vw, h: vh, inset });
  // Phone state first, because it changes what the fixed clusters measure: with a panel open the rails collapse into the dock and the radar steps aside.
  const phone = isPhone(vw, vh), portrait = vh > vw;
  if (phone) enforceOnePanel();
  flag(hud, 'phone', phone); hud.dataset.orient = portrait ? 'portrait' : 'landscape';
  flag(hud, 'sheet', phone && (wins.some(w => visible(w.o.root)) || extraOpen()));
  // Phone sheets that are not windows (the radial menu) are placed by CSS: drop the float placement, then reserve the measured rect like a fixed cluster.
  const sheetFloats = floats.filter(f => f.phoneSheet);
  for (const f of sheetFloats) {
    if (!phone) continue;
    f.el.style.transform = f.el.style.width = f.el.style.height = ''; f.el.style.visibility = ''; f.el.dataset.placed = '1'; delete f.el.dataset.shrunk;
    if (!portrait || !visible(f.el)) continue;
    // Portrait: half the screen up to the free height under the fixed clusters (status block); the bottom edge is CSS-anchored above the dock.
    const bottom = f.el.getBoundingClientRect().bottom, lo = Math.round(vh * 0.5);
    const top = Math.max(area.t, ...fixed.filter(x => visible(x.el)).map(x => x.el.getBoundingClientRect()).filter(r => r.bottom <= bottom + 1).map(r => r.bottom + GAP));
    // Full height is capped (55% of the screen) so a clear band stays above the sheet for the player's reticle (ISL-161 decision).
    const hi = Math.min(bottom - top, Math.round(vh * 0.55));
    f.el.style.height = Math.round(clamp(f.sheetH ?? lo, lo, Math.max(lo, hi))) + 'px';
  }
  // 1. fixed clusters (measured where CSS put them)
  const fixedItems = [...fixed, ...(phone ? sheetFloats : [])].filter(f => visible(f.el)).map(f => { const r = f.el.getBoundingClientRect(); return { id: f.id, rect: { l: r.left, t: r.top, r: r.right, b: r.bottom } }; });
  const obstacleItems = obstacles.filter(o => o.el.getClientRects().length > 0).map(o => {
    const r = o.el.getBoundingClientRect(), c = OBSTACLE_CELL;
    return { id: o.id, rect: { l: Math.floor(r.left / c) * c, t: Math.floor(r.top / c) * c, r: Math.ceil(r.right / c) * c, b: Math.ceil(r.bottom / c) * c } };
  }).filter(o => o.rect.r > area.l && o.rect.l < area.r && o.rect.b > area.t && o.rect.t < area.b);
  // 2. floating elements: natural size, one entry per width alternative
  const floatItems = [];
  const shown: FloatReg[] = [];
  for (const f of floats) {
    if (phone && f.phoneSheet) continue;
    if (!visible(f.el) && !f.box) { if (f.el.dataset.placed) { delete f.el.dataset.placed; } continue; }
    let sizes: SizeOption[];
    if (f.box) { const b = f.box(vw, vh); sizes = [{ w: b.w, h: b.h, minW: b.minW, minH: b.minH }]; }
    else {
      f.el.style.height = ''; f.el.style.maxHeight = ''; const widths = f.widths ?? [0];
      sizes = widths.map(w => { f.el.style.width = w ? Math.min(w, area.r - area.l) + 'px' : ''; return { w: f.el.offsetWidth, h: f.el.offsetHeight, minH: f.elastic ? Math.max(1, f.el.offsetHeight - Math.max(0, f.elastic.offsetHeight - ELASTIC_KEEP)) : undefined }; });
    }
    const under = f.below ? fixedItems.find(x => x.id === f.below) : undefined;
    shown.push(f); floatItems.push({ id: f.id, anchor: f.anchor, sizes, dx: f.dx, dy: f.dy, late: f.region === 'lane', at: under ? { x: under.rect.l, y: under.rect.b + GAP } : undefined });
  }
  // 3. windows
  const sheet = isSheetMode(vw, vh), winMode = phone ? (portrait ? 'sheet' : 'side') : sheet ? 'sheet' : 'float';
  const winItems: WindowItem[] = [], open: WinReg[] = [];
  for (const w of wins) {
    const { root } = w.o; if (!visible(root)) { delete root.dataset.placed; w.shown = false; continue; }
    if (!w.shown) { w.shown = true; w.front = w.opened = frontSeq++; } // a window that has just opened comes to the front
    root.dataset.winMode = winMode; flag(root, 'phone', phone);
    measureWindow(w, vw, vh, area);
    w.snapLo = phone && portrait ? Math.round(vh * 0.5) : 0;
    const wanted = live.get(w.id) ?? wantedFor(stored, vw, vh, w.id);
    open.push(w);
    winItems.push({ id: w.id, mode: winMode, snapH: phone && portrait ? w.snapLo : undefined, wanted: wanted ? clampWindow(wanted, w.min, area) : null, anchor: w.o.anchor, size: w.o.size, min: w.min, front: w.front, opened: w.opened });
  }
  const input: LayoutInput = { viewport: { w: vw, h: vh, inset }, fixed: fixedItems, floats: floatItems, windows: winItems, phone };
  // Moving obstacles are soft: tiers that would squeeze some element out altogether (a small screen) are skipped (see computeLayoutSoft).
  const res = computeLayoutSoft(input, obstacleItems);
  lastBounds = res.bounds;
  lastPlaced = {}; lastFixed = fixedItems.map(f => f.rect);
  const winRects = open.map(w => res.placed[w.id]).filter(Boolean).map(p => rectOf(p.l, p.t, p.w, p.h));
  lastHard = [...lastFixed, ...winRects];
  const sheetTops = phone && portrait ? [...fixedItems.filter(f => sheetFloats.some(s => s.id === f.id)).map(f => f.rect.t), ...winRects.map(r => r.t)] : [];
  lastSheetTop = sheetTops.length ? Math.min(...sheetTops) : null;
  // 4. write back (only what changed)
  const apply = (el: HTMLElement, id: string, extra?: (p: { l: number; t: number; w: number; h: number; shrunk: boolean; cramped: boolean }) => void) => {
    const p = res.placed[id];
    if (!p) { el.style.visibility = 'hidden'; delete el.dataset.placed; return; }
    lastPlaced[id] = { l: p.l, t: p.t, w: p.w, h: p.h };
    const tr = `translate(${Math.round(p.l)}px,${Math.round(p.t)}px)`;
    if (el.style.transform !== tr) el.style.transform = tr;
    el.style.visibility = ''; if (el.dataset.placed !== '1') el.dataset.placed = '1';
    if (p.shrunk) el.dataset.shrunk = '1'; else delete el.dataset.shrunk;
    extra?.(p);
  };
  for (const f of shown) apply(f.el, f.id, p => { f.el.style.width = Math.round(p.w) + 'px'; if (p.shrunk || f.box) f.el.style.height = Math.round(p.h) + 'px'; });
  const maxFront = Math.max(0, ...open.map(w => w.front));
  for (const w of open) {
    const { root } = w.o;
    apply(root, w.id, p => {
      root.style.width = Math.round(p.w) + 'px'; root.style.height = Math.round(p.h) + 'px';
      root.style.minWidth = w.min.w + 'px'; root.style.minHeight = w.min.h + 'px';
    });
    root.style.zIndex = String(6 + w.front % 1000);
    if (w.front === maxFront) root.dataset.front = '1'; else delete root.dataset.front;
  }
  const sig = JSON.stringify([lastFixed.map(r => [r.l, r.t, r.r, r.b].map(Math.round)), Object.entries(lastPlaced).map(([k, p]) => [k, p.l, p.t, p.w, p.h].map(v => typeof v === 'number' ? Math.round(v) : v))]);
  if (sig !== lastSig) { lastSig = sig; for (const f of listeners) f(); }
}

/** Screen rects currently taken by HUD elements (fixed clusters and everything placed), grown by `pad`: for world-anchored indicators that must not land on the HUD. */
export function hudBlocks(pad = 0): Rect[] {
  return [...lastFixed, ...Object.values(lastPlaced).map(p => rectOf(p.l, p.t, p.w, p.h))].map(r => ({ l: r.l - pad, t: r.t - pad, r: r.r + pad, b: r.b + pad }));
}

/**
 * Phone portrait with a sheet open: where the camera may put the player's ring. Floats (readouts, combat block, toasts) are laid out around the
 * ring (soft obstacles, engine.ts), so steering the ring around them as well would chase them across the screen; only the hard items count, and
 * only the band above the sheet top. Null when no portrait sheet is open.
 */
export function portraitSheetBand(pad = 0): { blocks: Rect[]; top: number } | null {
  if (lastSheetTop === null) return null;
  return { blocks: lastHard.map(r => ({ l: r.l - pad, t: r.t - pad, r: r.r + pad, b: r.b + pad })), top: lastSheetTop };
}

/** True while a phone panel (window or radial menu) is open as a sheet, covering part of the screen. */
export const phoneSheetOpen = (): boolean => !!hud && hud.hasAttribute('data-sheet');

/** Forgets every registered element (the HUD markup is rebuilt for each new game). */
export function clearLayoutRegistry(): void {
  listeners.clear(); lastSig = ''; fixed.length = 0; obstacles.length = 0; floats.length = 0; wins.length = 0; late.length = 0; live.clear(); lastPlaced = {}; lastSheetTop = null; lastHard = []; }

/** Stops the 120 ms safety tick (test teardown). */
export function stopLayout(): void { clearInterval(tick); }

export function initLayout(hudRoot: HTMLElement): void {
  hud = hudRoot; load();
  // Safety net for state changes nobody announced (display toggles from the 10 Hz HUD updates): independent of the render loop's frame rate.
  clearInterval(tick); tick = window.setInterval(runLayout, 120);
  const re = () => requestLayout();
  window.addEventListener('resize', re); window.addEventListener('orientationchange', re);
  window.visualViewport?.addEventListener('resize', re);
  if (import.meta.env.DEV) (window as any).__hud = {
    windows: () => wins.filter(w => visible(w.o.root)).map(w => { const p = lastPlaced[w.id]; return { id: w.id, mode: w.o.root.dataset.winMode, rect: p ? { l: p.l, t: p.t, r: p.l + p.w, b: p.t + p.h } : null, min: w.min }; }),
    placed: () => ({ ...lastPlaced }), fixed: () => lastFixed.slice(), layout: runLayout, reset: resetHudLayout,
  };
}
export { rectOf, clamp };
