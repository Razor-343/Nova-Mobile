// ISL-56: the story UI view-models (storyModel.ts) and the markup the dialogue, codex and hail panels build from them.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import { setStoryContent } from '../../src/sim/game/storyContent';
import { offerable, activeMissions, missionView, startDialogue, choose } from '../../src/sim/game/campaign';
import { unlockCodex, codexView } from '../../src/sim/game/codex';
import { rivalMemory, noteRivalEvent } from '../../src/sim/game/rivals';
import { rivalDef } from '../../src/sim/game/storyContent';
import { groupCodex, unseenCodex, reconcileSeen, summarize, isEmptySummary, progressLabel, hailModel, hostileAt } from '../../src/ui/storyModel';
import { beginTalk, talkScreen, talkEnded, endTalk, pick, campaignBoard, campaignLog, summaryItems } from '../../src/ui/dialoguePanel';
import { codexTab, newCodexCount, openCodex } from '../../src/ui/codexPanel';
import { hailScreen } from '../../src/ui/rivalHail';
import { STORY_FIXTURE } from '../fixtures/story';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
beforeEach(() => { setStoryContent(STORY_FIXTURE); newPlayer('Tester', 0); endTalk(); });
afterEach(() => { setStoryContent(); endTalk(); });

const v = (id: string, unlocked: boolean, category: any = 'faction') => ({ id, category, title: unlocked ? id : '???', text: unlocked ? 'text ' + id : '', unlocked });

describe('codex model', () => {
  it('groups by category in display order, drops empty ones, counts unlocked and new entries', () => {
    const g = groupCodex([v('c1', true, 'character'), v('f1', true), v('f2', false), v('p1', true, 'place')], new Set(['f1']));
    expect(g.map(x => x.category)).toEqual(['faction', 'place', 'character']);
    expect(g[0]).toMatchObject({ unlocked: 1, total: 2, fresh: 0 }); expect(g[1].fresh).toBe(1);
  });
  it('lists only unlocked entries that were not seen', () => {
    expect(unseenCodex([v('a', true), v('b', true), v('c', false)], new Set(['a']))).toEqual(['b']);
  });
  it('drops a seen set that belongs to another save', () => {
    const views = [v('a', true), v('b', false)];
    expect([...reconcileSeen(views, new Set(['a']))]).toEqual(['a']);
    expect(reconcileSeen(views, new Set(['a', 'b'])).size).toBe(0);
  });
});

describe('summaries and progress', () => {
  const fx = (o: object) => ({ flagsSet: [], flagsCleared: [], rep: {}, credits: 0, codex: [], rival: null, patron: null, ending: null, ...o });
  it('adds reward, onComplete and choice effects, and reports an act change only when it moved', () => {
    const r = { mission: 'm', credits: 500, rep: { concord: 5 }, xp: 20, effects: fx({ rep: { concord: 3, covenant: -2 }, codex: ['x'], credits: 100 }), act: 2, ending: null };
    const s = summarize(r, fx({ credits: 50, codex: ['x', 'y'] }), 1);
    expect(s.credits).toBe(650); expect(s.xp).toBe(20); expect(s.act).toBe(2); expect(s.codex).toEqual(['x', 'y']);
    expect(s.rep).toEqual(expect.arrayContaining([{ faction: 'concord', delta: 8 }, { faction: 'covenant', delta: -2 }]));
    expect(summarize({ ...r, act: 1 }, null, 1).act).toBeNull();
  });
  it('knows an empty summary and objective progress labels', () => {
    expect(isEmptySummary(summarize(null, null, 1))).toBe(true);
    const o = { kind: 'battle', text: '', sys: 0, sysName: '', site: null, siteName: '', progress: 1, need: 3, met: false } as const;
    expect(progressLabel(o)).toBe('1 / 3'); expect(progressLabel({ ...o, need: 1 })).toBe(''); expect(progressLabel({ ...o, met: true })).toBe(''); expect(progressLabel(null)).toBe('');
  });
});

