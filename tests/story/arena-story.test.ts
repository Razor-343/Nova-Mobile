// ISL-50: campaign objectives and rivals in the live, headless Arena. Each in-space objective kind gets its ships
// through Arena.spawn, and destroying, disabling or outlasting them moves the objective exactly as the runner expects.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { P, newPlayer } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, SimShip } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';
import { setStoryContent } from '../../src/sim/game/storyContent';
import { storyShips, STORY_TICKS, BOARD_RANGE } from '../../src/sim/game/arenaStory';
import { rivalEncounter, rivalMemory, rivalBehaviour, noteRivalEvent } from '../../src/sim/game/rivals';
import { missionStatus } from '../../src/sim/game/campaign';
import { galaxy } from '../../src/sim/game/galaxy';
import { systemOwner } from '../../src/sim/game/war';
import { STORY_FIXTURE, RIVALS_FIXTURE } from '../fixtures/story';
import { gameDay, setGameDay } from '../../src/sim/clock';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => setStoryContent());

let toasts: string[] = [];
/** A system with no rival encounter on day 1, so only objective ships are under test. */
const QUIET = (() => { setStoryContent(STORY_FIXTURE); const id = galaxy().find(s => systemOwner(s.id) === 'concord' && !s.capital)!.id; setStoryContent(); return id; })();

function arenaWith(mission: string, sys = QUIET): Arena {
  P.story.missions[mission] = 'active'; P.story.obj[mission] = { sys, site: null, n: 0, met: false };
  P.sys = sys; P.pos = null; P.clock = 50;
  const a = new Arena(DEFAULT_BUDGETS); toasts = []; a.on.toast = m => { toasts.push(m); };
  a.load(sys, -1); return a;
}
const role = (a: Arena, r: string) => storyShips(a).filter(s => s.story!.role === r);
const tick = (a: Arena, n = STORY_TICKS + 1) => { for (let i = 0; i < n; i++) a.step(SIM_DT); };
const sink = (a: Arena, s: SimShip, by: SimShip | null = null) => a.damage(s, 1e9, null, by);
beforeEach(() => { setStoryContent(STORY_FIXTURE); newPlayer('Tester', 0); P.hull = 1e9; });

describe('objective ships under the Low ship budget', () => {
  const LOW = { ...DEFAULT_BUDGETS, maxShips: 20 };
  const crowded = (mission: string, sys: number): Arena => {
    P.story.missions[mission] = 'active'; P.story.obj[mission] = { sys, site: null, n: 0, met: false };
    P.sys = sys; P.pos = null; P.clock = 50;
    const a = new Arena(LOW); a.on.toast = () => { }; a.load(sys, -1); return a;
  };
  const busiest = galaxy().map(s => s.id).sort((x, y) => galaxy()[y].tech - galaxy()[x].tech).slice(0, 8);
  it('bounty, escort+raiders and battle ships all spawn complete in busy systems', () => {
    for (const sys of busiest) {
      let a = crowded('a1_cinder', sys); expect(role(a, 'target')).toHaveLength(1);
      newPlayer('Tester', 0); P.hull = 1e9;
      a = crowded('a2_con', sys); expect(role(a, 'escort')).toHaveLength(2); expect(role(a, 'raider')).toHaveLength(3);
      newPlayer('Tester', 0); P.hull = 1e9;
      a = crowded('a2_gate', sys); expect(role(a, 'wave')).toHaveLength(2);
      newPlayer('Tester', 0); P.hull = 1e9;
    }
  });
});

