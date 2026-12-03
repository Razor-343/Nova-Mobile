// Builds the three.js scene of one interior from its layout. A handful of merged meshes (floor, walls and ceiling, props, unlit marks) with vertex colours and
// plain Lambert materials: no textures, a few draw calls whatever the size of the hull, and everything is released by disposeObject on exit.
// Detail pass (ISL-194): every room reads as its function (consoles, bunks, crates, reactor, racks), corridors and doors carry the colour of the zone they lead
// to, pressure doors and airlocks are framed, bays have a hull door, ceilings hold lights and pipes. Props are merged boxes, not instances: one draw call for all
// of them and no per-prop state to keep. Props that stand in the way come back as `blockers` (circles, with their deck) for the avatar to slide round.
// Decks are drawn one after the other and lifted by DECK_H (avatar.ts) each.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL_M, ROOMS, ZONE_COLOUR, isBay, type RoomDef, type Zone } from './rooms';
import type { InteriorLayout, PlacedRoom } from './generate';
import { DECK_H, type Blocker } from './avatar';
import { buildNpcs } from './npcs';

export const WALL_H = 2.8;
export interface InteriorGroup extends THREE.Group { userData: { /** Props the avatar slides round: a reactor, a crate stack, a counter. */ blockers: Blocker[]; /** Shows deck `d` and those below it. */ showDeck: (d: number) => void; tick?: (t: number) => void } }

type Geo = THREE.BufferGeometry;
function paint(g: Geo, colour: number): Geo {
  const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
}
function box(x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: number, rotY = 0): Geo {
  const g = new THREE.BoxGeometry(sx, sy, sz); if (rotY) g.rotateY(rotY); g.translate(x, y, z); return paint(g, colour);
}
/** A flat square facing up (floor) or down (ceiling): two triangles. */
function quad(x: number, y: number, z: number, sx: number, sz: number, colour: number, down = false): Geo {
  const g = new THREE.PlaneGeometry(sx, sz); g.rotateX(down ? Math.PI / 2 : -Math.PI / 2); g.translate(x, y, z); return paint(g, colour);
}
const shade = (hex: number, k: number) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return c.getHex(); };
const lerp = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();
function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** A point on a wall and the way into the room from it; props are placed in (lx along the wall, lz out from it) coordinates. */
interface Frame { ox: number; oz: number; ix: number; iz: number }
interface Slot { f: Frame; x: number; y: number; far: boolean }
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Wall-hugging positions of a room: every boundary cell except those on the wall the door is in (so the way in stays clear), one slot per wall the cell touches. */
function slotsOf(r: PlacedRoom): Slot[] {
  const m = CELL_M, out: Slot[] = [];
  const near = r.side === 'n' ? 'S' : r.side === 's' ? 'N' : r.side === 'bow' ? 'E' : 'W';
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const walls: [string, Frame][] = [];
    if (x === r.x) walls.push(['W', { ox: x * m, oz: (y + 0.5) * m, ix: 1, iz: 0 }]);
    if (x === r.x + r.w - 1) walls.push(['E', { ox: (x + 1) * m, oz: (y + 0.5) * m, ix: -1, iz: 0 }]);
    if (y === r.y) walls.push(['N', { ox: (x + 0.5) * m, oz: y * m, ix: 0, iz: 1 }]);
    if (y === r.y + r.h - 1) walls.push(['S', { ox: (x + 0.5) * m, oz: (y + 1) * m, ix: 0, iz: -1 }]);
    if (walls.some(([k]) => k === near)) continue;
    const far = r.side === 'n' ? 'N' : r.side === 's' ? 'S' : r.side === 'bow' ? 'W' : 'E';
    const pick = walls.find(([k]) => k === far) ?? walls[0]; // a corner cell keeps its far-wall slot only
    if (pick) out.push({ f: pick[1], x, y, far: pick[0] === far });
  }
  return out;
}

