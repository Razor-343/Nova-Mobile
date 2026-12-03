// ISL-60: exploration depth (design 8.7) and endgame (design 9.3): discovery generation and rewards, scan strength, probes,
// cartographer firsts, void storms, endgame unlock after the campaign, the weekly stronghold rotation, collection goals,
// and save compatibility (no version bump: a save without the new keys loads, a save with them keeps them).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { P, newPlayer, SAVE_VERSION, stats } from '../src/sim/game/state';
import { migrateSave, MIGRATIONS } from '../src/save/migrate';
import { galaxy, systemDetail } from '../src/sim/game/galaxy';
import { BASE_PACK } from '../src/content';
import { MODULE } from '../src/content/tables';
import { CONTACTS, STRONGHOLDS, STRONGHOLDS_PER_WEEK, GOALS, FIRSTS, PROBE, validateExploration } from '../src/content/data/exploration';
import * as X from '../src/sim/game/exploration';
import * as E from '../src/sim/game/endgame';
import { Arena, DEFAULT_BUDGETS } from '../src/sim/game/arena';
import { SIM_DT } from '../src/sim/units';
import { STORY_TICKS } from '../src/sim/game/arenaStory';
import { gateRegion } from '../src/sim/game/storyPlaces';
import { unlockCodex, codexView } from '../src/sim/game/codex';
import { bus } from '../src/core/events';
import { story } from '../src/sim/game/storyContent';
import { CAMPAIGN } from '../src/content/campaign/missions';
import { CODEX_ROUTE_ONLY } from '../src/content/data/exploration';
import { gameDay, setGameDay } from '../src/sim/clock';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
beforeEach(() => { newPlayer('Tester', 0); X.resetExploration(); E.resetEndgame(); X.setScanStrengthBonus(null); });
afterEach(() => X.setScanStrengthBonus(null));

const all = () => galaxy().flatMap(s => X.contactsIn(s.id));
const withContact = (pred: (c: X.Contact) => boolean) => all().find(pred)!;
const goTo = (sys: number) => { P.sys = sys; };
const probeModule = Object.values(MODULE).find(m => m.s.probes > 0)!.id;

describe('content', () => {
  it('validates, and the validator catches broken tables', () => {
    const hulls = BASE_PACK.hulls.map(h => h.id); const facs = BASE_PACK.factions.map(f => f.id);
    expect(validateExploration(hulls, facs)).toEqual([]);
    expect(validateExploration(hulls.filter(h => h !== 'pallbearer'), facs).some(e => e.includes('pallbearer'))).toBe(true);
    expect(validateExploration(hulls, facs.filter(f => f !== 'ashen'))).toContain('Ashen Court faction missing');
  });
  it('has the four named anomalies, each with a log entry', () => {
    const an = CONTACTS.filter(c => c.kind === 'anomaly');
    expect(an.map(a => a.id).sort()).toEqual(['a_ghost', 'a_lens', 'a_probe', 'a_rift']);
    for (const a of an) expect(a.log?.text.length).toBeGreaterThan(20);
  });
});

describe('discovery generation', () => {
  it('is deterministic and independent of the save', () => {
    const a = galaxy().map(s => X.contactsIn(s.id).map(c => c.id + c.def.id).join(','));
    X.resetExploration(); newPlayer('Other', 5);
    expect(galaxy().map(s => X.contactsIn(s.id).map(c => c.id + c.def.id).join(','))).toEqual(a);
  });
  it('spreads contacts across the galaxy, anomalies rare, and all four anomalies occur', () => {
    const c = all(); expect(c.length).toBeGreaterThan(100);
    const an = c.filter(x => x.def.kind === 'anomaly');
    expect(an.length / c.length).toBeLessThan(0.4); expect(an.length).toBeGreaterThan(5);
    expect(new Set(an.map(x => x.def.id)).size).toBe(4);
    expect(new Set(c.map(x => x.def.kind)).size).toBe(3);
  });
  it('unclaimed space holds more than settled space, and every system of the gate region holds at least two', () => {
    const avg = (f: (s: { faction: string }) => boolean) => { const l = galaxy().filter(f); return l.reduce((n, s) => n + X.contactsIn(s.id).length, 0) / l.length; };
    expect(avg(s => s.faction === 'none')).toBeGreaterThan(avg(s => s.faction !== 'none'));
    for (const s of gateRegion()) expect(X.contactsIn(s).length).toBeGreaterThanOrEqual(2);
    expect(X.contactsIn(gateRegion()[0]).some(c => c.def.kind === 'anomaly')).toBe(true);
  });
  it('ids are unique and resolvable', () => {
    const ids = all().map(c => c.id); expect(new Set(ids).size).toBe(ids.length);
    for (const c of all().slice(0, 30)) expect(X.contactById(c.id)?.def.id).toBe(c.def.id);
    expect(X.contactById('999:x0')).toBeNull();
  });
});

