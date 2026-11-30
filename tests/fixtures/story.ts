// ISL-50 test content: a small three-act campaign that exercises every objective kind, the patron branch, a flag-gated
// three-way ending choice, codex triggers, a rival, an authored chain and a chain template. Engine tests only; the real
// story lives in src/content/campaign (content worker). Must pass validatePack (tests/story/validator.test.ts).
import type { CampaignMission, Character, ChainTemplate, CodexEntry, DialogueNode, Effects, EventChain, Requires, RivalDef, CampaignObjective } from '../../src/content/schema';
import type { StoryContent } from '../../src/sim/game/storyContent';

export const CHARS: Character[] = [
  { id: 'ilse', name: 'Ilse Varga', title: 'Retired pilot', faction: 'concord', portrait: 1, oneLine: 'Gruff, generous, owes the Combine money.' },
  { id: 'teodor', name: 'Brother Teodor', title: 'Archivist', faction: 'covenant', portrait: 2, oneLine: 'Thinks the signal is a prayer.' },
];

const talk = (speaker: string, text: string, choices: DialogueNode['choices'], id = 'n1'): DialogueNode => ({ id, speaker, text, choices });
const say = (id: string, fx?: Effects) => ({ start: id, nodes: [talk('ilse', 'Fine.', [{ label: 'Done', effects: fx }], id)] });

let n = 0;
function mission(act: 1 | 2 | 3, order: number, objective: CampaignObjective, o: { id?: string; requires?: Requires; onComplete?: Effects; brief?: CampaignMission['brief']; debrief?: CampaignMission['debrief']; giver?: string } = {}): CampaignMission {
  const id = o.id ?? `m${act}_${order}_${n++}`;
  return {
    id, act, order, title: `Mission ${id}`, summary: 'Test mission.', giver: o.giver ?? 'ilse', requires: o.requires ?? {},
    brief: o.brief ?? { start: `${id}_b`, nodes: [talk('ilse', 'Job for you.', [{ label: 'Tell me', next: `${id}_b2` }], `${id}_b`), talk('narrator', 'She explains.', [{ label: 'Accept' }], `${id}_b2`)] },
    debrief: o.debrief ?? say(`${id}_d`), objective, reward: { credits: 500, xp: 50 }, onComplete: o.onComplete,
  };
}

export const CAMPAIGN_FIXTURE: CampaignMission[] = [
  // Act I
  mission(1, 1, { kind: 'dialogue' }, { id: 'a1_meet', onComplete: { setFlags: ['act1_start'], codex: ['cx_ilse'] },
    brief: { start: 'h1', nodes: [
      talk('ilse', 'You fly?', [{ label: 'I do', next: 'h2' }, { label: 'Barely', effects: { rep: { concord: 1 } }, next: 'h2' }], 'h1'),
      talk('ilse', 'Then listen.', [{ label: 'Go on' }, { label: 'Pay first', requires: { credits: 1e9 } }], 'h2')] } }),
  mission(1, 2, { kind: 'deliver', cargo: 'medicine', qty: 4, to: { rule: 'giver' } }, { id: 'a1_med', requires: { flags: ['act1_start'] } }),
  mission(1, 3, { kind: 'go', to: { rule: 'frontier' } }, { id: 'a1_go' }),
  mission(1, 4, { kind: 'expedition', sys: { rule: 'frontier' }, stages: 2, chain: 'fx_dig' }, { id: 'a1_dig', onComplete: { setFlags: ['act1_relic'] } }),
  mission(1, 5, { kind: 'bounty', target: 'cinder', ship: 'talon', sys: { rule: 'near', jumps: 2 } }, { id: 'a1_cinder', requires: { flags: ['act1_relic'], rank: 2 },
    debrief: { start: 'pick', nodes: [talk('teodor', 'Who will you work for?', [
      { label: 'The Concord', effects: { patron: 'concord' } }, { label: 'The Hegemony', effects: { patron: 'hegemony' } },
      { label: 'The Combine', effects: { patron: 'combine' } }, { label: 'The Free Holds', effects: { patron: 'freehold' } }], 'pick')] }, giver: 'teodor' }),
  // Act II: one route per patron at order 1
  mission(2, 1, { kind: 'escort', sys: { rule: 'near' }, ships: 2 }, { id: 'a2_con', requires: { patron: 'concord' } }),
  mission(2, 1, { kind: 'escort', sys: { rule: 'faction', faction: 'hegemony' }, ships: 1 }, { id: 'a2_heg', requires: { patron: 'hegemony' } }),
  mission(2, 1, { kind: 'blockade', sys: { rule: 'near' } }, { id: 'a2_com', requires: { patron: 'combine' } }),
  mission(2, 1, { kind: 'blockade', sys: { rule: 'frontier', faction: 'freehold' } }, { id: 'a2_fre', requires: { patron: 'freehold' } }),
  mission(2, 2, { kind: 'board', sys: { rule: 'near' }, ship: 'gnat' }, { id: 'a2_board' }),
  mission(2, 3, { kind: 'battle', sys: { rule: 'gate' }, waves: 2 }, { id: 'a2_gate', requires: { rep: { covenant: 20 } }, onComplete: { setFlags: ['gate_found'], codex: ['cx_gatelore'] }, giver: 'teodor' }),
  // Act III: the choice, then one ending mission per choice
  mission(3, 1, { kind: 'dialogue' }, { id: 'a3_choice', requires: { flags: ['gate_found'] },
    brief: { start: 'c1', nodes: [talk('teodor', 'What will you do with it?', [
      { label: 'Seal it', effects: { setFlags: ['want_seal'] } }, { label: 'Open it', effects: { setFlags: ['want_open'] } },
      { label: 'Give it to my patron', effects: { setFlags: ['want_faction'] } }], 'c1')] }, giver: 'teodor' }),
  mission(3, 2, { kind: 'go', to: { rule: 'gate' } }, { id: 'a3_seal', requires: { flags: ['want_seal'] }, onComplete: { ending: 'seal' } }),
  mission(3, 2, { kind: 'battle', sys: { rule: 'gate' }, waves: 1 }, { id: 'a3_open', requires: { flags: ['want_open'] }, onComplete: { ending: 'open' } }),
  mission(3, 2, { kind: 'deliver', cargo: 'relics', qty: 1, to: { rule: 'gate' } }, { id: 'a3_fac', requires: { flags: ['want_faction'] }, onComplete: { ending: 'faction' } }),
];

