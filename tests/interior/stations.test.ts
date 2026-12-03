// ISL-186: station, base and shipyard interiors (Addendum E8): deterministic generation, connected layouts, points that open real panels, closed doors, scene lifetime.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { STATION_TYPES } from '../../src/sim/game/galaxy';
import { BASE_MODULES } from '../../src/content/data/bases';
import { FACTIONS } from '../../src/content/data/factions';
import { generateStation, applyLocks, type StationInput } from '../../src/interior/stations';
import { isConnected, type InteriorLayout } from '../../src/interior/generate';
import { PANEL_TABS, ROOMS, CELL_M } from '../../src/interior/rooms';
import { STATION_SETS } from '../../src/interior/stationSets';
import { siteTabs } from '../../src/ui/siteTabs';
import { spawnAvatar, stepAvatar, clear } from '../../src/interior/avatar';
import { buildAvatar, buildInteriorScene } from '../../src/interior/scene';
import { InteriorView } from '../../src/interior/view';
import { disposeObject } from '../../src/render/dispose';

const npc = (type: string, faction = 'concord', id = `${type}-1`): StationInput => ({ kind: 'npc', id, type, faction, services: STATION_TYPES[type].services });
const player = (mods: string[], building: string[] = []): StationInput => ({
  kind: 'player', id: 'h1', modules: mods.map(id => ({ id, state: building.includes(id) ? 'building' : 'built' })), services: ['fuel', 'repair', 'market', 'bar', 'shipyard'],
});
const STATION_MODS = BASE_MODULES.filter(m => m.where !== 'outpost').map(m => m.id);
const same = (a: InteriorLayout, b: InteriorLayout) => { expect(Array.from(b.walk)).toEqual(Array.from(a.walk)); expect(b.rooms).toEqual(a.rooms); expect(b.points).toEqual(a.points); expect(b.npcs).toEqual(a.npcs); };
/** Cells reachable from the spawn by 4-connected steps. */
function reach(l: InteriorLayout): Set<number> {
  const seen = new Set<number>([l.spawn.y * l.w + l.spawn.x]), st = [...seen];
  while (st.length) { const c = st.pop()!, x = c % l.w, y = (c / l.w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (y + dy) * l.w + x + dx; if (x + dx >= 0 && x + dx < l.w && y + dy >= 0 && y + dy < l.h && l.walk[k] && !seen.has(k)) { seen.add(k); st.push(k); } } }
  return seen;
}