describe('scan strength gating', () => {
  it('defaults to the fitted scanner rating with no crew, and a crew bonus adds to it', () => {
    expect(X.scanStrength()).toBe(stats().scan);
    X.setScanStrengthBonus(() => 2); expect(X.scanStrength()).toBe(stats().scan + 2);
    X.setScanStrengthBonus(() => -99); expect(X.scanStrength()).toBe(0);
  });
  it('a ship without a scanner resolves nothing; more strength resolves harder contacts', () => {
    const c = withContact(x => x.def.scan === 3);
    P.mods = P.mods.filter(m => !MODULE[m].s.scan); goTo(c.sys);
    expect(X.scanStrength()).toBe(0); expect(X.scanSystem(c.sys)).toEqual([]); expect(X.contactStatus(c)).toBe('hidden');
    X.setScanStrengthBonus(() => 3);
    expect(X.contactStatus(c)).toBe('detectable');
    expect(X.scanSystem(c.sys).map(x => x.id)).toContain(c.id);
    expect(X.contactStatus(c)).toBe('revealed');
    expect(X.scanSystem(c.sys)).toEqual([]); // noted once
  });
  it('arrival (bus jumpArrived) reveals nothing: contacts are physical objects found by the sensors (ISL-62)', () => {
    const off = X.registerExplorationHandlers();
    const c = withContact(x => x.def.scan === 1); goTo(c.sys); X.setScanStrengthBonus(() => 3);
    bus.emit('jumpArrived', { systemId: c.sys }); off();
    expect(X.contactStatus(c)).toBe('detectable'); expect(X.contactView(c.sys).listed).toEqual([]); expect(X.contactView(c.sys).hidden).toBeGreaterThan(0);
  });
  it('a hidden contact cannot be investigated until revealed', () => {
    const c = withContact(x => x.def.scan === 3); goTo(c.sys); P.mods = P.mods.filter(m => !MODULE[m].s.scan);
    expect(X.investigate(c.id)).toMatchObject({ ok: false, msg: 'Not yet detected' });
  });
});

