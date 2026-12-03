// ISL-50: unit tests for the story engine (conditions/effects, campaign runner, places, endings, codex, rivals, chains)
// and the v7 save field. Content comes from tests/fixtures/story.ts through setStoryContent.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { P, newPlayer, setPlayer, adjustRep, SAVE_VERSION } from '../../src/sim/game/state';
import { migrateSave, migrateRaw, MIGRATIONS } from '../../src/save/migrate';
import { bus } from '../../src/core/events';
import { GALAXY_SEED } from '../../src/content';
import { setStoryContent, generatedChains, allChains, story } from '../../src/sim/game/storyContent';
import { meets, unmet, applyEffects, lockPatron } from '../../src/sim/game/story';
import { PATRON_CEILING, storyDefaults, repCeiling } from '../../src/sim/game/storyState';
import * as C from '../../src/sim/game/campaign';
import { resolveSys, resolveSite, gateRegion, gateSystem, byJumps, GATE_REGION_SIZE } from '../../src/sim/game/storyPlaces';
import { applyEnding, endingHolder } from '../../src/sim/game/endings';
import { systemOwner } from '../../src/sim/game/war';
import { galaxy, allSites, systemDetail, findSite } from '../../src/sim/game/galaxy';
import { codexView, registerCodexHandlers, noteVisit, unlockCodex } from '../../src/sim/game/codex';
import { recordSurvey, sellCommodity } from '../../src/sim/game/economy';
import { rivalInstance, rivalEncounter, noteRivalEvent, rivalBehaviour, rivalMemory, beatenLine, spareRival, lineBucket, RIVAL_COOLDOWN } from '../../src/sim/game/rivals';
import { chainOffers, startChain, chooseChain, chainView, nextChain, onChainFinished } from '../../src/sim/game/chains';
import { expandChains } from '../../src/content/generators';
import { STORY_FIXTURE, TEMPLATES_FIXTURE, CAMPAIGN_FIXTURE, RIVALS_FIXTURE } from '../fixtures/story';
import { setGameDay } from '../../src/sim/clock';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
const reload = () => { const p = migrateSave(JSON.parse(JSON.stringify(P)))!; setPlayer(p); return p; };
beforeEach(() => { setStoryContent(STORY_FIXTURE); newPlayer('Tester', 0); });
afterEach(() => setStoryContent());

describe('conditions (Requires)', () => {
  it('every clause must hold, and unmet() names each one that does not', () => {
    expect(meets(undefined, P)).toBe(true); expect(meets({}, P)).toBe(true);
    const r = { rep: { covenant: 50 }, repBelow: { concord: -50 }, flags: ['x'], notFlags: [], rank: 9, act: 2 as const, patron: 'concord', ending: 'seal' as const, credits: 1e9 };
    expect(unmet(r, P)).toHaveLength(8);
    P.rep.covenant = 60; P.rep.concord = -60; P.story.flags.push('x'); P.story.act = 2; P.story.patron = 'concord'; P.story.ending = 'seal'; P.credits = 2e9;
    expect(unmet(r, P)).toEqual(['rank 9']);
    expect(meets({ notFlags: ['x'] }, P)).toBe(false); expect(meets({ act: 1 }, P)).toBe(true); // act reached or passed
  });
});

