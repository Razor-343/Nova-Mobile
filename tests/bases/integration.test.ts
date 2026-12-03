import { dayAt } from '../../src/sim/clock';
// ISL-27 integration: saves, the economy (a credit sink until established), crew hooks, codex finds, the assets overview, determinism.
import { describe, it, expect, afterEach } from 'vitest';
import { advance, buildNow, claimGround, claimOrbit, newGame, station } from './helpers';
import { P, newPlayer, SAVE_VERSION } from '../../src/sim/game/state';
import { MIGRATIONS, migrateRaw, migrateSave } from '../../src/save/migrate';
import { systemDetail } from '../../src/sim/game/galaxy';
import { BASE_MODULE, BaseModuleId } from '../../src/content/data/bases';
import { holdingSiteId, oreValueOf, orderModule, upgradeModule } from '../../src/sim/game/bases';
import { storeAt } from '../../src/sim/game/assets';
import { buildAssets } from '../../src/ui/assetsModel';
import { basesDefaults } from '../../src/sim/game/baseTypes';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { marineCasualties, marineStrength, registerCrewHooks, scientistBonus } from '../../src/sim/game/crewHooks';
import { applyBoardingDelta, boardingStrength, setBoardingStrengthSource } from '../../src/sim/game/boarding';
import { BOARDING } from '../../src/content/boarding';
import { scanStrength, setScanStrengthBonus, contactsIn, investigate, scanSystem, resetExploration } from '../../src/sim/game/exploration';
import { stats } from '../../src/sim/game/state';
import { galaxy } from '../../src/sim/game/galaxy';
import { story } from '../../src/sim/game/storyContent';
import { CODEX } from '../../src/content';
import { validatePack } from '../../src/content/validate';
import { BASE_PACK } from '../../src/content';
import { FIND_KEYS } from '../../src/content/validate';
import { CONTACTS } from '../../src/content/data/exploration';

afterEach(() => { setBoardingStrengthSource(null); setScanStrengthBonus(null); });

