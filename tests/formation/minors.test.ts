// ISL-145 perf: gate trunks carry a long trip through a new sector almost every jump, so the minor groups a sector registers in FACTION
// leave with it when the sector cache evicts it, and come back (the same group) when anything names them again.
import { afterEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { FACTION } from '../../src/content/tables';
import { galaxy } from '../../src/sim/game/galaxy';
import { LEGACY_SIZE, SECTOR_SYSTEMS, sectorCacheLimit, setGalaxySize } from '../../src/sim/game/galaxyScale';

afterEach(() => { sectorCacheLimit(100); setGalaxySize(LEGACY_SIZE); });

describe('minor groups of evicted sectors (ISL-145)', () => {
  it('are dropped with their sector and regenerate unchanged when named again', () => {
    setGalaxySize(1_000_000); sectorCacheLimit(4);
    const g = galaxy(); let id = '', at = 0;   // a real-shaped galaxy leaves some sector ids empty: take the first system with a minor group
    for (let k = 0; !id; k++) { const s = g[k]; if (s?.minors.length) { id = s.minors[0]; at = Math.floor(k / SECTOR_SYSTEMS); } }
    const before = { ...FACTION[id] };
    for (let si = at + 1, n = 0; n < 10; si++) if (g[si * SECTOR_SYSTEMS]) n++;   // push its sector out of the 4-sector cache
    expect(Object.prototype.hasOwnProperty.call(FACTION, id), 'evicted with its sector').toBe(false);
    expect(FACTION[id], 'a lookup regenerates it').toBeTruthy();
    expect(FACTION[id].name).toBe(before.name); expect(FACTION[id].enemies).toEqual(before.enemies);
  });
  it('a miss that is not a minor id stays a plain miss', () => {
    expect(FACTION['nobody']).toBeUndefined(); expect(FACTION['m']).toBeUndefined(); expect(typeof FACTION.hasOwnProperty).toBe('function');
  });
});