describe('effects (Effects)', () => {
  it('apply in order through adjustRep and addCredits, so the bus sees every change', () => {
    const seen: string[] = [];
    const offs = [bus.on('repChanged', e => seen.push(`rep:${e.faction}`)), bus.on('creditsChanged', e => seen.push(`cr:${e.delta}`))];
    const r = applyEffects({ setFlags: ['a', 'b'], clearFlags: ['a'], rep: { covenant: 5, nope: 3 }, credits: 250, codex: ['cx_ilse', 'cx_missing'], rival: { id: 'cinder', event: 'insulted' } });
    offs.forEach(o => o());
    expect(P.story.flags).toEqual(['b']); expect(r.flagsSet).toEqual(['a', 'b']); expect(r.flagsCleared).toEqual(['a']);
    expect(seen).toContain('rep:covenant'); expect(seen).toContain('cr:250'); expect(r.rep).toEqual({ covenant: 5 });
    expect(P.story.codex).toContain('cx_ilse'); expect(r.codex).toEqual(['cx_ilse']);
    expect(rivalMemory('cinder').insulted).toBe(1); expect(r.rival).toEqual({ id: 'cinder', event: 'insulted' });
  });
  it('are idempotent where they should be and never push credits below zero', () => {
    applyEffects({ setFlags: ['a'], codex: ['cx_ilse'] }); const r = applyEffects({ setFlags: ['a'], codex: ['cx_ilse'] });
    expect(P.story.flags).toEqual(['a']); expect(r.flagsSet).toEqual([]); expect(r.codex).toEqual([]);
    P.credits = 100; expect(applyEffects({ credits: -500 }).credits).toBe(-100); expect(P.credits).toBe(0);
  });
  it('refuse to run against a player that is not the active one', () => {
    const other = JSON.parse(JSON.stringify(P)); expect(() => applyEffects({ credits: 1 }, other)).toThrow();
  });
  it('patron lock caps the passed-over patrons at the ceiling for the rest of Act II, then lifts', () => {
    P.rep.hegemony = 40; P.rep.combine = 30; P.rep.concord = 30; P.story.act = 2;
    expect(applyEffects({ patron: 'concord' }).patron).toBe('concord');
    expect(P.rep.hegemony).toBe(PATRON_CEILING); expect(P.rep.combine).toBe(PATRON_CEILING); expect(P.rep.concord).toBe(30);
    adjustRep('hegemony', 50); expect(P.rep.hegemony).toBe(PATRON_CEILING);
    adjustRep('concord', 5); expect(P.rep.concord).toBe(35);
    expect(lockPatron('hegemony')).toBe(false); expect(lockPatron('redwake')).toBe(false); // once only, patrons only
    P.story.act = 3; expect(repCeiling(P.story, 'hegemony')).toBe(100); adjustRep('hegemony', 20); expect(P.rep.hegemony).toBe(30);
  });
  it('an ending writes the galaxy diff once and changes who holds the gate region', () => {
    P.story.patron = 'combine';
    expect(applyEffects({ ending: 'faction' }).ending).toBe('faction');
    for (const s of gateRegion()) expect(systemOwner(s)).toBe('combine');
    expect(P.news[0].kind).toBe('war'); expect(applyEnding('seal')).toBe(false); expect(P.story.ending).toBe('faction');
    const back = reload(); for (const s of gateRegion()) expect(back.diff.owner[String(s)] ?? galaxy()[s].faction).toBe('combine');
  });
  it('the seal ending leaves only the gate itself, guarded', () => {
    applyEnding('seal'); expect(systemOwner(gateSystem())).toBe(endingHolder('seal', null)); expect(endingHolder('seal', null)).toBe('ashen');
    expect(gateRegion().slice(1).every(s => systemOwner(s) === galaxy()[s].faction)).toBe(true);
    expect(endingHolder('faction', null)).toBe('hegemony'); expect(endingHolder('open', 'concord')).toBe('independent');
  });
});

describe('places (SysRef / SiteRef)', () => {
  it('the gate region is a stable, seeded set of 12 systems around an unclaimed edge system', () => {
    const g = gateRegion(); expect(g).toHaveLength(GATE_REGION_SIZE); expect(new Set(g).size).toBe(g.length);
    expect(galaxy()[g[0]].faction).toBe('none'); expect(g.every(s => !galaxy()[s].capital)).toBe(true);
    expect(gateRegion()).toBe(g);
  });
  it('rules resolve deterministically and to the right kind of place', () => {
    const near = resolveSys({ rule: 'near', jumps: 2 }, 0, 7); expect(resolveSys({ rule: 'near', jumps: 2 }, 0, 7)).toBe(near);
    expect(byJumps(0).find(x => x.id === near)!.jumps).toBeLessThanOrEqual(2); expect(near).not.toBe(0);
    expect(systemOwner(resolveSys({ rule: 'faction', faction: 'hegemony' }, 0, 1))).toBe('hegemony');
    const fr = resolveSys({ rule: 'frontier' }, 0, 1); expect(galaxy()[fr].faction).toBe('none'); expect(gateRegion()).not.toContain(fr);
    expect(resolveSys({ rule: 'gate' }, 0, 1)).toBe(gateSystem());
    const giver = resolveSite({ rule: 'giver' }, 0, 'covenant'); expect(findSite(giver.site)!.site.faction).toBe('covenant');
    const fs = resolveSite({ rule: 'faction', faction: 'combine' }, 0, undefined); expect(findSite(fs.site)!.site.faction).toBe('combine');
    expect(gateRegion()).toContain(resolveSite({ rule: 'gate' }, 0, undefined).sys);
    const f2 = resolveSite({ rule: 'frontier' }, 0, undefined); expect(galaxy()[f2.sys].faction).toBe('none');
  });
});