export function buildInteriorScene(l: InteriorLayout): InteriorGroup {
  const g = new THREE.Group() as InteriorGroup, m = CELL_M;
  const floor: Geo[] = [], walls: Geo[] = [], pr: Geo[] = [], marks: Geo[] = [], obstacles: Blocker[] = [];
  // A station's profile (ISL-195) dresses it: patched places are dark and rusty with mismatched panels, clean ones bright, rich ones carry a warm gold trim.
  const kept = l.look ? { patched: 0.78, worn: 0.92, clean: 1.12 }[l.look.condition] : 1, rich = l.look ? l.look.wealth : 0;
  const wallCol = shade(l.accent === undefined ? 0x1c2638 : lerp(0x1c2638, l.accent, 0.28), kept), deck = shade(l.accent === undefined ? 0x3a4658 : lerp(0x3a4658, l.accent, 0.3), kept);
  const trimAccent = rich > 0.6 ? lerp(l.accent ?? 0x8090a8, 0xe8c060, (rich - 0.6) * 1.2) : l.accent ?? 0x8090a8;
  const deckGroups: THREE.Group[] = [];
  const add = (to: THREE.Group, geos: Geo[], emissive = 0, basic = false) => {
    if (!geos.length) return; const merged = mergeGeometries(geos, false)!; for (const x of geos) x.dispose();
    to.add(new THREE.Mesh(merged, basic ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true, emissive, emissiveIntensity: 0.15 })));
  };
  for (let d = 0; d < (l.decks ?? 1); d++) {
  const mark = [floor.length, walls.length, pr.length, marks.length], o0 = obstacles.length, rooms = l.rooms.filter(r => r.deck === d), base = d * l.w * l.h;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < l.w && y < l.h && l.walk[base + y * l.w + x] === 1;
  const roomOf = new Map<number, PlacedRoom>(); for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) roomOf.set(y * l.w + x, r);

  // Zone of every corridor cell: that of the nearest room door (breadth-first from the doors), so a corridor takes the colour of what it leads to.
  const zoneAt = new Map<number, Zone>(), queue: number[] = [];
  for (const r of rooms) { const k = r.door.y * l.w + r.door.x; if (!zoneAt.has(k)) { zoneAt.set(k, r.zone); queue.push(k); } }
  for (let qi = 0; qi < queue.length; qi++) {
    const c = queue[qi], x = c % l.w, y = (c / l.w) | 0;
    for (const [dx, dy] of DIRS) { const k = (y + dy) * l.w + x + dx; if (at(x + dx, y + dy) && !roomOf.has(k) && !zoneAt.has(k)) { zoneAt.set(k, zoneAt.get(c)!); queue.push(k); } }
  }
  const zoneCol = (x: number, y: number): number => { const k = y * l.w + x, r = roomOf.get(k); const z = r?.zone ?? zoneAt.get(k); return z ? ZONE_COLOUR[z] : 0x8090a8; };

  // Floors, ceilings and lights.
  for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
    const cx = (x + 0.5) * m, cz = (y + 0.5) * m;
    if (at(x, y)) {
      const r = roomOf.get(y * l.w + x), tile = (x + y) & 1 ? 1 : 0.93, zc = zoneCol(x, y);
      floor.push(quad(cx, 0, cz, m, m, shade(r ? lerp(ROOMS[r.type].colour, zc, 0.25) : deck, (r ? 0.32 : 1) * tile)));
      walls.push(quad(cx, WALL_H, cz, m, m, 0x151d2c, true));
      if (!r) { // corridor: a guide line in the zone colour toward each neighbouring corridor cell, and a light strip overhead
        for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (at(nx, ny) && !roomOf.has(ny * l.w + nx)) floor.push(quad(cx + dx * m * 0.25, 0.03, cz + dy * m * 0.25, dx ? m * 0.5 : 0.16, dy ? m * 0.5 : 0.16, zc)); }
        if (((x + y) & 1) === 0) { const horiz = at(x - 1, y) || at(x + 1, y); marks.push(quad(cx, WALL_H - 0.02, cz, horiz ? 1.3 : 0.22, horiz ? 0.22 : 1.3, lerp(0xe6f0ff, zc, 0.3), true)); }
      } else if ((((x - r.x) & 1) === 1 || r.w <= 3) && (((y - r.y) & 1) === 1 || r.h <= 3) && ((x + y) & 1) === 0) marks.push(quad(cx, WALL_H - 0.02, cz, 0.9, 0.9, lerp(0xe6f0ff, zc, 0.25), true));
      continue;
    }
    let near = false; for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy)) { near = true; break; }
    if (!near) continue;
    walls.push(box(cx, WALL_H / 2, cz, m, WALL_H, m, wallCol));
    if (l.look?.condition === 'patched' && hash(`${d}:${x},${y}`) % 7 === 0) walls.push(box(cx, 0.6 + (hash(`${x}/${y}`) % 5) * 0.25, cz, m + 0.06, 0.7, m + 0.06, 0x5a3a28)); // a welded repair plate
    for (const [dx, dy] of DIRS) if (at(x + dx, y + dy)) { // a skirting in the colour of the zone beside it, and a faction-coloured band under the ceiling
      walls.push(box(cx, 0.11, cz, m + 0.04, 0.22, m + 0.04, lerp(wallCol, zoneCol(x + dx, y + dy), 0.75)), box(cx, WALL_H - 0.12, cz, m + 0.03, 0.1, m + 0.03, lerp(wallCol, trimAccent, 0.5))); break;
    }
  }

  // Doors: a header over every room door with a sign on both faces (zone colour and the room's own); airlocks and pressure doors get a heavier frame and lamps.
  const bulk = new Map(l.bulkheads.filter(b => b.deck === d).map(b => [b.y * l.w + b.x, b]));
  const frame = (x: number, y: number, axis: 'x' | 'y', col: number, heavy: boolean, lamp: number) => {
    const cx = (x + 0.5) * m, cz = (y + 0.5) * m, along = axis === 'y'; // the corridor runs N-S through a side-room door (axis 'y')
    pr.push(box(cx, WALL_H - 0.2, cz, along ? m : 0.3, 0.4, along ? 0.3 : m, shade(col, heavy ? 0.9 : 0.6)));
    if (heavy) for (const s of [-1, 1]) pr.push(box(cx + (along ? s * (m / 2 - 0.1) : 0), 1.2, cz + (along ? 0 : s * (m / 2 - 0.1)), along ? 0.2 : 0.34, 2.4, along ? 0.34 : 0.2, shade(col, 0.55)));
    for (const s of [-1, 1]) marks.push(box(cx + (along ? 0 : s * 0.17), WALL_H - 0.46, cz + (along ? s * 0.17 : 0), along ? 0.5 : 0.04, 0.1, along ? 0.04 : 0.5, lamp));
  };
  const sign = (x: number, y: number, axis: 'x' | 'y', zc: number, rc: number) => {
    const cx = (x + 0.5) * m, cz = (y + 0.5) * m, along = axis === 'y';
    for (const s of [-1, 1]) {
      const px = cx + (along ? 0 : s * 0.17), pz = cz + (along ? s * 0.17 : 0);
      marks.push(box(px - (along ? 0.38 : 0), WALL_H - 0.2, pz - (along ? 0 : 0.38), along ? 0.5 : 0.04, 0.3, along ? 0.04 : 0.5, zc), box(px + (along ? 0.28 : 0), WALL_H - 0.2, pz + (along ? 0 : 0.28), along ? 0.7 : 0.04, 0.3, along ? 0.04 : 0.7, rc));
    }
  };
  for (const r of rooms) {
    const b = bulk.get(r.door.y * l.w + r.door.x), axis = r.side === 'n' || r.side === 's' ? 'y' : 'x', zc = ZONE_COLOUR[r.zone];
    frame(r.door.x, r.door.y, axis, zc, !!b, b?.kind === 'airlock' ? 0xff9a30 : 0x60ff90);
    sign(r.door.x, r.door.y, axis, zc, ROOMS[r.type].colour);
    // Bays: a hull door in the outer wall, with hazard stripes, a lamp, and a floor marking in front of it.
    if (r.hullDoor) {
      const hx = (r.hullDoor.x + 0.5) * m, hz = (r.hullDoor.y + 0.5) * m, ix = r.side === 'bow' ? 1 : r.side === 'stern' ? -1 : 0, iz = r.side === 'n' ? 1 : r.side === 's' ? -1 : 0;
      const wide = r.side === 'n' || r.side === 's', ox = hx + ix * (m / 2 + 0.05), oz = hz + iz * (m / 2 + 0.05);
      pr.push(box(ox, 1.4, oz, wide ? m * 0.96 : 0.12, 2.8, wide ? 0.12 : m * 0.96, 0x2a3446));
      for (let k = 0; k < 4; k++) marks.push(box(ox + ix * 0.07, 0.3 + k * 0.62, oz + iz * 0.07, wide ? m * 0.9 : 0.02, 0.2, wide ? 0.02 : m * 0.9, k & 1 ? 0x141414 : 0xf0c020));
      marks.push(box(ox + ix * 0.08, 2.5, oz + iz * 0.08, wide ? 0.4 : 0.02, 0.16, wide ? 0.02 : 0.4, 0xff4a30));
    }
  }
  for (const b of l.bulkheads) if (b.deck === d && !rooms.some(r => r.door.x === b.x && r.door.y === b.y)) {
    frame(b.x, b.y, b.axis === 'x' ? 'x' : 'y', ZONE_COLOUR[b.zone], true, b.kind === 'airlock' ? 0xff9a30 : 0x60ff90);
    // The door leaves: two slabs set into the walls either side of the opening (the way stays clear).
    const cx = (b.x + 0.5) * m, cz = (b.y + 0.5) * m, along = b.axis === 'y';
    for (const s of [-1, 1]) pr.push(box(cx + (along ? s * (m / 2 + 0.2) : 0), 1.1, cz + (along ? 0 : s * (m / 2 + 0.2)), along ? 0.6 : 0.22, 2.2, along ? 0.22 : 0.6, 0x39465c));
  }
  for (const lf of l.lifts) if (lf.from === d || lf.to === d) { const y = lf.y; // lift landings: a lit ring on the deck and a frame
    const cx = (lf.x + 0.5) * m, cz = (y + 0.5) * m;
    marks.push(quad(cx, 0.02, cz, 1.2, 1.2, 0x60c8ff), quad(cx, 0.021, cz, 0.8, 0.8, 0x10243c)); pr.push(box(cx, WALL_H - 0.1, cz, 1.4, 0.2, 1.4, 0x405066));
  }

  // Pipes along the ceiling of long corridor runs, in the colour of the zone they pass.
  const pipeRuns = (horizontal: boolean) => {
    const outer = horizontal ? l.h : l.w, inner = horizontal ? l.w : l.h;
    for (let a = 0; a < outer; a++) for (let b = 0; b < inner; b++) {
      const cell = (i: number) => horizontal ? [i, a] : [a, i], ok = (i: number) => { const [x, y] = cell(i); return at(x, y) && !roomOf.has(y * l.w + x); };
      if (!ok(b) || (b > 0 && ok(b - 1))) continue; let e = b; while (e + 1 < inner && ok(e + 1)) e++;
      if (e - b + 1 < 4) { b = e; continue; }
      const [sx, sy] = cell(b), len = (e - b + 1) * m, mid = ((b + e + 1) / 2) * m, zc = zoneCol(sx, sy);
      for (const s of [-1, 1]) pr.push(box(horizontal ? mid : (a + 0.5) * m + s * 0.78, WALL_H - 0.42 - (s > 0 ? 0 : 0.14), horizontal ? (a + 0.5) * m + s * 0.78 : mid, horizontal ? len : 0.13, 0.13, horizontal ? 0.13 : len, s > 0 ? shade(zc, 0.7) : 0x6a7890));
      b = e;
    }
  };
  pipeRuns(true); pipeRuns(false);

  // Props, room by room.
  for (const r of rooms) roomProps(r, l, pr, marks, obstacles);
  // Interactive points: a kiosk with a lit top. Closed doors: a hazard-coloured panel across the door cell (yellow = being built, red = restricted).
  for (const p of l.points) {
    if (!rooms.some(r => r.id === p.roomId)) continue;
    const x = (p.x + 0.5) * m, z = (p.y + 0.5) * m; pr.push(box(x, 0.55, z, 0.6, 1.1, 0.6, 0x2a3446)); obstacles.push({ x, z, r: 0.4 });
    marks.push(box(x, 1.2, z, 0.5, 0.18, 0.5, p.colour), box(x, 1.65 + 0.001, z, 0.14, 0.4, 0.14, p.colour), quad(x, 0.025, z, 1.3, 1.3, p.colour));
  }
  for (const k of l.locks) {
    if (!rooms.some(r => r.id === k.roomId)) continue;
    const cap = k.door.y === l.spine.y, x = (k.door.x + 0.5) * m, z = (k.door.y + 0.5) * m, c = k.kind === 'building' ? 0xffc030 : 0xff4a40;
    marks.push(cap ? box(x, 0.9, z, 0.2, 1.8, m * 0.9, c) : box(x, 0.9, z, m * 0.9, 1.8, 0.2, c));
    if (k.kind === 'building') { const r = l.rooms.find(q => q.id === k.roomId)!; for (const [cx, cz] of [[r.x + 0.3, r.y + 0.3], [r.x + r.w - 0.3, r.y + 0.3], [r.x + 0.3, r.y + r.h - 0.3], [r.x + r.w - 0.3, r.y + r.h - 0.3]]) pr.push(box(cx * m, 1.2, cz * m, 0.1, 2.4, 0.1, 0xd8a020)); } // scaffold poles
  }
  const off = d * DECK_H; // this deck's geometry sits one deck height above the last
  if (off) { [floor, walls, pr, marks].forEach((a, i) => { for (const x of a.slice(mark[i])) x.translate(0, off, 0); }); for (const o of obstacles.slice(o0)) o.deck = d; }
  const dg = new THREE.Group(); deckGroups.push(dg); g.add(dg);
  [[floor, 0x223344, false], [walls, 0, false], [pr, 0, false], [marks, 0, true]].forEach(([a, em, basic], i) => add(dg, (a as Geo[]).slice(mark[i]), em as number, basic as boolean));
  }
  /** Hides the decks above `d`, so the camera above the avatar sees into the deck it stands on (the avatar's view calls this when it changes deck). */
  g.userData.showDeck = (d: number) => deckGroups.forEach((q, i) => { q.visible = i <= d; }); g.userData.showDeck(0);
  if (l.npcs.length) { const crowd = buildNpcs(l); g.add(crowd); g.userData.tick = crowd.userData.tick; }
  g.userData.blockers = obstacles;
  g.add(new THREE.AmbientLight(0xb4c4dc, l.look ? { patched: 0.85, worn: 0.95, clean: 1.1 }[l.look.condition] : 1.0)); const sun = new THREE.DirectionalLight(0xffffff, 1.0); sun.position.set(0.4, 1, 0.3); g.add(sun);
  return g;
}