export const CODEX_FIXTURE: CodexEntry[] = [
  { id: 'cx_start', category: 'place', title: 'The Lanes', text: 'Where you live.', unlock: { by: 'start' } },
  { id: 'cx_ilse', category: 'character', title: 'Ilse Varga', text: 'Owes money.', unlock: { by: 'campaign' } },
  { id: 'cx_gatelore', category: 'precursor', title: 'The Gate', text: 'It hums.', unlock: { by: 'campaign' } },
  { id: 'cx_gas', category: 'star', title: 'Gas giants', text: 'Big and windy.', unlock: { by: 'scan', key: 'gas' } },
  { id: 'cx_cov', category: 'faction', title: 'The Covenant', text: 'Archivists.', unlock: { by: 'faction', key: 'covenant' } },
  { id: 'cx_gate', category: 'place', title: 'Gate space', text: 'Quiet.', unlock: { by: 'visit', key: 'gate' } },
  { id: 'cx_relic', category: 'precursor', title: 'Relics', text: 'Worth something.', unlock: { by: 'relic' } },
  { id: 'cx_dig', category: 'precursor', title: 'The dig', text: 'Deep.', unlock: { by: 'campaign' } },
  ...['a_probe', 'a_lens', 'a_ghost', 'a_rift', 'void-storm'].map((k): CodexEntry => ({ id: `cx_find_${k}`, category: 'place', title: k, text: 'Found.', unlock: { by: 'find', key: k } })),
];

export const RIVALS_FIXTURE: RivalDef[] = [{
  id: 'cinder', name: 'Cinder', callsign: 'Ash', faction: 'ashen', portrait: 3, ship: 'talon', oneLine: 'Thinks the precursors went quiet for a reason.',
  lines: {
    first: ['You carry something that should stay buried.', 'Hand it over and live.'], spared: ['You let me go. Mistake.', 'I owe you one. Once.'],
    robbed: ['You took what was mine.', 'Thief.'], helped: ['I remember your help.', 'Stand aside, friend.'], fled: ['Back again.', 'Round two.'],
    beaten: ['Not today.', 'This is not over.'],
  },
  patrols: ['ashen', 'redwake'],
}];

export const CHAINS_FIXTURE: EventChain[] = [{
  id: 'fx_dig', title: 'The Dig', where: 'any', tags: ['campaign'], start: 's1',
  steps: [
    { id: 's1', title: 'Shaft', text: 'A shaft goes down.', choices: [
      { label: 'Go down', outcomes: [{ p: 1, text: 'You go down.', next: 's2', effects: { codex: ['cx_dig'] } }] },
      { label: 'Use the old key', requires: { flags: ['act1_start'] }, outcomes: [{ p: 1, text: 'The door opens.', next: 's2', credits: [10, 20] }] }] },
    { id: 's2', title: 'Chamber', text: 'A chamber.', choices: [{ label: 'Take it', outcomes: [{ p: 0.5, text: 'Got it.', cargo: ['relics', 1, 1] }, { p: 0.5, text: 'Dust.', data: [10, 20] }] }] },
  ],
}];

export const TEMPLATES_FIXTURE: ChainTemplate[] = [{
  id: 'tpl_wreck', title: 'The {ship}', where: 'derelict', tags: ['wreck'], pools: { ship: ['Mariner', 'Lantern', 'Gull', 'Tern'], cargo: ['seed stock', 'mail', 'spares'] },
  start: 'a', steps: [
    { id: 'a', title: 'The {ship}', text: 'The {ship} drifts, holds full of {cargo}.', choices: [
      { label: 'Board the {ship}', outcomes: [{ p: 1, text: 'You find {cargo}.', next: 'b' }] },
      { label: 'Leave', outcomes: [{ p: 1, text: 'You leave the {ship} alone.' }] }] },
    { id: 'b', title: 'Hold', text: 'The {cargo} is intact.', choices: [{ label: 'Take it', outcomes: [{ p: 1, text: 'Loaded.', credits: [100, 200], effects: { setFlags: ['wreck_seen'] } }] }] },
  ],
}];

export const STORY_FIXTURE: StoryContent = {
  campaign: CAMPAIGN_FIXTURE, characters: CHARS, codex: CODEX_FIXTURE, rivals: RIVALS_FIXTURE, chains: CHAINS_FIXTURE, chainTemplates: TEMPLATES_FIXTURE,
};
