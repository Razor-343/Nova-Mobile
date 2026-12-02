import { it } from 'vitest';
import { readFileSync } from 'node:fs';
import { inlineFigures } from '../../src/content/validateAstro';
it('i', () => { for (const f of ['src/sim/game/formation.ts', 'src/sim/game/gateNet.ts', 'src/sim/game/jumpGates.ts', 'src/sim/game/arenaDrive.ts']) console.log('INL', f, JSON.stringify(inlineFigures(readFileSync(f, 'utf8')))); });