/** The props of one room: wall units by the room's prop kind in some of its wall slots, plus the room's signature piece (reactor, bridge viewport, crate stacks, pads). */
function roomProps(r: PlacedRoom, l: InteriorLayout, pr: Geo[], marks: Geo[], obstacles: Blocker[]): void {
  const d: RoomDef = ROOMS[r.type], m = CELL_M, h0 = hash(r.id);
  const world = (f: Frame, lx: number, lz: number): [number, number] => [f.ox - f.iz * lx + f.ix * lz, f.oz + f.ix * lx + f.iz * lz];
  const put = (out: Geo[], f: Frame, lx: number, y: number, lz: number, sx: number, sy: number, sz: number, col: number) => {
    const [x, z] = world(f, lx, lz); out.push(box(x, y, z, sx, sy, sz, col, Math.atan2(-f.ix, -f.iz)));
  };
  const b = (f: Frame, lx: number, y: number, lz: number, sx: number, sy: number, sz: number, col: number) => put(pr, f, lx, y, lz, sx, sy, sz, col);
  const u = (f: Frame, lx: number, y: number, lz: number, sx: number, sy: number, sz: number, col: number) => put(marks, f, lx, y, lz, sx, sy, sz, col);
  const block = (f: Frame, lx: number, lz: number, rad: number) => { const [x, z] = world(f, lx, lz); obstacles.push({ x, z, r: rad }); };
  const pointCells = new Set(l.points.filter(p => p.roomId === r.id).map(p => p.y * l.w + p.x));
  const slots = slotsOf(r).filter(s => !pointCells.has(s.y * l.w + s.x));
  // Door side of the room, and a frame in the middle of the far wall for the signature piece.
  const far = slots.filter(s => s.far); const mid = far[Math.floor(far.length / 2)];
  const bay = isBay(r.type);
  slots.forEach((s, i) => {
    const j = hash(`${r.id}:${s.x},${s.y}`), f = s.f, jit = ((j >> 3) & 3) * 0.08;
    if (bay && !s.far && (i & 1)) return; // a bay stays open: stacks only on every other side slot
    if (bay && s.far && (r.side === 'n' || r.side === 's' ? s.x === r.door.x : s.y === r.door.y)) return; // keep the hull door clear
    switch (d.prop) {
      case 'crate': b(f, 0, 0.4, 0.45, 0.9, 0.8, 0.8, 0x8a6a30); b(f, 0, 1.05 + jit, 0.45, 0.7, 0.5, 0.7, 0xb08a40); if (j & 4) b(f, 0.1, 1.5 + jit, 0.45, 0.5, 0.4, 0.5, 0x6a8aa0); block(f, 0, 0.45, 0.55); break;
      case 'bunk': b(f, 0, 0.3, 0.9, 0.8, 0.3, 1.8, 0x55407a); b(f, 0, 1.1, 0.9, 0.8, 0.3, 1.8, 0x6a50a0); b(f, 0, 0.85, 0.05, 0.9, 1.7, 0.08, 0x3a3050); u(f, 0, 1.45, 0.1, 0.1, 0.05, 0.02, 0xffe0a0); block(f, 0, 0.7, 0.65); break;
      case 'reactor': b(f, 0, 0.9, 0.3, 1.2, 1.8, 0.6, 0x4a5568); u(f, -0.3, 1.5, 0.61, 0.12, 0.12, 0.02, j & 1 ? 0x60ff90 : 0xffb060); u(f, 0.1, 1.5, 0.61, 0.12, 0.12, 0.02, j & 2 ? 0xff5a4a : 0xffb060); u(f, 0.4, 1.3, 0.61, 0.12, 0.5, 0.02, 0xffb060); block(f, 0, 0.35, 0.55); break;
      case 'rack': b(f, 0, 1.0, 0.3, 1.3, 2.0, 0.5, 0x5a6880); for (let k = 0; k < 4; k++) u(f, -0.45 + 0.3 * k, 0.5 + 0.35 * ((j >> k) & 3), 0.56, 0.1, 0.05, 0.02, (j >> (k + 4)) & 1 ? 0x60ff90 : 0xffb060); block(f, 0, 0.3, 0.55); break;
      case 'bench': b(f, 0, 0.45, 0.35, 1.4, 0.9, 0.6, 0x7a8a40); b(f, 0, 1.5, 0.05, 1.2, 0.8, 0.06, 0x3a4430); u(f, 0.3, 0.95, 0.2, 0.3, 0.02, 0.2, 0xb6f04a); block(f, 0, 0.35, 0.55); break;
      case 'table': b(f, 0, 0.5, 0.3, 1.2, 1.0, 0.5, 0x6a4a58); b(f, 0, 1.2, 0.05, 1.0, 0.7, 0.06, 0x4a3a44); block(f, 0, 0.3, 0.5); break;
      case 'stall': b(f, 0, 0.45, 0.35, 1.4, 0.9, 0.6, 0x8a7a3a); b(f, 0, 1.7, 0.4, 1.6, 0.12, 0.9, d.colour); b(f, -0.7, 1.1, 0.7, 0.06, 1.3, 0.06, 0xb0a070); b(f, 0.7, 1.1, 0.7, 0.06, 1.3, 0.06, 0xb0a070); block(f, 0, 0.4, 0.6); break;
      case 'board': b(f, 0, 1.3, 0.06, 1.4, 1.1, 0.12, 0x24384c); u(f, 0, 1.3, 0.14, 1.2, 0.9, 0.02, lerp(0x37566e, d.colour, 0.3)); break;
      case 'bar': b(f, 0, 0.5, 0.4, 1.5, 1.0, 0.55, 0x7a4a5a); b(f, 0, 1.05, 0.4, 1.5, 0.08, 0.65, 0xc08aa0); b(f, 0, 0.3, 0.95, 0.3, 0.6, 0.3, 0x5a3a48); block(f, 0, 0.5, 0.65); break;
      case 'pad': b(f, 0, 0.5, 0.3, 1.0, 1.0, 0.6, 0x55606e); u(f, 0, 1.0, 0.31, 0.7, 0.04, 0.02, d.colour); block(f, 0, 0.3, 0.55); break; // a ground-support cabinet
      case 'frame': b(f, -0.5, 1.2, 0.1, 0.12, 2.4, 0.12, 0xc8d0e0); b(f, 0.5, 1.2, 0.1, 0.12, 2.4, 0.12, 0xc8d0e0); b(f, 0, 2.3, 0.1, 1.2, 0.12, 0.12, 0xc8d0e0); b(f, 0, 0.5 + jit, 0.55, 0.9, 0.5, 0.8, 0x5a6a80); block(f, 0, 0.5, 0.6); break;
      case 'tank': b(f, 0, 1.1, 0.45, 0.9, 2.2, 0.9, 0x7a6048); b(f, 0, 2.25, 0.45, 0.6, 0.12, 0.6, 0xffa060); u(f, 0, 1.4, 0.91, 0.5, 0.08, 0.02, 0xffa060); block(f, 0, 0.45, 0.6); break;
      case 'planter': b(f, 0, 0.3, 0.45, 1.0, 0.6, 0.9, 0x5a4636); b(f, 0, 0.85 + jit, 0.45, 0.7, 0.6 + jit, 0.7, 0x3f9a50); b(f, 0.15, 1.3 + jit, 0.45, 0.4, 0.5, 0.4, 0x4faa60); block(f, 0, 0.45, 0.55); break;
      default: b(f, 0, 0.45, 0.35, 1.4, 0.9, 0.6, 0x2a4a70); b(f, 0, 1.1, 0.25, 1.2, 0.5, 0.1, 0x16263a); u(f, 0, 1.12, 0.31, 1.0, 0.4, 0.02, d.colour); b(f, 0, 0.3, 1.05, 0.4, 0.6, 0.4, 0x30384a); block(f, 0, 0.35, 0.55); // console with a lit screen and a stool
    }
  });
  if (!mid) return;
  const f = mid.f;
  // Signature pieces.
  if (r.type === 'bridge' || r.type === 'cockpit') { // a forward viewport with stars, and the pilot's seat
    const len = (r.side === 'n' || r.side === 's' ? r.w : r.h) * m;
    u(f, 0, 1.55, 0.03, Math.min(len - 0.8, 4.5), 1.0, 0.02, 0x0a1224);
    for (let k = 0; k < 6; k++) u(f, ((h0 >> k) & 7) * 0.3 - 1, 1.2 + ((h0 >> (k + 3)) & 3) * 0.25, 0.05, 0.06, 0.06, 0.02, 0xffffff);
    const cx = (r.x + r.w / 2) * m, cz = (r.y + r.h / 2) * m, c: Frame = { ox: cx, oz: cz, ix: f.ix, iz: f.iz };
    b(c, 0, 0.35, 0, 0.7, 0.7, 0.7, 0x30384a); b(c, 0, 0.95, -0.4, 0.7, 1.0, 0.1, 0x30384a); obstacles.push({ x: cx, z: cz, r: 0.5 });
  }
  if (r.type === 'engineering' && r.w >= 4 && r.h >= 4) { // the reactor core, a column with glowing rings
    const cx = (r.x + Math.floor(r.w / 2) + 0.5) * m, cz = (r.y + Math.floor(r.h / 2) + 0.5) * m;
    pr.push(box(cx, 1.4, cz, 1.0, 2.8, 1.0, 0x39465c)); for (let k = 0; k < 3; k++) marks.push(box(cx, 0.6 + k * 0.8, cz, 1.08, 0.12, 1.08, 0xffb060)); obstacles.push({ x: cx, z: cz, r: 0.8 });
  }
  if (bay) { // crate stacks in rows with aisles, and floor markings at the hull door
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
      const dx = Math.abs(x - r.door.x), dy = Math.abs(y - r.door.y);
      if (r.type === 'cargo' || r.type === 'storage') {
        if (((x - r.x) & 1) === 0 || ((y - r.y) & 1) === 0 || dx <= 1 || (r.side !== 'bow' && r.side !== 'stern' && dy <= 2) || pointNearCell(l, r, x, y)) continue;
        const j = hash(`${r.id}#${x},${y}`), cx = (x + 0.5) * m, cz = (y + 0.5) * m, n = 1 + (j & 1), col = [0x8a6a30, 0x6a8aa0, 0xa05a3a][(j >> 2) % 3];
        for (let k = 0; k < n; k++) pr.push(box(cx, 0.4 + k * 0.8, cz, 1.2, 0.8, 1.2, k ? shade(col, 1.2) : col)); obstacles.push({ x: cx, z: cz, r: 0.85 });
      } else if (((x - r.x) % 3) === 1 && ((y - r.y) % 4) === 1 && dx > 1) { // a berth: painted outline of a landing pad
        const cx = (x + 0.5) * m, cz = (y + 0.5) * m;
        for (const [sx, sz, ox, oz] of [[1.8, 0.08, 0, -0.9], [1.8, 0.08, 0, 0.9], [0.08, 1.8, -0.9, 0], [0.08, 1.8, 0.9, 0]]) marks.push(box(cx + ox, 0.02, cz + oz, sx, 0.02, sz, 0xf0c020));
      }
    }
  }
}
const pointNearCell = (l: InteriorLayout, r: PlacedRoom, x: number, y: number): boolean => l.points.some(p => p.roomId === r.id && Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1);

/** The avatar: a body and a head, tinted by suit colour. Two meshes, shared by nothing else. */
export function buildAvatar(): THREE.Group {
  const a = new THREE.Group(), suit = new THREE.MeshLambertMaterial({ color: 0xe8a040 }), visor = new THREE.MeshLambertMaterial({ color: 0x9fd8ff, emissive: 0x335577 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 2, 8), suit); body.position.y = 0.65;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), visor); head.position.set(0.1, 1.45, 0);
  a.add(body, head); return a;
}
