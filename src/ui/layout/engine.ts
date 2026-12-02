// HUD layout solver (ISL-72). Pure: takes the viewport, the measured rects of the fixed clusters and the wanted sizes of everything
// that floats, and returns a rect for each floating element such that no two HUD elements intersect.
//
//  * fixed clusters (status, radar, flight/fire cluster, an open radial menu) are anchored to screen corners by CSS; their measured
//    rects are reserved and nothing else may be placed over them;
//  * floaters (target readout, destination, wingman chips, combat panel, tutorial coach, toast lane) have an anchor and a list of
//    acceptable sizes and are placed greedily in priority order, each into the free gap nearest its anchor;
//  * windows (contacts, fleet orders) additionally carry the player's wanted rect (movable and resizable) or, on phones, are docked
//    as full-width sheets that are resizable by height only. Front-most window is placed first so it keeps its spot.
import { Rect, Size, rectOf, intersects, clamp } from './geometry';
import { Anchor, Placement, SizeOption, anchorPoint, obstacleOf, placeIn } from './place';

export interface Insets { l: number; t: number; r: number; b: number; }
export interface Viewport { w: number; h: number; inset: Insets; }

export interface FixedItem { id: string; rect: Rect; }
export interface FloatItem { id: string; anchor: Anchor; sizes: SizeOption[]; /** Offsets the anchor point. */ dx?: number; dy?: number; /** Explicit preferred top-left (overrides anchor): e.g. a popover under its button. */ at?: { x: number; y: number };
  /** Transient, can wait: placed after the windows so an opened window is never squeezed out by it (the toast lane). */ late?: boolean; }
export interface WindowItem {
  id: string;
  /** `float`: free drag and resize. `sheet`: docked full-width in the free area, resizable by height only. */
  mode: 'float' | 'sheet' | 'side';
  /** What the player asked for (css px). Null: use `anchor` and `size`. */
  wanted: { x: number; y: number; w: number; h: number } | null;
  anchor: Anchor; size: Size; min: Size;
  /** Larger = more recently brought to front. */
  front: number;
  /** Larger = opened more recently. Windows are placed newest-opened first when given, so focusing a window does not shuffle the others' slots; falls back to `front`. */
  opened?: number;
  /** Phone portrait sheets: the least height (half the screen) the sheet starts at and can be dragged down to. */
  snapH?: number;
}
export interface LayoutInput { viewport: Viewport; margin?: number; gap?: number; fixed: FixedItem[]; floats: FloatItem[]; windows: WindowItem[];
  /** Phone: the open panel is placed before every floater (ISL-143), so the HUD makes room for it and not the other way round. */
  phone?: boolean;
  /** Phone: world-anchored obstacles (reticle ring, target bracket). The panel is placed before they are reserved, so it keeps its full sheet size; only the floaters give way to them. */
  soft?: readonly FixedItem[]; }
export interface Placed extends Placement { id: string; }
export interface LayoutResult { bounds: Rect; placed: Record<string, Placed>; /** Ids that could not be placed at all (no free gap): the caller hides them. */ hidden: string[]; }

export const MARGIN = 8, GAP = 6;
/** Windows float on wide landscape screens; phones (narrow or portrait) dock them as sheets. */
export const isSheetMode = (vw: number, vh: number): boolean => vw < 600 || vh > vw;
/** Phones in either orientation (short side under 500 css px): one panel at a time, as a sheet; the button rails collapse into a dock (ISL-143). */
export const isPhone = (vw: number, vh: number): boolean => Math.min(vw, vh) < 500;
/** Landscape phone side sheet: this share of the free width, between these bounds, so the game keeps well over a third of the screen. */
export const SIDE_FRAC = 0.45, SIDE_MIN = 280, SIDE_MAX = 380;
export const sideWidth = (areaW: number): number => Math.min(areaW, Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, areaW * SIDE_FRAC))));
export const orientationOf = (vw: number, vh: number): 'landscape' | 'portrait' => (vw >= vh ? 'landscape' : 'portrait');