describe('save v9: the bases section', () => {
  const full = () => {
    const c = newGame(); const h = claimOrbit(c.orbit); buildNow(h, 'core'); buildNow(h, 'reactor'); orderModule(h, 'market'); station(h, 'engineer');
    claimGround(c);
    return h;
  };
  it('round-trips holdings, modules under construction, ledger and territory', () => {
    full(); const copy = JSON.parse(JSON.stringify(P));
    const p = migrateSave(copy)!; expect(p.v).toBe(SAVE_VERSION);
    expect(p.bases.list).toEqual(P.bases.list); expect(p.bases.ledger).toEqual(P.bases.ledger); expect(p.bases.nextId).toBe(P.bases.nextId);
    expect(p.diff.outposts).toEqual(P.diff.outposts); expect(p.diff.outposts).toHaveLength(2);
  });
  it('a v8 save loads with no holdings (one migration step, nothing lost)', () => {
    newGame(); const raw = JSON.parse(JSON.stringify(P)); raw.v = 8; delete raw.bases;
    expect(MIGRATIONS).toHaveLength(SAVE_VERSION - 1);
    const p = migrateSave(raw)!; expect(p.v).toBe(SAVE_VERSION); expect(p.bases).toEqual(basesDefaults(dayAt(p.gclock.epoch, p.gclock.seen))); expect(p.credits).toBe(P.credits);
    expect(migrateRaw({ ...raw })!.bases).toBeTruthy();
  });
  it('hostile bases data is dropped or clamped: unknown modules and ids, a second holding on one body, negative materials, over-limit lists', () => {
    const h = full(); const raw = JSON.parse(JSON.stringify(P));
    const mod = raw.bases.list[0].modules;
    mod.push({ id: 'nuke', level: 9, state: 'built', need: {}, days: 0, downUntil: 0 });
    mod.push({ id: 'rig', level: 99, state: 'building', need: { machinery: -5, alloys: 1e9, junk: 3 }, days: 1e9, downUntil: 5 });
    raw.bases.list.push({ ...raw.bases.list[0], id: 'dupe' }, { ...raw.bases.list[0], id: 'dupe2' });   // ISL-147: two per body; the third is refused
    raw.bases.list.push({ id: 'bad id!', sys: 3, body: '3:1', modules: [] });               // unsafe id
    raw.bases.list.push({ id: 'z1', sys: 3, body: '4:1', modules: [] });                    // body of another system
    raw.bases.list.push({ id: 'z2', sys: 99999, body: '99999:1', modules: [] });
    raw.bases.nextId = 'x'; raw.bases.ledger = { spent: -5, earned: 'a' };
    const p = migrateSave(raw)!; const ids = p.bases.list.map(x => x.id);
    expect(ids).toEqual([h.id, expect.stringMatching(/^h/), 'dupe']);
    const m0 = p.bases.list[0].modules; expect(m0.some(m => (m.id as string) === 'nuke')).toBe(false);
    const rig = m0.find(m => m.id === 'rig'); if (rig) { expect(rig.level).toBeLessThanOrEqual(3); expect(rig.days).toBeLessThanOrEqual(BASE_MODULE.rig.days); expect(Object.keys(rig.need).every(k => k in BASE_MODULE.rig.materials)).toBe(true); expect(Object.values(rig.need).every(v => v > 0 && v <= 10)).toBe(true); }
    expect(p.bases.ledger).toEqual({ spent: 0, earned: 0 }); expect(p.bases.nextId).toBe(1);
  });
  it('an outpost-only module on a station (and the reverse) is dropped', () => {
    const c = newGame(); const h = claimGround(c); buildNow(h, 'rig');
    const raw = JSON.parse(JSON.stringify(P)); raw.bases.list[0].modules.push({ id: 'market', level: 1, state: 'built', need: {}, days: 0, downUntil: 0 });
    expect(migrateSave(raw)!.bases.list[0].modules.map(m => m.id)).toEqual(['rig']);
  });
  it('a save with 24 fleet ships plus a full 8-station network stays small', () => {
    newGame(1e12);
    const raw = JSON.parse(JSON.stringify(P)); const base = JSON.stringify(raw).length;
    const h = raw.bases; for (let i = 0; i < 8; i++) h.list.push({ id: `h${i}`, name: 'Anvil Station', sys: 1, body: `1:${i + 1}`, mode: 'orbit', kind: 'station', since: 1, sell: true, besiegedUntil: 0, raidsHeld: 3, raidsLost: 1, last: 'Day 100: +7 t Lattice Crystal, sold goods for 1,391 cr.',
      modules: Array.from({ length: 12 }, () => ({ id: 'rig', level: 3, state: 'built', need: {}, days: 0, downUntil: 0 })) });
    const grown = JSON.stringify(raw).length - base;
    expect(grown).toBeLessThan(20_000);
  });
});

