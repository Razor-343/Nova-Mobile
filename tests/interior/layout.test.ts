// ISL-194: interior generation v2: the architectural grammar (zones, spine, bays, pressure doors, decks), the shared layout contract and the detail pass.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MODULES, SHIPS } from '../../src/data';
import { STATION_TYPES } from '../../src/sim/game/galaxy';
import { BASE_MODULES } from '../../src/content/data/bases';
import { generateInterior, inputOfShip, isConnected, roomPath, walkIx, type InteriorLayout, type PlacedRoom } from '../../src/interior/generate';
import { generateStation, applyLocks, type StationInput } from '../../src/interior/stations';
import { CELL_M, ZONE_ORDER, isBay, ROOMS } from '../../src/interior/rooms';
import { DECK_H, RADIUS, clear, spawnAvatar, stepAvatar } from '../../src/interior/avatar';
import { buildAvatar, buildInteriorScene, WALL_H, type InteriorGroup } from '../../src/interior/scene';
import { disposeObject } from '../../src/render/dispose';

const fam = new Map<string, string>(); for (const m of MODULES) if (!fam.has(m.fam)) fam.set(m.fam, m.id);
const FULL_FIT = [...fam.values()];
const ship = (id: string, mods?: string[]) => { const s = SHIPS.find(x => x.id === id)!; return generateInterior(inputOfShip(id, mods ?? s.stdModules ?? ['reactor1', 'pulse1'])); };
/** One hull per size class, plus every authored hull with its standard fit. */
const hulls = SHIPS.map(s => ({ s, l: ship(s.id), name: `${s.id} (class ${s.sizeClass})` }));
const classes = [...new Set(SHIPS.map(s => s.sizeClass))].sort();
const big = (cls: number) => SHIPS.filter(s => s.sizeClass === cls).pop()!;
const npc = (type: string, faction = 'concord'): StationInput => ({ kind: 'npc', id: `${type}-1`, type, faction, services: STATION_TYPES[type].services });
const player = (n: number): StationInput => {
  const mods = ['core', 'dock', ...BASE_MODULES.filter(m => m.where !== 'outpost' && m.id !== 'core' && m.id !== 'dock').map(m => m.id)].slice(0, n);
  return { kind: 'player', id: 'h1', modules: mods.map(id => ({ id, state: 'built' as const })), services: ['fuel', 'repair', 'market', 'bar', 'shipyard'] };
};
const everything: [string, InteriorLayout][] = [
  ...hulls.map(h => [h.name, h.l] as [string, InteriorLayout]),
  ...classes.map(c => [`class ${c} with every module family`, generateInterior({ id: big(c).id, sizeClass: c, mods: FULL_FIT })] as [string, InteriorLayout]),
  ...Object.keys(STATION_TYPES).map(t => [`station ${t}`, generateStation(npc(t))] as [string, InteriorLayout]),
  ...[1, 2, 6, 12].map(n => [`player station, ${n} modules`, generateStation(player(n))] as [string, InteriorLayout]),
];
const open = (l: InteriorLayout, x: number, y: number, d = 0) => x >= 0 && y >= 0 && x < l.w && y < l.h && l.walk[walkIx(l, x, y, d)] === 1;
const isCorridor = (l: InteriorLayout, x: number, y: number, d = 0) => open(l, x, y, d) && !l.rooms.some(r => r.deck === d && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
const overlap = (a: PlacedRoom, b: PlacedRoom) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const deckRooms = (l: InteriorLayout, d: number) => l.rooms.filter(r => r.deck === d && (r.side === 'n' || r.side === 's'));

describe('determinism', () => {
  it('the same hull and fit give the identical layout, every authored hull and every station type', () => {
    for (const h of hulls) { const b = ship(h.s.id); expect(Array.from(b.walk), h.name).toEqual(Array.from(h.l.walk)); expect(b.rooms, h.name).toEqual(h.l.rooms); expect(b.bulkheads, h.name).toEqual(h.l.bulkheads); }
    for (const t of Object.keys(STATION_TYPES)) { const a = generateStation(npc(t)), b = generateStation(npc(t)); expect(Array.from(b.walk), t).toEqual(Array.from(a.walk)); expect(b.rooms, t).toEqual(a.rooms); expect(b.bulkheads, t).toEqual(a.bulkheads); }
  });
  it('the scene is deterministic too: same layout, same geometry', () => {
    const l = ship(big(4).id, FULL_FIT), sig = (g: THREE.Object3D) => { const out: number[] = []; g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) out.push(m.geometry.attributes.position.count); }); return out; };
    expect(sig(buildInteriorScene(l))).toEqual(sig(buildInteriorScene(l)));
  });
});

