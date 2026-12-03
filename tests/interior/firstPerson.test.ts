// ISL-198: first-person interiors: look basis and 6-DOF float, the reticle pick (aim.ts), decks and lifts, the view's camera modes, and the view setting.
import { describe, it, expect } from 'vitest';
import { STATION_TYPES } from '../../src/sim/game/galaxy';
import { generateStation, applyLocks, type StationInput } from '../../src/interior/stations';
import { generateInterior, type InteriorLayout } from '../../src/interior/generate';
import { CELL_M } from '../../src/interior/rooms';
import { DECK_H, EYE_H, PITCH_MAX, eyeOf, lookBasis, spawnAvatar, stepAvatar, takeLift, turnLook, walkCell, clear } from '../../src/interior/avatar';
import { aimAt, airlockOf, lineOfSight, nearestTarget, targetsOf } from '../../src/interior/aim';
import { InteriorView } from '../../src/interior/view';
import { VIEW_MODE_KEY, getViewMode, initViewMode, setViewMode } from '../../src/interior/viewMode';

const npc = (type: string): StationInput => ({ kind: 'npc', id: `${type}-1`, type, faction: 'concord', services: STATION_TYPES[type].services });
const station = (type = 'tradehub') => applyLocks(generateStation(npc(type)), () => 100);
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A standing spot inside the point's room, one cell from it, and the yaw/pitch from there to the kiosk top. */
function facing(l: InteriorLayout, p: { x: number; y: number }) {
  const cy = walkCell(l, p.x, p.y + 1) ? p.y + 1 : p.y - 1;
  const x = (p.x + 0.5) * CELL_M, z = (cy + 0.5) * CELL_M, tz = (p.y + 0.5) * CELL_M;
  return { x, z, yaw: Math.atan2(tz - z, 0), pitch: Math.atan2(1.2 - EYE_H, Math.abs(tz - z)) };
}
/** Two stacked 6x3 decks joined by a ladder at (4, 1); deck 1 has a wall at (2, 1). */
function twoDecks(): InteriorLayout {
  const w = 6, h = 3, walk = new Uint8Array(w * h * 2);
  for (let d = 0; d < 2; d++) for (let y = 1; y < 2; y++) for (let x = 1; x < 5; x++) walk[d * w * h + y * w + x] = 1;
  walk[w * h + 1 * w + 2] = 0;
  return { seed: 't', sizeClass: 1, w, h, walk, rooms: [], spine: { x0: 1, x1: 4, y: 1 }, hostOf: [], spawn: { x: 1, y: 1 }, kind: 'ship', points: [], npcs: [], locks: [],
    decks: 2, lifts: [{ x: 4, y: 1, from: 0, to: 1, kind: 'ladder' }] } as InteriorLayout;
}

