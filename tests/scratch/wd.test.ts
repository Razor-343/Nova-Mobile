import { it } from 'vitest';
import '../world/helpers';
import { galaxy } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { starOf } from '../../src/sim/game/starView';
import { expeditionPlaces } from '../../src/sim/game/campaign';
it('wd', () => { setLayout('real'); const k: Record<string, number> = {}; for (const s of galaxy().slice(0, 180)) { const c = starOf(s).codex; k[c] = (k[c] ?? 0) + 1; } console.log('LANE180', JSON.stringify(k));
  const count = (where: 'derelict' | 'ruins' | 'wild') => galaxy().filter(s => expeditionPlaces(s.id, where).length > 0).length; console.log('EXP real', count('wild'), count('ruins'), count('derelict')); setLayout('legacy'); console.log('EXP legacy', count('wild'), count('ruins'), count('derelict')); });
