// ISL-145: every galaxy-formation, gate-network and flown-drive figure names a research note that names it, and the modules that
// use them carry no inline tuning figures (the same rule as the astro generator, validateAstro.ts).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FORMATION, FORMATION_DOCS } from '../../src/content/data/formation';
import { JUMPGATE, JUMPGATE_DOCS } from '../../src/content/data/jumpgates';
import { DARK_FORMED, SUPERCRUISE } from '../../src/content/data/interstellar';
import { inlineFigures } from '../../src/content/validateAstro';

const root = resolve(__dirname, '../..');
const readDoc = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), 'utf8') : undefined);

/** Errors for `params` whose note (from `docs`, or `note` for all) is missing or does not name the key in backticks. */
function check(name: string, params: Record<string, unknown>, docs: Record<string, string> | string): string[] {
  const e: string[] = [];
  for (const k of Object.keys(params)) {
    const d = typeof docs === 'string' ? docs : docs[k];
    if (!d) { e.push(`${name}.${k}: no research note`); continue; }
    const text = readDoc(d);
    if (text === undefined) e.push(`${name}.${k}: note '${d}' does not exist`);
    else if (!text.includes('`' + k + '`')) e.push(`${name}.${k}: note '${d}' does not name \`${k}\``);
  }
  if (typeof docs !== 'string') for (const k of Object.keys(docs)) if (!(k in params)) e.push(`${name}_DOCS.${k}: no such parameter`);
  return e;
}

describe('ISL-145 research notes', () => {
  it('every formation parameter is written up in docs/research/galaxy-formation.md', () => { expect(check('FORMATION', FORMATION, FORMATION_DOCS)).toEqual([]); });
  it('every gate-network parameter is written up in docs/research/jump-gates.md', () => { expect(check('JUMPGATE', JUMPGATE, JUMPGATE_DOCS)).toEqual([]); });
  it('the flown drive and the formed dark-system grid are written up in docs/research/interstellar.md', () => {
    const flown = ['spoolS', 'alignDeg', 'spoolHeat', 'abortLoad', 'lockHill', 'legacyHzFrac', 'legacyLockRadii', 'sensorLy', 'dropWindowS', 'stormChance', 'interdictChance', 'interdictLy', 'bubbleSpeed', 'bubbleRadius'] as const;
    expect(check('SUPERCRUISE', Object.fromEntries(flown.map(k => [k, SUPERCRUISE[k]])), 'docs/research/interstellar.md')).toEqual([]);
    expect(check('DARK_FORMED', DARK_FORMED, 'docs/research/interstellar.md')).toEqual([]);
  });
  it('the validator catches a parameter with no note or a note that does not name it', () => {
    expect(check('FORMATION', { ...FORMATION, newKnob: 1 }, FORMATION_DOCS).some(e => /newKnob: no research note/.test(e))).toBe(true);
    expect(check('JUMPGATE', JUMPGATE, { ...JUMPGATE_DOCS, maxGates: 'docs/research/galaxy-shape.md' }).some(e => /does not name `maxGates`/.test(e))).toBe(true);
  });
  it('the formation, gate and drive modules carry no inline tuning figures', () => {
    for (const f of ['src/sim/game/formation.ts', 'src/sim/game/gateNet.ts', 'src/sim/game/jumpGates.ts', 'src/sim/game/arenaDrive.ts']) expect(inlineFigures(readDoc(f)!), f).toEqual([]);
  });
});
