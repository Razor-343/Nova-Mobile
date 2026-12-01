// ISL-63 AC1: the validator fails if a generator parameter lacks a research note.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ASTRO, ASTRO_DOCS } from '../../src/content/data/astro';
import { validateAstro, inlineFigures } from '../../src/content/validateAstro';

const root = resolve(__dirname, '../..');
const readDoc = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), 'utf8') : undefined);

describe('astro research notes', () => {
  it('every generator parameter names an existing astro-*.md note that names it', () => {
    expect(validateAstro({ readDoc })).toEqual([]);
  });
  it('all eight topic notes exist', () => {
    for (const n of ['stars', 'binaries', 'orbits', 'moons', 'belts', 'boundaries', 'scale', 'cruise']) expect(readDoc(`docs/research/astro-${n}.md`), n).toBeTruthy();
  });
  it('fails on a parameter with no note, a missing file, a note that does not name it, or a stale doc entry', () => {
    const params = { ...ASTRO, newKnob: 1 } as Record<string, unknown>;
    expect(validateAstro({ readDoc }, params).some(e => /newKnob: no research note/.test(e))).toBe(true);
    const docs = { ...ASTRO_DOCS, frostLineAU: 'docs/research/astro-nope.md' } as Record<string, string>;
    expect(validateAstro({ readDoc }, ASTRO, docs).some(e => /does not exist/.test(e))).toBe(true);
    const bad = { ...ASTRO_DOCS, frostLineAU: 'docs/research/astro-cruise.md' } as Record<string, string>;
    expect(validateAstro({ readDoc }, ASTRO, bad).some(e => /does not name `frostLineAU`/.test(e))).toBe(true);
    const wrong = { ...ASTRO_DOCS, frostLineAU: '../secrets.md' } as Record<string, string>;
    expect(validateAstro({ readDoc }, ASTRO, wrong).some(e => /must be docs\/research\/astro-/.test(e))).toBe(true);
    expect(validateAstro({ readDoc }, ASTRO, { ...ASTRO_DOCS, ghost: 'docs/research/astro-stars.md' } as Record<string, string>).some(e => /ghost: no such parameter/.test(e))).toBe(true);
  });
  it('the generator modules carry no inline tuning figures (every figure is an ASTRO parameter)', () => {
    for (const f of ['src/sim/game/systemGen.ts', 'src/sim/game/astro.ts', 'src/sim/game/inSystemCruise.ts']) expect(inlineFigures(readDoc(f)!), f).toEqual([]);
    expect(inlineFigures('const a = 2.7 * x; // 9.9 in a comment\nconst s = "4.4";')).toEqual(['2.7']);
  });
});