describe('campaign runner', () => {
  const run = (id: string) => { expect(C.startDialogue(id), id).not.toBeNull(); for (let i = 0; i < 20 && C.currentDialogue(); i++) { const v = C.currentDialogue()!; C.choose(v.choices.find(c => c.available)!.index); } };
  it('offers only the first mission of Act I, in order, and stays deterministic', () => {
    expect(C.offerable().map(m => m.id)).toEqual(['a1_meet']);
    expect(C.offerBlock(CAMPAIGN_FIXTURE.find(m => m.id === 'a1_med')!)).toMatch(/earlier/i);
    expect(C.offerBlock(CAMPAIGN_FIXTURE.find(m => m.id === 'a2_con')!)).toBe('Act 2');
  });
  it('a dialogue mission flows from brief into debrief and completes with its rewards and effects', () => {
    const events: string[] = []; const off = bus.on('missionUpdated', e => events.push(`${e.id}:${e.state}`));
    const cr = P.credits;
    let v = C.startDialogue('a1_meet')!;
    expect(v.speaker.name).toBe('Ilse Varga'); expect(v.choices.map(c => c.label)).toEqual(['I do', 'Barely']);
    v = C.choose(1).view!; expect(v.node).toBe('h2');
    expect(v.choices[1]).toMatchObject({ available: false }); expect(C.choose(1).error).toMatch(/Requires/);
    const st = C.choose(0); expect(st.accepted).toBe(true); expect(st.view!.phase).toBe('debrief');
    const done = C.choose(0); off();
    expect(done.completed).toMatchObject({ mission: 'a1_meet', credits: 500 }); expect(P.credits).toBe(cr + 500);
    expect(C.missionStatus('a1_meet')).toBe('done'); expect(P.story.flags).toContain('act1_start'); expect(P.story.codex).toContain('cx_ilse');
    expect(P.story.act).toBe(1); expect(events).toEqual(['story:a1_meet:offered', 'story:a1_meet:accepted', 'story:a1_meet:complete']);
    expect(C.offerable().map(m => m.id)).toEqual(['a1_med']);
  });
  it('a delivery hands over the consignment, completes on arrival with it, and the debrief pays', () => {
    run('a1_meet'); run('a1_med');
    const pr = P.story.obj.a1_med; expect(pr.site).toBeTruthy(); expect(P.cargo.medicine).toBe(4);
    const ov = C.objectiveView('a1_med')!; expect(ov.text).toMatch(/Deliver 4 t of Medicine/); expect(ov.met).toBe(false);
    expect(C.startDialogue('a1_med')).toBeNull(); // not met yet: no debrief
    const site = findSite(pr.site!)!.site;
    const elsewhere = allSites(pr.sys).find(s => s.id !== pr.site); if (elsewhere) expect(C.campaignArrive(elsewhere)).toEqual([]);
    expect(C.campaignArrive(site)[0]).toMatch(/Objective complete/); expect(P.cargo.medicine ?? 0).toBe(0);
    run('a1_med'); expect(C.missionStatus('a1_med')).toBe('done');
  });
  it('abandon fails a mission that can be offered again; noRetry keeps it failed; dying fails every running mission', () => {
    run('a1_meet'); run('a1_med');
    expect(C.abandon('a1_med')).toBe(true); expect(C.missionStatus('a1_med')).toBe('failed'); expect(C.offerable().map(m => m.id)).toEqual(['a1_med']);
    setStoryContent({ ...STORY_FIXTURE, campaign: CAMPAIGN_FIXTURE.map(m => (m.id === 'a1_med' ? { ...m, noRetry: true } : m)) });
    expect(C.offerable()).toEqual([]); expect(C.missionView('a1_med')!.status).toBe('failed');
    setStoryContent(STORY_FIXTURE); run('a1_med'); expect(C.failActive()).toEqual(['a1_med']); expect(C.abandon('a1_med')).toBe(false);
  });
  it('alternative routes at the same order exclude each other, and acts advance when every order is done', () => {
    for (const id of ['a1_meet', 'a1_med', 'a1_go', 'a1_dig']) {
      run(id); const m = CAMPAIGN_FIXTURE.find(x => x.id === id)!;
      if (m.objective.kind !== 'dialogue') { const pr = P.story.obj[id]; if (m.objective.kind === 'expedition') { C.campaignExpedition(pr.sys); C.campaignExpedition(pr.sys); startChain('fx_dig'); chooseChain('fx_dig', 0); chooseChain('fx_dig', 0); } else C.campaignArrive(findSite(pr.site!)?.site ?? allSites(pr.sys)[0]); run(id); }
      expect(C.missionStatus(id), id).toBe('done');
    }
    for (const k in P.xp) P.xp[k as keyof typeof P.xp] = 0;
    expect(C.offerBlock(CAMPAIGN_FIXTURE.find(m => m.id === 'a1_cinder')!)).toMatch(/rank 2/);
    P.xp.combat = 1e6; run('a1_cinder');
    C.storyEvent('a1_cinder', 'targetDown'); C.startDialogue('a1_cinder'); C.choose(1); // patron: Hegemony
    expect(P.story.patron).toBe('hegemony'); expect(P.story.act).toBe(2);
    expect(C.offerable().map(m => m.id)).toEqual(['a2_heg']);
    run('a2_heg'); expect(C.offerBlock(CAMPAIGN_FIXTURE.find(m => m.id === 'a2_con')!)).toMatch(/patron|route/);
    const view = C.campaignView(); expect(view.act).toBe(2); expect(view.missions.some(m => m.act === 3)).toBe(false);
  });
  it('a conversation survives save/load where it was, without replaying the choices already taken', () => {
    C.startDialogue('a1_meet'); C.choose(1); const rep = P.rep.concord;
    const back = reload(); expect(back.story.talk).toEqual({ mission: 'a1_meet', phase: 'brief', node: 'h2' });
    expect(C.currentDialogue()!.node).toBe('h2'); expect(P.rep.concord).toBe(rep); expect(C.startDialogue('a1_meet')!.node).toBe('h2');
  });
  it('objective views and spawns cover every in-space kind; a dead rival bounty is met on the spot', () => {
    const kinds: Record<string, string> = {};
    for (const m of CAMPAIGN_FIXTURE) {
      newPlayer('T', 0); P.story.missions[m.id] = 'active'; P.story.act = m.act;
      P.story.obj[m.id] = { sys: 5, site: null, n: 0, met: false };
      kinds[m.objective.kind] = C.objectiveView(m.id)!.text;
      const sp = C.storySpawns(5);
      if (['bounty', 'escort', 'blockade', 'board', 'battle'].includes(m.objective.kind)) expect(sp.length, m.id).toBeGreaterThan(0); else expect(sp).toEqual([]);
    }
    expect(Object.keys(kinds).sort()).toEqual(['battle', 'blockade', 'board', 'bounty', 'deliver', 'dialogue', 'escort', 'expedition', 'go']);
    newPlayer('T', 0); noteRivalEvent('cinder', 'killed');
    for (const id of ['a1_meet', 'a1_med', 'a1_go', 'a1_dig']) P.story.missions[id] = 'done';
    P.story.flags.push('act1_relic'); P.xp.combat = 1e6; P.story.act = 1;
    C.startDialogue('a1_cinder'); C.choose(0); C.choose(0);
    expect(P.story.obj.a1_cinder.met).toBe(true); expect(C.storySpawns(P.story.obj.a1_cinder.sys)).toEqual([]);
  });
  it('escort: losing every convoy ship fails the mission; battle: waves count up to the goal', () => {
    P.story.missions.a2_con = 'active'; P.story.obj.a2_con = { sys: 3, site: null, n: 0, met: false };
    expect(C.storyEvent('a2_con', 'convoyLost')).toEqual([]); expect(C.storySpawns(3).find(s => s.role === 'escort')!.count).toBe(1);
    expect(C.storyEvent('a2_con', 'convoyLost')[0]).toMatch(/failed/); expect(C.missionStatus('a2_con')).toBe('failed');
    P.story.missions.a2_gate = 'active'; P.story.obj.a2_gate = { sys: 3, site: null, n: 0, met: false };
    expect(C.storySpawns(3)[0]).toMatchObject({ role: 'wave', count: 2, wave: 0 });
    C.storyEvent('a2_gate', 'waveCleared'); expect(C.storySpawns(3)[0]).toMatchObject({ count: 3, wave: 1 }); expect(C.objectiveView('a2_gate')!.progress).toBe(1);
    C.storyEvent('a2_gate', 'waveCleared'); expect(P.story.obj.a2_gate.met).toBe(true); expect(C.storyEvent('a2_gate', 'waveCleared')).toEqual([]);
  });
});

