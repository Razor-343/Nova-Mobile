// ISL-22: seeded generators (hull variants, manufacturer quality tiers, minor groups) and the A1 content targets.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BASE_PACK } from '../../src/content';
import { validatePack, checkTargets, CONTENT_TARGETS } from '../../src/content/validate';
import { hullVariant, yardVariants, qualityVariant, minorGroups, MANUFACTURERS, VARIANT_KINDS, QUALITY, MINOR_KINDS } from '../../src/content/generators';
import { SIZE_CLASSES, sizeClassOfHull } from '../../src/content/schema';
import type { ContentPack } from '../../src/content/schema';

const root = resolve(__dirname, '../..');
const fileExists = (p: string) => existsSync(resolve(root, p));
const readDoc = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), 'utf8') : undefined);
const clone = (): ContentPack => structuredClone(BASE_PACK);
const nonWeapon = BASE_PACK.modules.filter(m => !m.w && !m.weaponId);

describe('A1 content targets', () => {
  it('meets every minimum', () => { expect(checkTargets(BASE_PACK)).toEqual([]); });
  it('has the counts the addendum asks for', () => {
    expect(BASE_PACK.hulls.length).toBeGreaterThanOrEqual(CONTENT_TARGETS.hulls);
    expect(nonWeapon.length).toBeGreaterThanOrEqual(CONTENT_TARGETS.modules);
    expect(BASE_PACK.weapons.length).toBeGreaterThanOrEqual(CONTENT_TARGETS.weapons);
    expect(BASE_PACK.factions.filter(f => !f.minor).length).toBeGreaterThanOrEqual(CONTENT_TARGETS.factions);
  });
  it('has at least 8 hulls in each of the 6 size classes, all consistent with their hull points', () => {
    for (const c of SIZE_CLASSES) expect(BASE_PACK.hulls.filter(h => h.sizeClass === c).length, `class ${c}`).toBeGreaterThanOrEqual(8);
    for (const h of BASE_PACK.hulls) expect(sizeClassOfHull(h.hull), h.id).toBe(h.sizeClass);
  });
  it('every hull, non-weapon module and weapon has a ref and a research entry naming its id', () => {
    const named = (path: string, id: string) => (readDoc(path) ?? '').includes('`' + id + '`');
    for (const h of BASE_PACK.hulls) expect(named(h.ref.researchDoc, h.id), `hull ${h.id}`).toBe(true);
    for (const m of nonWeapon) { expect(m.ref, `module ${m.id}`).toBeTruthy(); expect(named(m.ref!.researchDoc, m.id), `module ${m.id}`).toBe(true); }
    for (const w of BASE_PACK.weapons) expect(named(w.ref.researchDoc, w.id), `weapon ${w.id}`).toBe(true);
  });
  it('validator fails when a hull or module loses its ref, or a target is missed', () => {
    let p = clone(); delete (p.hulls[0] as any).ref;
    expect(validatePack(p, { fileExists, readDoc }).errors.some(m => /hulls\[.*ref/.test(m))).toBe(true);
    p = clone(); const m = p.modules.find(x => !x.w && !x.weaponId && x.kind === undefined)!; delete m.ref;
    expect(validatePack(p, { fileExists, readDoc }).errors.some(x => x.includes(`modules[${m.id}].ref`))).toBe(true);
    p = clone(); p.hulls[0].hull = 5000;
    expect(validatePack(p, { fileExists, readDoc }).errors.some(x => /sizeClass/.test(x))).toBe(true);
    p = clone(); p.modules.find(x => x.fam === 'shield')!.s = { warp: 3 } as any;
    expect(validatePack(p, { fileExists, readDoc }).errors.some(x => /unknown stat key 'warp'|unknown stat key/.test(x))).toBe(true);
    p = clone(); p.hulls.length = 40;
    expect(checkTargets(p).some(x => /hulls/.test(x))).toBe(true);
  });
});

describe('hull variant generator', () => {
  const bases = BASE_PACK.hulls.filter(h => !h.variantOf);
  it('is deterministic per seed and differs between seeds', () => {
    const h = bases[3];
    expect(hullVariant(h, 'armoured', 7)).toEqual(hullVariant(h, 'armoured', 7));
    expect(hullVariant(h, 'armoured', 7)).not.toEqual(hullVariant(h, 'armoured', 8));
    expect(yardVariants(bases, 5)).toEqual(yardVariants(bases, 5));
  });
  it('keeps the slot total, links to the base and inherits its ref', () => {
    for (const h of bases) for (const k of VARIANT_KINDS) {
      const v = hullVariant(h, k, 1), tot = (x: typeof h) => Object.values(x.slots).reduce((a, b) => a + b, 0);
      expect(tot(v), `${h.id} ${k}`).toBe(tot(h)); expect(v.variantOf).toBe(h.id); expect(v.ref).toEqual(h.ref); expect(v.stdModules).toBeUndefined();
    }
  });
  it('each kind moves stats the way its grammar says', () => {
    const h = bases.find(x => x.slots.U > 0 && x.slots.W > 0)!;
    const at = (k: typeof VARIANT_KINDS[number]) => hullVariant(h, k, 0);
    expect(at('armoured').hull).toBeGreaterThan(h.hull); expect(at('armoured').slots.D).toBe(h.slots.D + 1);
    expect(at('tuned').accel).toBeGreaterThan(h.accel); expect(at('tuned').slots.C).toBe(h.slots.C + 1);
    expect(at('hauler').cargo).toBeGreaterThan(h.cargo); expect(at('hauler').slots.W).toBe(h.slots.W - 1);
    expect(at('gunboat').slots.W).toBe(h.slots.W + 1); expect(at('gunboat').cargo).toBeLessThan(h.cargo);
  });
  it('a pack extended with every faction yard\'s variants still validates', () => {
    const p = clone(); p.hulls.push(...yardVariants(bases, 12345));
    const r = validatePack(p, { fileExists });
    expect(r.errors).toEqual([]);
  });
});

describe('manufacturer quality tiers and faults', () => {
  const sample = nonWeapon.filter(m => m.core).slice(0, 60);
  it('prime and masterwork are strictly better than standard on every positive stat; surplus is worse', () => {
    const base = nonWeapon.find(m => m.fam === 'shield')!;
    const by = (tier: string) => qualityVariant(base, MANUFACTURERS.find(m => m.tier === tier)!, 3);
    for (const k of Object.keys(base.s)) {
      expect(by('prime').s[k]).toBeGreaterThan(by('standard').s[k]); expect(by('masterwork').s[k]).toBeGreaterThan(by('prime').s[k]);
      expect(by('surplus').s[k]).toBeLessThan(by('standard').s[k]);
    }
    expect(QUALITY.masterwork.cost).toBeGreaterThan(QUALITY.prime.cost);
  });
  it('only surplus and standard roll faults, and a fault is recorded and priced in', () => {
    const faults = new Set<string>(); let faulty = 0;
    for (const m of sample) for (const mk of MANUFACTURERS) for (let seed = 0; seed < 3; seed++) {
      const v = qualityVariant(m, mk, seed);
      if (v.fault) { faulty++; faults.add(v.fault); expect(['surplus', 'standard']).toContain(v.tier); expect(v.name).toMatch(/\(/); }
    }
    expect(faulty).toBeGreaterThan(0); expect(faults.size).toBeGreaterThan(1);
  });
  it('is deterministic, refuses weapon modules, and a pack with every variant validates', () => {
    const m = sample[0], mk = MANUFACTURERS[0];
    expect(qualityVariant(m, mk, 9)).toEqual(qualityVariant(m, mk, 9));
    expect(() => qualityVariant(BASE_PACK.modules.find(x => x.weaponId)!, mk)).toThrow();
    const p = clone();
    for (const base of sample) for (const mk2 of MANUFACTURERS) p.modules.push(qualityVariant(base, mk2, 4));
    expect(validatePack(p, { fileExists }).errors).toEqual([]);
  });
});

describe('minor-group generator', () => {
  const majors = BASE_PACK.factions.filter(f => !f.minor);
  it('makes 2-4 groups per system, deterministically', () => {
    for (let sys = 0; sys < 200; sys++) {
      const g = minorGroups(77, sys, majors.slice(0, 6));
      expect(g.length).toBeGreaterThanOrEqual(2); expect(g.length).toBeLessThanOrEqual(4);
      expect(g).toEqual(minorGroups(77, sys, majors.slice(0, 6)));
      expect(new Set(g.map(x => x.name)).size).toBe(g.length);
    }
    expect(minorGroups(77, 5, majors)).not.toEqual(minorGroups(78, 5, majors));
  });
  it('covers every kind across a galaxy and never collides with authored ids', () => {
    const all = Array.from({ length: 180 }, (_, i) => minorGroups(1, i, majors)).flat();
    for (const k of MINOR_KINDS) expect(all.some(g => g.id.endsWith(`-${k}`)), k).toBe(true);
    const authored = new Set(BASE_PACK.factions.map(f => f.id));
    for (const g of all) { expect(authored.has(g.id)).toBe(false); expect(g.minor).toBe(true); }
    expect(new Set(all.map(g => g.id)).size).toBe(all.length);
  });
  it('a pack extended with a 180-system galaxy of minor groups validates', () => {
    const p = clone();
    for (let i = 0; i < 180; i++) p.factions.push(...minorGroups(1, i, majors));
    expect(validatePack(p, { fileExists }).errors).toEqual([]);
  });
});
