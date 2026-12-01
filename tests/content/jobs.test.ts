// ISL-66: the industry-job tables are content: the validator accepts the real tables and rejects each kind of mistake.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validatePack } from '../../src/content/validate';
import { BASE_PACK } from '../../src/content';
import type { ContentPack } from '../../src/content/schema';
import { JOB_ITEMS, JOB_RECIPES } from '../../src/content/jobs';

const root = resolve(__dirname, '../..');
const fileExists = (p: string) => existsSync(resolve(root, p));
const readDoc = (p: string) => (fileExists(p) ? readFileSync(resolve(root, p), 'utf8') : undefined);
const errs = (p: unknown) => validatePack(p, { fileExists, readDoc }).errors;
const clone = (): ContentPack => structuredClone(BASE_PACK);
const has = (p: ContentPack, re: RegExp) => errs(p).some(m => re.test(m));
const recipe = (p: ContentPack, id: string) => p.jobs!.recipes.find(r => r.id === id) as any;

describe('industry job content', () => {
  it('the real tables validate, and every record has a research note that the research document names', () => {
    expect(errs(BASE_PACK)).toEqual([]);
    for (const r of [...JOB_RECIPES, ...JOB_ITEMS]) expect(r.ref.analogue.length, r.id).toBeGreaterThan(10);
    for (const r of JOB_RECIPES) expect(r.note.length, r.id).toBeGreaterThan(40);
  });
  it('a pack without jobs still validates (older packs)', () => { const p = clone(); delete p.jobs; expect(errs(p)).toEqual([]); });
  it('every job kind has at least one recipe, and every item is made by one', () => {
    for (const k of ['refine', 'fabricate', 'research', 'train', 'maintain', 'comms', 'trade']) expect(JOB_RECIPES.some(r => r.kind === k), k).toBe(true);
    for (const i of JOB_ITEMS) expect(JOB_RECIPES.some(r => r.out.items?.[i.id]), i.id).toBe(true);
    for (const n of ['ammo', 'missiles', 'drones', 'repair', 'outpost-kit', 'station-kit', 'gate-kit']) expect(JOB_RECIPES.some(r => r.id.includes(n)), n).toBe(true);
  });
  it('rejects a missing research note, a missing document entry and an unknown reference', () => {
    let p = clone(); recipe(p, 'refine-ice').ref = { analogue: '', researchDoc: 'docs/research/jobs.md' }; expect(has(p, /refine-ice.*needs an analogue/)).toBe(true);
    p = clone(); recipe(p, 'refine-ice').ref.researchDoc = 'docs/research/nope.md'; expect(has(p, /does not exist/)).toBe(true);
    p = clone(); recipe(p, 'refine-ice').id = 'refine-ice-2'; expect(has(p, /no entry naming `refine-ice-2`/)).toBe(true);
    p = clone(); recipe(p, 'refine-ice').note = 'short'; expect(has(p, /needs a research note/)).toBe(true);
  });
  it('rejects bad inputs and outputs', () => {
    let p = clone(); recipe(p, 'refine-ice').in.cargo = { unobtainium: 1 }; expect(has(p, /unknown commodity 'unobtainium'/)).toBe(true);
    p = clone(); recipe(p, 'fab-ammo').out.items = { 'ammo-pack-x': 1 }; expect(has(p, /unknown item/)).toBe(true);
    p = clone(); recipe(p, 'refine-ice').ms = 1000; expect(has(p, /at least a real minute/)).toBe(true);
    p = clone(); recipe(p, 'res-survey').out.unlocks = ['nothing']; expect(has(p, /unknown recipe 'nothing'/)).toBe(true);
    p = clone(); recipe(p, 'res-survey').out.codex = ['rs_missing']; expect(has(p, /unknown codex entry/)).toBe(true);
    p = clone(); recipe(p, 'res-survey').out.data = 100; expect(has(p, /worth less/)).toBe(true);
    p = clone(); recipe(p, 'comm-uplink').out.credits = 10; expect(has(p, /must not pay less/)).toBe(true);
    p = clone(); recipe(p, 'comm-uplink').relay = false; expect(has(p, /need a relay/)).toBe(true);
    p = clone(); recipe(p, 'train-basic').pick = undefined; expect(has(p, /picks a crew member/)).toBe(true);
  });
  it('rejects a locked recipe nothing unlocks, and a duplicate id', () => {
    let p = clone(); recipe(p, 'res-survey').out.unlocks = []; expect(has(p, /fab-missiles.*no research unlocks/)).toBe(true);
    p = clone(); p.jobs!.recipes = [...p.jobs!.recipes, structuredClone(recipe(p, 'fab-ammo'))]; expect(has(p, /duplicate id 'fab-ammo'/)).toBe(true);
  });
  it('a research codex entry must name a research recipe', () => {
    const p = clone(); p.codex.find(c => c.id === 'rs_survey')!.unlock.key = 'fab-ammo'; expect(has(p, /research.*needs a research recipe id/)).toBe(true);
  });
});
