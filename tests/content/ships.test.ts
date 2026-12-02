// ISL-146 (addendum E9): real ship classes, the design languages, the generated manufacturers, their hull variants, the SHIP
// resolver that rebuilds a maker hull from its id, and the shipyard stocking rules. Pure data and sim; the meshes are in
// tests/render/makers.test.ts.
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validatePack } from '../../src/content/validate';
import { validateDesignLanguages, validateShipMakers } from '../../src/content/validateShips';
import { BASE_PACK } from '../../src/content';
import type { ContentPack } from '../../src/content/schema';
import { SHIP_CLASS_IDS, SIZE_CLASS_HULL, MK_TIERS, SIZE_VARIANTS } from '../../src/content/schema';
import { SHIP_CLASSES, SHIP_CLASS, HULL_CLASS, shipClassOf, hullLengthM, hullCrew, hullMassT, baseHullId } from '../../src/content/data/shipClasses';
import { DESIGN_LANGUAGES } from '../../src/content/data/designLanguages';
import { shipMakers, shipMakerById, makerHull, makerHullId, parseMakerHullId, resolveMakerHull, makerBases, sizesFor, MAKER_COUNT, DEFAULT_MAKER_SEED } from '../../src/content/shipMakers';
import { SHIPS, SHIP, FACTION, GALAXY_SEED, SHIP_MAKERS } from '../../src/content/tables';
import { fresh } from '../world/helpers';
import { allSites, galaxy, type Site } from '../../src/sim/game/galaxy';
import { yardMakers, yardMakerHulls, yardStock, mkTiersAt, makerBarred, makerRegion, regionMakers, YARD_MAKERS, YARD_HULLS_PER_MAKER } from '../../src/sim/game/shipyards';
import { setGalaxySize, galaxySize } from '../../src/sim/game/galaxyScale';
import { P, buyShip, computeStats } from '../../src/sim/game/state';
import { migrateSave } from '../../src/save/migrate';

const root = resolve(__dirname, '../..');
const fileExists = (p: string) => existsSync(resolve(root, p));
const readDoc = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), 'utf8') : undefined);
const clone = (): ContentPack => structuredClone(BASE_PACK);
const errs = (p: unknown) => validatePack(p, { fileExists, readDoc }).errors;
const bases = SHIPS.filter(s => !s.variantOf);

