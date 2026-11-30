// ISL-24 review: the cold open must teach Newtonian drift (release and coast, assist off) and point defence (a real interception).
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/ui/app';
import { P, newPlayer } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { SIM_DT } from '../../src/sim/units';
import { initTutorial, tickTutorial, event, beginTutorial } from '../../src/ui/tutorial/runtime';
import { quietArena } from '../combat/scenarios';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
const el = (): any => ({ classList: { toggle() { }, contains: () => false }, setAttribute() { }, appendChild() { }, set innerHTML(_v: string) { }, querySelector: () => ({ addEventListener() { }, textContent: '' }) });
const g = globalThis as any; const hadDoc = 'document' in g; const oldDoc = g.document;
g.document = { createElement: el, getElementById: el };
afterAll(() => { setLayout('legacy'); if (hadDoc) g.document = oldDoc; else delete g.document; });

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

describe('fire lesson on the real layout (ISL-63)', () => {
  it('a new game beside the trade hub, traffic and all: the raiders close on the pilot and held fire shoots', () => {
    // As main.ts starts a new game: real layout, beside the capital's trade hub, measured from the hub.
    const home = galaxy().find(s => s.capital && s.faction === 'concord')!;
    newPlayer('Tester', home.id, 'real'); beginTutorial(home.id, false);
    const hub = systemDetail(home.id).bodies.find(b => b.sub === 'tradehub')!;
    P.pos = { x: 250, z: 110 }; P.frame = hub.id;
    a = new Arena(DEFAULT_BUDGETS); a.load(P.sys);
    initTutorial();
    expect(a.ships.filter(s => !s.isPlayer && !s.dead && !s.wing && !s.story)).toEqual([]);
    event('steered'); event('thrusted'); event('drifted'); expect(P.tut.step).toBe('fire');
    for (let i = 0; i < 60 * 20 && P.tut.step === 'fire'; i++) { player().hull = 1e9; a.input.fire = true; a.step(SIM_DT); tickTutorial(SIM_DT); }
    expect(P.tut.step).toBe('pd');
  });
});
