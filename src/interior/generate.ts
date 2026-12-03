// Deterministic interior generator (Addendum E8, ISL-194): ship hull + fitted modules -> a grid layout of rooms off a spine corridor.
// Pure: no DOM, no three.js, no player state, so the same function can lay out stations, warehouses and gates from other inputs later.
// Layout grammar, in cells: a spine runs along +x (bow at x = 0). Command caps the bow, engineering (ships) or the docks (stations) the stern.
// Every other room hangs off the spine, sorted into functional zones that run bow to stern (ZONE_ORDER), paired north and south in one column per
// zone, joined by a one-cell door and stub. A pressure door sits on the spine where the zone changes; bays (cargo, hangar, dock) are the big open
// rooms, stretched to the hull edge and opening to space through a hull door behind an airlock. Hulls of size class 5+ with enough rooms get a
// second deck stacked over the first (same footprint), joined by a lift at each end of the spine, so every corridor end has a purpose.
// Cells are either walkable or wall. `walk` is deck-major: cell (x, y) of deck d is `walk[d * w * h + y * w + x]` (a one-deck layout indexes as always).
import { Rng } from '../core/rng';
import { MODULE, SHIP } from '../data';
import { moduleM3 } from '../sim/game/volume';
import { SIZE_CLASSES, type SizeClass } from '../content/schema';
import { ROOMS, ZONE_ORDER, isBay, roomForModule, zoneOf, type PanelTab, type RoomType, type Zone } from './rooms';

