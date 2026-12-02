// ISL-73: HUD overlap and horizontal-overflow detection for the Playwright layout checks (ISL-72).
// `findOverlaps` / `findOverflow` / `describe` are pure (unit-checked in tests/ui/hud-overlap.test.ts); `collectHud` runs in the page.
import type { Page } from '@playwright/test';

export type Rect = { x: number; y: number; width: number; height: number };
export type HudBox = { sel: string; rect: Rect; path: string[] };
export type Overlap = { a: HudBox; b: HudBox; area: Rect };
export type Overflow = { sel: string; scrollWidth: number; clientWidth: number };
export type HudSnapshot = { boxes: HudBox[]; overflow: Overflow[]; viewport: { width: number; height: number }; docOverflow: boolean };

/** HUD pieces checked for overlap: every visible match becomes a box. Overlays (docked screens) are checked as their own group. */
export const HUD_SELECTORS = [
  '#stat', '#menu-btn', '#menu.open #radial button', '#k-ping', '#k-cont', '#radar', '#tgt', '#navbox', '#btns button', '#btns .ctx',
  '#cmb', '#cmb-tracks > *', '#clist', '#fleet', '#fleet .fl-chip', '#wingmenu', '#toast > div', '#coach', '#cmarks .cm',
  // ISL-71: world-anchored combat overlays (player reticle ring, target bracket) must stay clear of the HUD too.
  '#rt-ring', '#bracket',
];
/** The open radial menu as a whole (the phone sheet, not just its buttons): the player's reticle ring must stay clear of it. Phone panel checks add it to HUD_SELECTORS. */
export const MENU_SHEET = '#menu.open #radial';
export const OVERLAY_SELECTORS = ['#overlay .mentor', '#overlay button', '#overlay h1', '#overlay h2'];
const OVERFLOW_ROOTS = ['#hud', '#overlay', '#toast'];
/** Full-screen, non-interactive layers (overflow:hidden) holding world-anchored children: the reticle, damage arcs, body labels and popups sit where the ship or body is and are clipped at the screen edge
 *  on purpose (style.css, #reticle). Nothing in them can be scrolled to or tapped, so a child past the edge is not a horizontal scroll; their overlaps are still checked through '#rt-ring' and '#bracket'. */
const CLIP_LAYERS = ['#wclip', '#labels', '#edges', '#popups', '#dmg'];

const hits = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const fmt = (r: Rect) => `[x=${r.x.toFixed(1)} y=${r.y.toFixed(1)} w=${r.width.toFixed(1)} h=${r.height.toFixed(1)}]`;
const intersection = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y };
};

/** Every pair of boxes whose rects intersect (touching edges do not count), skipping parent/child pairs (identified by `path`). */
export function findOverlaps(boxes: readonly HudBox[], minArea = 1): Overlap[] {
  const out: Overlap[] = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.path.includes(b.sel) || b.path.includes(a.sel) || a.sel === b.sel) continue;
    if (!hits(a.rect, b.rect)) continue;
    const area = intersection(a.rect, b.rect);
    if (area.width * area.height >= minArea) out.push({ a, b, area });
  }
  return out;
}

/** scrollWidth and clientWidth are rounded integers, so a 1px difference is sub-pixel layout rounding, not a scrollbar. */
export const OVERFLOW_TOLERANCE_PX = 1;
export const findOverflow = (list: readonly Overflow[]): Overflow[] => list.filter(o => o.scrollWidth > o.clientWidth + OVERFLOW_TOLERANCE_PX);

/** Readable failure text naming both elements by selector with their rects. */
export function describe(label: string, snap: Pick<HudSnapshot, 'boxes' | 'overflow' | 'docOverflow'> & { viewport?: { width: number; height: number } }): string[] {
  const lines = findOverlaps(snap.boxes).map(o => `${label}: ${o.a.sel} ${fmt(o.a.rect)} overlaps ${o.b.sel} ${fmt(o.b.rect)} (intersection ${fmt(o.area)})`);
  for (const f of findOverflow(snap.overflow)) lines.push(`${label}: ${f.sel} scrolls horizontally (scrollWidth ${f.scrollWidth} > clientWidth ${f.clientWidth})`);
  if (snap.docOverflow) lines.push(`${label}: the page itself scrolls horizontally`);
  return lines;
}

