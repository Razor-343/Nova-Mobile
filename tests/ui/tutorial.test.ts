import { describe, it, expect, beforeEach } from 'vitest';
import { newTut, newPlayer, P } from '../../src/sim/game/state';
import { applyEvent, STEPS, TRIGGER, COLD_STEPS, inColdOpen, isDone, stepKey, tipFor, markSeen, normalise, TutEvent } from '../../src/ui/tutorial/machine';
import { planMentor, mentorSystem, mentorSite, firstContract, introContracts, nearby } from '../../src/ui/tutorial/mentor';
import { portraitSvg } from '../../src/ui/tutorial/portrait';
import { galaxy, findSite } from '../../src/sim/game/galaxy';
import { migrateSave } from '../../src/save/migrate';
import { hasKey, t } from '../../src/core/i18n';
import { FACTION } from '../../src/content/tables';

const run = (tt: ReturnType<typeof newTut>, evs: TutEvent[]) => evs.forEach(e => applyEvent(tt, e));

describe('tutorial state machine', () => {
  it('walks every step in order, one event each, and ends in the sandbox', () => {
    const tt = newTut(false); const seen: string[] = [tt.step];
    for (const step of STEPS.slice(0, -1)) { expect(tt.step).toBe(step); expect(applyEvent(tt, TRIGGER[step as keyof typeof TRIGGER])).toBe(true); seen.push(tt.step); }
    expect(seen).toEqual([...STEPS]); expect(isDone(tt)).toBe(true);
  });
  it('teaches steer, thrust, drift, fire, then point defence: later inputs do nothing early', () => {
    const tt = newTut(false);
    expect(applyEvent(tt, 'fired')).toBe(false); expect(applyEvent(tt, 'thrusted')).toBe(false); expect(tt.step).toBe('steer');
    run(tt, ['steered']); expect(tt.step).toBe('thrust');
    expect(applyEvent(tt, 'fired')).toBe(false); run(tt, ['thrusted']); expect(tt.step).toBe('drift');
    expect(applyEvent(tt, 'fired')).toBe(false); run(tt, ['drifted']); expect(tt.step).toBe('fire');
    run(tt, ['fired']); expect(tt.step).toBe('pd');
    expect(applyEvent(tt, 'escaped')).toBe(false); run(tt, ['defended']); expect(tt.step).toBe('escape');
  });
  it('the cold open ends with the forced escape jump, then the mentor steps follow', () => {
    expect(COLD_STEPS).toEqual(['steer', 'thrust', 'drift', 'fire', 'pd', 'escape']);
    const tt = newTut(false); run(tt, ['steered', 'thrusted', 'drifted', 'fired', 'defended']); expect(inColdOpen(tt)).toBe(true);
    run(tt, ['escaped']); expect(inColdOpen(tt)).toBe(false); expect(tt.step).toBe('dock');
  });
  it('an event for another step is ignored and reports no change', () => {
    const tt = newTut(false); run(tt, ['steered', 'thrusted', 'drifted', 'fired', 'defended', 'escaped']);
    expect(applyEvent(tt, 'sold')).toBe(false); expect(applyEvent(tt, 'jumped')).toBe(false); expect(tt.step).toBe('dock');
  });
  it('skip finishes from any step and is remembered; a finished tutorial ignores everything', () => {
    for (const step of STEPS.slice(0, -1)) { const tt = newTut(false); tt.step = step; expect(applyEvent(tt, 'skip')).toBe(true); expect(tt.step).toBe('done'); expect(tt.skipped).toBe(true); }
    const d = newTut(true); expect(d.step).toBe('done'); expect(applyEvent(d, 'steered')).toBe(false); expect(applyEvent(d, 'skip')).toBe(false);
  });
  it('an unknown saved step finishes the tutorial instead of trapping the player', () => { const tt = newTut(false); tt.step = 'bogus'; expect(normalise(tt).step).toBe('done'); });
  it('every step has a one-sentence instruction in the i18n table', () => {
    for (const s of STEPS.slice(0, -1)) {
      const tt = newTut(false); tt.step = s; const key = stepKey(tt); expect(hasKey(key), key).toBe(true);
      const text = t(key); expect(text.length).toBeLessThan(110); expect(text.match(/[.!?](\s|$)/g)?.length, text).toBe(1);
    }
    expect(stepKey(newTut(true))).toBe('');
  });
});

