// ISL-144: the generator framework and the mission data validator.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { genStream, pathKey, idOf, pickWeighted, sampleDistinct, expand, slotsOf, GenCache, defineGenerator, registeredGenerators } from '../../src/content/gen';
import { validateMissionData, endsAtPort } from '../../src/content/gen/missions';
import { ARCHETYPES, COMPLICATIONS, ARC_THEMES, TWISTS, REWARD } from '../../src/content/data/missionGen';

const root = resolve(__dirname, '../..');
const doc = existsSync(resolve(root, 'docs/research/mission-gen.md')) ? readFileSync(resolve(root, 'docs/research/mission-gen.md'), 'utf8') : undefined;

describe('mission data', () => {
  it('has the required counts and passes the validator, including research notes', () => {
    expect(doc).toBeDefined();
    expect(ARCHETYPES.length).toBeGreaterThanOrEqual(40);
    expect(COMPLICATIONS.length).toBeGreaterThanOrEqual(15);
    expect(validateMissionData(doc)).toEqual([]);
  });
  it('the validator catches a missing research entry and a bad text slot', () => {
    expect(validateMissionData('nothing here').length).toBeGreaterThan(40);
    const a = ARCHETYPES[0]; const save = a.titles[0];
    a.titles[0] = 'Broken {nope}';
    try { expect(validateMissionData(doc).some(m => m.includes('unknown slot {nope}'))).toBe(true); } finally { a.titles[0] = save; }
  });
  it('arc themes can open and continue from a station', () => {
    for (const th of ARC_THEMES) {
      expect(th.open.some(id => endsAtPort(ARCHETYPES.find(a => a.id === id)!)), th.id).toBe(true);
      expect(th.mid.some(id => endsAtPort(ARCHETYPES.find(a => a.id === id)!)), th.id).toBe(true);
    }
    expect(TWISTS.length).toBeGreaterThanOrEqual(8);
  });
  it('archetype base pay respects the cap', () => { for (const a of ARCHETYPES) expect(a.base).toBeLessThanOrEqual(REWARD.cap); });
});

describe('framework', () => {
  it('streams are keyed: same key same draws, other key other draws, inserting a stream changes nothing', () => {
    const a = genStream(5, 'x', 1), b = genStream(5, 'x', 1), c = genStream(5, 'x', 2);
    const da = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(da);
    expect(c.next()).not.toBe(da[0]);
    genStream(5, 'other').next(); // an unrelated stream
    expect(genStream(5, 'x', 1).next()).toBe(da[0]);
  });
  it('path keys are stable and hierarchical', () => {
    expect(pathKey({})).toBe('galaxy');
    expect(pathKey({ sector: 3, system: 301, body: '301:2', site: '301:2:0' })).toBe('s3/y301/b301:2/t301:2:0');
    expect(idOf('a', 1)).toBe(idOf('a', 1));
  });
  it('weighted tables follow weights and never pick zero-weight entries', () => {
    const r = genStream(1, 'w'); const t = [{ id: 'a', w: 9 }, { id: 'b', w: 1 }, { id: 'z', w: 0 }];
    const n: Record<string, number> = { a: 0, b: 0, z: 0 }; for (let i = 0; i < 2000; i++) n[pickWeighted(r, t).id]++;
    expect(n.z).toBe(0); expect(n.a).toBeGreaterThan(n.b * 5);
    expect(() => pickWeighted(r, [{ w: 0 }])).toThrow();
    const d = sampleDistinct(r, t, 5); expect(d.map(x => x.id).sort()).toEqual(['a', 'b']);
  });
  it('grammar expands slots, modifiers and nested rules, and rejects unknown slots and cycles', () => {
    const r = genStream(2, 'g'); const gr = { greet: ['hello {who}'], who: ['world'], loop: ['{loop}'] };
    expect(expand(r, '{greet.cap}, {thing.a}!', gr, { thing: 'orb' })).toBe('Hello world, an orb!');
    expect(() => expand(r, '{missing}', gr)).toThrow(/unknown slot/);
    expect(() => expand(r, '{loop}', gr)).toThrow(/depth/);
    expect(slotsOf('a {b} {c.cap}')).toEqual(['b', 'c']);
  });
  it('cache is bounded and lazy', () => {
    const c = new GenCache<number>(3); let made = 0;
    for (const k of ['a', 'b', 'c', 'a', 'd', 'e']) c.get(k, () => ++made);
    expect(c.size).toBe(3); expect(made).toBe(5); // 'a' hit once
  });
  it('defineGenerator caches by (seed, path, day, extra), registers, and fresh equals cached', () => {
    let calls = 0;
    const g = defineGenerator<{ seed: number; path: { system: number }; day?: number }, number>({ id: 'test.gen', version: 1, make: (_i, r) => { calls++; return r.int(0, 1e6); } });
    const i = { seed: 9, path: { system: 4 }, day: 3 };
    const v = g.at(i); expect(g.at(i)).toBe(v); expect(calls).toBe(1); expect(g.fresh(i)).toBe(v);
    expect(g.at({ ...i, day: 4 })).not.toBe(v);
    expect(registeredGenerators().some(x => x.def.id === 'test.gen')).toBe(true);
  });
});
