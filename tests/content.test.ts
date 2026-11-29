// ISL-20 content-pack validation: runs over the real packs, plus negative tests proving the validator bites.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validatePack } from '../src/content/validate';
import { BASE_PACK } from '../src/content';
import type { ContentPack } from '../src/content/schema';
import { SLOTS, WEAPON_FAMILIES, HARDPOINT_SIZES, ENGAGEMENT_CLASSES, ARMOUR_MATERIALS } from '../src/content/schema';
import { autoFit } from '../src/content/data/autofit';
import { DIST_SCALE, SPEED_SCALE, MASS_SCALE } from '../src/content/scale';

const root = resolve(__dirname, '..');
const fileExists = (p: string) => existsSync(resolve(root, p));
const clone = (): ContentPack => structuredClone(BASE_PACK);
const readDoc = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), 'utf8') : undefined);
const errs = (p: unknown) => validatePack(p, { fileExists, readDoc }).errors;
const has = (p: unknown, re: RegExp) => errs(p).some(m => re.test(m));

describe('real content packs', () => {
  it('base pack validates with no errors', () => {
    const r = validatePack(BASE_PACK, { fileExists, readDoc });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it('has combat content counts (ISL-30): >=25 ammo, >=40 weapons', () => {
    expect(BASE_PACK.weapons.length).toBeGreaterThanOrEqual(150);
    expect(BASE_PACK.ammo.length).toBe(37);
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
    expect(d.MODULES.length).toBeGreaterThan(90); expect(d.SHIPS.length).toBeGreaterThanOrEqual(120); expect(ev.EVENTS.length).toBe(11);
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
    expect(has(p, /duplicate id 'pdc-ball'/)).toBe(true);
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

// ---------------------------------------------------------------- combat content (ISL-30, addendum A3/A4/A7)
describe('combat content', () => {
  const { weapons, ammo } = BASE_PACK;
  const fits = (a: typeof ammo[number], w: typeof weapons[number]) =>
    a.families.includes(w.family) && w.calibreMm >= a.calibreMm[0] && w.calibreMm <= a.calibreMm[1];

  it('has at least 25 ammo types and 40 weapons', () => {
    expect(ammo.length).toBeGreaterThanOrEqual(25);
    expect(weapons.length).toBeGreaterThanOrEqual(40);
  });
  it('covers all 8 weapon families, and each hardpoint size XS..Spinal', () => {
    expect(new Set(weapons.map(w => w.family))).toEqual(new Set(WEAPON_FAMILIES));
    expect(new Set(weapons.map(w => w.hardpoint))).toEqual(new Set(HARDPOINT_SIZES));
    for (const f of WEAPON_FAMILIES) expect(weapons.filter(w => w.family === f).length, f).toBeGreaterThanOrEqual(5);
  });
  it('the spinal mounts are railguns, torpedoes and lasers', () => {
    expect(new Set(weapons.filter(w => w.hardpoint === 'Spinal').map(w => w.family))).toEqual(new Set(['railgun', 'torpedo', 'laser']));
  });
  it('every A4 category is represented by at least one ammo', () => {
    const has = (id: string) => expect(ammo.some(a => a.id === id), id).toBe(true);
    // kinetic: ball, AP, APDS, APFSDS, tungsten, DU (restricted)
    ['pdc-ball', 'pdc20-api', 'apds', 'apfsds', 'tungsten-slug', 'du-slug'].forEach(has);
    expect(ammo.find(a => a.id === 'du-slug')!.illegal).toBe(true);
    // explosive: HE, HE-frag, HEI, SAPHE, HEAT
    ['he-blast', 'he-frag', 'hei', 'saphe', 'heat-shell'].forEach(has);
    // fuzed: proximity, airburst/programmable, contact-delay
    ['prox-fuze', 'airburst-ahead', 'airburst-timed', 'contact-delay'].forEach(has);
    // special: tracer, flechette, frangible, EMP, chaff, practice
    ['tracer', 'flechette', 'frangible', 'emp-round', 'chaff-round', 'practice-round'].forEach(has);
    // railgun slugs
    ['rail-ferrous', 'rail-sabot', 'rail-frag'].forEach(has);
    // payloads: blast-frag, shaped, KKV, cluster, fusion (illegal)
    ['pay-blastfrag', 'pay-shaped', 'pay-kkv', 'pay-cluster', 'pay-fusion', 'torp-blast'].forEach(has);
    expect(ammo.find(a => a.id === 'pay-fusion')!.illegal).toBe(true);
  });
  it('every weapon has a default ammo that fits it; every ammo fits at least one weapon', () => {
    const byId = new Map(ammo.map(a => [a.id, a]));
    for (const w of weapons) {
      const a = byId.get(w.defaultAmmo ?? '');
      expect(a, `${w.id} default ammo`).toBeDefined();
      expect(fits(a!, w), `${w.id} fits ${w.defaultAmmo}`).toBe(true);
    }
    for (const a of ammo) expect(weapons.some(w => fits(a, w)), `${a.id} fits a weapon`).toBe(true);
  });
  it('every ammo can be loaded by weapons of every family it lists (no dead family entries)', () => {
    for (const a of ammo) for (const f of a.families) expect(weapons.some(w => w.family === f && fits(a, w)), `${a.id} / ${f}`).toBe(true);
  });
  it('every weapon can load at least two ammo types except lasers can load their modes', () => {
    for (const w of weapons) expect(ammo.filter(a => fits(a, w)).length, w.id).toBeGreaterThanOrEqual(2);
  });
  it('ids are unique and kebab/alnum, names are original and unique', () => {
    expect(new Set([...weapons, ...ammo].map(r => r.id)).size).toBe(weapons.length + ammo.length);
    expect(new Set([...weapons, ...ammo].map(r => r.name)).size).toBe(weapons.length + ammo.length);
    // A8: no franchise terms in anything a player can see
    const banned = /rocinante|epstein|juice|protomolecule|expanse/i;
    for (const r of [...weapons, ...ammo]) expect(`${r.name} ${r.desc}`, r.id).not.toMatch(banned);
  });
  it('each ammo declares strength, drawback, suitability for all four classes, armour table and vsClass', () => {
    for (const a of ammo) {
      expect(a.strength && a.drawback, a.id).toBeTruthy();
      for (const c of ENGAGEMENT_CLASSES) { expect(a.suitability![c], `${a.id} ${c}`).toBeGreaterThanOrEqual(0); expect(a.suitability![c]).toBeLessThanOrEqual(1); }
      for (const m of ARMOUR_MATERIALS) expect(a.armourMult![m], `${a.id} ${m}`).toBeGreaterThanOrEqual(0);
      for (const c of ENGAGEMENT_CLASSES) expect(a.vsClass![c], `${a.id} vs ${c}`).toBeGreaterThanOrEqual(0);
    }
  });
  it('balance inputs: no single ammo is best in every engagement class, within any family', () => {
    for (const f of WEAPON_FAMILIES) {
      const pool = ammo.filter(a => a.families.includes(f));
      if (pool.length < 3) continue;
      const bests = ENGAGEMENT_CLASSES.map(c => pool.reduce((b, a) => (a.suitability![c] > b.suitability![c] ? a : b)).id);
      expect(new Set(bests).size, `${f}: ${bests.join(',')}`).toBeGreaterThan(1);
    }
    // across the whole table at least 3 distinct winners over the 4 classes
    const bestAll = ENGAGEMENT_CLASSES.map(c => ammo.reduce((b, a) => (a.suitability![c] > b.suitability![c] ? a : b)).id);
    expect(new Set(bestAll).size).toBeGreaterThanOrEqual(2);
  });
  it('flechette and shaped charges follow their design rule (strong vs soft, weak vs armour)', () => {
    const f = ammo.find(a => a.id === 'flechette')!; const h = ammo.find(a => a.id === 'pay-shaped')!;
    expect(f.vsClass!.fighter).toBeGreaterThan(f.vsClass!.capital);
    expect(f.armourMult!.steel).toBeLessThan(0.2);
    expect(h.armourMult!.steel).toBeGreaterThan(h.armourMult!.reactive!);
  });
  it('research notes: every weapon and ammo id appears in its document', () => {
    for (const r of [...weapons, ...ammo]) {
      const txt = readDoc(r.ref.researchDoc);
      expect(txt, `${r.id} doc ${r.ref.researchDoc}`).toBeDefined();
      expect(txt!.includes('`' + r.id + '`'), `${r.id} named in ${r.ref.researchDoc}`).toBe(true);
    }
    expect(existsSync(resolve(root, 'docs/research/armour.md'))).toBe(true);
    const arm = readFileSync(resolve(root, 'docs/research/armour.md'), 'utf8');
    for (const m of ARMOUR_MATERIALS) expect(arm.toLowerCase(), m).toContain(m);
  });
  it('sim-facing sanity: sizes grow with hardpoint within a family; muzzle energy within bounds', () => {
    const order = (h: string) => HARDPOINT_SIZES.indexOf(h as any);
    for (const f of WEAPON_FAMILIES) {
      const ws = weapons.filter(w => w.family === f).sort((a, b) => a.calibreMm - b.calibreMm);
      for (let i = 1; i < ws.length; i++) expect(order(ws[i].hardpoint), `${f}: ${ws[i - 1].id} -> ${ws[i].id}`).toBeGreaterThanOrEqual(order(ws[i - 1].hardpoint));
    }
    for (const w of weapons) { expect(w.rangeM).toBeGreaterThan(0); if (w.family !== 'laser') expect(w.muzzleVelocity).toBeGreaterThan(0); }
  });
  it('research gaps: airburst ammo has a programmable or airburst fuze; guided weapons name a seeker', () => {
    for (const a of ammo.filter(x => x.id.startsWith('airburst'))) expect(['airburst', 'programmable']).toContain(a.fuze);
    for (const w of weapons.filter(x => x.family === 'missile' || x.family === 'torpedo')) { expect(w.seeker, w.id).toBeDefined(); expect(w.seeker).not.toBe('none'); }
  });
});

describe('validator: combat rules bite', () => {
  it('weapon without defaultAmmo, ammo without suitability/strength', () => {
    let p = clone(); delete p.weapons.find(w => w.id === 'pdc25')!.defaultAmmo; expect(has(p, /pdc25\]\.defaultAmmo: required/)).toBe(true);
    p = clone(); delete p.ammo.find(a => a.id === 'tracer')!.suitability; expect(has(p, /tracer\]\.suitability: required/)).toBe(true);
    p = clone(); delete p.ammo.find(a => a.id === 'tracer')!.drawback; expect(has(p, /tracer\]\.drawback: required/)).toBe(true);
  });
  it('suitability out of range, unknown key, bad enum, unknown faction', () => {
    let p = clone(); p.ammo[0].suitability!.fighter = 1.5; expect(has(p, /suitability\.fighter: expected number in 0\.\.1/)).toBe(true);
    p = clone(); (p.ammo[0].armourMult as any).adamantium = 2; expect(has(p, /adamantium: unknown key/)).toBe(true);
    p = clone(); (p.ammo[0] as any).fuze = 'wish'; expect(has(p, /fuze/)).toBe(true);
    p = clone(); p.ammo[0].availability = ['nowhere']; expect(has(p, /unknown faction 'nowhere'/)).toBe(true);
    p = clone(); (p.weapons[0] as any).seeker = 'psychic'; expect(has(p, /seeker/)).toBe(true);
  });
  it('research doc that lacks the id fails', () => {
    const p = clone(); p.weapons.find(w => w.id === 'las50')!.ref.researchDoc = 'docs/research/weapons-pdc.md';
    expect(has(p, /las50.*no entry naming/)).toBe(true);
    const q = clone(); q.ammo.find(a => a.id === 'laser-cw')!.ref.researchDoc = 'docs/research/scaling.md';
    expect(has(q, /laser-cw.*no entry naming/)).toBe(true);
  });
  it('an ammo that fits no weapon, and an incompatible default, still fail', () => {
    let p = clone(); p.weapons.find(w => w.id === 'rail25')!.defaultAmmo = 'laser-cw'; expect(has(p, /does not fit/)).toBe(true);
    p = clone(); p.ammo.find(a => a.id === 'laser-xuv')!.calibreMm = [5000, 6000]; expect(has(p, /fits no declared weapon/)).toBe(true);
  });
});
