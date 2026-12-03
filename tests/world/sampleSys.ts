// Synthetic galaxy systems for the ISL-147 sampling tests: every faction (inhabited, pirate and empty), every tech level,
// danger 0..1 and some capitals, so every station rule of realSites.ts fires somewhere.
import { hashStr } from '../../src/core/util';
import { FACTIONS } from '../../src/content/tables';
import type { Sys } from '../../src/sim/game/galaxy';

export function sampleSys(i: number): Sys {
  const seed = hashStr(`isl147-sample:${i}`), f = ['none', ...FACTIONS.map(x => x.id)];
  return { id: i, name: `Sample ${i}`, x: (seed % 2000) - 1000, y: ((seed >>> 11) % 2000) - 1000, faction: f[(seed >>> 3) % f.length], links: [], minors: [], seed,
    danger: ((seed >>> 7) % 101) / 100, tech: (seed >>> 13) % 6, capital: (seed >>> 17) % 9 === 0, star: { cls: 'Yellow star', color: 0, radius: 1000, heat: 1 } };
}