describe('investigating and rewards', () => {
  const reveal = (pred: (c: X.Contact) => boolean) => { const c = withContact(pred); goTo(c.sys); X.setScanStrengthBonus(() => 5); X.scanSystem(c.sys); return c; };
  it('pays data into P.data, awards exploration xp, and cannot be repeated', () => {
    const c = reveal(x => x.def.id === 'a_lens'); const xp0 = P.xp.exploration;
    const f = X.investigate(c.id);
    expect(f.ok).toBe(true); expect(f.data).toBeGreaterThanOrEqual(900 * (1 + stats().probes * 0.1) | 0); expect(f.data).toBeLessThanOrEqual(1500 * (1 + stats().probes * 0.1) + 1);
    expect(P.data).toBe(f.data); expect(P.xp.exploration).toBeGreaterThan(xp0); expect(f.log).toBe('Gravity lens');
    expect(X.investigate(c.id)).toMatchObject({ ok: false, msg: 'Already investigated' }); expect(P.data).toBe(f.data);
    expect(X.contactStatus(c)).toBe('done');
  });
  it('the roll is seeded by the contact, so a reload cannot re-roll it', () => {
    const c = reveal(x => x.def.id === 'a_lens'); const a = X.investigate(c.id).data;
    newPlayer('Tester', 0); X.setScanStrengthBonus(() => 5); goTo(c.sys); X.scanSystem(c.sys);
    expect(X.investigate(c.id).data).toBe(a);
  });
  it('credits and relics are paid; relics are cut to the free hold space', () => {
    const c = reveal(x => x.def.id === 'd_cache'); const cr0 = P.credits;
    const f = X.investigate(c.id); expect(f.credits).toBeGreaterThanOrEqual(500); expect(P.credits).toBe(cr0 + f.credits);
    expect(f.relics).toBe(1); expect(P.cargo.relics).toBe(1);
    const c2 = withContact(x => x.def.id === 'd_cache' && x.id !== c.id); goTo(c2.sys); X.scanSystem(c2.sys);
    P.cargo = { food: stats().cargo }; // full hold
    expect(X.investigate(c2.id).relics).toBe(0);
  });
  it('a rift costs hull but never kills, and no finding skips the galaxy clock', () => {
    const c = reveal(x => x.def.id === 'a_rift'); P.hull = 5;
    const f = X.investigate(c.id); expect(f.days).toBe(0); expect(P.hull).toBeGreaterThanOrEqual(1); expect(f.hull).toBe(4);
  });
  it('a ghost signal reveals contacts in nearby systems', () => {
    const c = reveal(x => x.def.id === 'a_ghost');
    const near = X.withinJumps(c.sys, 2).flatMap(s => X.contactsIn(s)).filter(k => k.def.scan <= X.scanStrength() + PROBE.boost);
    const f = X.investigate(c.id); expect(f.revealed.length).toBe(near.length);
    for (const k of near) expect(X.contactStatus(k)).toBe('revealed');
  });
  it('only works in the contact\'s own system', () => {
    const c = reveal(x => x.def.kind === 'scansite'); goTo((c.sys + 1) % galaxy().length);
    expect(X.investigate(c.id).msg).toBe('Not in this system');
  });
  it('the discovery log lists each anomaly and shows it once found', () => {
    expect(X.discoveryLog().every(l => !l.found && l.title === '???')).toBe(true);
    const c = reveal(x => x.def.id === 'a_probe'); X.investigate(c.id);
    const l = X.discoveryLog().find(x => x.id === 'a_probe')!; expect(l).toMatchObject({ found: true, title: 'Precursor probe' });
    expect(X.discoveryLog()).toHaveLength(4);
  });
});

describe('probes', () => {
  it('need a launcher, range and credits, then reveal what they can resolve from a distance', () => {
    const target = galaxy().find(s => s.id !== P.sys && X.withinJumps(P.sys, PROBE.jumps).includes(s.id) && X.contactsIn(s.id).length > 0)!;
    expect(X.probeBlock(target.id)).toBe('Needs a probe launcher');
    P.mods.push(probeModule); X.setScanStrengthBonus(() => 5);
    const far = galaxy().find(s => !X.withinJumps(P.sys, PROBE.jumps).includes(s.id) && s.id !== P.sys)!;
    expect(X.probeBlock(far.id)).toBe('Out of range');
    P.credits = 10; expect(X.probeBlock(target.id)).toBe('Cannot afford a probe'); P.credits = 1000;
    const r = X.launchProbe(target.id);
    expect(r.ok).toBe(true); expect(r.found.length).toBe(X.contactsIn(target.id).length); expect(P.credits).toBe(1000 - PROBE.cost);
    for (const c of r.found) expect(X.contactStatus(c)).toBe('revealed');
    expect(X.probeBlock(target.id)).toBe('Already surveyed by probe');
  });
  it('read one step beyond the ship\'s own scanner', () => {
    const c = withContact(x => x.def.scan === 3 && X.withinJumps(x.sys, PROBE.jumps).length > 0); goTo(X.withinJumps(c.sys, 1)[0]);
    P.mods.push(probeModule); X.setScanStrengthBonus(() => 2 - stats().scan); P.credits = 1000;
    expect(X.canResolve(c)).toBe(false); expect(X.canResolve(c, PROBE.boost)).toBe(true);
    expect(X.launchProbe(c.sys).found.map(f => f.id)).toContain(c.id);
  });
});

