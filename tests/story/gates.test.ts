// ISL-68: story-state gates (flags, patron, ending, act) hide a dialogue choice; only player-improvable gates (rank, rep,
// credits) show locked, and no player-facing text ever carries an internal id.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { P, newPlayer } from '../../src/sim/game/state';
import { setStoryContent, allChains, story } from '../../src/sim/game/storyContent';
import { unmet, unmetClauses, storyGated, playerReason } from '../../src/sim/game/story';
import * as C from '../../src/sim/game/campaign';
import { chainChoiceBlock, chainView, chooseChain, startChain } from '../../src/sim/game/chains';
import type { Requires } from '../../src/content/schema';
import { STORY_FIXTURE } from '../fixtures/story';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
const LEAK = /flag |patron |ending |_/;
const storyReq = (r: Requires | undefined) => !!r && (!!r.flags?.length || !!r.notFlags?.length || r.patron !== undefined || r.ending !== undefined || r.act !== undefined);

describe('requirement reasons', () => {
  beforeEach(() => newPlayer('Tester', 0));
  it('splits story-state clauses from player-improvable ones', () => {
    const r: Requires = { flags: ['a1_defied'], rank: 9, credits: 5000, rep: { concord: 99 } };
    P.credits = 0; const c = unmetClauses(r, P);
    expect(c.filter(x => x.story).map(x => x.debug)).toEqual(['flag a1_defied']);
    expect(c.filter(x => !x.story)).toHaveLength(3);
    expect(storyGated(r, P)).toBe(true); expect(storyGated({ rank: 9, credits: 5000 }, P)).toBe(false);
    expect(unmet(r, P)).toContain('flag a1_defied'); // the debug form is kept
  });
  it('reads in plain words and never leaks an id', () => {
    P.credits = 0; P.story.flags.push('x_y');
    expect(playerReason({ rank: 9 }, P)).toBe('Requires pilot rank 9');
    expect(playerReason({ rep: { concord: 20 } }, P)).toBe('Requires Meridian Concord standing 20');
    expect(playerReason({ credits: 5000 }, P)).toBe('Requires 5,000 cr');
    for (const r of [{ flags: ['a1_defied'] }, { notFlags: ['x_y'] }, { patron: 'concord' }, { ending: 'seal' as const }, { act: 3 as const }])
      expect(playerReason(r, P)).toBe('Not available yet');
    expect(playerReason({}, P)).toBe('');
  });
});

describe('dialogue choices', () => {
  beforeEach(() => { setStoryContent(STORY_FIXTURE); newPlayer('Tester', 0); });
  afterEach(() => setStoryContent());
  const open = (choices: any[]) => {
    const m = { ...STORY_FIXTURE.campaign[0], id: 'g_test', requires: {}, brief: { start: 'n', nodes: [{ id: 'n', speaker: 'ilse', text: 'Hi.', choices }] } };
    setStoryContent({ ...STORY_FIXTURE, campaign: [m as any] });
    return C.startDialogue('g_test')!;
  };
  it('omits story-gated choices, keeps locked rank/credit choices disabled, and keeps original indexes', () => {
    const v = open([
      { label: 'Branch', requires: { flags: ['taken_other_road'] } },
      { label: 'Rank gated', requires: { rank: 3 } },
      { label: 'Mixed', requires: { patron: 'concord', rank: 3 } },
      { label: 'Open' }]);
    expect(v.choices.map(c => [c.index, c.label, c.available])).toEqual([[1, 'Rank gated', false], [3, 'Open', true]]);
    expect(v.choices[0].reason).toBe('Requires pilot rank 3');
    expect(v.choices.map(c => c.reason).join()).not.toMatch(LEAK);
  });
  it('picks by original index after filtering, and refuses hidden and locked ones', () => {
    open([{ label: 'Branch', requires: { flags: ['nope'] } }, { label: 'Locked', requires: { rank: 3 } }, { label: 'Go', effects: { setFlags: ['went'] } }]);
    expect(C.choose(0).error).toBe('No such choice.'); expect(P.story.flags).not.toContain('nope');
    expect(C.choose(1).error).toBe('Requires pilot rank 3');
    expect(C.choose(2).error).toBe(''); expect(P.story.flags).toContain('went');
  });
  it('shows a branch choice once its flag is set', () => {
    P.story.flags.push('taken_other_road');
    expect(open([{ label: 'Branch', requires: { flags: ['taken_other_road'] } }, { label: 'Open' }]).choices.map(c => c.index)).toEqual([0, 1]);
  });
  it('mission availability and chain choices carry no raw ids', () => {
    for (const m of story().campaign) expect(C.offerBlock(m), m.id).not.toMatch(LEAK);
    const ch = STORY_FIXTURE.chains[0]; startChain(ch.id);
    const v = chainView(ch.id)!; expect(v.choices.map(c => c.index)).toEqual([0]); expect(chooseChain(ch.id, 1)).toBeNull();
  });
});

describe('authored content', () => {
  beforeEach(() => newPlayer('Tester', 0));
  const dialogues = () => story().campaign.flatMap(m => ([['brief', m.brief], ['debrief', m.debrief]] as const).map(([ph, d]) => ({ m, ph, d })));

  it('every dialogue node keeps a choice with no story-state requirement, so hiding never strands a player', () => {
    const bad: string[] = [];
    for (const { m, ph, d } of dialogues()) for (const n of d.nodes) if (!n.choices.some(c => !storyReq(c.requires))) bad.push(`${m.id}.${ph}.${n.id}`);
    expect(bad).toEqual([]);
  });
  it('every chain step keeps a choice with no story-state requirement', () => {
    const bad: string[] = [];
    for (const c of allChains()) for (const s of c.steps) if (!s.choices.some(x => !storyReq(x.requires))) bad.push(`${c.id}.${s.id}`);
    expect(bad).toEqual([]);
  });
  it('no choice, mission or chain reason shows an id under any flag state', () => {
    const reqs: Requires[] = [];
    for (const m of story().campaign) { reqs.push(m.requires ?? {}); for (const { d } of [{ d: m.brief }, { d: m.debrief }]) for (const n of d.nodes) for (const c of n.choices) reqs.push(c.requires ?? {}); }
    for (const c of allChains()) { reqs.push(c.requires ?? {}); for (const s of c.steps) for (const x of s.choices) reqs.push(x.requires ?? {}); }
    const flags = [...new Set(reqs.flatMap(r => [...(r.flags ?? []), ...(r.notFlags ?? [])]))];
    const states: string[][] = [[], flags, ...flags.map(f => [f])];
    for (const [i, fl] of states.entries()) for (const patron of [null, 'concord', 'hegemony']) {
      P.story.flags = [...fl]; P.story.patron = patron;
      for (const r of reqs) expect(playerReason(r, P)).not.toMatch(LEAK);
      if (i > 1) continue; // the mission and chain walks are slower: empty and full flag sets cover every branch
      for (const m of story().campaign) expect(C.offerBlock(m)).not.toMatch(LEAK);
      for (const c of allChains()) for (const s of c.steps) for (const x of s.choices) expect(chainChoiceBlock(x)).not.toMatch(LEAK);
    }
  });
  it('the customs debrief with a1_scan_shared offers only the logs line and "Good day."', () => {
    P.story.flags = ['a1_scan_shared']; P.story.missions['a1_03_customs'] = 'active'; P.story.obj['a1_03_customs'] = { met: true } as any;
    const v = C.startDialogue('a1_03_customs')!;
    expect(v.node).toBe('d_a'); expect(v.choices.map(c => c.label)).toEqual(['You have my logs. Remember that.', 'Good day.']);
  });
});