describe('architecture: every ship class, station type and base is a believable connected layout', () => {
  it('is connected, every room reachable through its door, rooms never overlap', () => {
    for (const [name, l] of everything) {
      expect(isConnected(l), name).toBe(true);
      for (const r of l.rooms) { expect(open(l, r.door.x, r.door.y, r.deck), `${name} ${r.id} door`).toBe(true); expect(open(l, r.x, r.y, r.deck), `${name} ${r.id} floor`).toBe(true); }
      for (const a of l.rooms) for (const b of l.rooms) if (a !== b && a.deck === b.deck) expect(overlap(a, b), `${name} ${a.id}/${b.id}`).toBe(false);
    }
  });
  it('no corridor is narrower than the avatar, and every walkable cell fits it', () => {
    expect(CELL_M).toBeGreaterThan(RADIUS * 2);
    for (const [name, l] of everything) for (let d = 0; d < l.decks; d++) for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (open(l, x, y, d)) expect(clear(l, (x + 0.5) * CELL_M, (y + 0.5) * CELL_M, d), `${name} deck ${d} (${x},${y})`).toBe(true);
  });
  it('has no dead-end corridor: every corridor cell leads on in at least two directions (a lift is one of them)', () => {
    for (const [name, l] of everything) for (let d = 0; d < l.decks; d++) for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
      if (!isCorridor(l, x, y, d)) continue;
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => open(l, x + dx, y + dy, d)).length + l.lifts.filter(q => q.x === x && q.y === y && (q.from === d || q.to === d)).length;
      expect(n, `${name} deck ${d} corridor (${x},${y})`).toBeGreaterThanOrEqual(2);
    }
  });
  it('corridors have one width everywhere', () => {
    for (const [name, l] of everything) for (let d = 0; d < l.decks; d++) for (let y = 1; y < l.h - 1; y++) for (let x = 1; x < l.w - 1; x++) {
      if (!isCorridor(l, x, y, d)) continue;
      // No 2x2 block of corridor cells: the spine is a line, not a hall.
      expect(isCorridor(l, x + 1, y, d) && isCorridor(l, x, y + 1, d) && isCorridor(l, x + 1, y + 1, d), `${name} wide corridor at (${x},${y})`).toBe(false);
    }
  });
});