describe('cartographer firsts', () => {
  const sys = galaxy().find(s => systemDetail(s.id).bodies.filter(b => b.kind === 'planet' || b.kind === 'moon' || b.kind === 'field').length >= 2)!;
  const bodies = () => systemDetail(sys.id).bodies.filter(b => b.kind === 'planet' || b.kind === 'moon' || b.kind === 'field');
  it('pays for the first body, the first in a system, and a fully charted system, each once', () => {
    const bs = bodies(); const val = 1000;
    const first = X.surveyFirsts(bs[0], val);
    expect(first.bonus).toBe(Math.round(val * FIRSTS.body) + FIRSTS.systemFirst + (bs.length === 1 ? FIRSTS.systemComplete : 0));
    P.scanned[bs[0].id] = 1;
    expect(X.surveyFirsts(bs[0], val).bonus).toBe(0); // a re-scan pays nothing
    let total = 0;
    for (const b of bs.slice(1)) { const r = X.surveyFirsts(b, val); total += r.bonus; P.scanned[b.id] = 1; }
    expect(total).toBe(Math.round(val * FIRSTS.body) * (bs.length - 1) + FIRSTS.systemComplete);
    expect(X.surveyFirsts(bs[1], val).bonus).toBe(0);
  });
  it('ignores stations and derelicts', () => {
    const st = systemDetail(sys.id).bodies.find(b => b.kind === 'station' || b.kind === 'derelict' || b.kind === 'star');
    if (st) expect(X.surveyFirsts(st, 1000)).toEqual({ bonus: 0, lines: [] });
  });
});

describe('void storms', () => {
  it('hit only the gate region, vary by day, and drain a fraction of max shields', () => {
    const gate = gateRegion()[0]; const outside = galaxy().find(s => !gateRegion().includes(s.id))!.id;
    const days = Array.from({ length: 60 }, (_, i) => X.voidStorm(gate, i + 1));
    expect(days.some(d => d > 0)).toBe(true); expect(days.some(d => d === 0)).toBe(true);
    for (let d = 1; d < 60; d++) expect(X.voidStorm(outside, d)).toBe(0);
    expect(days).toEqual(Array.from({ length: 60 }, (_, i) => X.voidStorm(gate, i + 1)));
    expect(X.stormDrain(1, 200, 1)).toBeCloseTo(12); expect(X.stormDrain(0, 200, 5)).toBe(0);
  });
  it('drains the live arena player\'s shields in a storm, and not on a clear day', () => {
    const gate = gateRegion()[0]; const stormDay = Array.from({ length: 200 }, (_, i) => i + 1).find(d => X.voidStorm(gate, d) > 0)!;
    const clearDay = Array.from({ length: 200 }, (_, i) => i + 1).find(d => X.voidStorm(gate, d) === 0)!;
    for (const [day, drains] of [[stormDay, true], [clearDay, false]] as const) {
      newPlayer('Tester', 0); P.sys = gate; P.pos = null; setGameDay(day); P.hull = 1e9;
      const a = new Arena(DEFAULT_BUDGETS); a.on.toast = () => { }; a.load(gate, -1);
      const max = a.player.st.shieldMax; expect(max).toBeGreaterThan(0);
      a.player.shield = max; for (let i = 0; i < STORY_TICKS * 4; i++) a.step(SIM_DT);
      if (drains) expect(a.player.shield).toBeLessThan(max); else expect(a.player.shield).toBe(max);
    }
  });
});