describe('dialogue panel', () => {
  it('shows the board, opens a brief with portrait, name, line and choices, and ends in an acceptance report', () => {
    const first = offerable()[0]; expect(first).toBeTruthy();
    expect(campaignBoard()).toContain(first.title);
    expect(beginTalk(first.id)).toBe(true);
    const html = talkScreen(); const view = startDialogue(first.id)!;
    expect(html).toContain('class="portrait"'); expect(html).toContain(view.speaker.name); expect(html).toContain('data-a="dlgpick"');
    for (let i = 0; i < 40 && !talkEnded(); i++) { const c = startDialogue(first.id)?.choices.find(x => x.available); if (!c) break; pick(c.index); }
    expect(talkEnded()).toBe(true);
    expect(talkScreen()).toContain('data-a="dlgend"');
  });
  it('greys unavailable choices with their reason and refuses them', () => {
    const m = STORY_FIXTURE.campaign.find(x => x.brief.nodes.some(n => n.choices.some(c => c.requires)));
    expect(m, 'fixture needs a brief with a gated choice').toBeTruthy(); if (!m) return;
    P.story.missions[m.id] = 'offered'; // bypass the offer rules; only the dialogue screen is under test
    P.story.talk = { mission: m.id, phase: 'brief', node: m.brief.nodes.find(n => n.choices.some(c => c.requires))!.id };
    const html = beginTalk(m.id) ? talkScreen() : '';
    expect(html).toContain('disabled'); expect(html).toMatch(/Requires /);
    const idx = startDialogue(m.id)!.choices.find(c => !c.available)!.index;
    expect(choose(idx).error).toMatch(/Requires/);
  });
  it('escapes dialogue text', () => {
    const base = STORY_FIXTURE.campaign; const first = offerable()[0];
    const evil = base.map(m => (m.id === first.id ? { ...m, brief: { ...m.brief, nodes: m.brief.nodes.map(n => ({ ...n, text: '<script>x</script> & co' })) } } : m));
    setStoryContent({ ...STORY_FIXTURE, campaign: evil });
    beginTalk(first.id);
    expect(talkScreen()).not.toContain('<script>'); expect(talkScreen()).toContain('&lt;script&gt;');
  });
  it('lists a running mission in the log with its objective and an abandon button', () => {
    for (let n = 0; n < 6 && !activeMissions().length; n++) {
      const id = offerable()[0].id; beginTalk(id);
      for (let i = 0; i < 40 && !talkEnded(); i++) { const c = startDialogue(id)?.choices.find(x => x.available); if (!c) break; pick(c.index); }
      endTalk();
    }
    const m = activeMissions()[0]; expect(m, 'a mission with a field objective').toBeTruthy();
    expect(campaignLog()).toContain(m.title); expect(campaignLog()).toContain('cmabandon'); expect(campaignBoard()).toContain(m.title);
    expect(campaignLog()).not.toContain('cmtalk'); // objective not met yet: no Report in
  });
  it('renders summary items with faction names and codex titles', () => {
    unlockCodex(STORY_FIXTURE.codex[0].id);
    const items = summaryItems({ credits: 100, xp: 5, rep: [{ faction: 'concord', delta: 4 }], codex: [STORY_FIXTURE.codex[0].id], act: 2, ending: null, patron: null });
    expect(items.join('|')).toMatch(/\+100 cr/); expect(items.join('|')).toMatch(/Concord.*\+4/); expect(items.join('|')).toContain(STORY_FIXTURE.codex[0].title); expect(items.join('|')).toMatch(/Act 2/);
  });
});

describe('codex panel', () => {
  it('withholds locked entries, shows unlocked ones, and marks new entries until the next visit', () => {
    const [a, b] = STORY_FIXTURE.codex.filter(e => e.unlock.by === 'campaign');
    unlockCodex(a.id);
    expect(newCodexCount()).toBeGreaterThan(0);
    openCodex();
    const html = codexTab();
    expect(html).toContain(a.text); expect(html).toContain('class="tag new"');
    expect(html).not.toContain(b.text); expect(html).not.toContain(b.title);
    expect(newCodexCount()).toBe(0);
    openCodex(); expect(codexTab()).not.toContain('class="tag new"');
    unlockCodex(b.id); expect(newCodexCount()).toBe(1);
    expect(codexView().find(e => e.id === b.id)!.unlocked).toBe(true);
  });
});

describe('rival hail', () => {
  it('builds the model and card from the rival and their memory', () => {
    const def = rivalDef('cinder')!;
    const h = hailModel(def, rivalMemory('cinder'), 'meet', 'Hand it over.');
    expect(h).toMatchObject({ name: 'Cinder', callsign: 'Ash', kind: 'meet', hostile: true });
    const html = hailScreen(h);
    expect(html).toContain('Hand it over.'); expect(html).toContain('Cinder &quot;Ash&quot;'); expect(html).toContain('data-a="hailfight"'); expect(html).not.toContain('hailspare');
    const beaten = hailScreen({ ...h, kind: 'beaten', line: 'Not today.' });
    expect(beaten).toContain('data-a="hailspare"'); expect(beaten).toContain('data-v="cinder"'); expect(beaten).toContain('Not today.');
  });
  it('turns friendly once the player has helped them enough', () => {
    noteRivalEvent('cinder', 'helped'); noteRivalEvent('cinder', 'helped');
    expect(hostileAt(rivalMemory('cinder').grudge)).toBe(false);
    const h = hailModel(rivalDef('cinder')!, rivalMemory('cinder'), 'meet', 'Friend.');
    expect(hailScreen(h)).toContain('Wave back');
  });
});
