// Deterministic interior generator (Addendum E8): ship hull + fitted modules -> a grid layout of rooms off one spine corridor.
// Pure: no DOM, no three.js, no player state, so the same function can lay out stations, warehouses and gates from other inputs later.
// Layout, in cells: a spine runs along +x (bow at x = 0). The bridge caps the bow, engineering the stern; every other room hangs off
// the spine on alternating sides, joined by a one-cell door through the wall row. Cells are either walkable or wall.
import { Rng } from '../core/rng';
import { MODULE, SHIP } from '../data';
import { SIZE_CLASSES, type SizeClass } from '../content/schema';
import { ROOMS, roomForModule, type PanelTab, type RoomType } from './rooms';

export interface InteriorInput {
  /** Hull id (ShipDef) or any stable id; salts the seed. */
  id: string;
  /** 1..6, from the hull record (ShipDef.sizeClass): new classes slot in without changes here. */
  sizeClass: number;
  /** Fitted module ids (ModuleDef). Unknown ids are ignored. */
  mods: readonly string[];
}
export interface PlacedRoom {
  id: string; type: RoomType; x: number; y: number; w: number; h: number; /** Door cell, on the wall row beside the spine. */ door: { x: number; y: number };
  /** Station modules still being built: the room is sealed behind a scaffold (stations.ts applyLocks). */
  status?: 'building';
  /** Standing needed with `faction` to pass the door (stations.ts applyLocks). */
  access?: { faction: string; minRep: number };
}
/** An interactive point (stations): a counter or board at cell (x, y) of a room that opens `tab` of the station screen. */
export interface InteractivePoint { id: string; roomId: string; tab: PanelTab; label: string; colour: number; x: number; y: number }
/** An ambient figure: standing in a room at cell coordinates (fractions allowed). */
export interface Npc { id: string; roomId: string; x: number; y: number; tint: number; phase: number }
/** A closed door: `door` is not walkable in the layout that carries the lock. */
export interface RoomLock { roomId: string; kind: 'building' | 'restricted'; reason: string; door: { x: number; y: number } }
export interface InteriorLayout {
  seed: string; sizeClass: SizeClass;
  /** Grid size in cells and the walkable mask, row-major (y * w + x). */
  w: number; h: number; walk: Uint8Array;
  rooms: PlacedRoom[];
  /** Spine corridor cells: x range at row `y`. */
  spine: { x0: number; x1: number; y: number };
  /** Index into `mods` order -> room id hosting that module. */
  hostOf: string[];
  spawn: { x: number; y: number };
  /** Stations: points that open panels, ambient figures, closed doors, and the style tint. Empty for ship interiors. */
  kind: 'ship' | 'station'; points: InteractivePoint[]; npcs: Npc[]; locks: RoomLock[]; accent?: number;
}

const MAX_ROOMS: Record<SizeClass, number> = { 1: 3, 2: 4, 3: 6, 4: 8, 5: 10, 6: 12 };
const SPINE_GAP = 2; // rows between the spine row and a room's near edge: one wall row (holding the door) and one spare, so rooms never touch the spine