describe('endgame unlock', () => {
  it('stays locked until the campaign has an ending, then opens', () => {
    expect(E.endgameUnlocked()).toBe(false); expect(E.strongholdBoard()).toEqual([]);
    expect(E.activeStronghold(0)).toBeNull(); expect(E.claimGoal('g_sys_half')).toBeNull();
    for (const e of ['seal', 'open', 'faction'] as const) { P.story.ending = e; expect(E.endgameUnlocked()).toBe(true); }
    P.story.ending = null; P.story.act = 3; expect(E.endgameUnlocked()).toBe(false); // act III alone is not the end
  });
  it('a stronghold needs the rank as well', () => {
    P.story.ending = 'seal'; const site = E.strongholdsOfWeek(E.weekOf(gameDay()))[0];
    expect(E.activeStronghold(site.sys)).toBeNull(); expect(E.strongholdBoard().every(r => !r.rankOk)).toBe(true);
    P.xp.combat = 1e7; expect(E.activeStronghold(site.sys)?.def.id).toBe(site.def.id);
    expect(E.strongholdBoard().every(r => r.rankOk)).toBe(true);
  });
});

describe('weekly stronghold rotation', () => {
  it('weeks are seven days and the countdown agrees', () => {
    expect([1, 7, 8, 14, 15].map(E.weekOf)).toEqual([0, 0, 1, 1, 2]);
    expect([1, 7, 8].map(E.daysToRotation)).toEqual([7, 1, 7]);
  });
  it('is seeded: the same week gives the same board, distinct types and systems, none in a capital', () => {
    for (let w = 0; w < 20; w++) {
      const b = E.strongholdsOfWeek(w); E.resetEndgame();
      expect(E.strongholdsOfWeek(w).map(s => s.def.id + s.sys)).toEqual(b.map(s => s.def.id + s.sys));
      expect(b).toHaveLength(STRONGHOLDS_PER_WEEK);
      expect(new Set(b.map(s => s.def.id)).size).toBe(b.length); expect(new Set(b.map(s => s.sys)).size).toBe(b.length);
      for (const s of b) expect(galaxy()[s.sys].capital).toBeFalsy();
    }
  });
  it('rotates: the board changes between weeks', () => {
    const key = (w: number) => E.strongholdsOfWeek(w).map(s => s.def.id + s.sys).join();
    expect(new Set(Array.from({ length: 12 }, (_, w) => key(w))).size).toBeGreaterThan(6);
  });
  it('a cleared stronghold stays cleared for its week only', () => {
    P.story.ending = 'seal'; P.xp.combat = 1e7;
    const s = E.strongholdsOfWeek(0)[0]; expect(E.claimStronghold(s)).not.toBeNull();
    expect(E.strongholdCleared(s)).toBe(true); expect(E.activeStronghold(s.sys, 1)).toBeNull(); expect(E.claimStronghold(s)).toBeNull();
    const next = E.strongholdsOfWeek(1).find(x => x.sys === s.sys && x.def.id === s.def.id);
    if (next) expect(E.strongholdCleared(next)).toBe(false);
  });
  it('the first clear pays in full with a trophy, a repeat of the same stronghold pays less and no trophy', () => {
    P.story.ending = 'seal'; P.xp.combat = 1e7; const d = STRONGHOLDS[0];
    const site = (w: number) => ({ def: d, sys: 3, week: w });
    const c0 = P.credits; const r1 = E.claimStronghold(site(0))!;
    expect(r1.credits).toBe(d.reward.credits); expect(r1.trophy).toBe(d.reward.trophy); expect(P.credits).toBe(c0 + d.reward.credits);
    const r2 = E.claimStronghold(site(1))!; expect(r2.credits).toBeLessThan(r1.credits); expect(r2.trophy).toBeNull();
    expect(E.trophies()).toEqual([d.reward.trophy]);
  });
});

