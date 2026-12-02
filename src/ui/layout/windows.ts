// Window maths (ISL-72): content-based minimum sizes, per-orientation persistence and the drag/resize clamps. Pure.
import { Rect, clamp } from './geometry';
import { orientationOf } from './engine';

export type Orientation = 'landscape' | 'portrait';

export interface MinSizeInputs {
  /** Width of the widest unbreakable row of content (the body's min-content width), css px. */
  contentMinW: number;
  /** Horizontal chrome around the content: borders and body padding. */
  chromeW: number;
  /** Never narrower than this, even when every row can truncate (keeps names legible). */
  floorW: number;
  /** Title bar plus any fixed strip above the scrolling body (filter chips and similar), at the current width. */
  headerH: number;
  /** Height of one body row. */
  rowH: number;
  /** Rows that must stay visible. */
  minRows: number;
  /** Vertical chrome: borders, padding, resize grip row. */
  chromeH?: number;
}
/** Minimum window size: wide enough for the widest row (no horizontal overflow), tall enough for the header and a few rows; never more than the free area. */
export function windowMin(m: MinSizeInputs, areaW: number, areaH: number): { w: number; h: number } {
  const w = Math.max(m.floorW, Math.ceil(m.contentMinW + m.chromeW));
  const h = Math.ceil(m.headerH + m.rowH * m.minRows + (m.chromeH ?? 0));
  return { w: Math.min(w, areaW), h: Math.min(h, areaH) };
}

/** Clamps a requested window rect to the area and to its minimum size. */
export function clampWindow(r: { x: number; y: number; w: number; h: number }, min: { w: number; h: number }, within: Rect): { x: number; y: number; w: number; h: number } {
  const aw = within.r - within.l, ah = within.b - within.t;
  const w = clamp(r.w, Math.min(min.w, aw), aw), h = clamp(r.h, Math.min(min.h, ah), ah);
  return { x: clamp(r.x, within.l, within.r - w), y: clamp(r.y, within.t, within.b - h), w, h };
}

/** Result of dragging the resize grip: new size from the pointer, never below the minimum nor past the free area's far edges. */
export function resizeFrom(start: { x: number; y: number; w: number; h: number }, dx: number, dy: number, min: { w: number; h: number }, within: Rect, heightOnly = false): { w: number; h: number } {
  const w = heightOnly ? start.w : clamp(start.w + dx, min.w, Math.max(min.w, within.r - start.x));
  const h = clamp(start.h + dy, min.h, Math.max(min.h, within.b - start.y));
  return { w, h };
}

// ---- persistence: positions and sizes live in local settings (not the save file), per orientation, relative to the viewport

export interface Frac { fx: number; fy: number; fw: number; fh: number; }
export type StoredLayout = Partial<Record<Orientation, Record<string, Frac>>>;
export const HUD_LAYOUT_KEY = 'driftline.settings.hudLayout';

export const toFrac = (r: { x: number; y: number; w: number; h: number }, vw: number, vh: number): Frac => ({ fx: r.x / vw, fy: r.y / vh, fw: r.w / vw, fh: r.h / vh });
export const fromFrac = (f: Frac, vw: number, vh: number) => ({ x: f.fx * vw, y: f.fy * vh, w: f.fw * vw, h: f.fh * vh });

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isFrac = (v: any): v is Frac => !!v && isNum(v.fx) && isNum(v.fy) && isNum(v.fw) && isNum(v.fh) && v.fw > 0 && v.fh > 0 && v.fw <= 2 && v.fh <= 2 && v.fx >= -1 && v.fx <= 2 && v.fy >= -1 && v.fy <= 2;
/** Tolerant parse: anything malformed is dropped, never thrown. */
export function parseStored(json: string | null | undefined): StoredLayout {
  const out: StoredLayout = {};
  if (!json) return out;
  let raw: any; try { raw = JSON.parse(json); } catch { return out; }
  if (!raw || typeof raw !== 'object') return out;
  for (const o of ['landscape', 'portrait'] as const) {
    const m = raw[o]; if (!m || typeof m !== 'object') continue;
    const rec: Record<string, Frac> = {};
    for (const id of Object.keys(m)) if (isFrac(m[id])) rec[id] = { fx: m[id].fx, fy: m[id].fy, fw: m[id].fw, fh: m[id].fh };
    out[o] = rec;
  }
  return out;
}
export const serializeStored = (s: StoredLayout): string => JSON.stringify(s);
export function withWindow(s: StoredLayout, vw: number, vh: number, id: string, r: { x: number; y: number; w: number; h: number }): StoredLayout {
  const o = orientationOf(vw, vh);
  return { ...s, [o]: { ...(s[o] ?? {}), [id]: toFrac(r, vw, vh) } };
}
export const wantedFor = (s: StoredLayout, vw: number, vh: number, id: string) => { const f = s[orientationOf(vw, vh)]?.[id]; return f ? fromFrac(f, vw, vh) : null; };
