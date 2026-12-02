// ISL-141: the owner only ever saw one unconnected star. Cause: the map and the interstellar planner showed dark systems within a
// fixed 30 ly, and the grid made about one per 36 ly cell (0-2 within 30 ly at every size); the planner also cut its list at 12
// rows, lane systems first; and in the 1,000,000 galaxy the dark-id window ended 60,000 units out, short of the rim (~105,000).
// Every star within interstellar range must now be a target, with the ids saves already hold naming the same stars.
// These are the first grid's rules (a galaxy from before ISL-145); the formed grid has its own block at the end.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { galaxy } from '../../src/sim/game/galaxy';
import { GALAXY_SIZES, LEGACY_SIZE, homeSystemId, mapExtent, sectorAtPoint, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { darkCell, darkId, darkSightLy, darkSlot, darkSystem, darkSystemsInRect, darkSystemsNear, formedDarkId, systemExists } from '../../src/sim/game/darkSystems';
import { destinations, knownDarkSystems } from '../../src/sim/game/interstellar';
import { DARK, DARK_FORMED, LY } from '../../src/content/data/interstellar';
import { setFormed } from '../../src/sim/game/formation';
import { P, newPlayer, setPlayer } from '../../src/sim/game/state';
import { setLayout } from '../../src/sim/game/layout';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
beforeEach(() => setFormed(false));
afterEach(() => { setGalaxySize(LEGACY_SIZE); setLayout('legacy'); setFormed(true); });

const golden = JSON.parse(readFileSync(join(__dirname, '../fixtures/dark-slot0-isl64.json'), 'utf8')) as Record<string, [number, string, number, number, number, string][]>;
const home = (n: number) => n === LEGACY_SIZE ? galaxy()[0] : galaxy()[homeSystemId()];

describe('dark-star ids (ISL-141)', () => {
  it('every slot of every cell has one id, and it decodes back', () => {
    for (const [cx, cy] of [[0, 0], [-100, 100], [101, 0], [-176, 40], [512, -512]]) for (let s = 0; s < DARK.perCell; s++) {
      const id = darkId(cx, cy, s); expect(id).toBeGreaterThanOrEqual(DARK.idBase);
      expect(darkSlot(id)).toEqual([cx, cy, s]); expect(darkCell(id)).toEqual([cx, cy]);
    }
    // the original id of slot 0 inside the window; the extended range never names it a second time
    expect(darkId(0, 0, 0)).toBe(DARK.idBase + 100 * 256 + 100);
    expect(darkSlot(DARK.extBase + ((0 + DARK.extOffset) * DARK.extStride + DARK.extOffset) * DARK.perCell)).toBeNull();
    expect(darkId(513, 0, 0)).toBe(-1); expect(darkId(0, 0, DARK.perCell)).toBe(-1); expect(darkSlot(5)).toBeNull();
  });

  for (const n of [180, 10000, 1000000]) it(`saves keep their stars: slot 0 is generated exactly as before at ${n} systems`, () => {
    setGalaxySize(n);
    for (const [id, name, x, y, seed, cls] of golden[n]) {
      const s = darkSystem(id)!; expect(s, `id ${id}`).toBeDefined();
      expect([s.name, +s.x.toFixed(4), +s.y.toFixed(4), s.seed, s.star.cls]).toEqual([name, x, y, seed, cls]);
    }
  });
});

describe('every star within interstellar range is a target (ISL-141)', () => {
  for (const n of GALAXY_SIZES) it(`${n} systems: several unlit stars within range of home, each clear of lanes and of each other`, () => {
    setGalaxySize(n);
    const h = home(n), ids = darkSystemsNear(h.x, h.y, DARK.sightLy);
    expect(ids.length, 'dark stars within range of home').toBeGreaterThanOrEqual(4);
    for (const a of ids) for (const b of ids) if (a < b) {
      const p = darkSystem(a)!, q = darkSystem(b)!; expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(DARK.minSeparation - 1e-9);
    }
    // a brute scan of every slot of every cell in range finds exactly the same stars
    const ru = DARK.sightLy / LY.perUnit, brute: number[] = [];
    for (let cx = Math.floor((h.x - ru) / DARK.cell); cx <= Math.floor((h.x + ru) / DARK.cell); cx++) for (let cy = Math.floor((h.y - ru) / DARK.cell); cy <= Math.floor((h.y + ru) / DARK.cell); cy++)
      for (let s = 0; s < DARK.perCell; s++) { const id = darkId(cx, cy, s), d = darkSystem(id); if (d && Math.hypot(d.x - h.x, d.y - h.y) <= ru) brute.push(id); }
    expect([...ids].sort((a, b) => a - b)).toEqual(brute.sort((a, b) => a - b));
  });

  it('the planner lists every dark star in range, and the map knows each one', () => {
    for (const n of [180, 10000, 1000000]) {
      setGalaxySize(n); const p = newPlayer('Test', n === LEGACY_SIZE ? 0 : homeSystemId(), 'real'); p.formed = false; setPlayer(p);   // a game from before ISL-145
      const h = home(n), near = darkSystemsNear(h.x, h.y, DARK.sightLy);
      const known = new Set(knownDarkSystems().map(k => k.id)), listed = new Set(destinations().filter(d => d.tag === 'unlit' || d.tag === 'dark').map(d => d.ref.id as number));
      for (const id of near) { expect(known.has(id), `map: ${id}`).toBe(true); expect(listed.has(id), `planner: ${id}`).toBe(true); expect(systemExists(id)).toBe(true); }
      expect(P.sys).toBe(h.id);
    }
  });

  it('the 1,000,000 galaxy has dark stars out to its rim', () => {
    setGalaxySize(1000000);
    // sector cells beyond the original id window (100 cells of 600 units), sampled round the disc
    const old = DARK.idOffset * DARK.cell, e = mapExtent(); let places = 0, found = 0;
    expect(e).toBeGreaterThan(old * 1.5);
    for (let a = 0; a < 64; a++) for (let r = old * 1.05; r < e; r += 4000) {
      const x = Math.cos(a / 64 * 2 * Math.PI) * r, y = Math.sin(a / 64 * 2 * Math.PI) * r; if (sectorAtPoint(x, y) < 0 || Math.max(Math.abs(x), Math.abs(y)) <= old) continue;
      places++; if (places % 8) continue;
      for (const id of darkSystemsInRect(x - 1200, y - 1200, x + 1200, y + 1200).ids) { const s = darkSystem(id)!; if (Math.max(Math.abs(s.x), Math.abs(s.y)) > old) found++; }
    }
    expect(places).toBeGreaterThan(50); expect(found).toBeGreaterThan(20);
  });

  it('a budgeted rectangle query generates at most `budget` new cells and says when more are waiting', () => {
    setGalaxySize(1000000);
    const e = mapExtent(), x = -e * 0.3, y = e * 0.2, q = () => darkSystemsInRect(x, y, x + 6000, y + 6000, 3);
    const first = q(); expect(first.more).toBe(true);
    let frames = 1; while (q().more && frames < 500) frames++;
    expect(frames).toBeGreaterThan(5); expect(frames).toBeLessThan(500);
    expect(q().ids).toEqual(darkSystemsInRect(x, y, x + 6000, y + 6000).ids);
  });
});

describe('the formed grid (ISL-145) keeps the same guarantees', () => {
  beforeEach(() => setFormed(true));
  it('its ids decode back, out to the 1,000,000 galaxy\'s rim, and never collide with the first grid\'s', () => {
    for (const [cx, cy] of [[0, 0], [-1000, 1000], [1408, -40], [4096, -4096]]) {
      const id = formedDarkId(cx, cy); expect(id).toBeGreaterThan(darkId(DARK.extOffset, DARK.extOffset, DARK.perCell - 1));
      expect(darkSlot(id)).toEqual([cx, cy, 0]); expect(darkCell(id)).toEqual([cx, cy]);
    }
    expect(formedDarkId(4097, 0)).toBe(-1);
    expect(DARK_FORMED.idOffset * DARK_FORMED.cell).toBeGreaterThanOrEqual(DARK.extOffset * DARK.cell);
  });
  for (const n of [180, 10000, 1000000]) it(`${n} systems: the planner and the map know every dark star in sight of home`, () => {
    setGalaxySize(n); setPlayer(newPlayer('Test', n === LEGACY_SIZE ? 0 : homeSystemId(), 'real'));
    const h = home(n), near = darkSystemsNear(h.x, h.y, darkSightLy());
    expect(near.length).toBeGreaterThanOrEqual(4);
    const known = new Set(knownDarkSystems().map(k => k.id)), listed = new Set(destinations().filter(d => d.tag === 'unlit' || d.tag === 'dark').map(d => d.ref.id as number));
    for (const id of near) { expect(id).toBeGreaterThanOrEqual(DARK_FORMED.idBase); expect(known.has(id)).toBe(true); expect(listed.has(id)).toBe(true); expect(systemExists(id)).toBe(true); }
  });
  it('a budgeted rectangle query generates at most `budget` new cells and says when more are waiting', () => {
    setGalaxySize(1000000);
    const e = mapExtent(), x = -e * 0.3, y = e * 0.2, q = () => darkSystemsInRect(x, y, x + 750, y + 750, 3);
    const first = q(); expect(first.more).toBe(true);
    let frames = 1; while (q().more && frames < 500) frames++;
    expect(frames).toBeGreaterThan(5); expect(frames).toBeLessThan(500);
    expect(q().ids).toEqual(darkSystemsInRect(x, y, x + 750, y + 750).ids);
  });
});
