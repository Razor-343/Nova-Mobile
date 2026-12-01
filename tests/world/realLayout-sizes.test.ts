// ISL-63 on every galaxy size from ISL-58 (ISL-77): a new game starts on the real layout at 180, 600, 2000 and 10,000
// systems, the start system and systems across the galaxy (including far sectors of the 10k Galaxy) generate real detail
// with structural ids, the arena loads beside the home trade hub, saves keep both the size and the layout, and changing
// the galaxy size never hands out detail built for another size.
import { describe, it, expect, afterEach } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import { allSites, findBody, findSite, galaxy, hubStart, systemDetail } from '../../src/sim/game/galaxy';
import { offers } from '../../src/sim/game/missions';
import { setGameDay } from '../../src/sim/clock';
import { GALAXY_SIZES, LEGACY_SIZE, SECTOR_SYSTEMS, cellAt, homeSystemId, idLimit, isRealShape, isScaled, sectorGrid, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { isReal, setLayout } from '../../src/sim/game/layout';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { migrateSave } from '../../src/save/migrate';
import { migrateSized } from '../../src/save/galaxySize';
import type { RealDetail } from '../../src/sim/game/realDetail';
import { claim, holdingSiteId } from '../../src/sim/game/bases';
import { systemOwner } from '../../src/sim/game/war';
import { FACTION } from '../../src/content/tables';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setLayout('legacy'); setGalaxySize(LEGACY_SIZE); });

/** As main.ts starts a new game at `size`: real layout, beside the home capital's trade hub, measured from the hub. */
function start(size: number): number {
  setGalaxySize(size);
  const home = isScaled(size) ? galaxy()[homeSystemId()] : galaxy().find(s => s.capital && s.faction === 'concord')!;
  newPlayer('Tester', home.id, 'real'); if (isScaled(size)) P.galaxySize = size;
  const s = hubStart(home.id); P.pos = s.pos; P.frame = s.frame;
  return home.id;
}
/** The home system, the galaxy's ends and a spread between them. */
const sample = (n: number, home: number) => {
  if (!isRealShape(n)) return [...new Set([home, 0, 1, n >> 2, n >> 1, (3 * n) >> 2, n - 1])];
  // real-shaped galaxies number their sectors by grid cell, so a sample is the first sector at or after each point of a scan of the grid
  const { gw, gh } = sectorGrid(); const out = [home];
  for (const f of [0, 0.25, 0.5, 0.75, 1]) for (let k = Math.min(gw * gh - 1, Math.floor(f * gw * gh)); k >= 0; k--) { const si = cellAt(k % gw, Math.floor(k / gw)); if (si >= 0) { out.push(si * SECTOR_SYSTEMS + (k % SECTOR_SYSTEMS)); break; } }
  return [...new Set(out)];
};

