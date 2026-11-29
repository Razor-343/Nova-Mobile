// ISL-24 review: the cold open must teach Newtonian drift (release and coast, assist off) and point defence (a real interception).
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/ui/app';
import { P } from '../../src/sim/game/state';
import { SIM_DT } from '../../src/sim/units';
import { Arena } from '../../src/sim/game/arena';
import { initTutorial, tickTutorial, event, beginTutorial } from '../../src/ui/tutorial/runtime';
import { quietArena } from '../combat/scenarios';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
const el = (): any => ({ classList: { toggle() { }, contains: () => false }, setAttribute() { }, appendChild() { }, set innerHTML(_v: string) { }, querySelector: () => ({ addEventListener() { }, textContent: '' }) });
const g = globalThis as any; const hadDoc = 'document' in g; const oldDoc = g.document;
g.document = { createElement: el, getElementById: el };
afterAll(() => { if (hadDoc) g.document = oldDoc; else delete g.document; });

let a: Arena;
const player = () => a.player;
beforeEach(() => {
  a = quietArena(3); beginTutorial(0, false);
  (app as any).world = { get arena() { return a; }, get player() { return a.player; }, refit: () => a.refit() }; app.toast = () => { };
  initTutorial();
});

describe('drift lesson', () => {
  it('turns assist off for thrust, needs the release and a held coast, and turns assist back on afterwards', () => {
    event('steered'); expect(P.tut.step).toBe('thrust'); expect(a.assist).toBe(false);
    player().vx = 30; player().thrust = 1; tickTutorial(SIM_DT); expect(P.tut.step).toBe('drift');
    for (let i = 0; i < 180; i++) { player().thrust = 1; tickTutorial(SIM_DT); } // still on the throttle: no progress
    expect(P.tut.step).toBe('drift');
    player().thrust = 0; for (let i = 0; i < 60; i++) tickTutorial(SIM_DT); // released for 1 s: not yet
    expect(P.tut.step).toBe('drift');
    for (let i = 0; i < 60; i++) tickTutorial(SIM_DT);
    expect(P.tut.step).toBe('fire'); expect(a.assist).toBe(true);
  });
  it('does not count a ship that brakes after the release', () => {
    event('steered'); player().vx = 30; player().thrust = 1; tickTutorial(SIM_DT); player().thrust = 0;
    for (let i = 0; i < 300; i++) { player().vx *= 0.99; tickTutorial(SIM_DT); }
    expect(P.tut.step).toBe('drift');
  });
});

describe('point-defence lesson', () => {
  it('fits a loaner grid, lets the missile be shot down, then takes the grid off again', () => {
    event('steered'); event('thrusted'); event('drifted'); event('fired'); expect(P.tut.step).toBe('pd');
    expect(P.mods).toContain('pd1'); expect(player().combat.pd).not.toBeNull();
    const before = a.combatStats.intercepts; player().hull = 1e9;
    for (let i = 0; i < 60 * 20 && P.tut.step === 'pd'; i++) { player().hull = 1e9; a.step(SIM_DT); tickTutorial(SIM_DT); }
    expect(P.tut.step).toBe('escape'); expect(a.combatStats.launches).toBeGreaterThan(0);
    expect(a.combatStats.intercepts).toBeGreaterThan(before);
    expect(P.mods).not.toContain('pd1'); expect(player().combat.pd).toBeNull();
  });
  it('skipping mid-lesson never leaves the loaner on the ship', () => {
    event('steered'); event('thrusted'); event('drifted'); event('fired'); event('skip');
    expect(P.mods).not.toContain('pd1'); expect(a.assist).toBe(true);
  });
});