describe('ship classes (E9.1)', () => {
  it('eighteen classes, every id once, every one with a research entry', () => {
    expect(SHIP_CLASSES.map(c => c.id).sort()).toEqual([...SHIP_CLASS_IDS].sort());
    expect(SHIP_CLASSES.length).toBe(18);
    const doc = readDoc('docs/research/ship-classes.md')!;
    for (const c of SHIP_CLASSES) { expect(doc, c.id).toContain('`' + c.id + '`'); expect(c.ref.researchDoc).toBe('docs/research/ship-classes.md'); }
  });
  it('bands are real-world plausible: ordered, warships grow with the class, haulers out-mass warships of the same length', () => {
    for (const c of SHIP_CLASSES) { expect(c.lengthM[0]).toBeLessThanOrEqual(c.lengthM[1]); expect(c.massT[0]).toBeLessThanOrEqual(c.massT[1]); expect(c.crew[0]).toBeLessThanOrEqual(c.crew[1]); }
    const war = ['fighter', 'corvette', 'frigate', 'destroyer', 'cruiser', 'battlecruiser', 'carrier'].map(id => SHIP_CLASS[id]);
    for (let i = 1; i < war.length; i++) { expect(war[i].lengthM[1]).toBeGreaterThanOrEqual(war[i - 1].lengthM[1]); expect(war[i].massT[1]).toBeGreaterThan(war[i - 1].massT[1]); }
    expect(SHIP_CLASS.fighter.lengthM[1]).toBeLessThanOrEqual(25); expect(SHIP_CLASS.frigate.lengthM[0]).toBeGreaterThanOrEqual(100); expect(SHIP_CLASS.carrier.lengthM[1]).toBeLessThanOrEqual(340);
    expect(SHIP_CLASS.tanker.massT[1]).toBeGreaterThan(SHIP_CLASS.battleship.massT[1]); expect(SHIP_CLASS.tanker.crew[1]).toBeLessThan(SHIP_CLASS.frigate.crew[0]);
  });
  it('every authored hull is mapped to a class whose size band and roles admit it; ids are unchanged', () => {
    for (const h of bases) {
      const cid = HULL_CLASS[h.id]; expect(cid, `${h.id} has no class`).toBeTruthy();
      const c = SHIP_CLASS[cid]; expect(h.sizeClass, `${h.id} in ${cid}`).toBeGreaterThanOrEqual(c.sizeClasses[0]); expect(h.sizeClass, `${h.id} in ${cid}`).toBeLessThanOrEqual(c.sizeClasses[1]);
      expect(c.roles, `${h.id} role ${h.role} in ${cid}`).toContain(h.role);
      expect(shipClassOf(h).id).toBe(cid);
    }
    for (const id of Object.keys(HULL_CLASS)) expect(SHIP[id], `${id} mapped but not a hull`).toBeTruthy();
    expect(bases.map(h => h.id)).toContain('warden'); expect(bases.map(h => h.id)).toContain('tyrant'); // saved ids still resolve
  });
  it('the real figures a hull stands for sit inside its class band and grow with hull points', () => {
    for (const h of bases) {
      const c = shipClassOf(h), L = hullLengthM(h), crew = hullCrew(h), mass = hullMassT(h);
      expect(L).toBeGreaterThanOrEqual(c.lengthM[0]); expect(L).toBeLessThanOrEqual(c.lengthM[1]);
      expect(crew).toBeGreaterThanOrEqual(c.crew[0]); expect(crew).toBeLessThanOrEqual(c.crew[1] + 5);
      expect(mass).toBeGreaterThanOrEqual(c.massT[0]); expect(mass).toBeLessThanOrEqual(c.massT[1] + 100);
    }
    expect(hullLengthM(SHIP.tribune)).toBeGreaterThan(hullLengthM(SHIP.revenant)); // 1,900 pts vs 900 pts, both destroyers
    expect(hullLengthM(SHIP.gnat)).toBeLessThan(hullLengthM(SHIP.warden));
  });
  it('unknown hulls still get a class from role and size, and variant ids resolve to their base', () => {
    expect(shipClassOf({ id: 'modhull', role: 'war', sizeClass: 4 }).id).toBe('cruiser');
    expect(shipClassOf({ id: 'modhull', role: 'mine', sizeClass: 2 }).id).toBe('mining');
    expect(baseHullId({ id: 'warden~kel-yards~m3L' })).toBe('warden'); expect(baseHullId({ id: 'warden-ar' })).toBe('warden'); expect(baseHullId({ id: 'x', variantOf: 'tyrant' })).toBe('tyrant');
    expect(shipClassOf({ id: 'warden~kel-yards~m3L', role: 'war', sizeClass: 3 }).id).toBe('frigate');
  });
  it('the validator bites: an unmapped hull, a hull outside its class band, a missing class', () => {
    const p = clone(); delete p.hullClasses!['warden']; expect(errs(p).some(e => /hull 'warden' has no class/.test(e))).toBe(true);
    const q = clone(); q.hullClasses!['gnat'] = 'battleship'; expect(errs(q).some(e => /hullClasses\.gnat: size class 1 outside/.test(e))).toBe(true);
    const r = clone(); r.shipClasses = r.shipClasses!.filter(c => c.id !== 'tug'); expect(errs(r).some(e => /class 'tug' is missing/.test(e))).toBe(true);
    const s = clone(); (s.shipClasses![0] as any).lengthM = [30, 10]; expect(errs(s).some(e => /lengthM: min 30 > max 10/.test(e))).toBe(true);
  });
});