describe('real star systems at every galaxy size', () => {
  for (const size of GALAXY_SIZES) {
    it(`${size} systems: start and sampled systems are real, with structural ids that resolve`, () => {
      const home = start(size);
      expect(galaxy().length).toBe(isRealShape(size) ? idLimit() : size); expect(isReal()).toBe(true); expect(P.layout).toBe('real');
      for (const id of sample(size, home)) {
        const det = systemDetail(id) as RealDetail;
        expect(det.real, `system ${id}`).toBeTruthy();
        expect(det.sys).toBe(galaxy()[id]);
        expect(det.bodies[0].kind).toBe('star');
        const ids = det.bodies.map(b => b.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const b of det.bodies) {
          expect(b.id.startsWith(`${id}:`), b.id).toBe(true);
          expect(findBody(b.id)).toBe(b);
          for (const s of b.sites) expect(findSite(s.id)?.site).toBe(s);
        }
      }
      // The home capital keeps its trade hub and cities on the real layout, so the first dock is seconds away.
      const det = systemDetail(home);
      expect(det.bodies.some(b => b.sub === 'tradehub')).toBe(true);
      expect(det.bodies.some(b => b.sites.some(s => s.kind === 'city'))).toBe(true);
    });

    it(`${size} systems: the arena loads the start on the real layout beside the hub`, () => {
      start(size);
      const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1);
      expect(a.real).not.toBeNull();
      const hub = a.det.bodies.find(b => b.sub === 'tradehub')!;
      expect(Math.hypot(a.player.x - hub.x, a.player.z - hub.z)).toBeLessThan(300);
      // On the hub's world side, so the camera's lean toward the world keeps the hub's hull out of the opening view.
      const orb = a.det.bodies[hub.parent];
      expect(orb.kind === 'planet' || orb.kind === 'moon', orb.kind).toBe(true);
      expect(Math.hypot(a.player.x - orb.x, a.player.z - orb.z)).toBeLessThan(Math.hypot(hub.x - orb.x, hub.z - orb.z));
    });

    it(`${size} systems: a save round-trips its galaxy size, layout and frame`, () => {
      const home = start(size);
      const raw = JSON.parse(JSON.stringify(P));
      setGalaxySize(LEGACY_SIZE); setLayout('legacy');
      const back = migrateSized(raw, migrateSave)!;
      expect(back).toBeTruthy(); expect(back.sys).toBe(home);
      expect(back.layout).toBe('real'); expect(back.frame).toBe(P.frame);
      expect(back.galaxySize).toBe(isScaled(size) ? size : undefined);
    });
  }

  it('the 10k Galaxy keeps generating real detail across many sectors (detail LRU)', () => {
    start(10000);
    for (let i = 0; i < 120; i++) {
      const id = (i * 8297) % 10000;
      expect((systemDetail(id) as RealDetail).real, `system ${id}`).toBeTruthy();
    }
    expect((systemDetail(P.sys) as RealDetail).real).toBeTruthy();
  });

  it('changing the galaxy size never hands out real detail stashed at another size', () => {
    setGalaxySize(600); setLayout('real'); const big = systemDetail(5);
    setLayout('legacy'); setGalaxySize(LEGACY_SIZE); setLayout('real');
    const small = systemDetail(5);
    expect(small).not.toBe(big); expect(small.sys).toBe(galaxy()[5]);
    expect((small as RealDetail).real).toBeTruthy();
  });

  it('a 180-system real save and a v8 legacy save still load at 180', () => {
    start(LEGACY_SIZE);
    const back = migrateSized(JSON.parse(JSON.stringify(P)), migrateSave)!;
    expect(back.layout).toBe('real'); expect(back.galaxySize).toBeUndefined();
    newPlayer('Old', 0);
    const legacy = migrateSized(JSON.parse(JSON.stringify(P)), migrateSave)!;
    expect(legacy.layout).toBeUndefined(); expect(legacy.galaxySize).toBeUndefined();
  });

  it('holdings on real bodies (structural ids) show as sites and survive a save (ISL-27 merge)', () => {
    start(LEGACY_SIZE); P.credits = 1e9;
    const pick = (ok: (id: string) => boolean) => { for (const s of galaxy()) {
      if (FACTION[systemOwner(s.id)]?.pirate) continue;
      const b = systemDetail(s.id).bodies.find(x => (x.kind === 'planet' || x.kind === 'moon') && ok(x.id) && !P.bases.list.some(h => h.body === x.id));
      if (b) return b;
    } throw new Error('no real body to claim'); };
    for (const b of [pick(id => /:p\d+$/.test(id)), pick(id => /m\d+$/.test(id))]) {
      const r = claim(b, 'orbit'); expect(r.ok, r.msg).toBe(true);
      const h = P.bases.list[P.bases.list.length - 1];
      expect(h.body).toBe(b.id); expect(Number.isInteger(Number(h.body.split(':')[1]))).toBe(false);
      expect(findSite(holdingSiteId(h)), h.body).toBeTruthy();
    }
    const back = migrateSized(JSON.parse(JSON.stringify(P)), migrateSave)!;
    expect(back.bases.list.map(h => h.body)).toEqual(P.bases.list.map(h => h.body));
  });

  it('station boards build on every real system, including ones with no planet or moon to survey', () => {
    start(LEGACY_SIZE);
    const bare = galaxy().filter(s => !systemDetail(s.id).bodies.some(b => b.kind === 'planet' || b.kind === 'moon'));
    expect(bare.length, 'real systems without a planet or moon').toBeGreaterThan(0);
    for (let day = 1; day <= 40; day += 4) {
      setGameDay(day);
      for (const s of galaxy()) for (const site of allSites(s.id)) {
        const board = offers(site);
        for (const m of board) if (m.type === 'survey') expect(findBody(m.bodyId!), `${site.id} day ${day}`).toBeTruthy();
      }
    }
  });
});
