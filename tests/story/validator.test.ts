// ISL-50: the M5 validator rules. The fixture pack must be clean; each mutation must produce the matching error.
import { describe, it, expect } from 'vitest';
import { BASE_PACK, GALAXY_SEED, expandChains } from '../../src/content';
import type { CampaignMission, ContentPack } from '../../src/content/schema';
import { validatePack } from '../../src/content/validate';
import { CHARS, CAMPAIGN_FIXTURE, CODEX_FIXTURE, RIVALS_FIXTURE, CHAINS_FIXTURE, TEMPLATES_FIXTURE } from '../fixtures/story';

const pack = (): ContentPack => JSON.parse(JSON.stringify({
  ...BASE_PACK, jobs: undefined, chains: [...CHAINS_FIXTURE], characters: CHARS, campaign: CAMPAIGN_FIXTURE, codex: CODEX_FIXTURE, rivals: RIVALS_FIXTURE, chainTemplates: TEMPLATES_FIXTURE,
}));
const errs = (p: ContentPack) => validatePack(p).errors;
const mission = (p: ContentPack, id: string) => p.campaign.find(m => m.id === id)!;
const expectErr = (p: ContentPack, re: RegExp) => { const e = errs(p); expect(e.some(x => re.test(x)), `${re} in\n${e.join('\n')}`).toBe(true); };