describe('design languages (E9.2)', () => {
  it('thirty languages, unique kebab-case ids, every one validates and has a research entry', () => {
    expect(DESIGN_LANGUAGES.length).toBe(30);
    expect(new Set(DESIGN_LANGUAGES.map(l => l.id)).size).toBe(30);
    const e: string[] = []; validateDesignLanguages(DESIGN_LANGUAGES, e); expect(e).toEqual([]);
    const doc = readDoc('docs/research/design-languages.md')!;
    for (const l of DESIGN_LANGUAGES) expect(doc, l.id).toContain('`' + l.id + '`');
  });
  it('languages differ in shape, not just in colour: every silhouette family is used and no two languages share a vocabulary', () => {
    const sig = (l: typeof DESIGN_LANGUAGES[number]) => [l.primitives.join(), l.symmetry.join(), l.silhouette, l.cross, l.engines.join(), l.radiators.join(), l.wings.join(), l.fins.join()].join('|');
    expect(new Set(DESIGN_LANGUAGES.map(sig)).size).toBe(30);
    expect(new Set(DESIGN_LANGUAGES.map(l => l.silhouette)).size).toBe(10);
    expect(new Set(DESIGN_LANGUAGES.flatMap(l => l.primitives)).size).toBe(12);
  });
  it('the validator bites: an unknown enumeration, a paper-thin beam, too few languages', () => {
    const e: string[] = [];
    validateDesignLanguages([{ ...DESIGN_LANGUAGES[0], primitives: ['blob' as any] }, { ...DESIGN_LANGUAGES[1], ranges: { ...DESIGN_LANGUAGES[1].ranges, beam: [0.1, 0.2] } }], e);
    expect(e.some(x => /primitives: unknown value "blob"/.test(x))).toBe(true); expect(e.some(x => /paper-thin/.test(x))).toBe(true); expect(e.some(x => /expected about 30 languages, got 2/.test(x))).toBe(true);
    const p = clone(); p.designLanguages = p.designLanguages!.slice(0, 5); expect(errs(p).some(x => /about 30 languages/.test(x))).toBe(true);
  });
});