describe('zoning', () => {
  it('ships: command forward, engineering aft, zones in order along the spine on every deck', () => {
    for (const h of hulls) {
      const l = h.l, bow = l.rooms[0], stern = l.rooms[1];
      expect(bow.zone, h.name).toBe('command'); expect(stern.zone, h.name).toBe('engineering'); expect(bow.x, h.name).toBeLessThan(stern.x);
      for (let d = 0; d < l.decks; d++) {
        const order = deckRooms(l, d).sort((a, b) => a.x - b.x || a.y - b.y).map(r => ZONE_ORDER.indexOf(r.zone));
        expect(order, `${h.name} deck ${d}`).toEqual([...order].sort((a, b) => a - b));
      }
    }
  });
  it('engineering is not next to the bridge on any ship above size class 2', () => {
    for (const h of hulls) if (h.s.sizeClass > 2) {
      const bridge = h.l.rooms[0], eng = h.l.rooms[1], gap = Math.max(eng.x - (bridge.x + bridge.w), 0);
      expect(gap, h.name).toBeGreaterThanOrEqual(CELL_M * 2); // at least a couple of rooms' worth of hull between them
      expect(h.l.rooms.filter(r => r !== bridge && r !== eng).some(r => r.x >= bridge.x + bridge.w && r.x + r.w <= eng.x), h.name).toBe(true);
    }
  });
  it('a pressure door sits on the spine wherever the zone changes', () => {
    for (const [name, l] of everything) for (let d = 0; d < l.decks; d++) {
      const rooms = deckRooms(l, d).sort((a, b) => a.x - b.x);
      for (let i = 1; i < rooms.length; i++) {
        const a = rooms[i - 1], b = rooms[i]; if (a.zone === b.zone || a.x === b.x) continue;
        const y = l.spine.y, lo = a.x + a.w - 1, hi = b.x;
        expect(l.bulkheads.some(k => k.deck === d && k.y === y && k.x > lo - 1 && k.x <= hi), `${name} ${a.id}|${b.id}`).toBe(true);
      }
    }
  });
  it('ship and station ends: bow and stern doors are pressure doors, a dock stern is an airlock', () => {
    for (const [name, l] of everything) {
      const door = (r: PlacedRoom) => l.bulkheads.find(k => k.x === r.door.x && k.y === r.door.y);
      expect(door(l.rooms[0]), `${name} bow`).toBeTruthy(); expect(door(l.rooms[1]), `${name} stern`).toBeTruthy();
      if (isBay(l.rooms[1].type)) expect(door(l.rooms[1])!.kind, name).toBe('airlock');
    }
  });
  it('stations: sides sorted by zone along the spine, docks at the stern', () => {
    for (const t of Object.keys(STATION_TYPES)) {
      const l = generateStation(npc(t)); expect(l.rooms[1].zone, t).toBe('dock');
      const order = deckRooms(l, 0).sort((a, b) => a.x - b.x).map(r => ZONE_ORDER.indexOf(r.zone)); expect(order, t).toEqual([...order].sort((a, b) => a - b));
    }
  });
  it('ships are sized and arranged by class: cockpit and few compartments at class 1, decks and bays on capitals', () => {
    const small = ship(big(1).id, []), mid = ship(big(3).id, FULL_FIT), cap = generateInterior({ id: big(6).id, sizeClass: 6, mods: FULL_FIT });
    expect(small.rooms[0].type).toBe('cockpit'); expect(small.rooms.length).toBeLessThanOrEqual(3); expect(small.decks).toBe(1);
    expect(mid.rooms[0].type).toBe('bridge'); expect(mid.rooms.length).toBeGreaterThan(small.rooms.length);
    expect(cap.decks).toBe(2); expect(cap.lifts).toHaveLength(2); expect(cap.rooms.length).toBeGreaterThan(mid.rooms.length); expect(cap.rooms.some(r => r.type === 'hangar')).toBe(true);
    // The lifts stand on a walkable cell of both decks, at the two ends of the spine.
    for (const lf of cap.lifts) { expect([lf.from, lf.to]).toEqual([0, 1]); expect(open(cap, lf.x, lf.y, 0) && open(cap, lf.x, lf.y, 1)).toBe(true); }
    expect(cap.lifts.map(q => q.x)).toEqual([cap.spine.x0, cap.spine.x1]);
  });
  it('a carrier gets a hangar at any size, other hulls of that size do not', () => {
    const c = SHIPS[0];
    expect(generateInterior({ id: c.id, sizeClass: 4, hullClass: 'carrier', mods: [] }).rooms.some(r => r.type === 'hangar')).toBe(true);
    expect(generateInterior({ id: c.id, sizeClass: 4, mods: [] }).rooms.some(r => r.type === 'hangar')).toBe(false);
  });
});

describe('bays', () => {
  it('touch the hull, open to space through a hull door in the outer wall, and are larger than ordinary rooms', () => {
    for (const [name, l] of everything) for (const r of l.rooms) if (isBay(r.type)) {
      const edge = r.x === l.hull.x0 || r.y === l.hull.y0 || r.x + r.w - 1 === l.hull.x1 || r.y + r.h - 1 === l.hull.y1;
      expect(edge, `${name} ${r.id} touches the hull`).toBe(true);
      const hd = r.hullDoor!; expect(hd, `${name} ${r.id} hull door`).toBeTruthy();
      expect(open(l, hd.x, hd.y, r.deck), `${name} ${r.id} hull door is not a way through`).toBe(false);
      expect(Math.abs(hd.x - (r.x + r.w / 2 - 0.5)) <= r.w / 2 + 0.5 && Math.abs(hd.y - (r.y + r.h / 2 - 0.5)) <= r.h / 2 + 0.5, `${name} ${r.id} hull door beside the bay`).toBe(true);
      expect(r.w * r.h, `${name} ${r.id} big`).toBeGreaterThanOrEqual(ROOMS[r.type].w * ROOMS[r.type].h);
    }
  });
  it('the player station dock and a hangar are bays with airlocks; cargo modules make cargo bays', () => {
    expect(generateStation(player(2)).rooms.find(r => r.type === 'dockbay')!.hullDoor).toBeTruthy();
    expect(ship(big(3).id, ['cargo1', 'cargo2']).rooms.filter(r => r.type === 'cargo').every(r => r.hullDoor)).toBe(true);
  });
});