describe('stronghold in the arena', () => {
  const arenaAt = (sys: number): Arena => { P.sys = sys; P.pos = null; P.hull = 1e9; const a = new Arena(DEFAULT_BUDGETS); a.on.toast = () => { }; a.load(sys, -1); return a; };
  it('spawns the boss and escorts only while the endgame is open and rank is met; killing the boss clears and pays it', () => {
    const site = E.strongholdsOfWeek(E.weekOf(gameDay()))[0];
    let a = arenaAt(site.sys); expect(a.ships.some(s => s.name === site.def.bossName)).toBe(false); // locked
    newPlayer('Tester', 0); P.story.ending = 'seal'; a = arenaAt(site.sys); expect(a.ships.some(s => s.name === site.def.bossName)).toBe(false); // rank
    newPlayer('Tester', 0); P.story.ending = 'seal'; P.xp.combat = 1e7;
    const toasts: string[] = []; P.sys = site.sys; P.pos = null; P.hull = 1e9;
    a = new Arena(DEFAULT_BUDGETS); a.on.toast = m => toasts.push(m); a.load(site.sys, -1);
    const boss = a.ships.find(s => s.name === site.def.bossName)!;
    expect(boss).toBeDefined(); expect(boss.faction).toBe('ashen'); expect(boss.def.id).toBe(site.def.boss);
    expect(a.ships.filter(s => s.name.startsWith(site.def.name + ' guard')).length).toBeGreaterThan(0);
    const c0 = P.credits; a.damage(boss, 1e12, null, a.player);
    expect(E.strongholdCleared(site)).toBe(true); expect(P.credits).toBe(c0 + site.def.reward.credits);
    expect(toasts.some(t => t.includes('cleared'))).toBe(true);
    const b = new Arena(DEFAULT_BUDGETS); b.on.toast = () => { }; b.load(site.sys, -1); // no respawn once cleared
    expect(b.ships.some(s => s.name === site.def.bossName)).toBe(false);
  });
});

describe('collection goals', () => {
  it('count codex entries, hulls flown and systems visited, and are claimed once after the endgame opens', () => {
    const half = Math.ceil(galaxy().length / 2);
    P.visited = Array.from({ length: half }, (_, i) => i);
    const g = () => E.goalViews().find(x => x.def.id === 'g_sys_half')!;
    expect(g()).toMatchObject({ have: half, need: half, met: true, claimed: false });
    expect(E.claimGoal('g_sys_half')).toBeNull(); // campaign not finished
    P.story.ending = 'open'; const c0 = P.credits;
    expect(E.claimGoal('g_sys_half')).toContain('Wayfarer'); expect(P.credits).toBe(c0 + GOALS.find(x => x.id === 'g_sys_half')!.credits);
    expect(E.claimGoal('g_sys_half')).toBeNull(); expect(g().claimed).toBe(true); expect(E.pilotTitle()).toBe('Wayfarer');
    expect(E.claimGoal('g_sys_all')).toBeNull(); // not met
  });
  it('count each hull flown once, from arrivals and docking', () => {
    const off = E.registerEndgameHandlers();
    expect(E.hullsFlown()).toBe(0); bus.emit('jumpArrived', { systemId: 0 }); expect(E.hullsFlown()).toBe(1);
    bus.emit('docked', { stationId: 'x' }); expect(E.hullsFlown()).toBe(1);
    for (const id of ['mule', 'gnat', 'warden']) { P.ship = id; bus.emit('jumpArrived', { systemId: 0 }); }
    expect(E.hullsFlown()).toBe(4); off();
    const v = E.goalViews().find(x => x.def.id === 'g_hulls_10')!; expect(v).toMatchObject({ have: 4, need: 10, met: false });
    expect(E.goalViews().find(x => x.def.id === 'g_hulls_all')!.need).toBeGreaterThan(100); // every hull in the pack
  });
  const PATRONS = ['concord', 'hegemony', 'combine', 'freehold'];
  // The codex entries a completed campaign grants: every mission without a patron gate, the player's patron route, and the ending.
  const grantedOnPath = (patron: string, ending: string): string[] => {
    const ids = new Set<string>();
    for (const m of CAMPAIGN) if (!m.requires?.patron || m.requires.patron === patron) for (const c of m.onComplete?.codex ?? []) ids.add(c);
    if (ending !== 'seal') { ids.add('pre_lee'); ids.add('pl_lee'); }
    return [...ids];
  };
  for (const ending of ['seal', 'open', 'faction']) for (const patron of PATRONS) {
    it(`the full-codex goal is reachable on the ${patron} route with the ${ending} ending`, () => {
      P.story.ending = ending as never;
      const v = () => E.goalViews().find(x => x.def.id === 'g_codex_all')!;
      expect(v().met).toBe(false);
      for (const id of grantedOnPath(patron, ending)) unlockCodex(id);
      // everything else is granted by play (scans, visits, trades), not by the campaign
      for (const e of story().codex) if (e.unlock.by !== 'campaign') unlockCodex(e.id);
      expect(v().have).toBe(v().need); expect(v().met).toBe(true);
      expect(E.claimGoal('g_codex_all')).not.toBeNull();
    });
  }
  it('no campaign entry outside the route-only list is gated behind one patron or ending', () => {
    const open = new Set(PATRONS.flatMap(p => grantedOnPath(p, 'seal')).filter(id => PATRONS.every(p => grantedOnPath(p, 'seal').includes(id))));
    for (const e of collectible()) if (e.unlock.by === 'campaign') expect(open.has(e.id), e.id).toBe(true);
  });
});

