// ISL-50 (design 12, M5 exit criteria): the campaign is completable on all three endings with no dead end.
// The walk runs twice: over the engine fixture (always) and over the authored campaign on this branch. The authored
// walk fails loudly while CAMPAIGN is empty so a merge that drops the content is noticed; an engine-only branch can set
// STORY_ALLOW_EMPTY=1 to skip that one check.
import { describe, it, expect, afterEach } from 'vitest';
import { ENDINGS, BASE_PACK, CAMPAIGN } from '../../src/content';
import type { Ending } from '../../src/content/schema';
import { validatePack } from '../../src/content/validate';
import { setStoryContent } from '../../src/sim/game/storyContent';
import { endingHolder, endingSystems } from '../../src/sim/game/endings';
import { systemOwner } from '../../src/sim/game/war';
import { P } from '../../src/sim/game/state';
import { walkCampaign } from './walker';
import { STORY_FIXTURE, CAMPAIGN_FIXTURE } from '../fixtures/story';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => setStoryContent());

function expectEnding(end: Ending, startSys = 0) {
  const r = walkCampaign(end, startSys);
  expect(r.reason, `walk to '${end}'`).toBe('');
  expect(r.ok).toBe(true); expect(P.story.ending).toBe(end);
  // The ending changed the galaxy for good: the diff hands the gate systems to the ending's holder.
  const holder = endingHolder(end, P.story.patron);
  for (const s of endingSystems(end)) expect(systemOwner(s), `system ${s} after '${end}'`).toBe(holder);
  return r;
}

describe('campaign walk over the engine fixture', () => {
  for (const end of ENDINGS) it(`reaches the '${end}' ending from a new game`, () => {
    setStoryContent(STORY_FIXTURE);
    const r = expectEnding(end);
    expect(r.path.filter(x => !x.includes(':')).length).toBeGreaterThanOrEqual(10); // it really played the acts
    expect(P.story.act).toBe(3); expect(P.story.patron).not.toBeNull();
  });
  it('reports a dead end instead of passing when a requirement can never be met', () => {
    // Act III gate needs Hegemony standing 30, but every Act II route except the Hegemony one locks Hegemony at the
    // patron ceiling; with only the Concord route available the walk must fail and say where.
    const broken = CAMPAIGN_FIXTURE.filter(m => m.id !== 'a2_heg' && m.id !== 'a2_com' && m.id !== 'a2_fre')
      .map(m => (m.id === 'a2_board' ? { ...m, requires: { rep: { hegemony: 30 } } } : m));
    setStoryContent({ ...STORY_FIXTURE, campaign: broken });
    const r = walkCampaign('seal');
    expect(r.ok).toBe(false); expect(r.reason).toMatch(/a2_board/);
  });
});

describe('the authored campaign (src/content/campaign)', () => {
  const empty = CAMPAIGN.length === 0;
  it('is not empty', () => {
    if (empty && process.env.STORY_ALLOW_EMPTY === '1') return;
    expect(CAMPAIGN.length, 'CAMPAIGN is empty: the M5 campaign content has not merged (ISL-26). Set STORY_ALLOW_EMPTY=1 to skip on an engine-only branch.').toBeGreaterThan(0);
  });
  it.skipIf(empty)('passes the validator (no orphan nodes, no dead dialogue, contiguous acts)', () => {
    expect(validatePack(BASE_PACK).errors).toEqual([]);
  });
  for (const end of ENDINGS) it.skipIf(empty)(`can be finished on the '${end}' ending`, () => { expectEnding(end); });
});

// ISL-61: the walk plays expeditions through the player's own path (travel, pick a fitting site, startExpedition, chain
// choices), so where the objectives land matters. main has one galaxy (fixed seed, 180 systems), so the walk is repeated
// from starts across it: each start moves every "near" and "frontier" objective, and a fresh placement is exercised.
describe('the authored campaign from different starts (ISL-61)', () => {
  for (const start of [17, 61, 120, 150]) for (const end of ENDINGS) it(`can be finished on '${end}' starting from system ${start}`, () => { expectEnding(end, start); });
});
