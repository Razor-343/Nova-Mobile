// ISL-61: the owner's stuck "The Wrong Crate" (ISL-16). Expedition objectives count only the player's own expedition at a
// fitting site, the campaign chain is never blocked or spent early, placement always lands on a fitting site, and a save
// stuck in the old state becomes completable on load.
import { describe, it, expect, beforeEach } from 'vitest';
import { CAMPAIGN } from '../../src/content';
import { P, newPlayer, setPlayer, cargoFree } from '../../src/sim/game/state';
import * as C from '../../src/sim/game/campaign';
import { chainView, chooseChain, nextChain, startChain, chainOffers, chainWhere } from '../../src/sim/game/chains';
import { exploreWhere, startExpedition } from '../../src/sim/game/expedition';
import { galaxy } from '../../src/sim/game/galaxy';
import { addXp, xpForRank } from '../../src/sim/progression';
import { migrateSave } from '../../src/save/migrate';
import { ownerStuckSave } from '../fixtures/owner-stuck-save';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

const WRECK = 'a1_02_wrong_crate';
/** A new game that has finished mission 1 and accepted mission 2, as the owner had. */
function atMission2(startSys = 0) {
  newPlayer('Owner', startSys);
  P.story.act = 1; P.story.missions['a1_01_dead_letter'] = 'done'; P.story.flags.push('a1_01_dead_letter_done');
  expect(C.startDialogue(WRECK)).not.toBeNull();
  for (let i = 0; i < 10 && C.currentDialogue(); i++) C.choose(C.currentDialogue()!.choices[0].index);
  expect(C.missionStatus(WRECK)).toBe('active');
}
/** Plays an expedition's chain to its end, always taking the first available choice. */
function playChain(id: string) { for (let g = 0; g < 50 && chainView(id); g++) { const c = chainView(id)!.choices.find(x => x.available)!; chooseChain(id, c.index); } }

describe('The Wrong Crate: placement and text', () => {
  beforeEach(() => atMission2());
  it('is placed at a system with a wreck, and names it', () => {
    const pr = P.story.obj[WRECK];
    expect(C.expeditionPlaces(pr.sys, 'derelict').length).toBeGreaterThan(0);
    expect(pr.site).toBeTruthy();
    const v = C.objectiveView(WRECK)!;
    expect(v.text).toMatch(/^Search the wreck Derelict .+ in .+ \(stage 1 of 2\)\.$/);
    expect(v.text).toContain(galaxy()[pr.sys].name);
    expect(v.met).toBe(false); expect(v.missing).toMatch(/wreck/);
  });
});

describe('expeditions that do not fit the objective count for nothing', () => {
  beforeEach(() => atMission2());
  it('exploring wild ground and ruins in the objective system leaves it unmet, and it is still completable', () => {
    const pr = P.story.obj[WRECK]; P.sys = pr.sys;
    for (let i = 0; i < 4; i++) { expect(startExpedition('wild')).toSatisfy((x: unknown) => x === null || (x as { chain: string }).chain !== 'q_wreck'); }
    startExpedition('ruins'); C.campaignExpedition(pr.sys);
    expect(P.story.obj[WRECK]).toMatchObject({ n: 0, met: false });
    expect(P.story.chains['q_wreck']).toBeUndefined();
    // Then the real thing.
    const cv = startExpedition(exploreWhere('derelict'))!; expect(cv.chain).toBe('q_wreck');
    playChain('q_wreck');
    expect(P.story.obj[WRECK].met).toBe(true);
    const v = C.objectiveView(WRECK)!; expect(v.text).toMatch(/^Ready to report: Ilse/); expect(v.report).toMatch(/Report to Ilse/);
    expect(C.startDialogue(WRECK)?.phase).toBe('debrief');
  });
  it('the chain only runs in the objective system, and only at a derelict', () => {
    const pr = P.story.obj[WRECK];
    P.sys = galaxy()[pr.sys].links[0]; expect(chainOffers('derelict')).not.toContain('q_wreck');
    P.sys = pr.sys; expect(chainOffers('ruins')).not.toContain('q_wreck'); expect(chainOffers('derelict')).toContain('q_wreck');
  });
  it('is not offered before the mission is accepted', () => {
    newPlayer('Fresh', 0); P.story.flags.push('a1_01_dead_letter_done');
    for (const s of galaxy().slice(0, 30)) { P.sys = s.id; expect(chainOffers('derelict')).not.toContain('q_wreck'); }
  });
  it('an unrelated live chain at the same site type does not block the campaign chain', () => {
    const pr = P.story.obj[WRECK]; P.sys = pr.sys;
    const other = chainOffers('derelict').find(id => id !== 'q_wreck')!; expect(other).toBeTruthy();
    startChain(other); expect(nextChain('derelict')).toBe(other);
    expect(startExpedition('derelict')!.chain).toBe('q_wreck');
    expect(P.story.chains[other]).toBeTruthy(); // it waits, nothing is lost
    playChain('q_wreck'); expect(nextChain('derelict')).toBe(other);
  });
  it('every ending of the wreck chain hands over the crate, including the airlock trap', () => {
    const pr = P.story.obj[WRECK]; P.sys = pr.sys;
    startChain('q_wreck'); chooseChain('q_wreck', 1); // cut in through the airlock
    // whichever way the roll fell, the chain is either on at the crate or finished with relics aboard
    for (let g = 0; g < 20 && chainView('q_wreck'); g++) chooseChain('q_wreck', chainView('q_wreck')!.choices.find(c => c.available)!.index);
    expect(P.cargo.relics ?? 0).toBeGreaterThan(0); expect(P.story.obj[WRECK].met).toBe(true);
  });
  it('a full hold keeps the crate recoverable: the chain waits, then completes once space is freed', () => {
    const pr = P.story.obj[WRECK]; P.sys = pr.sys;
    startChain('q_wreck');
    for (let g = 0; g < 20 && chainView('q_wreck')!.step !== 'hold'; g++) chooseChain('q_wreck', chainView('q_wreck')!.choices.find(c => c.available)!.index);
    expect(chainView('q_wreck')!.step).toBe('hold');
    P.cargo.ore = cargoFree(); // fill the hold
    const full = chainView('q_wreck')!.choices.filter(c => c.index < 2);
    expect(full.every(c => !c.available && /cargo space/i.test(c.reason))).toBe(true);
    expect(chooseChain('q_wreck', 1)).toBeNull();
    expect(P.story.seen).not.toContain('q_wreck'); expect(P.story.obj[WRECK].met).toBe(false); expect(P.story.flags).not.toContain('a1_relic');
    P.cargo.ore = 0; // free the hold
    const r = chooseChain('q_wreck', 1)!; expect(r.finished).toBe(true);
    expect(P.cargo.relics ?? 0).toBeGreaterThan(0); expect(P.story.obj[WRECK].met).toBe(true);
  });
});