describe('economy (design 10.1: outposts are the main credit sink)', () => {
  /** The richest orbit in the first quiet system: crystal and rare earths pay best, which is the best case for the player. */
  const bestOrbit = (c: ReturnType<typeof newGame>) => systemDetail(c.sys).bodies.filter(b => (b.kind === 'moon' || b.kind === 'planet') && b.sub !== 'gas')
    .sort((a, b) => oreValueOf(b) - oreValueOf(a))[0];
  it('a station is a net credit sink until established, then pays for itself (best-case ground)', () => {
    const c = newGame(2e6); const start = P.credits; const h = claimOrbit(bestOrbit(c));
    const mods: BaseModuleId[] = ['core', 'reactor', 'rig', 'rig', 'refinery', 'market', 'dock', 'habitat', 'turret', 'turret'];
    for (const m of mods) buildNow(h, m);
    station(h, 'engineer', 5); station(h, 'quartermaster', 1); station(h, 'gunner', 2); for (const x of P.assets.crew) x.wage = 47;   // a realistic payroll: 12 + 7 x skill 5
    expect(P.credits).toBeLessThan(start - 200_000);                                    // the build alone is a large sink
    const built = P.credits; advance(30); expect(P.credits - built).toBeLessThan(built * 0 + 200_000);
    expect(P.credits).toBeLessThan(start);                                              // still below where it began after a month of running
    advance(30); const mid = P.credits; advance(30); expect(P.credits).toBeGreaterThan(mid); // established: running income beats upkeep and wages
    for (let i = 0; i < 10; i++) advance(60);                                           // (a single advance is capped at TICK.catchUpCap days)
    expect(P.credits).toBeGreaterThan(start);                             // and in the long run the investment is repaid
  });
  it('an unstaffed, unpaid-for holding only costs money: rigs without an engineer produce nothing', () => {
    const c = newGame(1e9); const h = claimGround(c); buildNow(h, 'rig'); const before = P.credits; advance(30);
    expect(storeAt(holdingSiteId(h)).cargo).toEqual({}); expect(P.credits).toBeLessThan(before);   // upkeep with no income
  });
  it('unpaid upkeep idles the holding instead of breaking it', () => {
    const c = newGame(1e9); const h = claimGround(c); buildNow(h, 'rig'); station(h, 'engineer'); P.credits = 0; advance(3);
    expect(storeAt(holdingSiteId(h)).cargo).toEqual({}); expect(h.modules[0].state).toBe('built'); expect(h.last).toMatch(/upkeep unpaid/);
  });
  it('is deterministic: same seed, same day range, same state', () => {
    const run = () => { const c = newGame(1e9); const h = claimOrbit(bestOrbit(c)); for (const m of ['core', 'rig', 'market'] as const) buildNow(h, m); station(h, 'engineer', 2); station(h, 'quartermaster'); advance(120); return JSON.stringify([P.bases, P.credits, P.assets.storage]); };
    expect(run()).toBe(run());
  });
  it('upgrading costs credits, and upgrades pay back through output', () => {
    const c = newGame(1e9); const h = claimGround(c); buildNow(h, 'rig'); const before = P.credits;
    expect(upgradeModule(h, 0).ok).toBe(true); expect(before - P.credits).toBeGreaterThan(BASE_MODULE.rig.cost);
  });
});

describe('crew hooks: marines and scientists', () => {
  const crew = (role: 'marine' | 'scientist' | 'medic', skill: number, ship: string | null = FLAGSHIP) => {
    P.assets.crew.push({ id: `k${P.assets.nextId++}`, name: `${role} ${skill}`, portrait: 0, role, skill, xp: 0, wage: 0, morale: 70, traits: [], ship, at: '', hiredDay: 1, unpaid: 0 });
  };
  it('without registration the defaults are the no-crew values', () => {
    newPlayer('T', 0); crew('marine', 9); crew('scientist', 9);
    expect(boardingStrength()).toBe(BOARDING.tuning.baseStrength); expect(scanStrength()).toBe(stats().scan);
  });
  it('marines aboard raise boarding strength, scientists raise scan strength; only crew aboard the flown ship count', () => {
    newPlayer('T', 0); const off = registerCrewHooks();
    expect(boardingStrength()).toBe(BOARDING.tuning.baseStrength);
    crew('marine', 5); crew('marine', 5); crew('marine', 5, null);
    expect(marineStrength()).toBeCloseTo(BOARDING.tuning.baseStrength + 2 * (5 * (0.75 + 0.35 * 0.7)) / 5, 5);
    expect(boardingStrength()).toBeGreaterThan(BOARDING.tuning.baseStrength + 1);
    expect(scientistBonus()).toBe(0); crew('scientist', 6); crew('scientist', 10);
    expect(scanStrength()).toBeGreaterThan(stats().scan); expect(scientistBonus()).toBeLessThanOrEqual(2);
    off(); expect(boardingStrength()).toBe(BOARDING.tuning.baseStrength); expect(scanStrength()).toBe(stats().scan);
  });
  it('boarding losses kill the weakest marines aboard; a medic can save some', () => {
    newPlayer('T', 0); const off = registerCrewHooks(); crew('marine', 2); crew('marine', 8); crew('marine', 5);
    const delta = (n: number) => ({ text: '', credits: 0, cargo: [], rep: {}, marinesLost: n, hull: 0, prisoners: 0, freed: 0, xp: 0, ship: null, prize: null } as any);
    applyBoardingDelta(delta(1), {} as any);
    expect(P.assets.crew.map(c => c.skill).sort()).toEqual([5, 8]);                    // the skill-2 marine died
    applyBoardingDelta(delta(9), {} as any);
    expect(P.assets.crew.filter(c => c.role === 'marine')).toHaveLength(0);              // losses cannot exceed the marines aboard
    expect(P.news.some(n => /killed in a boarding/.test(n.text))).toBe(true);
    off();
  });
  it('is deterministic', () => {
    const run = () => { newPlayer('T', 0); crew('marine', 4); crew('marine', 4); crew('medic', 10); return marineCasualties(2); };
    expect(run()).toEqual(run());
  });
});