describe('contextual tips', () => {
  it('appear once each when the tutorial is over, and never before', () => {
    const tt = newTut(false); expect(tipFor(tt, { bodyKind: 'derelict' })).toBeNull();
    tt.step = 'done';
    expect(tipFor(tt, { bodyKind: 'derelict' })).toBe('derelict');
    expect(tipFor(tt, { bodyKind: 'planet', sub: 'gas' })).toBe('gas'); expect(tipFor(tt, { bodyKind: 'planet', sub: 'icegiant' })).toBe('gas');
    expect(tipFor(tt, { bodyKind: 'planet', sub: 'rock' })).toBeNull(); expect(tipFor(tt, { customs: true })).toBe('customs');
    markSeen(tt, 'derelict'); markSeen(tt, 'derelict'); expect(tt.seen).toEqual(['derelict']); expect(tipFor(tt, { bodyKind: 'derelict' })).toBeNull();
  });
  it('the Tips toggle turns them all off', () => {
    const tt = newTut(true); tt.tips = false;
    expect(tipFor(tt, { bodyKind: 'derelict' })).toBeNull(); expect(tipFor(tt, { customs: true })).toBeNull(); expect(tipFor(tt, { ruins: true })).toBeNull();
  });
  it('every tip has a one-sentence string', () => { for (const k of ['gas', 'derelict', 'customs', 'asteroids', 'ruins']) { expect(hasKey('tip.' + k)).toBe(true); expect(t('tip.' + k).match(/[.!?](\s|$)/g)?.length).toBe(1); } });
});

describe('mentor and tutorial contracts', () => {
  const home = galaxy().find(s => s.capital && s.faction === 'concord')!;
  beforeEach(() => { newPlayer('Tester', home.id); });
  it('the mentor lives in a safe, adjacent Concord or Independent system with a proper station', () => {
    const m = planMentor('Tester', home.id); const g = galaxy();
    expect(home.links).toContain(m.sys); expect(['concord', 'independent']).toContain(g[m.sys].faction); expect(g[m.sys].danger).toBeLessThan(0.4);
    const s = mentorSite(m.sys); expect(s.id).toBe(m.site); expect(s.services).toEqual(expect.arrayContaining(['market', 'missions', 'fuel']));
    expect(mentorSystem(home.id)).toBe(m.sys); expect(m.name.split(' ').length).toBeGreaterThanOrEqual(2);
  });
  it('the mentor and the first delivery are at free-flying stations, so DOCK is the lesson', () => {
    const m = planMentor('Tester', home.id); const c = firstContract(m, 1)!;
    expect(findSite(m.site)!.body.kind).toBe('station'); expect(findSite(c.destSite!)!.body.kind).toBe('station');
  });
  it('planning is deterministic per pilot name', () => { expect(planMentor('A', home.id)).toEqual(planMentor('A', home.id)); });
  it('the first contract is a short delivery to another safe system, with cargo that fits a Skiff', () => {
    const m = planMentor('Tester', home.id); const c = firstContract(m, 1)!;
    expect(c.type).toBe('delivery'); expect(c.destSys).not.toBe(m.sys); expect(c.cargo!.qty).toBeLessThanOrEqual(14); expect(nearby(m.sys, 3).some(n => n.id === c.destSys)).toBe(true);
    expect(FACTION[c.faction]).toBeTruthy();
  });
  it('the mentor offers a mining job, a small bounty and a survey', () => {
    const m = planMentor('Tester', home.id); const intro = introContracts(m, 1);
    expect(intro.map(x => x.type)).toEqual(['mining', 'bounty', 'survey']); expect(new Set(intro.map(x => x.id)).size).toBe(3);
    for (const x of intro) { expect(x.id.startsWith('tut|')).toBe(true); expect(x.title.length).toBeGreaterThan(3); expect(FACTION[x.faction]).toBeTruthy(); }
  });
  it('tutorial progress, including the contracts, survives a save round trip', () => {
    const m = planMentor('Tester', home.id); P.tut = { ...newTut(false), step: 'branch', mentor: m, first: firstContract(m, 1)!.id, intro: introContracts(m, 1) };
    const back = migrateSave(JSON.parse(JSON.stringify(P)))!;
    expect(back.tut.step).toBe('branch'); expect(back.tut.intro).toHaveLength(3); expect(back.tut.mentor).toEqual(m); expect(back.tut.first).toBe(P.tut.first);
  });
});

describe('portrait', () => {
  it('is deterministic SVG per seed, differs between seeds, and carries no script', () => {
    expect(portraitSvg(5)).toBe(portraitSvg(5)); expect(portraitSvg(5)).not.toBe(portraitSvg(6));
    expect(portraitSvg(5)).toMatch(/^<svg[\s\S]*<\/svg>$/); expect(portraitSvg(5)).not.toMatch(/<script|on\w+=/i);
  });
});