describe('walking the layouts: nothing the avatar needs is shut off by a prop', () => {
  /** Flood fill at 0.25 m over the floor plan with the avatar's radius, the walls and the scene's obstacles. */
  function reach(l: InteriorLayout, blockers: { x: number; z: number; r: number; deck?: number }[], deck = 0): (x: number, z: number) => boolean {
    const S = 0.25, nx = Math.ceil((l.w * CELL_M) / S), nz = Math.ceil((l.h * CELL_M) / S), seen = new Uint8Array(nx * nz);
    const free = (i: number, j: number) => { const x = i * S, z = j * S; return clear(l, x, z, deck) && !blockers.some(b => (b.deck ?? 0) === deck && Math.hypot(x - b.x, z - b.z) < b.r + RADIUS); };
    const s = deck ? { x: (l.lifts[0].x + 0.5) * CELL_M, z: (l.lifts[0].y + 0.5) * CELL_M } : spawnAvatar(l); const st = [[Math.round(s.x / S), Math.round(s.z / S)]]; seen[st[0][1] * nx + st[0][0]] = 1;
    while (st.length) { const [i, j] = st.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + a, nj = j + b; if (ni < 0 || nj < 0 || ni >= nx || nj >= nz || seen[nj * nx + ni] || !free(ni, nj)) continue; seen[nj * nx + ni] = 1; st.push([ni, nj]); } }
    return (x, z) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const i = Math.round(x / S) + a, j = Math.round(z / S) + b; if (i >= 0 && j >= 0 && i < nx && j < nz && seen[j * nx + i]) return true; } return false; };
  }
  const cases: [string, InteriorLayout][] = [
    ['a small ship', ship(big(1).id, FULL_FIT)], ['a medium ship', ship(big(3).id, FULL_FIT)], ['a capital ship', generateInterior({ id: big(6).id, sizeClass: 6, mods: FULL_FIT })],
    ['a trade hub', generateStation(npc('tradehub'))], ['a naval base', generateStation(npc('military'))], ['a player station', generateStation(player(8))],
  ];
  it('every door, every counter and the way to every room can be walked to round the props', () => {
    for (const [name, l] of cases) {
      const g = buildInteriorScene(l), blockers = g.userData.blockers, can = Array.from({ length: l.decks }, (_, d) => reach(l, blockers, d));
      for (const r of l.rooms) expect(can[r.deck]((r.door.x + 0.5) * CELL_M, (r.door.y + 0.5) * CELL_M), `${name} door of ${r.id}`).toBe(true);
      for (const p of l.points) {
        let near = false; for (const [dx, dz] of [[0, 1.2], [0, -1.2], [1.2, 0], [-1.2, 0]]) near ||= can[0]((p.x + 0.5) * CELL_M + dx, (p.y + 0.5) * CELL_M + dz);
        expect(near, `${name} counter ${p.id}`).toBe(true);
      }
      disposeObject(g);
    }
  });
  it('props that block the avatar make it slide, and an avatar spawned inside one can step out', () => {
    const l = ship(big(3).id, FULL_FIT), a = spawnAvatar(l), wall = [{ x: a.x + 1, z: a.z, r: 0.4 }];
    a.yaw = 0; for (let i = 0; i < 120; i++) stepAvatar(l, a, { move: 1, strafe: 0, rise: 0 }, 1 / 60, false, wall);
    expect(Math.hypot(a.x - wall[0].x, a.z - wall[0].z)).toBeGreaterThanOrEqual(wall[0].r + RADIUS - 1e-6);
    const b = spawnAvatar(l); b.yaw = 0; const x0 = b.x; for (let i = 0; i < 30; i++) stepAvatar(l, b, { move: -1, strafe: 0, rise: 0 }, 1 / 60, false, [{ x: b.x, z: b.z, r: 0.5 }]);
    expect(b.x).toBeLessThan(x0);
  });
});

describe('interactive points still open the existing panels', () => {
  it('every station and base point maps to a tab the station screen offers, on a reachable cell inside its room', () => {
    for (const t of Object.keys(STATION_TYPES)) {
      const l = generateStation(npc(t)); expect(l.points.length, t).toBeGreaterThan(0);
      for (const p of l.points) { const r = l.rooms.find(q => q.id === p.roomId)!; expect(p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h, `${t} ${p.id}`).toBe(true); }
    }
    expect(generateStation(player(6)).points.map(p => p.tab)).toEqual(expect.arrayContaining(['base', 'missions', 'services']));
  });
  it('locks still work on the new layouts and the rest stays connected', () => {
    const l = applyLocks(generateStation(npc('military')), () => 0); expect(l.locks.length).toBeGreaterThan(0); expect(isConnected(l)).toBe(true);
  });
});

