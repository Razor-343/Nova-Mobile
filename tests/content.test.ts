// ISL-20 content-pack validation: runs over the real packs, plus negative tests proving the validator bites.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { validatePack } from '../src/content/validate';
import { BASE_PACK } from '../src/content';
import type { ContentPack } from '../src/content/schema';
import { SLOTS } from '../src/content/schema';
import { autoFit } from '../src/content/data/autofit';
import { DIST_SCALE, SPEED_SCALE, MASS_SCALE } from '../src/content/scale';

const root = resolve(__dirname, '..');
const fileExists = (p: string) => existsSync(resolve(root, p));
const clone = (): ContentPack => structuredClone(BASE_PACK);
const errs = (p: unknown) => validatePack(p, { fileExists }).errors;
const has = (p: unknown, re: RegExp) => errs(p).some(m => re.test(m));

describe('real content packs', () => {
  it('base pack validates with no errors', () => {
    const r = validatePack(BASE_PACK, { fileExists });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it('has seed weapons (>=3) and ammo (>=4) with refs', () => {
    expect(BASE_PACK.weapons.length).toBeGreaterThanOrEqual(3);
    expect(BASE_PACK.ammo.length).toBeGreaterThanOrEqual(4);
    expect(BASE_PACK.modules.filter(m => m.kind === 'drive' || m.kind === 'armour').every(m => m.ref)).toBe(true);
  });
  it('auto-fitted loadouts for every hull fit slots and power', () => {
    const mod = new Map(BASE_PACK.modules.map(m => [m.id, m]));
    for (const h of BASE_PACK.hulls) for (const tech of [1, 3, 5]) {
      const fit = autoFit(h, tech, 7).map(id => mod.get(id)!);
      for (const s of SLOTS) expect(fit.filter(m => m.slot === s).length, `${h.id} ${s}`).toBeLessThanOrEqual(h.slots[s]);
      expect(h.power + fit.reduce((a, m) => a + m.power, 0), h.id).toBeGreaterThanOrEqual(0);
    }
  });
  it('scale constants are positive and documented', () => {
    for (const v of [DIST_SCALE, SPEED_SCALE, MASS_SCALE]) expect(v).toBeGreaterThan(0);
    expect(existsSync(resolve(root, 'docs/research/scaling.md'))).toBe(true);
  });
  it('legacy shims still export every original name', async () => {
    const d = await import('../src/data'); const ev = await import('../src/events');
    for (const k of ['FACTIONS', 'FACTION', 'COMMODITIES', 'COMMODITY', 'ECON', 'SLOT_NAME', 'MODULES', 'MODULE', 'SHIPS', 'SHIP', 'autoFit', 'RANKS']) expect(d, k).toHaveProperty(k);
    for (const k of ['EVENTS', 'choiceBlock']) expect(ev, k).toHaveProperty(k);
    expect(d.MODULES.length).toBeGreaterThan(90); expect(d.SHIPS.length).toBe(36); expect(ev.EVENTS.length).toBe(11);
  });
});

describe('validator rejects bad packs', () => {
  it('non-object / missing tables', () => {
    expect(validatePack(null).ok).toBe(false);
    expect(validatePack({}).ok).toBe(false);
  });
  it('schema: wrong type and bad enum', () => {
    const p = clone(); (p.weapons[0] as any).calibreMm = 'big'; (p.weapons[1] as any).family = 'phaser'; (p.weapons[2] as any).hardpoint = 'XXL';
    expect(has(p, /calibreMm/)).toBe(true); expect(has(p, /family/)).toBe(true); expect(has(p, /hardpoint/)).toBe(true);
  });
  it('duplicate ids', () => {
    const p = clone(); p.ammo.push({ ...p.ammo[0] });
    expect(has(p, /duplicate id 'pdc20-api'/)).toBe(true);
  });
  it('weapon without ref / missing research file / bad path', () => {
    let p = clone(); delete (p.weapons[0] as any).ref; expect(has(p, /ref/)).toBe(true);
    p = clone(); p.weapons[0].ref.researchDoc = 'docs/research/nope.md'; expect(has(p, /does not exist/)).toBe(true);
    p = clone(); p.ammo[0].ref.researchDoc = '../secret.md'; expect(has(p, /must be docs\/research/)).toBe(true);
  });
  it('drive and armour modules require ref', () => {
    const p = clone(); const m = p.modules.find(x => x.kind === 'drive')!; delete m.ref;
    expect(has(p, new RegExp(`modules\\[${m.id}\\]\\.ref`))).toBe(true);
    const q = clone(); delete q.modules.find(x => x.kind === 'armour')!.ref;
    expect(has(q, /\.ref: required/)).toBe(true);
  });
  it('hull stdModules: unknown, over slots, over power', () => {
    let p = clone(); p.hulls.find(h => h.id === 'skiff')!.stdModules = ['nope1']; expect(has(p, /unknown module 'nope1'/)).toBe(true);
    p = clone(); p.hulls.find(h => h.id === 'skiff')!.stdModules = ['pulse1', 'pulse1']; expect(has(p, /exceed 1 slots/)).toBe(true);
    p = clone(); p.hulls.find(h => h.id === 'skiff')!.stdModules = ['beam1', 'beam1', 'plasma1']; expect(has(p, /power budget/)).toBe(true);
  });
  it('faction enemy must exist', () => {
    const p = clone(); p.factions[0].enemies.push('ghosts'); expect(has(p, /unknown faction 'ghosts'/)).toBe(true);
  });
  it('ammo must fit the weapon calibre/family', () => {
    let p = clone(); p.weapons.find(w => w.id === 'pdc20')!.defaultAmmo = 'torp-blast'; expect(has(p, /does not fit/)).toBe(true);
    p = clone(); p.weapons.find(w => w.id === 'pdc20')!.calibreMm = 25; expect(has(p, /does not fit/)).toBe(true);
    p = clone(); p.weapons.find(w => w.id === 'pdc20')!.defaultAmmo = 'ghost'; expect(has(p, /unknown ammo/)).toBe(true);
  });
  it('event outcome probabilities must sum to 1', () => {
    const p = clone(); p.events[0].choices[0].outcomes[0].p = 0.9; expect(has(p, /sum to/)).toBe(true);
  });
  it('event cargo and rep targets must exist', () => {
    const p = clone(); p.events[0].choices[0].outcomes[0].cargo = ['unobtainium', 1, 2]; p.events[2].choices[2].outcomes[0].rep = ['nobody', 1];
    expect(has(p, /unknown commodity 'unobtainium'/)).toBe(true); expect(has(p, /unknown faction 'nobody'/)).toBe(true);
  });
  it('chain: broken next link, bad start, orphan step', () => {
    let p = clone(); p.chains[0].steps[0].choices[0].outcomes[0].next = 'gone'; expect(has(p, /unknown step 'gone'/)).toBe(true);
    p = clone(); p.chains[0].start = 'nowhere'; expect(has(p, /start: unknown step/)).toBe(true);
    p = clone(); p.chains[0].steps.push({ id: 'island', title: 't', text: 'x', choices: [{ label: 'l', outcomes: [{ p: 1, text: 'end' }] }] });
    expect(has(p, /orphan step 'island'/)).toBe(true);
  });
  it('orphans: non-core unreferenced ammo/module/commodity', () => {
    let p = clone(); p.ammo.push({ ...p.ammo[0], id: 'spare', core: false }); expect(has(p, /orphan: ammo 'spare'/)).toBe(true);
    p = clone(); p.ammo.push({ ...p.ammo[0], id: 'badfit', calibreMm: [900, 901], core: true }); expect(has(p, /fits no declared weapon/)).toBe(true);
    p = clone(); p.modules.push({ ...p.modules[0], id: 'lonely', core: false }); expect(has(p, /orphan: module 'lonely'/)).toBe(true);
    p = clone(); p.commodities.push({ id: 'dust', name: 'Dust', base: 1 }); expect(has(p, /orphan: commodity 'dust'/)).toBe(true);
    p = clone(); p.weapons.push({ ...p.weapons[0], id: 'w2', core: false }); expect(has(p, /orphan: weapon 'w2'/)).toBe(true);
  });
});