/** Collects visible HUD boxes and horizontal-overflow elements in the page. */
export async function collectHud(page: Page, selectors: readonly string[] = HUD_SELECTORS, roots: readonly string[] = OVERFLOW_ROOTS): Promise<HudSnapshot> {
  return page.evaluate(({ selectors, roots, clip }) => {
    // Unique, stable-ish selector: #id, else tag.class with :nth-of-type among its parent.
    const name = (e: Element): string => {
      if (e.id) return `#${e.id}`;
      const cls = [...e.classList].slice(0, 2).join('.'); const p = e.parentElement;
      const same = p ? [...p.children].filter(c => c.tagName === e.tagName) : [];
      const nth = same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : '';
      const data = (e as HTMLElement).dataset?.h ?? (e as HTMLElement).dataset?.a ?? '';
      return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${data ? `[data-${(e as HTMLElement).dataset.h ? 'h' : 'a'}="${data}"]` : ''}${nth}`;
    };
    const full = (e: Element): string => { const parts: string[] = []; for (let n: Element | null = e; n && n !== document.body; n = n.parentElement) parts.unshift(name(n)); return parts.join(' > '); };
    const visible = (e: Element): boolean => {
      const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false;
      for (let n: Element | null = e; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        if (parseFloat(s.opacity) === 0) return false; // invisible (covers pointer-events:none + opacity 0 fades)
      }
      return true;
    };
    // The part of an element that is actually on screen: clipped by every ancestor that scrolls or clips (a card scrolled out of a window body is not visible).
    const clipped = (e: Element): DOMRect | { x: number; y: number; width: number; height: number } | null => {
      const r = e.getBoundingClientRect(); let l = r.left, t = r.top, rr = r.right, b = r.bottom;
      for (let n = e.parentElement; n && n !== document.documentElement; n = n.parentElement) {
        const s = getComputedStyle(n); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const c = n.getBoundingClientRect(); l = Math.max(l, c.left); t = Math.max(t, c.top); rr = Math.min(rr, c.right); b = Math.min(b, c.bottom);
      }
      return rr - l > 0 && b - t > 0 ? { x: l, y: t, width: rr - l, height: b - t } : null;
    };
    const seen = new Set<Element>(); const boxes: { sel: string; rect: Rect; path: string[] }[] = [];
    type Rect = { x: number; y: number; width: number; height: number };
    for (const s of selectors) for (const e of document.querySelectorAll(s)) {
      if (seen.has(e) || !visible(e)) continue; seen.add(e);
      const r = clipped(e); if (!r) continue; const path: string[] = [];
      for (let n = e.parentElement; n; n = n.parentElement) path.push(full(n));
      boxes.push({ sel: full(e), rect: { x: r.x, y: r.y, width: r.width, height: r.height }, path });
    }
    // path entries are full selectors of ancestors, so parent/child detection compares against the other box's full selector.
    const overflow: { sel: string; scrollWidth: number; clientWidth: number }[] = [];
    for (const root of roots) for (const e of document.querySelectorAll(`${root}, ${root} *`)) {
      if (e instanceof SVGElement || e.tagName === 'CANVAS' || !visible(e) || clip.some(c => e.closest(c))) continue;
      const h = e as HTMLElement;
      if (h.clientWidth > 0 && h.scrollWidth > h.clientWidth) overflow.push({ sel: full(e), scrollWidth: h.scrollWidth, clientWidth: h.clientWidth });
    }
    const de = document.documentElement;
    return { boxes, overflow, viewport: { width: innerWidth, height: innerHeight }, docOverflow: de.scrollWidth > de.clientWidth || document.body.scrollWidth > document.body.clientWidth };
  }, { selectors: [...selectors], roots: [...roots], clip: CLIP_LAYERS });
}

/** Failure lines for the current page state (empty when clean). */
export async function hudProblems(page: Page, label: string, selectors: readonly string[] = HUD_SELECTORS): Promise<string[]> {
  return describe(label, await collectHud(page, selectors));
}