describe('M5 validator', () => {
  it('the fixture pack, the authored pack and generated template chains are all clean', () => {
    expect(errs(pack())).toEqual([]);
    expect(errs(BASE_PACK)).toEqual([]);
    expect(errs({ ...pack(), chains: [...CHAINS_FIXTURE, ...expandChains(TEMPLATES_FIXTURE, GALAXY_SEED)] })).toEqual([]);
  });
  it('packs that predate the M5 tables still validate', () => {
    const { characters: _a, campaign: _b, codex: _c, rivals: _d, chainTemplates: _e, ...old } = BASE_PACK;
    expect(validatePack({ ...old, chains: [] }).errors).toEqual([]);
  });
  it('schema: unknown keys in Requires/Effects, bad enums and bad objectives', () => {
    let p = pack(); (mission(p, 'a1_med').requires as any).flag = ['act1_start']; expectErr(p, /requires\.flag: unknown key/);
    p = pack(); (mission(p, 'a1_meet').onComplete as any).ending = 'maybe'; expectErr(p, /onComplete\.ending: expected one of/);
    p = pack(); (mission(p, 'a1_go') as any).objective = { kind: 'teleport' }; expectErr(p, /objective\.kind/);
    p = pack(); (mission(p, 'a1_go') as any).act = 4; expectErr(p, /\.act: expected one of 1\|2\|3/);
  });
  it('factions, patrons, codex and rival ids referenced by requires/effects must exist', () => {
    let p = pack(); mission(p, 'a1_med').requires.rep = { nobody: 5 }; expectErr(p, /requires\.rep: unknown faction 'nobody'/);
    p = pack(); mission(p, 'a2_con').requires.patron = 'redwake'; expectErr(p, /'redwake' is not a patron/);
    p = pack(); mission(p, 'a1_meet').onComplete!.codex = ['cx_none']; expectErr(p, /unknown codex entry 'cx_none'/);
    p = pack(); mission(p, 'a1_meet').onComplete!.rival = { id: 'ghost', event: 'met' }; expectErr(p, /unknown rival 'ghost'/);
    p = pack(); p.chains.find(c => c.id === 'fx_dig')!.steps[0].choices[0].outcomes[0].effects = { ending: 'seal' }; expectErr(p, /only campaign effects may set the ending/);
  });
  it('a flag that is required but never set is an error; set-but-unread is fine', () => {
    let p = pack(); mission(p, 'a1_med').requires.flags = ['never_set']; expectErr(p, /flag 'never_set' is required but no effect ever sets it/);
    p = pack(); mission(p, 'a1_meet').onComplete!.setFlags!.push('nobody_reads_me'); expect(errs(p)).toEqual([]);
  });
  it('dialogue: speakers exist, links resolve, no orphans, no loops without an exit, no all-gated node', () => {
    let p = pack(); mission(p, 'a1_meet').brief.nodes[0].speaker = 'stranger'; expectErr(p, /speaker: unknown character 'stranger'/);
    p = pack(); mission(p, 'a1_meet').brief.nodes[0].choices[0].next = 'nowhere'; expectErr(p, /next: unknown node 'nowhere'/);
    p = pack(); mission(p, 'a1_meet').brief.nodes.push({ id: 'lost', speaker: 'ilse', text: 'Hm.', choices: [{ label: 'ok' }] }); expectErr(p, /orphan node 'lost'/);
    p = pack(); const m = mission(p, 'a1_go');
    m.brief = { start: 'x', nodes: [{ id: 'x', speaker: 'ilse', text: 'a', choices: [{ label: 'a', next: 'y' }] }, { id: 'y', speaker: 'ilse', text: 'b', choices: [{ label: 'b', next: 'x' }] }] };
    expectErr(p, /brief\.nodes\[x\]: dead end/);
    p = pack(); mission(p, 'a1_meet').brief.nodes[1].choices = [{ label: 'rich', requires: { credits: 5 } }]; expectErr(p, /every choice has requires/);
    p = pack(); mission(p, 'a1_meet').debrief.nodes[0].id = 'h1'; mission(p, 'a1_meet').debrief.start = 'h1'; expectErr(p, /duplicate node id 'h1'/);
    p = pack(); mission(p, 'a1_meet').giver = 'nobody'; expectErr(p, /giver: unknown character/);
  });
  it('mission order and act contiguity; all three endings reachable', () => {
    let p = pack(); p.campaign = p.campaign.filter(m => m.act !== 2); expectErr(p, /acts must run 1\.\.2 with no gap/);
    p = pack(); p.campaign = p.campaign.filter(m => m.id !== 'a1_go'); expectErr(p, /act 1 orders must run 1\.\.4 with no gap, found 1,2,4,5/);
    p = pack(); p.campaign = p.campaign.filter(m => m.id !== 'a3_open'); expectErr(p, /no effect sets ending 'open'/);
  });
  it('objective references: commodity, ship, chain and SysRef faction', () => {
    let p = pack(); (mission(p, 'a1_med').objective as any).cargo = 'unobtainium'; expectErr(p, /unknown commodity 'unobtainium'/);
    p = pack(); (mission(p, 'a2_board').objective as any).ship = 'nohull'; expectErr(p, /objective\.ship: unknown hull 'nohull'/);
    p = pack(); (mission(p, 'a1_dig').objective as any).chain = 'nochain'; expectErr(p, /unknown chain 'nochain'/);
    p = pack(); (mission(p, 'a1_dig').objective as any).chain = 'tpl_wreck~1'; expect(errs(p)).toEqual([]); // generated ids resolve
    p = pack(); (mission(p, 'a2_heg').objective as any).sys = { rule: 'faction' }; expectErr(p, /faction: required when rule is 'faction'/);
  });
  it('rivals: ship, mods, patrols and at least two lines per bucket', () => {
    let p = pack(); p.rivals[0].ship = 'nohull'; expectErr(p, /rivals\[cinder\]\.ship: unknown hull/);
    p = pack(); p.rivals[0].mods = ['nomod']; expectErr(p, /unknown module 'nomod'/);
    p = pack(); p.rivals[0].lines.fled = ['once']; expectErr(p, /lines\.fled: needs at least 2 lines/);
    p = pack(); p.rivals[0].patrols = ['nobody']; expectErr(p, /patrols: unknown faction/);
  });
  it('codex unlock keys and campaign orphans', () => {
    let p = pack(); p.codex.find(c => c.id === 'cx_gate')!.unlock.key = 'moon'; expectErr(p, /'moon' is not a faction, sys:<id>, gate, frontier, commodity or maker/);
    p = pack(); delete p.codex.find(c => c.id === 'cx_gas')!.unlock.key; expectErr(p, /unlock\.key: required for 'scan'/);
    p = pack(); p.codex.push({ id: 'cx_lonely', category: 'place', title: 'x', text: 'y', unlock: { by: 'campaign' } }); expectErr(p, /orphan: codex 'cx_lonely'/);
  });
  it('chain templates: pool names used in text exist; ~ is reserved; template graphs are checked like chains', () => {
    let p = pack(); p.chainTemplates[0].steps[0].text += ' {weather}'; expectErr(p, /uses \{weather\} but there is no pool 'weather'/);
    p = pack(); p.chainTemplates[0].pools.cargo = []; expectErr(p, /pools\.cargo: empty pool/);
    p = pack(); p.chains[p.chains.length - 1].id = 'x~1'; expectErr(p, /'~' is reserved/);
    p = pack(); p.chainTemplates[0].steps.push({ id: 'z', title: 'z', text: 'z', choices: [{ label: 'z', outcomes: [{ p: 1, text: 'z' }] }] }); expectErr(p, /orphan step 'z'/);
  });
  it('duplicate ids in the new tables', () => {
    const p = pack(); p.campaign.push({ ...(p.campaign[0] as CampaignMission) }); expectErr(p, /campaign: duplicate id 'a1_meet'/);
  });
});
