// ISL-61: a save in the state the owner reported in ISL-16 ("The Wrong Crate" stuck at 2/2, In progress, no Report in):
// the objective's counter ran to `stages` on wild and ruins expeditions, the chain was never run and, as the objective was
// placed before sites were checked, its system has no wreck at all. Built from the live sim so it stays a valid player.
import { P, newPlayer } from '../../src/sim/game/state';
import { expeditionPlaces } from '../../src/sim/game/campaign';
import { galaxy } from '../../src/sim/game/galaxy';
import type { Player } from '../../src/sim/game/state';
import { setGameDay } from '../../src/sim/clock';

export function ownerStuckSave(): Player {
  newPlayer('Owner', 0);
  const dead = galaxy().find(s => s.id !== 0 && s.links.includes(0) && !expeditionPlaces(s.id, 'derelict').length) ?? galaxy().find(s => s.id !== 0 && !expeditionPlaces(s.id, 'derelict').length)!;
  const s = P.story;
  s.act = 1; s.flags.push('a1_01_dead_letter_done'); s.missions['a1_01_dead_letter'] = 'done'; s.missions['a1_02_wrong_crate'] = 'active';
  s.obj['a1_02_wrong_crate'] = { sys: dead.id, site: null, n: 2, met: false };
  P.sys = 0; setGameDay(12);
  return JSON.parse(JSON.stringify(P));
}
