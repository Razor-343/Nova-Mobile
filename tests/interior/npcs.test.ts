// ISL-195: the crowd of a station interior follows the station's profile. Population sets how many figures there are and how many walk
// between rooms, the galaxy clock's hour sets the shift; walkers stay on walkable cells; the crowd stays two instanced meshes.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { STATION_TYPES } from '../../src/sim/game/galaxy';
import { generateStation, type StationInput } from '../../src/interior/stations';
import type { InteriorLayout } from '../../src/interior/generate';
import { DWELL_S, routeLength, walkerAt } from '../../src/interior/routes';
import { buildNpcs, planCrowd, MAX_FIGURES } from '../../src/interior/npcs';
import { buildInteriorScene } from '../../src/interior/scene';
import { disposeObject } from '../../src/render/dispose';
import { SHIFTS } from '../../src/content/data/stationProfiles';

const npc = (type: string, id = `${type}-1`): StationInput => ({ kind: 'npc', id, type, faction: 'concord', services: STATION_TYPES[type].services });
const pop = (population: number) => ({ population });
const walkable = (l: InteriorLayout, x: number, y: number) => { const cx = Math.floor(x), cy = Math.floor(y); return cx >= 0 && cy >= 0 && cx < l.w && cy < l.h && l.walk[cy * l.w + cx] === 1; };
const DAY = (SHIFTS.dayFrom + SHIFTS.dayTo) / 2, NIGHT = (SHIFTS.dayTo + 24 + SHIFTS.dayFrom) / 2 % 24;

describe('station crowds follow the profile', () => {
  it('more people live there, more figures; a skeleton crew is fewer than the layout places; never over the interior budget', () => {
    for (const type of Object.keys(STATION_TYPES)) {
      const l = generateStation(npc(type)), n = [0, 0.25, 0.5, 0.75, 1].map(p => planCrowd(l, pop(p)).length);
      for (let k = 1; k < n.length; k++) expect(n[k], `${type}: ${n}`).toBeGreaterThanOrEqual(n[k - 1]);
      expect(n[4], `${type}: ${n}`).toBeGreaterThan(n[0]);
      expect(n[0], `${type}: ${n}`).toBeLessThan(l.npcs.length);
      expect(Math.max(...n)).toBeLessThanOrEqual(MAX_FIGURES);
      expect(planCrowd(l).length, 'no profile: the layout as placed').toBe(l.npcs.length);
    }
  });
  it('is deterministic per layout and population', () => {
    const l = generateStation(npc('habitat')); expect(planCrowd(l, pop(0.9))).toEqual(planCrowd(l, pop(0.9)));
  });
  it('walkers: a busier station has more of them, every route runs through walkable cells only, and its ends are in different rooms', () => {
    const walkers = (p: number) => planCrowd(generateStation(npc('tradehub')), pop(p)).filter(f => f.route).length;
    expect(walkers(1)).toBeGreaterThan(walkers(0));
    let checked = 0;
    for (const type of Object.keys(STATION_TYPES)) for (const id of ['a', 'b', 'c']) {
      const l = generateStation(npc(type, id));
      for (const f of planCrowd(l, pop(1))) {
        if (!f.route) { expect(walkable(l, f.x, f.y), `${type} idle ${f.id}`).toBe(true); continue; }
        const pts = f.route.pts; expect(pts.length).toBeGreaterThanOrEqual(8); expect([f.x, f.y]).toEqual([pts[0], pts[1]]);
        for (let k = 2; k < pts.length; k += 2) {
          const seg = Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]), steps = Math.max(1, Math.ceil(seg * 8));
          for (let s = 0; s <= steps; s++) { const q = s / steps, x = pts[k - 2] + (pts[k] - pts[k - 2]) * q, y = pts[k - 1] + (pts[k + 1] - pts[k - 1]) * q; expect(walkable(l, x, y), `${type}/${id} ${f.id} at ${x.toFixed(2)},${y.toFixed(2)}`).toBe(true); }
        }
        const roomOf = (x: number, y: number) => l.rooms.find(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)?.id;
        expect(roomOf(pts[0], pts[1])).toBe(f.roomId); expect(roomOf(pts[pts.length - 2], pts[pts.length - 1])).not.toBe(f.roomId);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
  it('a walker goes there and back: it waits at each end, then walks, and is home again after one cycle', () => {
    const pts = [0, 0, 4, 0, 4, 3], L = routeLength(pts), v = 0.5, cyc = 2 * (L / v + DWELL_S);
    expect(L).toBe(7);
    expect(walkerAt(pts, v, 1)).toMatchObject({ x: 0, y: 0 });
    expect(walkerAt(pts, v, DWELL_S + 4)).toMatchObject({ x: 2, y: 0, heading: 0 });
    const far = walkerAt(pts, v, DWELL_S + L / v + 1); expect(far.x).toBeCloseTo(4); expect(far.y).toBeCloseTo(3);
    const back = walkerAt(pts, v, 2 * DWELL_S + L / v + 2); expect(back.x).toBeCloseTo(4); expect(back.y).toBeCloseTo(2); expect(back.heading).toBeCloseTo(-Math.PI / 2);
    const home = walkerAt(pts, v, cyc + 1); expect(home.x).toBeCloseTo(0); expect(home.y).toBeCloseTo(0);
  });
  it('the crowd is two instanced meshes whatever its size; on the day shift walkers move, standing figures do not; at night fewer walk', () => {
    const l = generateStation(npc('habitat')), g = buildNpcs(l, pop(1)), figs = g.userData.figures;
    expect(figs.length).toBeGreaterThan(l.npcs.length);
    const meshes: THREE.InstancedMesh[] = []; g.traverse(o => { if ((o as THREE.InstancedMesh).isInstancedMesh) meshes.push(o as THREE.InstancedMesh); });
    expect(meshes.length).toBe(2); expect(meshes[0].count).toBe(figs.length);
    g.userData.tick(0, DAY); const a = Float32Array.from(g.userData.positions), day = g.userData.walking;
    g.userData.tick(DWELL_S + 3, DAY); const b = g.userData.positions;
    const moved = figs.map((_, k) => Math.hypot(b[k * 2] - a[k * 2], b[k * 2 + 1] - a[k * 2 + 1]) > 0.01);
    figs.forEach((f, k) => { if (!f.route) expect(moved[k], f.id).toBe(false); });
    expect(moved.filter(Boolean).length).toBeGreaterThan(0);
    expect(day).toBe(figs.filter(f => f.route).length);
    g.userData.tick(5, NIGHT); expect(g.userData.walking).toBeLessThan(day); expect(g.userData.walking).toBeGreaterThan(0);
    disposeObject(g);
  });
  it('a layout that carries its profile (dock.ts) gets the crowd of that profile from the interior scene', () => {
    const l = generateStation(npc('tradehub'));
    const count = (profile: { population: number }) => { const s = buildInteriorScene({ ...l, profile } as InteriorLayout); let n = 0; s.traverse(o => { if ((o as THREE.InstancedMesh).isInstancedMesh) n = Math.max(n, (o as THREE.InstancedMesh).count); }); disposeObject(s); return n; };
    expect(count(pop(1))).toBeGreaterThan(count(pop(0)));
  });
});