describe('manufacturer generator (E9.3)', () => {
  const makers = shipMakers();
  it('about 300 makers, all valid, ten per language', () => {
    expect(makers.length).toBe(MAKER_COUNT); expect(MAKER_COUNT).toBe(300);
    expect(validateShipMakers(makers, BASE_PACK, DESIGN_LANGUAGES)).toEqual([]);
    for (const l of DESIGN_LANGUAGES) expect(makers.filter(m => m.language === l.id).length, l.id).toBe(10);
    expect(SHIP_MAKERS).toBe(shipMakers(GALAXY_SEED)); // the game's table is the default-seed set
  });
  it('is deterministic from the galaxy seed, and another seed gives another galaxy of makers', () => {
    expect(JSON.stringify(shipMakers(DEFAULT_MAKER_SEED))).toBe(JSON.stringify(shipMakers(DEFAULT_MAKER_SEED, MAKER_COUNT)));
    const other = shipMakers(991);
    expect(other.length).toBe(MAKER_COUNT); expect(other.map(m => m.name)).not.toEqual(makers.map(m => m.name));
    expect(other.filter((m, i) => m.params.beam === makers[i].params.beam).length).toBeLessThan(10);
  });
  it('every maker has an original name, a home, 0-2 consistent faction ties, a tech level, a lore line and 2-5 classes within its tech', () => {
    const names = new Set<string>();
    for (const m of makers) {
      expect(names.has(m.name), m.name).toBe(false); names.add(m.name);
      expect(m.name).toMatch(/^[A-Z][A-Za-z&' -]+$/); expect(m.homeName.length).toBeGreaterThan(2); expect(m.lore).toContain(m.homeName); expect(m.lore.length).toBeGreaterThan(40);
      expect(MK_TIERS).toContain(m.tech); expect(m.home.u).toBeGreaterThanOrEqual(0); expect(m.home.u).toBeLessThanOrEqual(1);
      expect(m.factions.length).toBeLessThanOrEqual(2);
      for (const f of m.factions) { expect(FACTION[f]).toBeTruthy(); for (const g of m.factions) expect(FACTION[f].enemies, `${m.id} ties ${f} and ${g}`).not.toContain(g); }
      expect(m.classes.length).toBeGreaterThanOrEqual(2); expect(m.classes.length).toBeLessThanOrEqual(5);
      if (m.tech < 4) { expect(m.classes).not.toContain('battleship'); expect(m.classes).not.toContain('carrier'); }
    }
    // the spread of tech levels and faction ties is wide enough for the yards to differ by region
    for (const tier of MK_TIERS) expect(makers.filter(m => m.tech === tier).length, `Mk ${tier}`).toBeGreaterThan(10);
    expect(makers.filter(m => m.factions.length).length).toBeGreaterThan(150);
    expect(makers.filter(m => m.factions.some(f => FACTION[f]?.pirate)).every(m => ['ramhull', 'scrapwright'].includes(m.language))).toBe(true);
  });
  it('makers of one language spread across its ranges and cover its primitive x engine combinations', () => {
    for (const l of DESIGN_LANGUAGES) {
      const ms = makers.filter(m => m.language === l.id);
      const beams = ms.map(m => m.params.beam), [lo, hi] = l.ranges.beam;
      expect(Math.max(...beams) - Math.min(...beams), l.id).toBeGreaterThan((hi - lo) * 0.6);
      const combos = new Set(ms.map(m => `${m.params.primitive}/${m.params.engines}`));
      expect(combos.size, l.id).toBeGreaterThanOrEqual(Math.min(10, l.primitives.length * l.engines.length));
    }
  });
  it('finds a maker by id, and resolves the languages it builds in', () => {
    const m = makers[17]; expect(shipMakerById(m.id)).toBe(m); expect(shipMakerById('nobody')).toBeUndefined();
    expect(makerBases(m).every(b => m.classes.includes(HULL_CLASS[b.id]) && (!b.faction || m.factions.includes(b.faction)))).toBe(true);
    expect(makers.filter(m => makerBases(m).length === 0).length, 'makers that can build nothing').toBeLessThan(MAKER_COUNT * 0.05);
  });
});

describe('hull variants: Mk I-V and S/M/L/XL/capital (E9.5)', () => {
  const mk = shipMakers()[3];
  it('the id says how to rebuild the hull, and the resolver rebuilds it bit for bit', () => {
    const id = makerHullId('warden', mk.id, 3, 'L'); expect(parseMakerHullId(id)).toEqual({ base: 'warden', maker: mk.id, mk: 3, size: 'L' });
    expect(parseMakerHullId('warden')).toBeNull(); expect(parseMakerHullId('warden~x~m9L')).toBeNull(); expect(parseMakerHullId('warden~x~m3Q')).toBeNull();
    const h = makerHull(SHIP.warden, mk, 3, 'L'); expect(h.id).toBe(id);
    expect(JSON.stringify(resolveMakerHull(id))).toBe(JSON.stringify(h));
    expect(resolveMakerHull('warden~nobody~m3L')).toBeUndefined(); expect(resolveMakerHull('gnat~' + mk.id + '~m3C')).toBeUndefined(); // no such maker; a fighter is never capital
    expect(resolveMakerHull(makerHullId('warden-ar', mk.id, 2, 'M'))).toBeUndefined(); // a yard variant is not a base
  });
  it('SHIP resolves a maker hull from its id alone, so a saved id loads; enumerating SHIP still lists only registered hulls', () => {
    const id = makerHullId('tribune', mk.id, 4, 'XL');
    expect(SHIP[id]?.id).toBe(id); expect(id in SHIP).toBe(true); expect(SHIP['tribune~nobody~m4XL']).toBeUndefined(); expect('nope' in SHIP).toBe(false);
    expect(Object.keys(SHIP)).not.toContain(id); expect(SHIP[id]).toBe(SHIP[id]); // cached
  });
  it('tiers and sizes move the stats the right way, and a variant records what it is', () => {
    const base = SHIP.warden;
    const tiers = MK_TIERS.map(t => makerHull(base, mk, t, 'M'));
    for (let i = 1; i < tiers.length; i++) { expect(tiers[i].hull).toBeGreaterThan(tiers[i - 1].hull); expect(tiers[i].cost).toBeGreaterThan(tiers[i - 1].cost); expect(tiers[i].speed).toBeGreaterThanOrEqual(tiers[i - 1].speed); expect(tiers[i].power).toBeGreaterThan(tiers[i - 1].power); }
    expect(tiers[1].hull).toBe(base.hull); expect(tiers[0].hull).toBeLessThan(base.hull); // Mk II is the authored hull, Mk I the budget build
    expect(tiers[4].tech).toBe(5); expect(tiers[0].tech).toBe(base.tech);
    const sizes = sizesFor(base).map(s => makerHull(base, mk, 2, s));
    for (let i = 1; i < sizes.length; i++) { expect(sizes[i].hull).toBeGreaterThan(sizes[i - 1].hull); expect(sizes[i].mass).toBeGreaterThan(sizes[i - 1].mass); expect(sizes[i].cargo).toBeGreaterThanOrEqual(sizes[i - 1].cargo); expect(sizes[i].accel).toBeLessThanOrEqual(sizes[i - 1].accel); }
    expect(sizesFor(SHIP.gnat)).toEqual(['S', 'M', 'L']); expect(sizesFor(SHIP.warden)).toEqual(['S', 'M', 'L', 'XL']); expect(sizesFor(SHIP.lawgiver)).toEqual(SIZE_VARIANTS);
    const xl = makerHull(base, mk, 2, 'XL'); expect(xl.sizeVariant).toBe('XL'); expect(xl.mk).toBe(2); expect(xl.maker).toBe(mk.id); expect(xl.variantOf).toBe('warden'); expect(xl.stdModules).toBeUndefined();
    expect(xl.slots.U + xl.slots.D).toBe(base.slots.U + base.slots.D + 2); expect(xl.sizeClass).toBeGreaterThanOrEqual(base.sizeClass); expect(xl.hull).toBeLessThanOrEqual(SIZE_CLASS_HULL[xl.sizeClass][1]);
    expect(xl.name).toContain(mk.short); expect(xl.name).toContain('Mk II'); expect(xl.name).toContain('XL'); expect(xl.desc).toContain(mk.name);
    expect(() => makerHull(xl, mk, 2, 'M')).toThrow();
  });
  it('a maker build passes the hull schema and research check when put in a pack', () => {
    const p = clone(); p.hulls.push(makerHull(SHIP.warden, mk, 5, 'L'), makerHull(SHIP.mule, mk, 1, 'S'));
    expect(errs(p).filter(e => /hulls\[(warden|mule)~/.test(e))).toEqual([]);
    const q = clone(); q.hulls.push({ ...makerHull(SHIP.warden, mk, 5, 'L'), mk: 7 as any, sizeVariant: 'XXL' as any });
    expect(errs(q).some(e => /\.mk: expected Mk tier 1\.\.5/.test(e))).toBe(true); expect(errs(q).some(e => /\.sizeVariant/.test(e))).toBe(true);
  });
});

describe('shipyards stock makers by region and tech (E9.6)', () => {
  let yards: Site[];
  beforeAll(() => {
    fresh(0);
    yards = galaxy().flatMap(s => allSites(s.id)).filter(s => s.services.includes('shipyard'));
    expect(yards.length).toBeGreaterThan(5);
  });
  const siteAt = (tech: number) => yards.find(s => s.tech === tech) ?? yards.sort((a, b) => Math.abs(a.tech - tech) - Math.abs(b.tech - tech))[0];
  it('a yard carries YARD_MAKERS makers, all within its tech and none barred by its faction; the list is world data (same for every caller)', () => {
    for (const site of yards.slice(0, 12)) {
      const ms = yardMakers(site);
      expect(ms.length).toBe(YARD_MAKERS); expect(new Set(ms.map(m => m.id)).size).toBe(YARD_MAKERS);
      for (const m of ms) { expect(m.tech, `${site.id} ${m.id}`).toBeLessThanOrEqual(site.tech); if (!site.services.includes('black')) expect(makerBarred(m, site.faction), `${site.id} ${m.id}`).toBe(false); }
      P.credits += 12345; expect(yardMakers(site).map(m => m.id)).toEqual(ms.map(m => m.id));
    }
    const lists = yards.slice(0, 12).map(s => yardMakers(s).map(m => m.id).join());
    expect(new Set(lists).size).toBeGreaterThan(3); // different yards, different makers
  });
  it('the builds on offer are maker hulls the SHIP resolver can rebuild, in tiers the yard tech allows', () => {
    const site = siteAt(4);
    const hulls = yardMakerHulls(site);
    expect(hulls.length).toBeGreaterThan(0); expect(hulls.length).toBeLessThanOrEqual(YARD_MAKERS * YARD_HULLS_PER_MAKER);
    for (const h of hulls) {
      expect(h.maker).toBeTruthy(); expect(JSON.stringify(SHIP[h.id])).toBe(JSON.stringify(h));
      expect(h.mk!).toBeLessThanOrEqual(site.tech); expect(h.tech).toBeLessThanOrEqual(Math.max(site.tech, h.mk!));
      if (h.faction && !site.services.includes('black')) expect(h.faction).toBe(site.faction);
    }
    expect(JSON.stringify(yardMakerHulls(site))).toBe(JSON.stringify(hulls)); // seeded per yard
  });
  it('tech gates the Mk tiers: a tech-1 yard sells Mk I only, a tech-5 yard the maker\'s top two tiers', () => {
    const m3 = { tech: 3 } as any, m5 = { tech: 5 } as any;
    expect(mkTiersAt(1, m5)).toEqual([1]); expect(mkTiersAt(5, m3)).toEqual([2, 3]); expect(mkTiersAt(5, m5)).toEqual([4, 5]); expect(mkTiersAt(2, m5)).toEqual([1, 2]);
    const low = siteAt(1); if (low.tech === 1) for (const h of yardMakerHulls(low)) expect(h.mk).toBe(1);
  });
  it('faction ties bar a maker from enemy yards; a black-market yard still takes raider-tied makers', () => {
    const pirate = Object.values(FACTION).find(f => f.pirate && !f.minor && f.enemies.length)!;
    const lawful = Object.values(FACTION).find(f => !f.pirate && !f.minor && f.enemies.includes(pirate.id))!;
    expect(makerBarred({ factions: [pirate.id] } as any, lawful.id)).toBe(true);
    expect(makerBarred({ factions: [] } as any, lawful.id)).toBe(false);
    expect(makerBarred({ factions: [lawful.id] } as any, pirate.id)).toBe(true);
    const black = yards.find(s => s.services.includes('black'));
    if (black) expect(yardMakers(black).length).toBe(YARD_MAKERS);
  });
  it('yardStock keeps the ISL-53 rule for authored hulls and adds the maker builds, cheapest first, without the buyer\'s own ship', () => {
    const site = siteAt(3), stock = yardStock(site, 'warden');
    expect(stock.find(d => d.id === 'warden')).toBeUndefined();
    for (let i = 1; i < stock.length; i++) expect(stock[i].cost).toBeGreaterThanOrEqual(stock[i - 1].cost);
    for (const d of stock) { expect(d.tech).toBeLessThanOrEqual(Math.max(site.tech, d.mk ?? 0)); if (d.faction && !site.services.includes('black')) expect(d.faction).toBe(site.faction); }
    expect(stock.filter(d => d.maker && parseMakerHullId(d.id)).length).toBe(yardMakerHulls(site).length);
  });
  it('the unscaled galaxy is one region; a scaled galaxy spreads the makers over its regions', () => {
    expect(new Set(SHIP_MAKERS.map(makerRegion))).toEqual(new Set([0])); expect(regionMakers(0).length).toBe(MAKER_COUNT);
    const before = galaxySize();
    try {
      expect(setGalaxySize(2000)).toBe(true);
      const regions = new Set(SHIP_MAKERS.map(makerRegion)); expect(regions.size).toBeGreaterThan(3);
      const site = galaxy().flatMap(s => allSites(s.id)).find(s => s.services.includes('shipyard'))!;
      expect(yardMakers(site).length).toBe(YARD_MAKERS);
    } finally { setGalaxySize(before); }
  });
  it('a maker build can be bought and saved by id, and the save loads it again', () => {
    fresh(0); const site = siteAt(5); const h = yardMakerHulls(site)[0]; expect(h).toBeTruthy();
    P.credits = 1e9; for (const k of Object.keys(P.xp)) (P.xp as Record<string, number>)[k] = 1e6; for (const f of Object.keys(FACTION)) P.rep[f] = 100; // rank and standing are not what this test is about
    const r = buyShip(h.id, site.tech); expect(r.ok, r.msg).toBe(true); expect(P.ship).toBe(h.id);
    expect(computeStats(SHIP[P.ship], P.mods).hullMax).toBeGreaterThan(0);
    const loaded = migrateSave(JSON.parse(JSON.stringify(P)))!; expect(loaded.ship).toBe(h.id);
    expect(migrateSave({ ...JSON.parse(JSON.stringify(P)), ship: 'warden~nobody~m3L' })).toBeNull(); // an id the resolver cannot rebuild is rejected, as any unknown hull is
  });
});
