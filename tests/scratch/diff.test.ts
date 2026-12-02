import { it } from 'vitest';
import '../world/helpers';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { setFormed } from '../../src/sim/game/formation';
it('d', () => { setLayout('real'); let diff = 0; for (let i = 0; i < 40; i++) { setFormed(false); const a = JSON.stringify(systemDetail(i).bodies.map(b => b.id)); setFormed(true); const b = JSON.stringify(systemDetail(i).bodies.map(b => b.id)); if (a !== b) diff++; } console.log('DIFF', diff, 'of 40'); setFormed(false); const a4 = systemDetail(4).bodies.map(b=>b.id).join(); setFormed(true); console.log('SYS4', a4 === systemDetail(4).bodies.map(b=>b.id).join() ? 'same' : 'differs'); void galaxy; });