export interface InteriorInput {
  /** Hull id (ShipDef) or any stable id; salts the seed. */
  id: string;
  /** 1..6, from the hull record (ShipDef.sizeClass): new classes slot in without changes here. */
  sizeClass: number;
  /** Fitted module ids (ModuleDef). Unknown ids are ignored. */
  mods: readonly string[];
  /** The hull's ship class id (ShipDef.cls, e.g. 'carrier'): a carrier gets a hangar at any size. Not part of the seed (the hull id already is). */
  hullClass?: string;
}
export interface PlacedRoom {
  id: string; type: RoomType; x: number; y: number; w: number; h: number; /** Door cell, on the wall row beside the spine. */ door: { x: number; y: number };
  /** Functional zone (rooms.ts): the order of zones along a spine is bow to stern. */
  zone: Zone;
  /** Cargo bays: the real volume of the fitted cargo modules it hosts (ISL-148 m3: module volume plus its hold capacity); the bay is sized from it. */
  volumeM3?: number;
  /** Which spine end or side of it the room sits on; `deck` is 0 for the main deck. */
  side: 'n' | 's' | 'bow' | 'stern'; deck: number;
  /** Bays only: the hull door in the outer wall (not walkable: it opens to space or the dock, not into the interior). */
  hullDoor?: { x: number; y: number };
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
/** A pressure door or airlock in the spine or a room door (walkable cells, drawn as a door frame). */
export interface Bulkhead { x: number; y: number; deck: number; kind: 'pressure' | 'airlock'; /** Axis the corridor runs along. */ axis: 'x' | 'y'; zone: Zone }
/** Every door of the layout. `a` and `b` are the room ids either side, or 'corridor'. A closed door (stations.ts applyLocks) is a non-walkable cell. */
export interface Door { id: string; x: number; y: number; deck: number; kind: 'hatch' | 'pressure' | 'bulkhead' | 'airlock'; axis: 'x' | 'y'; a: string; b: string }
/** A ladder or lift cell: walkable on both decks, `from` to `to` (ISL-198 changes the avatar's deck on it). */
export interface Lift { x: number; y: number; from: number; to: number; kind: 'ladder' | 'lift' }
export interface InteriorLayout {
  seed: string; sizeClass: SizeClass;
  /** Grid size in cells and the walkable mask, deck-major (deck * w * h + y * w + x). */
  w: number; h: number; walk: Uint8Array;
  rooms: PlacedRoom[];
  /** Spine corridor cells: x range at row `y`. */
  spine: { x0: number; x1: number; y: number };
  /** Index into `mods` order -> room id hosting that module. */
  hostOf: string[];
  spawn: { x: number; y: number; deck: number };
  /** Pressure doors and airlocks along the corridors and room doors; every door; lifts joining the decks; and the number of decks (1, or 2 on big hulls). */
  bulkheads: Bulkhead[]; doors: Door[]; lifts: Lift[]; decks: number;
  /** The way to the dock or the next craft: a ship's dock-side hatch, a station's docking concourse. A walkable cell. */
  airlock: { x: number; y: number; deck: number };
  /** Bounding box of every room, in cells (inclusive). Bays touch it. */
  hull: { x0: number; y0: number; x1: number; y1: number };
  /** Stations: points that open panels, ambient figures, closed doors, and the style tint. Empty for ship interiors. */
  kind: 'ship' | 'station'; points: InteractivePoint[]; npcs: Npc[]; locks: RoomLock[]; accent?: number;
  /** Stations with a profile (ISL-195): how well kept and how rich the place is; the scene dresses it accordingly. */
  look?: { wealth: number; condition: 'patched' | 'worn' | 'clean' };
}

const MAX_ROOMS: Record<SizeClass, number> = { 1: 3, 2: 4, 3: 6, 4: 8, 5: 12, 6: 16 };
const SPINE_GAP = 2; // rows between the spine row and a room's near edge: one wall row (holding the door) and one spare, so rooms never touch the spine
export const TWO_DECK_CLASS = 5, TWO_DECK_ROOMS = 8;

export const clampClass = (n: number): SizeClass => (SIZE_CLASSES.includes(n as SizeClass) ? n : n < 1 ? 1 : 6) as SizeClass;
export function inputOfShip(shipId: string, mods: readonly string[]): InteriorInput { return { id: shipId, sizeClass: SHIP[shipId]?.sizeClass ?? 1, mods, hullClass: SHIP[shipId]?.cls }; }
export function seedOf(i: InteriorInput): string { return `${i.id}|${i.sizeClass}|${[...i.mods].sort().join(',')}`; }
export function hash32(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** m3 a fitted cargo module accounts for: its own volume plus the hold it adds (tonnes of cargo at 1 m3 a tonne, the commodity default). */
const cargoModuleM3 = (id: string): number => moduleM3(id) + (MODULE[id]?.s.cargo ?? 0);

interface Want { type: RoomType; n: number; }
/** Which rooms this fit asks for, in priority order: bridge and engineering always, the rest by the modules aboard. */
function wanted(i: InteriorInput, cls: SizeClass): { rooms: Want[]; hostType: (RoomType | null)[] } {
  const count: Partial<Record<RoomType, number>> = { [cls === 1 ? 'cockpit' : 'bridge']: 1, engineering: 1 };
  const hostType = i.mods.map(id => { const m = MODULE[id]; return m ? roomForModule(m) : null; });
  for (const t of hostType) if (t) count[t] = (count[t] ?? 0) + 1;
  if (cls >= 2) count.quarters = Math.max(count.quarters ?? 0, 1); // a crewed ship has somewhere to sleep
  if (cls >= 4) count.galley = 1;
  if (cls >= 5) count.quarters = 2; // a big crew sleeps in more than one berth room
  if (cls >= 6 || i.hullClass === 'carrier') count.hangar = 1; // capitals and carriers launch craft
  const out: Want[] = [];
  for (const t of Object.keys(count) as RoomType[]) {
    // One bay per two cargo modules (at most three), every other type is a single room however many modules it hosts.
    const n = t === 'cargo' ? Math.min(3, Math.max(1, Math.ceil(count.cargo! / 2))) : t === 'quarters' ? count.quarters! : 1;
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
  const bowType: RoomType = cls === 1 ? 'cockpit' : 'bridge';
  const bow = kept.indexOf(bowType), stern = kept.indexOf('engineering');
  const sides = kept.filter((_, k) => k !== bow && k !== stern);
  // Cargo modules spread round-robin over the bays; each bay's volume is what its modules hold, and sizes the bay.
  const nBays = sides.filter(t => t === 'cargo').length, bayVol: number[] = new Array(nBays).fill(0), cargoMods: number[] = [];
  hostType.forEach((t, k) => { if (t === 'cargo') cargoMods.push(k); });
  if (nBays) cargoMods.forEach((k, j) => { bayVol[j % nBays] += cargoModuleM3(input.mods[k]); });
  let bi = 0; const volumes = sides.map(t => (t === 'cargo' ? bayVol[bi++] : undefined));
  const sp = layoutSpine(seed, cls, rng, bowType, 'engineering', sides, volumes);
  const { rooms } = sp;
  rooms.filter(r => r.type === 'cargo').forEach((r, j) => { r.volumeM3 = Math.round(bayVol[j] * 100) / 100; });
  // Module -> hosting room. A dropped type goes to the systems bay, else the engineering room.
  const first = (t: RoomType) => rooms.find(r => r.type === t)?.id;
  const hostOf = hostType.map((t, k) => {
    if (!t) return '';
    const id = first(t) ?? first('systems') ?? first('engineering')!;
    if (t !== 'cargo') return id;
    const bays = rooms.filter(r => r.type === 'cargo'); return bays.length ? bays[cargoMods.indexOf(k) % bays.length].id : id; // cargo modules spread over the bays
  });
  return { ...sp, hostOf };
}

interface Side { t: RoomType; k: number; zone: Zone; w: number; h: number }
interface Col { zone: Zone; top?: Side; bot?: Side; w: number }
const CW = 1; // wall column between neighbouring columns of rooms

/** One column per zone group, two rooms each (north and south); a lone room alternates sides so the layout stays balanced. */
function columnsOf(list: readonly Side[]): Col[] {
  const cols: Col[] = [];
  for (const s of list) {
    const c = cols[cols.length - 1], free = c && c.zone === s.zone ? (['top', 'bot'] as const).filter(k => !c[k]) : [];
    if (c && free.length) { c[free[0]] = s; c.w = Math.max(c.w, s.w); continue; }
    const col: Col = { zone: s.zone, w: s.w }; col[cols.length % 2 === 0 ? 'top' : 'bot'] = s; cols.push(col);
  }
  return cols;
}
const lenOf = (cols: readonly Col[]) => cols.reduce((n, c) => n + c.w + CW, CW);

/** The spine grammar shared by ships and stations. `bow` caps the near end, `stern` the far end, `sides` hang off the spine in zone order (ZONE_ORDER; ties keep
 *  the given order). Returns rooms as [bow, stern, ...sides] in the order given; rng use is size(bow), size(stern), size(side)... */
export function layoutSpine(seed: string, cls: SizeClass, rng: Rng, bowType: RoomType, sternType: RoomType, sideTypes: readonly RoomType[], volumes: readonly (number | undefined)[] = []): Omit<InteriorLayout, 'hostOf'> {
  const size = (t: RoomType, vol = 0) => {
    const d = ROOMS[t], g = cls - 1, bay = isBay(t), more = Math.min(3, Math.floor(Math.sqrt(vol) / 4)); // a bay holding more grows on both axes
    return { w: Math.max(d.w + Math.floor(d.grow * g), bay ? 4 + (cls >> 1) : 0) + more, h: Math.max(d.h + Math.floor(d.grow * g) + (rng.next() < 0.5 ? 0 : 1), bay ? 5 + (cls >> 1) : 0) + more };
  };
  const caps = { bow: size(bowType), stern: size(sternType) };
  const sides: Side[] = sideTypes.map((t, k) => ({ t, k, zone: zoneOf(t), ...size(t, volumes[k]) }));
  const sorted = [...sides].sort((a, b) => ZONE_ORDER.indexOf(a.zone) - ZONE_ORDER.indexOf(b.zone) || a.k - b.k);
  const twoDecks = cls >= TWO_DECK_CLASS && sides.length >= TWO_DECK_ROOMS;
  const split = twoDecks ? Math.ceil(sorted.length / 2) : sorted.length;
  const decks = twoDecks ? [columnsOf(sorted.slice(0, split)), columnsOf(sorted.slice(split))] : [columnsOf(sorted)];
  const spineLen = Math.max(...decks.map(lenOf));

  // Rows the decks reach above and below the spine (to the outer edge of their rooms; the decks share one footprint). Bays are stretched to the edge so they touch the hull.
  const edge = (cols: readonly Col[], pick: 'top' | 'bot') => Math.max(0, ...cols.map(c => (c[pick] ? SPINE_GAP - 1 + c[pick]!.h : 0)));
  let up = Math.max(...decks.map(c => edge(c, 'top'))), down = Math.max(...decks.map(c => edge(c, 'bot')));
  // Caps are drawn centred on the spine. A bay cap (the dock) is stretched to the full height of the deck so it reads as a hangar.
  const capBay = (c: { w: number; h: number }, t: RoomType) => { if (isBay(t)) c.h = Math.max(c.h, 2 * Math.min(up, down) + 1); };
  capBay(caps.bow, bowType); capBay(caps.stern, sternType);
  const capUp = Math.max(Math.floor(caps.bow.h / 2), Math.floor(caps.stern.h / 2)), capDown = Math.max(caps.bow.h - 1 - Math.floor(caps.bow.h / 2), caps.stern.h - 1 - Math.floor(caps.stern.h / 2));
  up = Math.max(up, capUp); down = Math.max(down, capDown);
  const sy = up + 1, H = sy + down + 2; // the spine row, and the rows of every deck
  const x0 = 1 + caps.bow.w + 1, x1 = x0 + spineLen - 1, sx = x1 + 1, W = sx + 1 + caps.stern.w + 1;
  const walk = new Uint8Array(decks.length * W * H), at = (d: number, x: number, y: number) => d * W * H + y * W + x;
  const carve = (x: number, y: number, w: number, h: number, d = 0) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) walk[at(d, xx, yy)] = 1; };
  const counts: Partial<Record<RoomType, number>> = {};
  const idOf = (t: RoomType) => { const n = counts[t] = (counts[t] ?? 0) + 1; return `${t}${n}`; };
  const bulkheads: Bulkhead[] = [], lifts: Lift[] = [];
  const bulk = (x: number, y: number, kind: Bulkhead['kind'], axis: Bulkhead['axis'], zone: Zone, deck = 0) => bulkheads.push({ x, y, deck, kind, axis, zone });

  // Rooms in the order given: bow, stern, sides.
  const rooms: PlacedRoom[] = new Array(2 + sides.length);
  const bowY = sy - Math.floor(caps.bow.h / 2), sternY = sy - Math.floor(caps.stern.h / 2);
  carve(1, bowY, caps.bow.w, caps.bow.h); carve(x0, sy, spineLen, 1); walk[at(0, x0 - 1, sy)] = 1; walk[at(0, sx, sy)] = 1; carve(sx + 1, sternY, caps.stern.w, caps.stern.h);
  rooms[0] = { id: idOf(bowType), type: bowType, x: 1, y: bowY, w: caps.bow.w, h: caps.bow.h, door: { x: x0 - 1, y: sy }, zone: zoneOf(bowType), side: 'bow', deck: 0, ...(isBay(bowType) ? { hullDoor: { x: 0, y: sy } } : {}) };
  rooms[1] = { id: idOf(sternType), type: sternType, x: sx + 1, y: sternY, w: caps.stern.w, h: caps.stern.h, door: { x: sx, y: sy }, zone: zoneOf(sternType), side: 'stern', deck: 0, ...(isBay(sternType) ? { hullDoor: { x: W - 1, y: sy } } : {}) };
  bulk(x0 - 1, sy, isBay(bowType) ? 'airlock' : 'pressure', 'x', zoneOf(bowType)); bulk(sx, sy, 'airlock', 'x', zoneOf(sternType)); // the stern door is the dock-side hatch: an airlock whether or not a bay lies behind it

  const placed = new Map<Side, PlacedRoom>();
  decks.forEach((cols, d) => {
    const y = sy; if (d > 0) carve(x0, y, spineLen, 1, d);
    let cx = x0 + CW;
    cols.forEach((c, ci) => {
      const put = (s: Side, north: boolean) => {
        const dx = cx + Math.floor(s.w / 2), bay = isBay(s.t);
        const h = bay ? (north ? up : down) - SPINE_GAP + 1 : s.h; // a bay reaches the hull edge
        const ry = north ? y - SPINE_GAP - h + 1 : y + SPINE_GAP, door = { x: dx, y: north ? y - 1 : y + 1 };
        carve(cx, ry, s.w, h, d); walk[at(d, door.x, door.y)] = 1;
        const r: PlacedRoom = { id: '', type: s.t, x: cx, y: ry, w: s.w, h, door, zone: s.zone, side: north ? 'n' : 's', deck: d };
        if (bay) { r.hullDoor = { x: dx, y: north ? ry - 1 : ry + h }; bulk(door.x, door.y, 'airlock', 'y', s.zone, d); }
        placed.set(s, r);
      };
      if (c.top) put(c.top, true);
      if (c.bot) put(c.bot, false);
      cx += c.w + CW;
      // The zone changes here: a pressure door in the wall column between the two (the last column meets the stern cap's own door).
      if (ci < cols.length - 1 && cols[ci + 1].zone !== c.zone) bulk(cx - CW, y, 'pressure', 'x', cols[ci + 1].zone, d);
    });
  });
  // Ids follow the order given (not the placement order), so a room keeps its id when the zones reshuffle the columns.
  sides.forEach((s, k) => { const r = placed.get(s)!; r.id = idOf(s.t); rooms[2 + k] = r; });
  // Second deck: a lift at each end of the spine, on the same cell of both decks.
  if (twoDecks) for (const x of [x0, x1]) lifts.push({ x, y: sy, from: 0, to: 1, kind: 'lift' });

  const hull = { x0: Math.min(...rooms.map(r => r.x)), y0: Math.min(...rooms.map(r => r.y)), x1: Math.max(...rooms.map(r => r.x + r.w - 1)), y1: Math.max(...rooms.map(r => r.y + r.h - 1)) };
  // Cap hull doors sit on the outer wall column just beyond the cap.
  rooms[0].hullDoor && (rooms[0].hullDoor = { x: rooms[0].x - 1, y: sy }); rooms[1].hullDoor && (rooms[1].hullDoor = { x: rooms[1].x + rooms[1].w, y: sy });
  // Doors: one per room (an airlock into a bay, a pressure door where the room is a cap behind one, else a hatch), then the pressure doors along the spine.
  const bulkAt = new Map(bulkheads.map(b => [at(b.deck, b.x, b.y), b]));
  const doors: Door[] = rooms.map(r => ({ id: `door-${r.id}`, x: r.door.x, y: r.door.y, deck: r.deck, kind: bulkAt.get(at(r.deck, r.door.x, r.door.y))?.kind ?? 'hatch', axis: r.side === 'n' || r.side === 's' ? 'y' : 'x', a: r.id, b: 'corridor' }));
  bulkheads.forEach((b, k) => { if (!rooms.some(r => r.deck === b.deck && r.door.x === b.x && r.door.y === b.y)) doors.push({ id: `${b.kind}-${k}`, x: b.x, y: b.y, deck: b.deck, kind: 'pressure', axis: b.axis, a: 'corridor', b: 'corridor' }); });
  // The airlock is the cell inside the stern cap's hull door (a bay), or the stern door itself.
  const airlock = { x: rooms[1].hullDoor ? rooms[1].x + rooms[1].w - 1 : sx, y: sy, deck: 0 };
  return { seed, sizeClass: cls, w: W, h: H, walk, rooms, spine: { x0, x1, y: sy }, spawn: { x: x0 + Math.floor(spineLen / 2), y: sy, deck: 0 }, bulkheads, doors, lifts, decks: decks.length, airlock, hull, kind: 'ship', points: [], npcs: [], locks: [] };
}

/** The room whose floor contains cell (x, y) of `deck`, if any. */
export const roomAtCell = (l: InteriorLayout, x: number, y: number, deck = 0): PlacedRoom | undefined => l.rooms.find(r => r.deck === deck && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

/** Index of cell (x, y) of `deck` in `walk`. */
export const walkIx = (l: InteriorLayout, x: number, y: number, deck = 0): number => deck * l.w * l.h + y * l.w + x;

/** Cells reachable in one step from walkable cell `c` (a `walk` index): the four neighbours on its deck, and the other deck at a lift. */
function stepsFrom(l: InteriorLayout, c: number): number[] {
  const n = l.w * l.h, d = Math.floor(c / n), x = (c % n) % l.w, y = Math.floor((c % n) / l.w), out: number[] = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h) continue; const k = d * n + ny * l.w + nx; if (l.walk[k]) out.push(k); }
  for (const q of l.lifts) if (q.x === x && q.y === y && (q.from === d || q.to === d)) { const k = (q.from === d ? q.to : q.from) * n + y * l.w + x; if (l.walk[k]) out.push(k); }
  return out;
}