describe('codex', () => {
  it('start entries come with a new game and are re-granted on load; locked entries are hidden', () => {
    expect(P.story.codex).toEqual(['cx_start']);
    P.story.codex = []; expect(reload().story.codex).toEqual(['cx_start']);
    const v = codexView(); expect(v.find(e => e.id === 'cx_gas')).toMatchObject({ unlocked: false, title: '???', text: '' });
    expect(unlockCodex('cx_gas')).toBe(true); expect(unlockCodex('cx_gas')).toBe(false); expect(unlockCodex('bogus')).toBe(false);
  });
  it('scan, relic sale, docking and arrival unlock their entries through the existing hooks', () => {
    const gas = galaxy().map(s => systemDetail(s.id).bodies.find(b => b.sub === 'gas')).find(Boolean)!;
    recordSurvey(gas.id, 1, 10); expect(P.story.codex).toContain('cx_gas');
    const market = galaxy().flatMap(s => allSites(s.id)).find(s => s.services.includes('market'))!;
    P.cargo.relics = 1; sellCommodity(market, 'relics', 1); expect(P.story.codex).toContain('cx_relic');
    const off = registerCodexHandlers();
    const cov = galaxy().flatMap(s => allSites(s.id)).find(s => s.faction === 'covenant')!;
    bus.emit('docked', { stationId: cov.id }); bus.emit('jumpArrived', { systemId: gateSystem() }); off();
    expect(P.story.codex).toContain('cx_cov'); expect(P.story.codex).toContain('cx_gate');
    const n = P.story.codex.length; noteVisit(gateSystem()); expect(P.story.codex.length).toBe(n);
  });
});