const collectible = () => story().codex.filter(e => !CODEX_ROUTE_ONLY.includes(e.id));

describe('weekly board', () => {
  it('does not move when war ownership changes, before or after the cache is reset', () => {
    P.story.ending = 'seal';
    const key = () => E.strongholdsOfWeek(0).map(s => s.def.id + s.sys).join();
    const before = key();
    for (const s of galaxy()) P.diff.owner[String(s.id)] = s.faction === 'ashen' ? 'concord' : 'ashen';
    expect(key()).toBe(before); E.resetEndgame(); expect(key()).toBe(before);
  });
});

describe('saves (no version bump)', () => {
  it('this feature adds no migration of its own: the chain ends at the v9 galaxy clock of ISL-65', () => {
    expect(SAVE_VERSION).toBe(16); expect(MIGRATIONS.length).toBe(15);   // ISL-142 added v12 (dev mark), ISL-148 v13 (storage by volume), ISL-144 v14 (arcs), ISL-145 v15 (formed galaxy), ISL-147 v16 (placed orbits)
  });
  it('a save without any exploration or endgame keys loads, with nothing discovered and the endgame locked', () => {
    const raw = JSON.parse(JSON.stringify(P)); for (const k of Object.keys(raw.looted)) if (k.startsWith('xp:')) delete raw.looted[k];
    const p = migrateSave(raw)!; expect(p).not.toBeNull();
    newPlayer('x', 0); Object.assign(P, p);
    expect(X.discoveryLog().every(l => !l.found)).toBe(true); expect(E.endgameUnlocked()).toBe(false);
    expect(E.goalViews().every(g => !g.claimed)).toBe(true);
  });
  it('discoveries, clears, goals and hulls survive a save round trip', () => {
    const c = withContact(x => x.def.id === 'a_lens'); goTo(c.sys); X.setScanStrengthBonus(() => 5); X.scanSystem(c.sys); X.investigate(c.id);
    P.story.ending = 'seal'; P.xp.combat = 1e7; E.claimStronghold(E.strongholdsOfWeek(0)[0]); E.noteFlown(); P.visited = galaxy().map(s => s.id); E.claimGoal('g_sys_all');
    const p = migrateSave(JSON.parse(JSON.stringify(P)))!;
    expect(p).not.toBeNull(); expect(p.looted).toEqual(P.looted);
    Object.assign(P, p);
    expect(X.isInvestigated(c.id)).toBe(true); expect(E.strongholdCleared(E.strongholdsOfWeek(0)[0])).toBe(true);
    expect(E.hullsFlown()).toBe(1); expect(E.pilotTitle()).toBe('Cartographer Royal');
  });
});
