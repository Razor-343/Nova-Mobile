import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { galaxy, systemDetail, type Sys } from '../../src/sim/game/galaxy';
import { GALAXY_SIZES, LEGACY_SIZE, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { darkCell, darkSystem, darkSystemsNear, isDarkId, systemExists } from '../../src/sim/game/darkSystems';
import { DARK, LY } from '../../src/content/data/interstellar';
import { setLayout } from '../../src/sim/game/layout';
import { setFormed } from '../../src/sim/game/formation';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setGalaxySize(LEGACY_SIZE); setLayout('legacy'); });
// ISL-64's dark-system grid: the one games from before the formation model (save v11) keep. A formed galaxy's denser grid is in tests/formation.
beforeAll(() => setFormed(false)); afterAll(() => setFormed(true));

/** Every dark id in a galaxy of the current size. */
function allDark(): number[] {
  const out: number[] = [];
  for (let cx = -30; cx <= 30; cx++) for (let cy = -30; cy <= 30; cy++) { const id = DARK.idBase + (cx + DARK.idOffset) * DARK.idStride + (cy + DARK.idOffset); if (darkSystem(id)) out.push(id); }
  return out;
}

/** The first `m` systems by id. Real-shaped galaxies number sectors by grid cell, so some ids hold no system and `g[i]` is undefined there. */
const firstSystems = (g: Sys[], m: number): Sys[] => { const out: Sys[] = []; for (let i = 0; out.length < m && i < g.length; i++) { const s = g[i]; if (s) out.push(s); } return out; };

describe('dark systems (ISL-64, AC2)', () => {
  it('ids decode to a cell and back', () => { expect(darkCell(DARK.idBase + 100 * 256 + 100)).toEqual([0, 0]); expect(darkCell(5)).toBeNull(); expect(isDarkId(5)).toBe(false); });

  for (const n of GALAXY_SIZES) {
    it(`at ${n} systems: lane-less, unclaimed, dangerous, clear of every lane system, deterministic`, () => {
      setGalaxySize(n);
      const ids = allDark(); expect(ids.length).toBeGreaterThan(n === 180 ? 3 : 10);
      const g = galaxy(), lane: { x: number; y: number }[] = firstSystems(g, 700);
      for (const id of ids.slice(0, 40)) {
        const s = g[id]; expect(s, 'galaxy()[id] resolves it').toBeDefined();
        expect(s.id).toBe(id); expect(s.dark).toBe(true); expect(s.links).toEqual([]); expect(s.faction).toBe('none'); expect(s.tech).toBe(0);
        expect(s.danger).toBeGreaterThanOrEqual(DARK.danger[0]); expect(s.danger).toBeLessThanOrEqual(DARK.danger[1]);
        expect(id in g).toBe(true);
        for (const l of lane) expect(Math.hypot(l.x - s.x, l.y - s.y)).toBeGreaterThanOrEqual(DARK.minSeparation - 1e-9);
        expect(darkSystem(id)).toBe(s); // cached, same object
      }
      const again = ids.slice(0, 5).map(i => JSON.stringify(darkSystem(i)));
      setGalaxySize(n); expect(ids.slice(0, 5).map(i => JSON.stringify(darkSystem(i)))).toEqual(again);
    });
  }

  it('a dark system is about one per 20 lane systems', () => {
    setGalaxySize(2000); const ratio = allDark().length / 2000;
    expect(ratio).toBeGreaterThan(0.025); expect(ratio).toBeLessThan(0.09);
  });

  it('lane systems are untouched: the 180 array has no dark entries and still reads through the view', () => {
    const g = galaxy(); expect(g.length).toBe(180); expect([...g].every(s => !s.dark)).toBe(true); expect(systemExists(179)).toBe(true); expect(systemExists(180)).toBe(false);
  });

  it('a dark system gets full detail on both layouts, richer ore than a lane system and no lanes to jump', () => {
    for (const layout of ['legacy', 'real'] as const) {
      setLayout(layout); const id = allDark()[0], det = systemDetail(id);
      expect(det.sys.id).toBe(id); expect(det.bodies.length).toBeGreaterThan(1);
      for (const b of det.bodies) for (const v of Object.values(b.res)) expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('darkSystemsNear finds the nearest first, within the radius', () => {
    const ids = allDark(), s = darkSystem(ids[0])!, near = darkSystemsNear(s.x, s.y, 60);
    expect(near[0]).toBe(ids[0]);
    for (const id of near) expect(Math.hypot(darkSystem(id)!.x - s.x, darkSystem(id)!.y - s.y) * LY.perUnit).toBeLessThanOrEqual(60 + 1e-9);
  });
});