export const clampClass = (n: number): SizeClass => (SIZE_CLASSES.includes(n as SizeClass) ? n : n < 1 ? 1 : 6) as SizeClass;
export function inputOfShip(shipId: string, mods: readonly string[]): InteriorInput { return { id: shipId, sizeClass: SHIP[shipId]?.sizeClass ?? 1, mods }; }
export function seedOf(i: InteriorInput): string { return `${i.id}|${i.sizeClass}|${[...i.mods].sort().join(',')}`; }
export function hash32(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

interface Want { type: RoomType; n: number; }
/** Which rooms this fit asks for, in priority order: bridge and engineering always, the rest by the modules aboard. */
function wanted(i: InteriorInput, cls: SizeClass): { rooms: Want[]; hostType: (RoomType | null)[] } {
  const count: Partial<Record<RoomType, number>> = { bridge: 1, engineering: 1 };
  const hostType = i.mods.map(id => { const m = MODULE[id]; return m ? roomForModule(m) : null; });
  for (const t of hostType) if (t) count[t] = (count[t] ?? 0) + 1;
  if (cls >= 2) count.quarters = Math.max(count.quarters ?? 0, 1); // a crewed ship has somewhere to sleep
  if (cls >= 4) count.galley = 1;
  const out: Want[] = [];
  for (const t of Object.keys(count) as RoomType[]) {
    // One bay per two cargo modules (at most three), every other type is a single room however many modules it hosts.
    const n = t === 'cargo' ? Math.min(3, Math.max(1, Math.ceil(count.cargo! / 2))) : 1;
    out.push({ type: t, n });
  }
  out.sort((a, b) => ROOMS[a.type].priority - ROOMS[b.type].priority);
  return { rooms: out, hostType };
}

export function generateInterior(input: InteriorInput): InteriorLayout {
  const cls = clampClass(input.sizeClass), seed = seedOf(input), rng = new Rng(hash32(seed));
  const { rooms: want, hostType } = wanted(input, cls);
  // Expand to individual rooms; cap by hull. Types beyond the cap fold into the systems bay (or the first surviving room) so every module keeps a host.
  const list: RoomType[] = []; for (const w of want) for (let k = 0; k < w.n; k++) list.push(w.type);
  const cap = MAX_ROOMS[cls]; const kept = list.slice(0, cap);
  const bow = kept.indexOf('bridge'), stern = kept.indexOf('engineering');
  const sides = kept.filter((_, k) => k !== bow && k !== stern);
  const sp = layoutSpine(seed, cls, rng, 'bridge', 'engineering', sides);
  const { rooms } = sp;
  // Module -> hosting room. A dropped type goes to the systems bay, else the engineering room.
  const first = (t: RoomType) => rooms.find(r => r.type === t)?.id;
  const hostOf = hostType.map((t, k) => {
    if (!t) return '';
    const id = first(t) ?? first('systems') ?? first('engineering')!;
    if (t !== 'cargo') return id;
    const bays = rooms.filter(r => r.type === 'cargo'); return bays.length ? bays[k % bays.length].id : id; // cargo modules spread over the bays
  });
  return { ...sp, hostOf };
}

/** The spine grammar shared by ships and stations. `bow` caps the near end, `stern` the far end, `sides` hang off the spine on alternating sides, in order.
 *  Returns rooms as [bow, stern, ...sides]; rng use is size(bow), size(stern), size(side)... so ship layouts keep their seeds' shapes. */
export function layoutSpine(seed: string, cls: SizeClass, rng: Rng, bowType: RoomType, sternType: RoomType, sideTypes: readonly RoomType[]): Omit<InteriorLayout, 'hostOf'> {
  const size = (t: RoomType) => { const d = ROOMS[t], g = cls - 1; return { w: d.w + Math.floor(d.grow * g), h: d.h + Math.floor(d.grow * g) + (rng.next() < 0.5 ? 0 : 1) }; };

  const caps = { bow: size(bowType), stern: size(sternType) };
  const sides = sideTypes.map(t => ({ t, ...size(t) }));
  // Columns along the spine: each takes one room above and one below (the pair shares the column's width).
  const cols: { top?: typeof sides[number]; bot?: typeof sides[number]; w: number }[] = [];
  sides.forEach((s, k) => { if (k % 2 === 0) cols.push({ top: s, w: s.w }); else { const c = cols[cols.length - 1]; c.bot = s; c.w = Math.max(c.w, s.w); } });
  const cw = 1; // wall column between neighbours
  const spineLen = cols.reduce((n, c) => n + c.w + cw, cw) ;
  const maxH = Math.max(0, ...sides.map(s => s.h), 0);
  const capHalf = Math.max(Math.ceil(caps.bow.h / 2), Math.ceil(caps.stern.h / 2));
  const reach = Math.max(SPINE_GAP + maxH, capHalf) + 1;
  const W = caps.bow.w + 1 + spineLen + 1 + caps.stern.w + 2, H = reach * 2 + 1, sy = reach;
  const walk = new Uint8Array(W * H);
  const carve = (x: number, y: number, w: number, h: number) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) walk[yy * W + xx] = 1; };
  const rooms: PlacedRoom[] = []; const counts: Partial<Record<RoomType, number>> = {};
  const place = (t: RoomType, x: number, y: number, w: number, h: number, door: { x: number; y: number }) => {
    const n = counts[t] = (counts[t] ?? 0) + 1; const id = `${t}${n}`; carve(x, y, w, h); walk[door.y * W + door.x] = 1; rooms.push({ id, type: t, x, y, w, h, door });
  };
  // Spine and caps.
  const x0 = 1 + caps.bow.w + 1; const x1 = x0 + spineLen - 1;
  carve(1, sy - Math.floor(caps.bow.h / 2), caps.bow.w, caps.bow.h);
  counts[bowType] = 1; rooms.push({ id: `${bowType}1`, type: bowType, x: 1, y: sy - Math.floor(caps.bow.h / 2), w: caps.bow.w, h: caps.bow.h, door: { x: 1 + caps.bow.w, y: sy } });
  carve(x0, sy, spineLen, 1); walk[sy * W + x0 - 1] = 1;
  const sx = x1 + 1; walk[sy * W + sx] = 1;
  const sy0 = sy - Math.floor(caps.stern.h / 2); carve(sx + 1, sy0, caps.stern.w, caps.stern.h);
  counts[sternType] = (counts[sternType] ?? 0) + 1; rooms.push({ id: `${sternType}${counts[sternType]}`, type: sternType, x: sx + 1, y: sy0, w: caps.stern.w, h: caps.stern.h, door: { x: sx, y: sy } });
  // Side rooms: door at the middle column of the room, on the wall row next to the spine.
  let cx = x0 + cw;
  for (const c of cols) {
    if (c.top) { const dx = cx + Math.floor(c.top.w / 2); place(c.top.t, cx, sy - SPINE_GAP - c.top.h + 1, c.top.w, c.top.h, { x: dx, y: sy - 1 }); for (let y = sy - SPINE_GAP + 1; y < sy; y++) walk[y * W + dx] = 1; }
    if (c.bot) { const dx = cx + Math.floor(c.bot.w / 2); place(c.bot.t, cx, sy + SPINE_GAP, c.bot.w, c.bot.h, { x: dx, y: sy + 1 }); for (let y = sy + 1; y < sy + SPINE_GAP; y++) walk[y * W + dx] = 1; }
    cx += c.w + cw;
  }
  return { seed, sizeClass: cls, w: W, h: H, walk, rooms, spine: { x0, x1, y: sy }, spawn: { x: x0 + Math.floor(spineLen / 2), y: sy }, kind: 'ship', points: [], npcs: [], locks: [] };
}

/** True when every walkable cell can be reached from the spawn cell by 4-connected steps. */
export function isConnected(l: InteriorLayout): boolean {
  const seen = new Uint8Array(l.w * l.h); const stack = [l.spawn.y * l.w + l.spawn.x]; let n = 0, total = 0;
  for (const v of l.walk) total += v;
  // Rooms behind a closed door (stations: under construction, or restricted) are not part of the walkable space.
  for (const k of l.locks) { const r = l.rooms.find(q => q.id === k.roomId); if (r) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) total -= l.walk[y * l.w + x]; }
  if (!l.walk[stack[0]]) return false;
  seen[stack[0]] = 1;
  while (stack.length) {
    const c = stack.pop()!; n++; const x = c % l.w, y = (c / l.w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h) continue; const k = ny * l.w + nx; if (l.walk[k] && !seen[k]) { seen[k] = 1; stack.push(k); } }
  }
  return n === total;
}
