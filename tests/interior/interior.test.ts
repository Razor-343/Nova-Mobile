// ISL-154: interior generator, avatar movement and scene lifetime (Addendum E8).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MODULES, MODULE, SHIPS } from '../../src/data';
import { generateInterior, isConnected, roomAtCell, inputOfShip, seedOf } from '../../src/interior/generate';
import { roomForModule, ROOMS } from '../../src/interior/rooms';
import { spawnAvatar, stepAvatar, clear } from '../../src/interior/avatar';
import { buildAvatar, buildInteriorScene } from '../../src/interior/scene';
import { releaseFlightInput } from '../../src/interior/controls';
import { disposeObject } from '../../src/render/dispose';

const fit = (ship: string, mods: string[]) => generateInterior(inputOfShip(ship, mods));

describe('interior generator', () => {
  it('is deterministic: same hull and fit give the identical layout, in any module order', () => {
    const s = SHIPS[3], mods = ['reactor1', 'pulse1', 'cargo1', 'cargo2', 'scanner1'];
    const a = fit(s.id, mods), b = fit(s.id, mods), c = fit(s.id, [...mods].reverse());
    expect(Array.from(b.walk)).toEqual(Array.from(a.walk)); expect(b.rooms).toEqual(a.rooms);
    expect(c.seed).toBe(a.seed); expect(Array.from(c.walk)).toEqual(Array.from(a.walk));
  });
  it('different fits give different seeds', () => { expect(seedOf({ id: 'x', sizeClass: 2, mods: ['cargo1'] })).not.toBe(seedOf({ id: 'x', sizeClass: 2, mods: ['cargo2'] })); });
  it('every module in the game maps to a room type that exists, and that room is in the layout', () => {
    for (const m of MODULES) {
      expect(ROOMS[roomForModule(m)], m.id).toBeTruthy();
      const l = generateInterior({ id: 'probe', sizeClass: 3, mods: [m.id] });
      expect(l.hostOf[0], m.id).toBeTruthy(); expect(l.rooms.some(r => r.id === l.hostOf[0]), m.id).toBe(true);
    }
  });
  it('a hull with every module family still gives every module a hosting room, even at the smallest size', () => {
    const one = new Map(MODULES.map(m => [m.fam, m.id])); const mods = [...one.values()];
    for (const cls of [1, 2, 3, 4, 5, 6]) { const l = generateInterior({ id: 'all', sizeClass: cls, mods }); expect(l.hostOf.every(h => l.rooms.some(r => r.id === h))).toBe(true); expect(isConnected(l)).toBe(true); }
  });
  it('cargo modules make cargo bays; cabins make quarters; bridge and engineering are always there', () => {
    const l = generateInterior({ id: 'h', sizeClass: 3, mods: ['cargo1', 'cargo2', 'cargo3', 'cabins1'] });
    const types = l.rooms.map(r => r.type); expect(types).toContain('cargo'); expect(types).toContain('quarters'); expect(types).toContain('bridge'); expect(types).toContain('engineering');
    expect(MODULE.cabins1 && roomForModule(MODULE.cabins1)).toBe('quarters');
  });
  it('cargo bays carry the volume of their fitted modules and are sized by it', () => {
    const bay = (mods: string[], cls = 3) => generateInterior({ id: 'v', sizeClass: cls, mods }).rooms.filter(r => r.type === 'cargo');
    const small = bay(['cargo1', 'cargo1']), big = bay(['cargo3', 'cargo3']);
    expect(small).toHaveLength(1); expect(big).toHaveLength(1);
    expect(big[0].volumeM3!).toBeGreaterThan(small[0].volumeM3!);
    expect(big[0].w * big[0].h).toBeGreaterThan(small[0].w * small[0].h);
    const two = bay(['cargo1', 'cargo2', 'cargo3', 'cargo1', 'cargo2'], 5); expect(two.length).toBeGreaterThan(1);
    const total = (b: typeof two) => b.reduce((n, r) => n + r.volumeM3!, 0);
    expect(total(two)).toBeGreaterThan(0); expect(bay(['cargo1', 'cargo2', 'cargo3', 'cargo1', 'cargo2'], 5).map(r => r.volumeM3)).toEqual(two.map(r => r.volumeM3));
  });
  it('roomAtCell filters by deck', () => {
    const l = generateInterior({ id: 'big', sizeClass: 6, mods: ['cargo1', 'cabins1', 'scanner1', 'pulse1', 'cargo2', 'cargo3'] });
    for (const r of l.rooms) { expect(roomAtCell(l, r.x, r.y, r.deck)?.id).toBe(r.id); if (l.decks === 1) expect(roomAtCell(l, r.x, r.y, 1)).toBeUndefined(); }
  });
  it('the layout is connected for every authored hull with its standard fit, and rooms never overlap', () => {
    for (const s of SHIPS) {
      const l = fit(s.id, s.stdModules ?? ['reactor1', 'pulse1']); expect(isConnected(l), s.id).toBe(true);
      for (const a of l.rooms) for (const b of l.rooms) if (a !== b) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${s.id} ${a.id}/${b.id}`).toBe(false);
    }
  });
  it('size follows the hull record: bigger size classes give a bigger interior', () => {
    const area = (cls: number) => generateInterior({ id: 'g', sizeClass: cls, mods: ['reactor1', 'cargo1', 'cabins1', 'pulse1'] }).walk.reduce((n, v) => n + v, 0);
    for (let c = 1; c < 6; c++) expect(area(c + 1)).toBeGreaterThanOrEqual(area(c));
    expect(area(6)).toBeGreaterThan(area(1));
    // A class the generator has never seen clamps rather than breaking.
    expect(isConnected(generateInterior({ id: 'g', sizeClass: 9, mods: [] }))).toBe(true);
  });
});

describe('avatar', () => {
  const l = fit(SHIPS[0].id, ['reactor1', 'cargo1']);
  it('spawns in a clear cell and walls stop it', () => {
    const a = spawnAvatar(l); expect(clear(l, a.x, a.z)).toBe(true);
    a.yaw = Math.PI / 2; for (let i = 0; i < 600; i++) stepAvatar(l, a, { move: 1, strafe: 0, rise: 0 }, 1 / 60, false); // walk toward +z until a wall
    expect(clear(l, a.x, a.z)).toBe(true);
  });
  it('zero-g keeps momentum and stays inside the walls and below the ceiling', () => {
    const a = spawnAvatar(l); a.yaw = 0; for (let i = 0; i < 60; i++) stepAvatar(l, a, { move: 1, strafe: 0, rise: 1 }, 1 / 60, true);
    const v = Math.hypot(a.vx, a.vz); expect(v).toBeGreaterThan(0.5);
    for (let i = 0; i < 20; i++) stepAvatar(l, a, { move: 0, strafe: 0, rise: 0 }, 1 / 60, true); expect(Math.hypot(a.vx, a.vz)).toBeGreaterThan(v * 0.7); // still drifting
    for (let i = 0; i < 1200; i++) stepAvatar(l, a, { move: 1, strafe: 0.3, rise: 1 }, 1 / 60, true);
    expect(clear(l, a.x, a.z)).toBe(true); expect(a.y).toBeLessThanOrEqual(2.2);
  });
  it('gravity mode stops dead when input stops', () => { const a = spawnAvatar(l); stepAvatar(l, a, { move: 1, strafe: 0, rise: 0 }, 1 / 60, false); stepAvatar(l, a, { move: 0, strafe: 0, rise: 0 }, 1 / 60, false); expect(a.vx).toBe(0); });
});

describe('interior scene', () => {
  it('uses a few draw calls and disposeObject releases every geometry and material', () => {
    const l = fit(SHIPS[5].id, ['reactor1', 'cargo1', 'cabins1', 'scanner1', 'pulse1']);
    const g = new THREE.Group(); g.add(buildInteriorScene(l), buildAvatar());
    const meshes: THREE.Mesh[] = []; g.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBeLessThanOrEqual(8);
    let disposed = 0; for (const m of meshes) { m.geometry.addEventListener('dispose', () => disposed++); (m.material as THREE.Material).addEventListener('dispose', () => disposed++); }
    disposeObject(g); expect(disposed).toBe(meshes.length * 2);
  });
});

describe('flight input handoff', () => {
  it('releases held flight keys and joystick values so a key released inside cannot stay latched', () => {
    const input = { jx: 0.5, jy: -1, jmag: 1, left: true, right: false, up: true, fire: true, fire2: true, touchAim: true, face: true };
    releaseFlightInput(input);
    expect(input).toEqual({ jx: 0, jy: 0, jmag: 0, left: false, right: false, up: false, fire: false, fire2: false, touchAim: false, face: true }); // face-target is a toggle and survives
  });
});