/** Screen rect HUD elements may use: the viewport less safe-area insets and a margin. */
export function usableArea(v: Viewport, margin = MARGIN): Rect {
  return { l: v.inset.l + margin, t: v.inset.t + margin, r: v.w - v.inset.r - margin, b: v.h - v.inset.b - margin };
}

export function computeLayout(input: LayoutInput): LayoutResult {
  const margin = input.margin ?? MARGIN, gap = input.gap ?? GAP;
  const bounds = usableArea(input.viewport, margin);
  const fixedObs: Rect[] = input.fixed.map(f => ({ l: f.rect.l - gap, t: f.rect.t - gap, r: f.rect.r + gap, b: f.rect.b + gap }));
  const obstacles: Rect[] = [...fixedObs];
  const placed: Record<string, Placed> = {}, hidden: string[] = [], order: string[] = [];
  const put = (id: string, p: Placement | null) => {
    if (!p) { hidden.push(id); return; }
    placed[id] = { id, ...p }; order.push(id); obstacles.push(obstacleOf(p, gap));
  };
  // Floaters are placed at their smallest acceptable height first, so a window the player opened is never squeezed out by an optional
  // extra-tall panel; whatever space is left over is handed back to them afterwards (growElastic).
  const want = new Map<string, number>();
  const placeFloat = (f: FloatItem) => {
    const sizes = f.sizes.map(s => { if (s.minH !== undefined && s.minH < s.h) want.set(f.id, Math.max(want.get(f.id) ?? 0, s.h)); return s.minH !== undefined ? { ...s, h: s.minH, minH: s.minH } : s; });
    put(f.id, placeIn(sizes, s => { if (f.at) return f.at; const a = anchorPoint(f.anchor, s.w, s.h, bounds); return { x: a.x + (f.dx ?? 0), y: a.y + (f.dy ?? 0) }; }, bounds, obstacles));
  };
  const placeWindows = () => { for (const w of [...input.windows].sort((a, b) => (b.opened ?? b.front) - (a.opened ?? a.front))) put(w.id, placeWindow(w, bounds, obstacles)); };
  const softObs: Rect[] = (input.soft ?? []).map(o => ({ l: o.rect.l - gap, t: o.rect.t - gap, r: o.rect.r + gap, b: o.rect.b + gap }));
  if (input.phone) { placeWindows(); obstacles.push(...softObs); }
  for (const f of input.floats) if (!f.late) placeFloat(f);
  if (!input.phone) placeWindows();
  for (const f of input.floats) if (f.late) placeFloat(f);
  for (const f of input.floats) {
    const p = placed[f.id], h = want.get(f.id);
    if (!p || h === undefined || p.cramped || h <= p.h) continue;
    const others = order.filter(id => id !== f.id).map(id => obstacleOf(placed[id], gap)).concat(fixedObs, input.phone ? softObs : []);
    growHeight(p, h, f.anchor.startsWith('b'), others, bounds);
  }
  return { bounds, placed, hidden };
}

/**
 * Lays out with world-anchored obstacles (reticle ring, target bracket) reserved where possible. They are soft: a tier is used only if reserving
 * it hides nothing that the plain layout kept, except the transient toast lane, which can wait. Tiers are tried from all obstacles down to the
 * reticle ring alone (a window must never sit over the ring), then none.
 */
export function computeLayoutSoft(input: LayoutInput, obstacles: readonly FixedItem[]): LayoutResult {
  const base = computeLayout(input);
  if (!obstacles.length) return base;
  const lost = (r: LayoutResult) => r.hidden.filter(id => id !== TOAST_LANE).length;
  const ring = obstacles.filter(o => o.id === 'reticle');
  for (const tier of ring.length && ring.length < obstacles.length ? [obstacles, ring] : [obstacles]) {
    // Phone: the sheet is placed first and never squeezed by the world-anchored ring or bracket (the combat camera steers them clear of it instead).
    const res = computeLayout(input.phone ? { ...input, soft: tier } : { ...input, fixed: [...input.fixed, ...tier] });
    if (lost(res) <= lost(base)) return res;
  }
  return base;
}
/** Id of the toast lane float (hud.ts). */
export const TOAST_LANE = 'toasts';