describe('every expedition mission is placed at a fitting site and completes through the player path', () => {
  const missions = CAMPAIGN.filter(m => m.objective.kind === 'expedition');
  for (const startSys of [0, 17, 61, 120]) for (const m of missions) it(`${m.id} from system ${startSys}`, () => {
    newPlayer('Walker', startSys);
    P.story.act = m.act; P.story.flags.push(...(m.requires.flags ?? []), 'a1_relic'); P.story.patron = m.requires.patron ?? 'concord'; P.story.flags.push(`patron_${P.story.patron}`);
    for (const x of CAMPAIGN) if (x.act < m.act || (x.act === m.act && x.order < m.order)) P.story.missions[x.id] = 'done'; // the earlier missions are behind the player
    if (m.requires.rank) addXp(P, 'combat', xpForRank(m.requires.rank) + 1);
    // accept through the same path as the UI: open the brief and run it to its end
    const o = m.objective as Extract<typeof m.objective, { kind: 'expedition' }>;
    expect(C.startDialogue(m.id)).not.toBeNull(); for (let i = 0; i < 12 && C.currentDialogue(); i++) C.choose(C.currentDialogue()!.choices.find(c => c.available)!.index);
    expect(C.missionStatus(m.id)).toBe('active');
    const pr = P.story.obj[m.id]; const where = chainWhere(o.chain!);
    expect(C.expeditionPlaces(pr.sys, where).length, 'fitting place in the objective system').toBeGreaterThan(0);
    expect(C.objectiveView(m.id)!.text).toContain(`(stage 1 of ${o.stages})`);
    P.sys = pr.sys; const cv = startExpedition(where); expect(cv?.chain).toBe(o.chain);
    playChain(o.chain!);
    expect(P.story.obj[m.id].met).toBe(true); expect(P.story.obj[m.id].n).toBeGreaterThanOrEqual(o.stages);
  });
});

describe('a save stuck the way the owner was becomes completable on load', () => {
  it('re-resolves the site, resets the counter and lets the next fitting expedition run the chain', () => {
    const raw = ownerStuckSave();
    const before = raw.story.obj[WRECK]; expect(before.n).toBe(2); expect(before.met).toBe(false); expect(raw.story.seen).not.toContain('q_wreck');
    const p = migrateSave(JSON.parse(JSON.stringify(raw)))!; expect(p).not.toBeNull();
    const pr = p.story.obj[WRECK];
    expect(p.story.missions[WRECK]).toBe('active');
    expect(C.expeditionPlaces(pr.sys, 'derelict').length).toBeGreaterThan(0);
    expect(pr.n).toBe(0); expect(pr.met).toBe(false);
  });
  it('plays on to Report in from the repaired state', () => {
    const p = migrateSave(JSON.parse(JSON.stringify(ownerStuckSave())))!; setPlayer(p);
    P.sys = P.story.obj[WRECK].sys;
    expect(startExpedition('derelict')!.chain).toBe('q_wreck'); playChain('q_wreck');
    expect(P.story.obj[WRECK].met).toBe(true);
    expect(C.startDialogue(WRECK)?.phase).toBe('debrief');
  });
  it('an objective whose chain already ended is simply met on load', () => {
    const raw = ownerStuckSave(); raw.story.seen.push('q_wreck');
    const p = migrateSave(JSON.parse(JSON.stringify(raw)))!; expect(p.story.obj[WRECK].met).toBe(true);
  });
});