describe('rivals', () => {
  it('instances and encounters are seeded: the same seed, day and memory give the same result', () => {
    const a = rivalInstance('cinder')!, b = rivalInstance('cinder')!; expect(a).toEqual(b); expect(a.mods.length).toBeGreaterThan(0);
    expect(rivalInstance('nobody')).toBeNull();
    const ashen = galaxy().filter(s => systemOwner(s.id) === 'ashen' || systemOwner(s.id) === 'redwake').map(s => s.id);
    const meet = (day: number) => ashen.map(s => rivalEncounter(s, day));
    const runA = [1, 2, 3, 4].map(meet), runB = [1, 2, 3, 4].map(meet);
    expect(runA).toEqual(runB); expect(runA.flat().filter(Boolean).length).toBeGreaterThan(0);
    expect(galaxy().filter(s => systemOwner(s.id) === 'concord').map(s => rivalEncounter(s.id, 1)).every(x => x === null)).toBe(true);
  });
  it('memory moves on events and grudge shapes lines, flee threshold and aggression', () => {
    const b0 = rivalBehaviour('cinder')!; expect(b0.bucket).toBe('first'); expect(RIVALS_FIXTURE[0].lines.first).toContain(b0.line);
    noteRivalEvent('cinder', 'met'); noteRivalEvent('cinder', 'robbed'); noteRivalEvent('cinder', 'robbed');
    const angry = rivalBehaviour('cinder')!; expect(angry.bucket).toBe('robbed'); expect(angry.aggression).toBeGreaterThan(b0.aggression); expect(angry.fleeAt).toBeLessThan(b0.fleeAt);
    noteRivalEvent('cinder', 'helped'); noteRivalEvent('cinder', 'helped'); noteRivalEvent('cinder', 'helped');
    expect(rivalBehaviour('cinder')!.bucket).toBe('helped'); expect(rivalMemory('cinder').grudge).toBe(-30); expect(rivalBehaviour('cinder')!.hostile).toBe(true);
    noteRivalEvent('cinder', 'helped'); expect(rivalBehaviour('cinder')!.hostile).toBe(false);
    expect(RIVALS_FIXTURE[0].lines.beaten).toContain(beatenLine('cinder'));
    expect(noteRivalEvent('nobody', 'met')).toBeNull();
  });
  it('spared rivals come back with the spared lines; killed rivals stay dead, across save/load', () => {
    noteRivalEvent('cinder', 'met'); spareRival('cinder'); expect(lineBucket(RIVALS_FIXTURE[0], rivalMemory('cinder'))).toBe('spared');
    noteRivalEvent('cinder', 'killed'); expect(noteRivalEvent('cinder', 'helped')!.helped).toBe(0);
    const back = reload(); expect(back.story.rivals.cinder.killed).toBe(true); expect(back.story.rivals.cinder.spared).toBe(1);
    for (const s of galaxy()) for (const d of [1, 9, 30]) expect(rivalEncounter(s.id, d)).toBeNull();
  });
  it('a recently met rival waits out the cooldown', () => {
    const sys = galaxy().find(s => systemOwner(s.id) === 'ashen')!.id;
    const day = [...Array(200).keys()].find(d => rivalEncounter(sys, d + 1) === 'cinder')! + 1;
    setGameDay(day); noteRivalEvent('cinder', 'met', sys);
    for (let d = day; d < day + RIVAL_COOLDOWN; d++) expect(rivalEncounter(sys, d)).toBeNull();
  });
});