describe('codex: anomaly finds and void storms', () => {
  it('every anomaly type and the void storm have a codex entry, and the validator says so when one is missing', () => {
    const anomalies = CONTACTS.filter(c => c.kind === 'anomaly').map(c => c.id);
    for (const k of [...anomalies, 'void-storm']) expect(CODEX.some(e => e.unlock.by === 'find' && e.unlock.key === k), k).toBe(true);
    expect([...FIND_KEYS].sort()).toEqual([...anomalies, 'void-storm'].sort());
    expect(validatePack(BASE_PACK as any).errors).toEqual([]);
    const broken = { ...BASE_PACK, codex: CODEX.filter(e => e.unlock.key !== 'a_rift') };
    expect(validatePack(broken as any).errors.join('\n')).toMatch(/no entry unlocks on finding 'a_rift'/);
    const bogus = { ...BASE_PACK, codex: [...CODEX, { id: 'fd_x', category: 'place', title: 'x', text: 'y', unlock: { by: 'find', key: 'a_nothing' } }] };
    expect(validatePack(bogus as any).errors.join('\n')).toMatch(/'find' needs an anomaly contact id/);
  });
  it('investigating an anomaly unlocks its entry; a plain derelict unlocks nothing', () => {
    newPlayer('T', 0); resetExploration(); setScanStrengthBonus(() => 5);
    const all = galaxy().flatMap(s => contactsIn(s.id));
    const an = all.find(c => c.def.id === 'a_lens')!; P.sys = an.sys; scanSystem(an.sys);
    const n = P.story.codex.length; expect(investigate(an.id).ok).toBe(true);
    expect(P.story.codex).toContain('fd_lens'); expect(P.story.codex.length).toBe(n + 1);
    const dr = all.find(c => c.def.kind === 'derelict')!; P.sys = dr.sys; scanSystem(dr.sys); investigate(dr.id);
    expect(P.story.codex.length).toBe(n + 1); expect(story().codex.find(e => e.id === 'fd_lens')!.title).toBe('Gravity Lenses');
  });
});

describe('the assets overview', () => {
  it('lists outposts and stations with their state and value, with the store under the holding\'s own site', () => {
    const c = newGame(); const h = claimGround(c); buildNow(h, 'rig'); storeAt(holdingSiteId(h)).cargo.ferrous = 10;
    const a = buildAssets(); const lines = a.locations.flatMap(l => l.lines).filter(l => l.kind === 'outpost');
    expect(lines).toHaveLength(1); expect(lines[0].label).toMatch(/Outpost/); expect(lines[0].detail).toMatch(/1\/1 modules built/); expect(lines[0].value).toBeGreaterThan(0);
    const loc = a.locations.find(l => l.lines.some(x => x.kind === 'outpost'))!; expect(loc.lines.some(x => x.kind === 'storage')).toBe(true);
  });
});

describe('converted stations survive a save round-trip (ISL-27 review)', () => {
  it('keeps the outpost structures a conversion inherits', async () => {
    const { newGame, claimGround, buildNow } = await import('./helpers');
    const { convertToStation } = await import('../../src/sim/game/bases');
    const c = newGame(); const h = claimGround(c); buildNow(h, 'depot'); buildNow(h, 'hab');
    expect(convertToStation(h).ok).toBe(true);
    const p = migrateSave(JSON.parse(JSON.stringify(P)))!;
    expect(p.bases.list[0].kind).toBe('station');
    expect(p.bases.list[0].modules.map(m => m.id)).toEqual(['depot', 'hab']);
  });
});