describe('objective ships in the arena', () => {
  it('bounty: the target spawns hunting the player, and killing it meets the objective', () => {
    const a = arenaWith('a1_cinder'); const [t] = role(a, 'target');
    expect(t.name).toMatch(/Cinder/); expect(t.story!.rival).toBe('cinder'); expect(t.angry).toBe(true); expect(rivalMemory('cinder').met).toBe(1);
    expect(toasts.some(x => RIVALS_FIXTURE[0].lines.first.some(l => x.includes(l)))).toBe(true);
    sink(a, t, a.player);
    expect(P.story.obj.a1_cinder.met).toBe(true); expect(rivalMemory('cinder').killed).toBe(true);
    expect(toasts.some(x => /Objective complete/.test(x))).toBe(true);
  });
  it('escort: raiders go for the convoy; clearing them with a ship alive meets it', () => {
    const a = arenaWith('a2_con'); const esc = role(a, 'escort'), raid = role(a, 'raider');
    expect(esc).toHaveLength(2); expect(raid).toHaveLength(3);
    expect(esc.every(s => s.ai === null)).toBe(true); expect(raid.every(s => esc.includes(s.ai!.tgt as SimShip))).toBe(true);
    for (const r of raid) sink(a, r, a.player);
    tick(a); expect(P.story.obj.a2_con.met).toBe(true);
  });
  it('escort: losing the whole convoy fails the mission', () => {
    const a = arenaWith('a2_con');
    for (const s of role(a, 'escort')) sink(a, s);
    expect(missionStatus('a2_con')).toBe('failed');
  });
  it('blockade: patrol ships close on the player; the run itself completes on docking (campaignArrive)', () => {
    const a = arenaWith('a2_com'); const b = role(a, 'blockade');
    expect(b).toHaveLength(3); expect(b.every(s => s.angry && s.ai!.tgt === a.player)).toBe(true);
  });
  it('board: a disabled prize boarded at close range meets it; a destroyed one does not', () => {
    let a = arenaWith('a2_board'); let [prize] = role(a, 'board');
    sink(a, prize, a.player); tick(a); expect(P.story.obj.a2_board.met).toBe(false);
    a = arenaWith('a2_board'); [prize] = role(a, 'board');
    Object.defineProperty(prize.combat.hull, 'crippled', { get: () => true });
    prize.ai = null; prize.x = a.player.x + BOARD_RANGE / 2; prize.z = a.player.z; prize.vx = prize.vz = 0;
    a.player.vx = a.player.vz = 0; tick(a);
    expect(P.story.obj.a2_board.met).toBe(true);
  });
  it('battle: each cleared wave brings a bigger one until the count is reached', () => {
    const a = arenaWith('a2_gate'); expect(role(a, 'wave')).toHaveLength(2);
    for (const s of role(a, 'wave')) sink(a, s, a.player);
    tick(a); expect(P.story.obj.a2_gate.n).toBe(1); expect(role(a, 'wave').filter(s => !s.dead)).toHaveLength(3);
    for (const s of role(a, 'wave').filter(s => !s.dead)) sink(a, s, a.player);
    tick(a); expect(P.story.obj.a2_gate.met).toBe(true);
  });
  it('the same state loads the same story ships (deterministic)', () => {
    const snap = JSON.stringify(P);
    const run = () => { newPlayer('Tester', 0); Object.assign(P, JSON.parse(snap)); const a = arenaWith('a2_gate'); tick(a, 120); return a.stateHash(); };
    expect(run()).toBe(run());
  });
});

describe('rival encounters in the arena', () => {
  const meetDay = (sys: number) => [...Array(400).keys()].map(d => d + 1).find(d => rivalEncounter(sys, d) === 'cinder')!;
  const ashenSys = () => galaxy().find(s => systemOwner(s.id) === 'ashen' && meetDay(s.id))!.id;
  it('no ambient rival turns up in the opening, before the first campaign mission is done', () => {
    P.story.flags.push('a1_01_dead_letter_done'); const sys = ashenSys(); const day = meetDay(sys); P.story.flags.length = 0;
    setGameDay(day); P.lastTick = day; P.sys = sys; P.pos = null;
    const a = new Arena(DEFAULT_BUDGETS); a.on.toast = () => {}; a.load(sys, -1);
    expect(storyShips(a).some(s => s.story?.rival)).toBe(false);
  });
  it('a rival on patrol turns up, hails from memory, and breaks off at their own flee threshold', () => {
    P.story.flags.push('a1_01_dead_letter_done'); const sys = ashenSys(); setGameDay(meetDay(sys)); P.lastTick = gameDay(); P.sys = sys; P.pos = null;
    const a = new Arena(DEFAULT_BUDGETS); toasts = []; a.on.toast = m => { toasts.push(m); }; a.load(sys, -1);
    const [r] = storyShips(a).filter(s => s.story!.role === 'rival');
    expect(r.story!.rival).toBe('cinder'); expect(rivalMemory('cinder').met).toBe(1); expect(toasts[0]).toMatch(/^Cinder: "/);
    r.hull = r.st.hullMax * (r.story!.fleeAt! - 0.01); tick(a);
    expect(rivalMemory('cinder').fled).toBe(1); expect(r.ai!.state).toBe('flee'); expect(r.angry).toBe(false);
    expect(toasts.some(x => RIVALS_FIXTURE[0].lines.beaten.some(l => x.includes(l)))).toBe(true);
  });
  it('a rival the player has helped enough hails but does not attack; a dead one never turns up', () => {
    for (let i = 0; i < 4; i++) noteRivalEvent('cinder', 'helped');
    expect(rivalBehaviour('cinder')!.hostile).toBe(false);
    P.story.flags.push('a1_01_dead_letter_done'); const sys = ashenSys(); setGameDay(meetDay(sys)); P.lastTick = gameDay(); P.sys = sys; P.pos = null;
    let a = new Arena(DEFAULT_BUDGETS); a.on.toast = () => { }; a.load(sys, -1);
    const [r] = storyShips(a); expect(r.angry).toBe(false);
    noteRivalEvent('cinder', 'killed'); a = new Arena(DEFAULT_BUDGETS); a.load(sys, -1);
    expect(storyShips(a)).toEqual([]);
  });
});