describe('first-person look', () => {
  it('the look basis is orthonormal, forward follows yaw and pitch, and roll turns up about forward', () => {
    for (const [yaw, pitch, roll] of [[0, 0, 0], [1.1, 0.4, 0], [-2, -0.9, 0.7], [3, 1.3, -2.5]]) {
      const b = lookBasis(yaw, pitch, roll);
      for (const v of [b.f, b.r, b.u]) expect(Math.hypot(...v)).toBeCloseTo(1, 6);
      expect(dot(b.f, b.r)).toBeCloseTo(0, 6); expect(dot(b.f, b.u)).toBeCloseTo(0, 6); expect(dot(b.r, b.u)).toBeCloseTo(0, 6);
    }
    const level = lookBasis(0, 0, 0); expect(level.f).toEqual([1, 0, 0]); expect(level.u[1]).toBeCloseTo(1); expect(level.r[2]).toBeCloseTo(1);
    const rolled = lookBasis(0, 0, Math.PI / 2); expect(rolled.f[0]).toBeCloseTo(1); expect(rolled.u[1]).toBeCloseTo(0); expect(Math.abs(rolled.u[2])).toBeCloseTo(1);
  });
  it('dragging turns the view, pitch stops short of straight up or down, and with roll the drag follows the tilted screen', () => {
    const a = spawnAvatar(station()); a.yaw = 0;
    turnLook(a, 0.3, 0, false); expect(a.yaw).toBeCloseTo(0.3);
    turnLook(a, 0, -10, false); expect(a.pitch).toBe(PITCH_MAX); turnLook(a, 0, 10, false); expect(a.pitch).toBe(-PITCH_MAX);
    a.pitch = 0; a.yaw = 0; a.roll = Math.PI / 2; turnLook(a, 0.2, 0, true); // screen-right on a sideways head is world-down
    expect(a.yaw).toBeCloseTo(0, 6); expect(a.pitch).toBeCloseTo(-0.2);
    a.roll = Math.PI / 2; a.pitch = 0; turnLook(a, 0.2, 0, false); expect(a.yaw).toBeCloseTo(0.2); // walking ignores roll
  });
  it('zero-g in first person floats where you look (6-DOF); walking ignores pitch and levels the roll', () => {
    const l = generateInterior({ id: 'hauler', sizeClass: 3, mods: [] });
    const a = spawnAvatar(l); a.y = 1; a.pitch = 0.8; a.yaw = 0;
    for (let i = 0; i < 20; i++) stepAvatar(l, a, { move: 1, strafe: 0, rise: 0 }, 1 / 60, true, true);
    expect(a.vy).toBeGreaterThan(0.1); expect(a.vx).toBeGreaterThan(0.1);
    const b = spawnAvatar(l); b.y = 1; b.roll = Math.PI / 2; // rolled onto your side, "rise" pushes sideways, not up
    for (let i = 0; i < 20; i++) stepAvatar(l, b, { move: 0, strafe: 0, rise: 1 }, 1 / 60, true, true);
    expect(Math.abs(b.vy)).toBeLessThan(0.01); expect(Math.abs(b.vz)).toBeGreaterThan(0.1);
    const third = spawnAvatar(l); third.y = 1; third.pitch = 0.8;
    for (let i = 0; i < 20; i++) stepAvatar(l, third, { move: 1, strafe: 0, rise: 0 }, 1 / 60, true, false);
    expect(third.vy).toBe(0); // third person: forward stays level
    const walk = spawnAvatar(l); walk.pitch = 1; walk.roll = 0.5; stepAvatar(l, walk, { move: 1, strafe: 0, rise: 1 }, 1 / 60, false, true);
    expect(walk.y).toBe(0); expect(walk.roll).toBe(0);
  });
  it('the eye sits at standing height walking and follows the float height in zero-g, on the right deck', () => {
    const a = spawnAvatar(station()); expect(eyeOf(a, false).y).toBe(EYE_H);
    a.y = 2.2; expect(eyeOf(a, true).y).toBeLessThan(2.4); a.y = 0; expect(eyeOf(a, true).y).toBeGreaterThan(0.3);
    a.deck = 1; expect(eyeOf(a, false).y).toBe(DECK_H + EYE_H);
  });
});

describe('reticle targets', () => {
  it('looking at a counter picks it; looking away, or from too far, picks nothing', () => {
    const l = station(), ts = targetsOf(l, false);
    for (const p of l.points) {
      const f = facing(l, p), a = { ...spawnAvatar(l), ...f }, b = lookBasis(a.yaw, a.pitch, 0);
      expect(aimAt(ts, l, eyeOf(a, false), b.f, 0)?.id).toBe(p.id);
      const away = lookBasis(a.yaw + Math.PI, 0, 0); expect(aimAt(ts, l, eyeOf(a, false), away.f, 0)?.id).not.toBe(p.id);
      expect(aimAt(ts, l, eyeOf(a, false), b.f, 0, 0.5)).toBeNull();
    }
  });
  it('a wall between the eye and a counter blocks the pick', () => {
    const l = station(), p = l.points.find(q => { const r = l.rooms.find(x => x.id === q.roomId)!; return r.door.y !== l.spine.y; })!;
    // Stand in the spine below the room and look straight at the counter through the room's wall.
    const x = (p.x + 0.5) * CELL_M, z = (l.spine.y + 0.5) * CELL_M, tz = (p.y + 0.5) * CELL_M;
    expect(lineOfSight(l, 0, x + 0.9 * CELL_M, z, x, tz)).toBe(false);
    const eye = { x: x + 0.9 * CELL_M, y: EYE_H, z }, d = [x - eye.x, 1.2 - EYE_H, tz - z], n = Math.hypot(...d);
    expect(aimAt(targetsOf(l, false), l, eye, [d[0] / n, d[1] / n, d[2] / n], 0, 99)).toBeNull();
  });
  it('the airlock is a target only when docked, and defaults to the dock end of the spine', () => {
    const l = generateInterior({ id: 'frigate', sizeClass: 2, mods: [] });
    expect(targetsOf(l, false).some(t => t.kind === 'airlock')).toBe(false);
    expect(airlockOf(l)).toEqual({ x: l.spine.x1, y: l.spine.y, deck: 0 });
    const lock = targetsOf(l, true).find(t => t.kind === 'airlock')!;
    expect(nearestTarget(targetsOf(l, true), lock.x, lock.z, 0)?.kind).toBe('airlock');
    expect(airlockOf({ ...l, airlock: { x: 3, y: 2, deck: 1 } } as InteriorLayout)).toEqual({ x: 3, y: 2, deck: 1 });
  });
});