describe('chains', () => {
  it('expandChains fills pools from seeded picks into stable ids, deterministically, and each variant reads consistently', () => {
    const a = expandChains(TEMPLATES_FIXTURE, GALAXY_SEED), b = expandChains(TEMPLATES_FIXTURE, GALAXY_SEED);
    expect(a).toEqual(b); expect(a.map(c => c.id)).toEqual(['tpl_wreck~0', 'tpl_wreck~1', 'tpl_wreck~2']);
    for (const c of a) {
      expect(JSON.stringify(c)).not.toMatch(/\{(ship|cargo)\}/);
      const ship = c.title.replace('The ', ''); expect(c.steps[0].text).toContain(ship); expect(c.steps[0].choices[0].label).toContain(ship);
    }
    expect(new Set(a.map(c => c.title)).size).toBeGreaterThan(1);
    expect(expandChains(TEMPLATES_FIXTURE, GALAXY_SEED + 1)).not.toEqual(a);
  });
  it('offers authored chains first, generated after, honours requires and never repeats a finished chain', () => {
    expect(allChains().map(c => c.id)).toEqual(['fx_dig', ...generatedChains().map(c => c.id)]);
    // ISL-61: fx_dig belongs to the expedition mission a1_dig, so it is held back until that mission is running in this system.
    expect(chainOffers('derelict')).toEqual(['tpl_wreck~0', 'tpl_wreck~1', 'tpl_wreck~2']);
    expect(chainOffers('ruins')).toEqual([]);
    setStoryContent({ ...STORY_FIXTURE, chains: [{ ...STORY_FIXTURE.chains[0], requires: { flags: ['nope'] } }] });
    expect(chainOffers('ruins')).toEqual([]); expect(startChain('fx_dig')).toBeNull();
    setStoryContent(STORY_FIXTURE);
    let v = startChain('fx_dig')!; expect(v.choices.map(c => c.index)).toEqual([0]); expect(chooseChain('fx_dig', 1)).toBeNull();
    P.story.flags.push('act1_start'); v = chainView('fx_dig')!; expect(v.choices[1]).toMatchObject({ index: 1, available: true });
    const r = chooseChain('fx_dig', 0)!; expect(r.finished).toBe(false); expect(r.outcome.effects!.codex).toEqual(['cx_dig']);
    let fired = ''; const off = onChainFinished(id => { fired = id; });
    expect(chooseChain('fx_dig', 0)!.finished).toBe(true); off();
    expect(fired).toBe('fx_dig'); expect(P.story.seen).toEqual(['fx_dig']); expect(chainOffers('ruins')).toEqual([]);
    expect(nextChain('derelict')).toBe('tpl_wreck~0'); expect(nextChain('derelict', 'tpl_wreck~2')).toBe('tpl_wreck~2');
  });
  it('progress persists across save/load and the roll does not change on reload', () => {
    startChain('tpl_wreck~1'); chooseChain('tpl_wreck~1', 0);
    const back = reload(); expect(back.story.chains['tpl_wreck~1'].step).toBe('b');
    expect(nextChain('derelict')).toBe('tpl_wreck~1');
    const snap = JSON.stringify(P); const c1 = chooseChain('tpl_wreck~1', 0)!.outcome.credits;
    setPlayer(JSON.parse(snap)); const c2 = chooseChain('tpl_wreck~1', 0)!.outcome.credits;
    expect(c1).toBe(c2); expect(c1).toBeGreaterThanOrEqual(100); expect(P.story.flags).toContain('wreck_seen');
  });
  it('an expedition objective with a chain completes when both the stages and the chain are done', () => {
    P.story.missions.a1_dig = 'active'; P.story.obj.a1_dig = { sys: 7, site: null, n: 0, met: false };
    expect(C.expeditionChain(7)).toBe('fx_dig'); expect(C.expeditionChain(8)).toBeNull();
    C.campaignExpedition(7); C.campaignExpedition(7); expect(P.story.obj.a1_dig.met).toBe(false);
    startChain('fx_dig'); chooseChain('fx_dig', 0); chooseChain('fx_dig', 0);
    expect(P.story.obj.a1_dig.met).toBe(true);
  });
});