/** True when every walkable cell, on every deck, can be reached from the spawn cell. */
export function isConnected(l: InteriorLayout): boolean {
  const start = walkIx(l, l.spawn.x, l.spawn.y, l.spawn.deck ?? 0), seen = new Uint8Array(l.walk.length); const stack = [start]; let n = 0, total = 0;
  for (const v of l.walk) total += v;
  // Rooms behind a closed door (stations: under construction, or restricted) are not part of the walkable space.
  for (const k of l.locks) { const r = l.rooms.find(q => q.id === k.roomId); if (r) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) total -= l.walk[walkIx(l, x, y, r.deck)]; }
  if (!l.walk[start]) return false;
  seen[start] = 1;
  while (stack.length) { const c = stack.pop()!; n++; for (const k of stepsFrom(l, c)) if (!seen[k]) { seen[k] = 1; stack.push(k); } }
  return n === total;
}

/** The door-to-door cell path from room `from` to room `to` (breadth first, through lifts), starting on the first room's door cell and ending on the second's; empty
 *  when either id is unknown or a closed door cuts the way. A room to itself is its door cell alone. */
export function roomPath(l: InteriorLayout, fromRoomId: string, toRoomId: string): { x: number; y: number; deck: number }[] {
  const a = l.rooms.find(r => r.id === fromRoomId), b = l.rooms.find(r => r.id === toRoomId); if (!a || !b) return [];
  const start = walkIx(l, a.door.x, a.door.y, a.deck), goal = walkIx(l, b.door.x, b.door.y, b.deck); if (!l.walk[start] || !l.walk[goal]) return [];
  const prev = new Map<number, number>([[start, -1]]), queue = [start];
  for (let qi = 0; qi < queue.length && !prev.has(goal); qi++) for (const k of stepsFrom(l, queue[qi])) if (!prev.has(k)) { prev.set(k, queue[qi]); queue.push(k); }
  if (!prev.has(goal)) return [];
  const n = l.w * l.h, out: { x: number; y: number; deck: number }[] = [];
  for (let c = goal; c !== -1; c = prev.get(c)!) out.push({ x: (c % n) % l.w, y: Math.floor((c % n) / l.w), deck: Math.floor(c / n) });
  return out.reverse();
}