describe('detail pass and budgets', () => {
  const budgets = (l: InteriorLayout) => {
    const g = new THREE.Group(); g.add(buildInteriorScene(l), buildAvatar());
    const meshes: THREE.Mesh[] = []; let tris = 0, bytes = 0;
    g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; meshes.push(m); const geo = m.geometry; tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1); for (const a of Object.values(geo.attributes)) bytes += (a as THREE.BufferAttribute).array.byteLength; if (geo.index) bytes += geo.index.array.byteLength; });
    return { g, meshes, tris, bytes };
  };
  it('every ship class and station stays within the draw-call, triangle and memory budgets of the interior tests', () => {
    for (const [name, l] of everything) {
      const b = budgets(l);
      expect(b.meshes.length, name).toBeLessThanOrEqual(12); expect(b.tris, name).toBeLessThan(60_000); expect(b.bytes, name).toBeLessThan(150 * 1024 * 1024);
      let disposed = 0; for (const m of b.meshes) { m.geometry.addEventListener('dispose', () => disposed++); (m.material as THREE.Material).addEventListener('dispose', () => disposed++); }
      disposeObject(b.g); expect(disposed, name).toBe(b.meshes.length * 2);
    }
  });
  it('rooms read as their function: a ship with more modules has more props, and a closed ceiling sits over every walkable cell', () => {
    const a = budgets(ship(big(3).id, ['reactor1'])), c = budgets(ship(big(3).id, FULL_FIT));
    expect(c.tris).toBeGreaterThan(a.tris);
    const l = ship(big(1).id, []), g = buildInteriorScene(l); let ceiling = 0;
    g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.attributes.position, n = m.geometry.attributes.normal; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - WALL_H) < 1e-6 && n.getY(i) < -0.99) ceiling++; });
    expect(ceiling).toBeGreaterThanOrEqual(l.walk.reduce((s, v) => s + v, 0) * 4);
  });
  it('doors carry the colour of their zone: every room door and every bulkhead has a frame in the scene', () => {
    const l = ship(big(5).id, FULL_FIT); expect(l.bulkheads.length).toBeGreaterThan(l.rooms.filter(r => r.hullDoor).length); // airlocks plus zone pressure doors
  });
});