/** Grows a placed rect to `want` height inside its own column: toward the screen edge its anchor points away from first, then the other way. */
function growHeight(p: Placed, want: number, upFirst: boolean, others: readonly Rect[], bounds: Rect): void {
  const col = others.filter(o => o.l < p.l + p.w && o.r > p.l);
  const room = (up: boolean) => up ? p.t - Math.max(bounds.t, ...col.filter(o => o.b <= p.t + 0.01).map(o => o.b)) : Math.min(bounds.b, ...col.filter(o => o.t >= p.t + p.h - 0.01).map(o => o.t)) - (p.t + p.h);
  let need = want - p.h;
  for (const up of upFirst ? [true, false] : [false, true]) {
    const g = Math.min(need, Math.max(0, room(up)));
    if (g <= 0) continue;
    if (up) p.t -= g; p.h += g; need -= g;
  }
  p.shrunk = p.h < want - 0.01;
}

/** Size options and preferred point for one window. Sheets fill the width of the free area and keep only their height. */
function placeWindow(w: WindowItem, bounds: Rect, obstacles: readonly Rect[]): Placement | null {
  const aw = bounds.r - bounds.l, ah = bounds.b - bounds.t;
  const minW = Math.min(w.min.w, aw), minH = Math.min(w.min.h, ah);
  if (w.mode === 'side') { // landscape phone: a full-height panel on the right edge; the left of the screen stays the game
    const sw = sideWidth(aw);
    return placeIn([{ w: sw, h: ah, minW: sw, minH }, { w: sw, h: ah, minW: Math.min(sw, minW), minH }], s => anchorPoint('tr', s.w, s.h, bounds), bounds, obstacles);
  }
  if (w.mode === 'sheet' && w.snapH !== undefined) { // phone portrait: starts at half the screen, dragged up to the full free height
    const lo = Math.min(ah, Math.max(minH, w.snapH)), h = clamp(w.wanted?.h ?? lo, lo, ah);
    return placeIn([{ w: aw, h, minW: aw, minH: lo }, { w: aw, h, minW: aw, minH }, { w: aw, h, minW, minH }], s => anchorPoint('bc', s.w, s.h, bounds), bounds, obstacles);
  }
  if (w.mode === 'sheet') {
    const h = clamp(w.wanted?.h ?? w.size.h, minH, ah);
    return placeIn([{ w: aw, h, minW: aw, minH }, { w: aw, h, minW, minH }], s => anchorPoint('bc', s.w, s.h, bounds), bounds, obstacles, false);
  }
  const ww = clamp(w.wanted?.w ?? w.size.w, minW, aw), wh = clamp(w.wanted?.h ?? w.size.h, minH, ah);
  const pref = w.wanted ? { x: w.wanted.x, y: w.wanted.y } : null;
  return placeIn([{ w: ww, h: wh, minW, minH }], s => pref ?? anchorPoint(w.anchor, s.w, s.h, bounds), bounds, obstacles, false);
}

/** Overlap check used by tests and by the dev-time audit: every pair of placed rects plus the fixed rects. */
export function overlaps(res: LayoutResult, fixed: readonly FixedItem[]): string[] {
  const all = [...fixed.map(f => ({ id: f.id, r: f.rect })), ...Object.values(res.placed).map(p => ({ id: p.id, r: rectOf(p.l, p.t, p.w, p.h) }))];
  const bad: string[] = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (intersects(all[i].r, all[j].r)) bad.push(`${all[i].id} x ${all[j].id}`);
  return bad;
}