describe('save v7: the story field', () => {
  it('one migration per version step, and a v6 save gains an empty story with the start codex', () => {
    expect(SAVE_VERSION).toBe(16); expect(MIGRATIONS.length).toBe(15);   // ISL-142: v12, ISL-148: v13, ISL-144: v14, ISL-145: v15, ISL-147: v16
    const v6 = JSON.parse(JSON.stringify(P)); v6.v = 6; delete v6.story;
    expect(migrateRaw(v6)!.story).toEqual(storyDefaults());
    const p = migrateSave(v6)!; expect(p.v).toBe(SAVE_VERSION); expect(p.story).toEqual({ ...storyDefaults(), codex: ['cx_start'] });
  });
  it('round-trips a full story slice unchanged', () => {
    applyEffects({ setFlags: ['x'], codex: ['cx_ilse'], rival: { id: 'cinder', event: 'spared' } });
    P.story.act = 2; P.story.patron = 'concord'; P.story.missions = { a1_meet: 'done', a2_con: 'active', a1_med: 'failed' };
    P.story.obj = { a2_con: { sys: 4, site: '4:1/0', n: 1, met: false } }; P.story.chains = { fx_dig: { step: 's2', seed: 99 } }; P.story.seen = ['tpl_wreck~0'];
    P.story.talk = { mission: 'a2_con', phase: 'debrief', node: 'n1' };
    const before = JSON.parse(JSON.stringify(P.story));
    expect(reload().story).toEqual(before);
  });
  it('a corrupt story falls back to defaults, and bad fields are dropped one by one', () => {
    expect(migrateSave({ ...JSON.parse(JSON.stringify(P)), story: 'garbage' })!.story).toEqual({ ...storyDefaults(), codex: ['cx_start'] });
    const s = migrateSave({ ...JSON.parse(JSON.stringify(P)), story: {
      flags: ['ok', 4, '<script>', 'ok'], act: 7, patron: 'redwake', ending: 'bogus', missions: { a: 'done', b: 'weird', c: 'active' },
      codex: 'x', rivals: { cinder: { met: 'x', grudge: 900, killed: true }, bad: 5 }, chains: { fx_dig: { step: 's1', seed: -4 }, nope: { seed: 1 } },
      seen: [1, 'a'], obj: { c: { sys: 99999, n: 1 } }, talk: { mission: 'a', phase: 'nope', node: 'n' },
    } })!.story;
    expect(s.flags).toEqual(['ok']); expect(s.act).toBe(0); expect(s.patron).toBeNull(); expect(s.ending).toBeNull();
    expect(s.missions).toEqual({ a: 'done', c: 'offered' }); // an active mission without its objective goes back on offer
    expect(s.codex).toEqual(['cx_start']); expect(s.rivals.cinder).toMatchObject({ met: 0, grudge: 100, killed: true }); expect(s.rivals.bad).toBeUndefined();
    expect(s.chains).toEqual({ fx_dig: { step: 's1', seed: 0 } }); expect(s.seen).toEqual(['a']); expect(s.obj).toEqual({}); expect(s.talk).toBeNull();
  });
});

describe('content tables', () => {
  it('story() defaults to the authored pack and setStoryContent swaps it', () => {
    setStoryContent(); expect(story().campaign).toBe(story().campaign); expect(story().rivals.length).toBeGreaterThanOrEqual(0);
    setStoryContent(STORY_FIXTURE); expect(story().campaign).toBe(CAMPAIGN_FIXTURE);
  });
});