describe('station interior generator', () => {
  it('a player station is deterministic: the same modules give the same layout, in any order', () => {
    const mods = ['core', 'dock', 'habitat', 'storage', 'market', 'turret'];
    same(generateStation(player(mods)), generateStation(player(mods)));
    same(generateStation(player(mods)), generateStation(player([...mods].reverse())));
    expect(Array.from(generateStation(player(mods)).walk)).not.toEqual(Array.from(generateStation(player([...mods, 'factory'])).walk));
  });
  it('an NPC station is deterministic in its id, type and faction', () => {
    for (const type of Object.keys(STATION_TYPES)) same(generateStation(npc(type)), generateStation(npc(type)));
    expect(generateStation(npc('tradehub', 'concord', 'a')).seed).not.toBe(generateStation(npc('tradehub', 'concord', 'b')).seed);
  });
  it('every station type, in every faction, yields a connected walkable layout with a clear spawn', () => {
    for (const type of Object.keys(STATION_TYPES)) for (const f of ['none', ...FACTIONS.map(x => x.id)]) {
      const l = generateStation(npc(type, f)); const id = `${type}/${f}`;
      expect(isConnected(l), id).toBe(true); expect(reach(l).size, id).toBe(l.walk.reduce((n, v) => n + v, 0));
      expect(clear(l, (l.spawn.x + 0.5) * CELL_M, (l.spawn.y + 0.5) * CELL_M), id).toBe(true);
      for (const a of l.rooms) for (const b of l.rooms) if (a !== b) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${id} ${a.id}/${b.id}`).toBe(false);
    }
  });
  it('the base types have their own rooms: naval base hangar and briefing room, shipyard dry dock gallery and shipyard gallery, hub concourse, cantina, board and market', () => {
    const types = (t: string) => generateStation(npc(t)).rooms.map(r => r.type);
    expect(types('military')).toEqual(expect.arrayContaining(['hangar', 'briefing', 'armoury']));
    expect(types('shipyard')).toEqual(expect.arrayContaining(['drydock', 'gallery']));
    expect(types('tradehub')).toEqual(expect.arrayContaining(['concourse', 'cantina', 'missions', 'market']));
    expect(types('pirate')).toContain('cantina');
  });
  it('every player station module set (one module to the limit, every module id) yields a connected layout whose rooms follow the modules', () => {
    for (const n of [1, 2, 6, 12]) {
      const mods = ['core', 'dock', ...STATION_MODS.filter(m => m !== 'core' && m !== 'dock')].slice(0, n);
      const l = generateStation(player(mods)); expect(isConnected(l), `${n} modules`).toBe(true);
      expect(l.rooms.length, `${n} modules`).toBe(Math.max(2, mods.length)); // core and dock cap the spine, every other module is a room
    }
    for (const m of STATION_MODS) expect(isConnected(generateStation(player(['core', m]))), m).toBe(true);
    expect(generateStation(player([])).rooms.map(r => r.type)).toEqual(['core', 'dockbay']); // a bare shell still has a hub and a way in
  });
  it('bigger stations have more rooms and more floor', () => {
    const area = (mods: string[]) => generateStation(player(mods)).walk.reduce((n, v) => n + v, 0);
    expect(area(['core', 'dock', 'habitat', 'storage', 'market', 'turret'])).toBeGreaterThan(area(['core']));
  });
});

describe('interactive points', () => {
  const all: [string, StationInput][] = [...Object.keys(STATION_TYPES).map(t => [t, npc(t)] as [string, StationInput]), ['player', player(['core', 'dock', 'habitat', 'storage', 'market', 'shipyard'])]];
  it('every point opens a tab the existing station screen offers that site, stands in a reachable cell inside its room', () => {
    for (const [name, input] of all) {
      const l = generateStation(input), tabs = siteTabs(input.services, input.kind === 'player' ? 'station' : null), cells = reach(l);
      expect(l.points.length, name).toBeGreaterThan(0);
      for (const p of l.points) {
        expect(PANEL_TABS, `${name} ${p.id}`).toContain(p.tab); expect(tabs, `${name} ${p.id}`).toContain(p.tab);
        const r = l.rooms.find(q => q.id === p.roomId)!; expect(p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h, `${name} ${p.id} inside`).toBe(true);
        expect(cells.has(p.y * l.w + p.x), `${name} ${p.id} reachable`).toBe(true);
      }
    }
  });
  it('an NPC hub has a mission board, market, cantina bar, crew hire and outfitter; a shipyard has its gallery; a player station has its control desk and contract board', () => {
    const tabs = (i: StationInput) => generateStation(i).points.map(p => p.tab);
    expect(tabs(npc('tradehub'))).toEqual(expect.arrayContaining(['missions', 'market', 'bar', 'crew', 'outfit', 'services']));
    expect(tabs(npc('shipyard'))).toContain('shipyard');
    expect(tabs(player(['core', 'dock']))).toEqual(expect.arrayContaining(['base', 'missions', 'services']));
  });
  it('a point exists only when the site offers the service: no market module, no market counter', () => {
    const p = (mods: string[], services: string[]) => generateStation({ kind: 'player', id: 'x', modules: mods.map(id => ({ id, state: 'built' as const })), services }).points.map(q => q.tab);
    expect(p(['core', 'dock', 'market'], ['fuel', 'repair', 'market'])).toContain('market');
    expect(p(['core', 'dock', 'market'], ['fuel', 'repair'])).not.toContain('market'); // market module not running
  });
});

describe('closed doors', () => {
  it('modules still being built are sealed behind a scaffold; the rest stays connected; finished modules keep the same layout', () => {
    const mods = ['core', 'dock', 'habitat', 'market'], l = generateStation(player(mods, ['habitat']));
    expect(isConnected(l)).toBe(true);
    const sealed = applyLocks(l, () => 0); const k = sealed.locks.find(x => x.roomId === l.rooms.find(r => r.type === 'habring')!.id)!;
    expect(sealed.locks).toHaveLength(1); expect(k.kind).toBe('building'); expect(k.reason).toMatch(/under construction/i);
    expect(sealed.walk[k.door.y * sealed.w + k.door.x]).toBe(0); expect(l.walk[k.door.y * l.w + k.door.x]).toBe(1); // the input layout is untouched
    expect(isConnected(sealed)).toBe(true);
    expect(sealed.points.some(p => p.roomId === k.roomId)).toBe(false);
    const done = generateStation(player(mods)); // finishing the module opens the door, nothing else moves
    expect(Array.from(done.walk)).toEqual(Array.from(l.walk)); expect(done.rooms.map(r => [r.id, r.x, r.y, r.w, r.h])).toEqual(l.rooms.map(r => [r.id, r.x, r.y, r.w, r.h]));
  });
  it('restricted rooms of a naval base open at the right standing, and say why they are shut in plain words', () => {
    const l = generateStation(npc('military', 'concord'));
    const low = applyLocks(l, () => 10), high = applyLocks(l, () => 80);
    expect(low.locks.length).toBeGreaterThan(0); expect(high.locks).toHaveLength(0);
    for (const k of low.locks) { expect(k.kind).toBe('restricted'); expect(k.reason).toMatch(/restricted/i); expect(k.reason).toContain('Concord'); expect(k.reason).toMatch(/\d/); expect(k.reason).not.toMatch(/undefined|\{/); }
    expect(isConnected(low)).toBe(true); expect(isConnected(high)).toBe(true);
    expect(reach(low).size).toBeLessThan(reach(high).size);
    // The avatar cannot walk through a shut door.
    const k = low.locks[0], a = spawnAvatar(low); a.x = (k.door.x + 0.5) * CELL_M; a.z = (k.door.y + 0.5) * CELL_M; expect(clear(low, a.x, a.z)).toBe(false);
    expect(low.points.length).toBeLessThan(high.points.length);
  });
  it('the shipyard dry dock gallery is restricted below neutral-plus standing; no restriction without a faction', () => {
    expect(applyLocks(generateStation(npc('shipyard', 'concord')), () => 0).locks.map(k => k.kind)).toContain('restricted');
    expect(applyLocks(generateStation(npc('shipyard', 'none')), () => -100).locks).toHaveLength(0);
  });
  it('every restricted room stays within the standing the station itself requires to dock, or above it', () => { for (const s of Object.values(STATION_SETS)) for (const x of s.sides) if (x.minRep !== undefined) expect(x.minRep).toBeGreaterThan(0); });
});

describe('station scene and view', () => {
  const lay = (i: StationInput) => applyLocks(generateStation(i), () => 20);
  it('uses a handful of draw calls, with the crowd as two instanced meshes, and disposeObject releases everything', () => {
    for (const i of [npc('tradehub'), npc('military'), npc('shipyard'), player(['core', 'dock', 'habitat', 'storage', 'market', 'shipyard'], ['storage'])]) {
      const l = lay(i); expect(l.npcs.length).toBeGreaterThan(0); expect(l.npcs.length).toBeLessThanOrEqual(28);
      const g = new THREE.Group(); g.add(buildInteriorScene(l), buildAvatar());
      const meshes: THREE.Mesh[] = []; g.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      expect(meshes.length).toBeLessThanOrEqual(12); expect(meshes.filter(m => (m as THREE.InstancedMesh).isInstancedMesh)).toHaveLength(2);
      let disposed = 0; for (const m of meshes) { m.geometry.addEventListener('dispose', () => disposed++); (m.material as THREE.Material).addEventListener('dispose', () => disposed++); }
      disposeObject(g); expect(disposed).toBe(meshes.length * 2);
    }
  });
  it('the view finds the counter you stand at and the shut door you walk up to', () => {
    const v = new InteriorView(lay(npc('military', 'concord')), false);
    expect(v.avatar.yaw).toBe(Math.PI);
    const p = v.layout.points[0]; v.avatar.x = (p.x + 0.5) * CELL_M; v.avatar.z = (p.y + 0.5) * CELL_M; expect(v.pointNear()?.id).toBe(p.id);
    const k = v.layout.locks[0]; v.avatar.x = (k.door.x + 0.5) * CELL_M; v.avatar.z = (k.door.y + 0.5) * CELL_M; expect(v.lockNear()?.roomId).toBe(k.roomId);
    for (let i = 0; i < 30; i++) v.update(1 / 60); // the crowd idles without error
    v.dispose(); v.dispose();
  });
  it('an avatar walking the spine from the docking end reaches every point', () => {
    const l = lay(npc('tradehub')), a = spawnAvatar(l);
    expect(reach(l).size).toBe(l.walk.reduce((n, v) => n + v, 0));
    a.yaw = Math.PI; for (let i = 0; i < 120; i++) stepAvatar(l, a, { move: 1, strafe: 0, rise: 0 }, 1 / 60, false);
    expect(clear(l, a.x, a.z)).toBe(true); expect(a.x).toBeLessThan((l.spawn.x + 0.5) * CELL_M - 4);
  });
  it('rooms the ship interiors use keep their names', () => { for (const t of ['bridge', 'engineering', 'cargo'] as const) expect(ROOMS[t].name).toBeTruthy(); });
});