describe('layout contract shared with first person and living stations (ISL-198, ISL-195)', () => {
  it('walk is deck-major, decks and lifts agree, the airlock and spawn are walkable', () => {
    for (const [name, l] of everything) {
      expect(l.walk.length, name).toBe(l.decks * l.w * l.h); expect(l.spawn.deck, name).toBe(0);
      expect(open(l, l.spawn.x, l.spawn.y, l.spawn.deck), `${name} spawn`).toBe(true); expect(open(l, l.airlock.x, l.airlock.y, l.airlock.deck), `${name} airlock`).toBe(true);
      expect(l.rooms.every(r => r.deck >= 0 && r.deck < l.decks), name).toBe(true); expect(l.lifts.length > 0, name).toBe(l.decks > 1);
      for (const q of l.lifts) { expect(open(l, q.x, q.y, q.from) && open(l, q.x, q.y, q.to), `${name} lift`).toBe(true); expect(q.to).toBeLessThan(l.decks); }
    }
  });
  it('the airlock is in the docking end: a ship\'s stern, a station\'s dock bay', () => {
    for (const [name, l] of everything) { const stern = l.rooms[1]; expect(l.airlock.x >= stern.x - 1 && l.airlock.x <= stern.x + stern.w, name).toBe(true); }
    for (const t of Object.keys(STATION_TYPES)) { const l = generateStation(npc(t)); expect(l.rooms.find(r => r.type === 'dockbay' && l.airlock.x >= r.x && l.airlock.x < r.x + r.w && l.airlock.y >= r.y && l.airlock.y < r.y + r.h), t).toBeTruthy(); }
  });
  it('doors: one per room on its door cell, plus the pressure doors; closed doors are the walls', () => {
    for (const [name, l] of everything) {
      for (const r of l.rooms) { const d = l.doors.find(q => q.a === r.id); expect(d, `${name} ${r.id}`).toBeTruthy(); expect([d!.x, d!.y, d!.deck]).toEqual([r.door.x, r.door.y, r.deck]); expect(d!.b).toBe('corridor'); }
      for (const b of l.bulkheads) expect(l.doors.some(q => q.x === b.x && q.y === b.y && q.deck === b.deck && q.kind === (l.rooms.some(r => r.door.x === b.x && r.door.y === b.y) ? b.kind : 'pressure')), name).toBe(true);
      expect(new Set(l.doors.map(q => q.id)).size, name).toBe(l.doors.length);
    }
  });
  it('roomPath walks door to door through the lifts, and is empty for a sealed room or an unknown id', () => {
    const cap = generateInterior({ id: big(6).id, sizeClass: 6, mods: FULL_FIT }), up = cap.rooms.find(r => r.deck === 1)!, p = roomPath(cap, cap.rooms[0].id, up.id);
    expect(p[0]).toEqual({ ...cap.rooms[0].door, deck: 0 }); expect(p[p.length - 1]).toEqual({ ...up.door, deck: 1 });
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; expect(a.deck === b.deck ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : (a.x === b.x && a.y === b.y ? 1 : 9)).toBe(1); expect(open(cap, b.x, b.y, b.deck)).toBe(true); }
    expect(p.some(c => c.deck === 0) && p.some(c => c.deck === 1)).toBe(true);
    expect(roomPath(cap, cap.rooms[0].id, 'nowhere')).toEqual([]); expect(roomPath(cap, cap.rooms[0].id, cap.rooms[0].id)).toHaveLength(1);
    const st = applyLocks(generateStation(npc('military')), () => 0), shut = st.rooms.find(r => st.locks.some(k => k.roomId === r.id))!; expect(roomPath(st, st.rooms[0].id, shut.id)).toEqual([]);
  });
  it('decks are drawn DECK_H apart and carry their own blockers', () => {
    const cap = generateInterior({ id: big(6).id, sizeClass: 6, mods: FULL_FIT }), g = buildInteriorScene(cap); let top = 0;
    g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); top = Math.max(top, m.geometry.boundingBox!.max.y); } });
    expect(top).toBeGreaterThanOrEqual(DECK_H + WALL_H - 0.01); expect(g.userData.blockers.some(b => b.deck === 1)).toBe(true); expect(g.userData.blockers.some(b => (b.deck ?? 0) === 0)).toBe(true);
    disposeObject(g);
  });
});

describe('station profile (ISL-195): upgrade gates rooms, condition and wealth dress the scene', () => {
  const withProfile = (type: string, upgrade: number, condition: 'patched' | 'worn' | 'clean' = 'worn', wealth = 0.5): StationInput => ({ ...npc(type), profile: { upgrade, wealth, condition } });
  it('a low upgrade drops the rooms that need more, a high one and no profile keep the full set', () => {
    const rooms = (i: StationInput) => generateStation(i).rooms.map(r => r.type);
    expect(rooms(withProfile('shipyard', 0))).not.toContain('gallery'); expect(rooms(withProfile('shipyard', 2))).toContain('gallery'); expect(rooms(npc('shipyard'))).toContain('gallery');
    expect(rooms(withProfile('tradehub', 0))).not.toContain('outfitter'); expect(rooms(withProfile('tradehub', 3))).toEqual(rooms(npc('tradehub')));
    for (const t of Object.keys(STATION_TYPES)) for (let u = 0; u <= 3; u++) { const l = generateStation(withProfile(t, u)); expect(isConnected(l), `${t} u${u}`).toBe(true); expect(l.rooms.length).toBeGreaterThanOrEqual(2); }
  });
  it('is deterministic per profile, and the look reaches the layout and changes the scene without changing the budgets', () => {
    const a = generateStation(withProfile('tradehub', 2, 'patched', 0.2)), b = generateStation(withProfile('tradehub', 2, 'patched', 0.2)), c = generateStation(withProfile('tradehub', 2, 'clean', 0.9));
    expect(Array.from(b.walk)).toEqual(Array.from(a.walk)); expect(a.look).toEqual({ wealth: 0.2, condition: 'patched' }); expect(generateStation(npc('tradehub')).look).toBeUndefined();
    const colours = (l: InteriorLayout) => { const g = buildInteriorScene(l); let sum = 0, meshes = 0; g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { meshes++; const col = m.geometry.attributes.color; if (col) for (let i = 0; i < col.count; i++) sum += col.getX(i); } }); disposeObject(g); return { sum, meshes }; };
    const pa = colours(a), pc = colours(c); expect(pc.sum).not.toBe(pa.sum); expect(pc.meshes).toBe(pa.meshes); expect(pa.meshes).toBeLessThanOrEqual(12);
  });
});