describe('decks and lifts', () => {
  it('each deck has its own walls, and a ladder moves the avatar between decks only where the far end is clear', () => {
    const l = twoDecks(), a = spawnAvatar(l);
    expect(clear(l, (2 + 0.5) * CELL_M, 1.5 * CELL_M, 0)).toBe(true); expect(walkCell(l, 2, 1, 1)).toBe(false);
    expect(takeLift(l, a)).toBe(false); // not on the ladder
    a.x = 4.5 * CELL_M; expect(takeLift(l, a)).toBe(true); expect(a.deck).toBe(1);
    a.x = 1.5 * CELL_M; a.yaw = 0; for (let i = 0; i < 60; i++) stepAvatar(l, a, { move: 1, strafe: 0, rise: 0 }, 1 / 60, false);
    expect(a.x).toBeLessThan(2 * CELL_M); // the deck-1 wall at x = 2 stops it
    a.x = 4.5 * CELL_M; expect(takeLift(l, a)).toBe(true); expect(a.deck).toBe(0);
    const ts = targetsOf(l, false); expect(ts.filter(t => t.kind === 'lift').map(t => t.deck)).toEqual([0, 1]);
  });
  it('the view climbs a ladder it looks at and reports rooms by deck', () => {
    const v = new InteriorView(twoDecks(), false, { mode: 'first' });
    v.avatar.x = 3.5 * CELL_M; v.avatar.z = 1.5 * CELL_M; v.avatar.yaw = 0; v.avatar.pitch = -Math.atan2(EYE_H - 0.9, 2 * CELL_M - CELL_M); v.update(0);
    expect(v.aimed()?.kind).toBe('lift'); expect(v.climb()).toBe(false); // still a cell away
    v.avatar.x = 4.5 * CELL_M; expect(v.climb()).toBe(true); expect(v.avatar.deck).toBe(1);
    v.update(1 / 60); expect(v.camera.position.y).toBeCloseTo(DECK_H + EYE_H);
    v.dispose();
  });
});

describe('interior view modes', () => {
  it('first person puts the camera at the eye, hides the body and picks what the reticle rests on; third person orbits the visible body', () => {
    const l = station(), p = l.points[0], f = facing(l, p);
    const fp = new InteriorView(l, false, { mode: 'first' });
    Object.assign(fp.avatar, f); fp.update(0);
    expect(fp.camera.position.x).toBeCloseTo(f.x); expect(fp.camera.position.y).toBeCloseTo(EYE_H); expect(fp.camera.position.z).toBeCloseTo(f.z);
    let bodyVisible = true; fp.scene.traverse(o => { if (o.type === 'Group' && o.children.some(c => (c as any).geometry?.type === 'CapsuleGeometry') && !(o.children[0] as any).isInstancedMesh) bodyVisible = o.visible; });
    expect(bodyVisible).toBe(false);
    expect(fp.aimed()?.id).toBe(p.id); expect(fp.target()?.id).toBe(p.id);
    fp.look(400, 0); fp.update(0); expect(fp.aimed()).toBeNull();
    fp.dispose();
    const tp = new InteriorView(l, false, { mode: 'third' }); Object.assign(tp.avatar, f, { z: f.z + ((p.y + 0.5) * CELL_M - f.z) * 0.5 }); tp.update(0);
    expect(tp.camera.position.y).toBeGreaterThan(EYE_H); expect(tp.aimed()).toBeNull(); expect(tp.target()?.id).toBe(p.id); // proximity still works
    const yaw = tp.avatar.yaw, pitch = tp.pitch; tp.look(50, 20); expect(tp.avatar.yaw).toBeGreaterThan(yaw); expect(tp.pitch).toBeGreaterThan(pitch); expect(tp.avatar.pitch).toBe(f.pitch);
    tp.dispose();
  });
  it('zero-g first person rolls with the roll input and keeps the angle wrapped', () => {
    const v = new InteriorView({ id: 'scout', sizeClass: 1, mods: [] }, true, { mode: 'first' });
    v.input.roll = 1; for (let i = 0; i < 60; i++) v.update(1 / 60);
    expect(v.avatar.roll).toBeGreaterThan(1); expect(v.camera.up.y).toBeLessThan(0.5);
    for (let i = 0; i < 600; i++) v.update(1 / 60); expect(Math.abs(v.avatar.roll)).toBeLessThanOrEqual(Math.PI);
    v.dispose();
  });
  it('the view setting defaults to first person, survives in storage and ignores junk', () => {
    const mem = new Map<string, string>(), store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    expect(initViewMode(store)).toBe('first');
    setViewMode('third', store); expect(mem.get(VIEW_MODE_KEY)).toBe('third'); expect(initViewMode(store)).toBe('third');
    mem.set(VIEW_MODE_KEY, 'sideways'); expect(initViewMode(store)).toBe('first');
    expect(initViewMode({ getItem: () => { throw new Error('denied'); }, setItem: () => { } })).toBe('first');
    expect(initViewMode(null)).toBe('first'); expect(getViewMode()).toBe('first');
    expect(new InteriorView(station(), false).firstPerson).toBe(true);
  });
});
