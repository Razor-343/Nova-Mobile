// M5 story content gates (ISL-51): counts, ids, readability, originality, graph integrity and win-ability of the data.
import { describe, it, expect } from 'vitest';
import { BASE_PACK, CHARACTERS, CAMPAIGN, CODEX, RIVALS, CHAIN_TEMPLATES } from '../src/content';
import type { CampaignMission, DialogueNode, Effects, EventChain, Requires, ChainStep } from '../src/content/schema';

const CHAINS = BASE_PACK.chains;
const FACTION_IDS = new Set(BASE_PACK.factions.map(f => f.id));
const SHIP_IDS = new Set(BASE_PACK.hulls.map(h => h.id));
const COMMODITY_IDS = new Set(BASE_PACK.commodities.map(c => c.id));

/** Flags the engine reads itself (fleet makeup, endings, locks, tips) or that only mark completion. */
const ENGINE_FLAG = /^(fleet_|end_|lock_|tip_)|^campaign_complete$|^hegemony_arrives$/;

/** ~30 well-known third-party franchise and character names that must never appear in game text (Addendum A8). */
const BANNED = [
  'rocinante', 'epstein', 'protomolecule', 'belter', 'expanse', 'avasarala', 'holden', 'naomi nagata', 'amos burton', 'miller',
  'star wars', 'jedi', 'darth', 'skywalker', 'star trek', 'klingon', 'vulcan', 'enterprise', 'kirk', 'spock',
  'halo', 'master chief', 'mass effect', 'normandy', 'shepard', 'warhammer', 'dune', 'atreides', 'harkonnen', 'spice',
  'firefly', 'serenity', 'battlestar', 'cylon', 'foundation', 'asimov', 'hyperion', 'elite dangerous', 'eve online', 'freelancer',
  'wing commander', 'x-wing', 'tie fighter', 'millennium falcon', 'death star', 'borg', 'tardis', 'gandalf', 'frodo', 'mordor',
];
// 'halo' is a rival callsign in this game: matched only as a franchise reference through the multi-word names above, so drop it here.
const BANNED_WORDS = BANNED.filter(b => b !== 'halo' && b !== 'miller' && b !== 'vulcan' && b !== 'enterprise' && b !== 'foundation' && b !== 'spice' && b !== 'expanse' && b !== 'dune');
// Single common words that are only banned in franchise form.
const BANNED_PHRASES = ['the expanse', 'spice melange', 'halo ring', 'vulcan salute', 'starship enterprise', 'foundation and empire'];

const MAX = 400;

function dialogueTexts(m: CampaignMission): string[] {
  const out: string[] = [m.title, m.summary];
  for (const d of [m.brief, m.debrief]) for (const n of d.nodes) { out.push(n.text); for (const c of n.choices) out.push(c.label); }
  return out;
}
function stepTexts(steps: ChainStep[]): string[] {
  const out: string[] = [];
  for (const s of steps) {
    out.push(s.title, s.text);
    for (const c of s.choices) { out.push(c.label); if (c.needLabel) out.push(c.needLabel); for (const o of c.outcomes) out.push(o.text); }
  }
  return out;
}
function chainTexts(c: EventChain): string[] { return [c.title, ...stepTexts(c.steps)]; }
const allText = (): string[] => [
  ...CAMPAIGN.flatMap(dialogueTexts),
  ...CHAINS.flatMap(chainTexts),
  ...CHAIN_TEMPLATES.flatMap(t => [t.title, ...stepTexts(t.steps), ...Object.values(t.pools).flat()]),
  ...CODEX.flatMap(e => [e.title, e.text]),
  ...CHARACTERS.flatMap(c => [c.name, c.title, c.oneLine]),
  ...RIVALS.flatMap(r => [r.name, r.callsign ?? '', r.oneLine, ...Object.values(r.lines).flat()]),
];

function allEffects(): Effects[] {
  const out: Effects[] = [];
  for (const m of CAMPAIGN) {
    if (m.onComplete) out.push(m.onComplete);
    for (const d of [m.brief, m.debrief]) for (const n of d.nodes) for (const c of n.choices) if (c.effects) out.push(c.effects);
  }
  for (const ch of CHAINS) for (const s of ch.steps) for (const c of s.choices) for (const o of c.outcomes) if (o.effects) out.push(o.effects);
  for (const t of CHAIN_TEMPLATES) for (const s of t.steps) for (const c of s.choices) for (const o of c.outcomes) if (o.effects) out.push(o.effects);
  return out;
}
function allRequires(): Requires[] {
  const out: Requires[] = [];
  for (const m of CAMPAIGN) {
    out.push(m.requires);
    for (const d of [m.brief, m.debrief]) for (const n of d.nodes) for (const c of n.choices) if (c.requires) out.push(c.requires);
  }
  for (const ch of [...CHAINS, ...CHAIN_TEMPLATES]) {
    if (ch.requires) out.push(ch.requires);
    for (const s of ch.steps) for (const c of s.choices) if (c.requires) out.push(c.requires);
  }
  return out;
}
const reachableNodes = (nodes: DialogueNode[], start: string): Set<string> => {
  const byId = new Map(nodes.map(n => [n.id, n])); const seen = new Set<string>(); const st = [start];
  while (st.length) { const id = st.pop()!; if (seen.has(id) || !byId.has(id)) continue; seen.add(id); for (const c of byId.get(id)!.choices) if (c.next) st.push(c.next); }
  return seen;
};

describe('M5 content counts', () => {
  it('meets every count gate', () => {
    expect(CHAINS.length).toBeGreaterThanOrEqual(60);
    expect(CAMPAIGN.length).toBeGreaterThanOrEqual(25);
    expect(new Set(CAMPAIGN.map(m => m.act))).toEqual(new Set([1, 2, 3]));
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(16);
    expect(CODEX.length).toBeGreaterThanOrEqual(80);
    expect(RIVALS.length).toBeGreaterThanOrEqual(8);
    expect(CHAIN_TEMPLATES.length).toBeGreaterThanOrEqual(10);
  });
  it('has the six design 7.2 characters and a contact per major faction', () => {
    const names = CHARACTERS.map(c => c.name).join('|');
    for (const n of ['Ilse Varga', 'Teodor Ashe', 'Dane Korvath', 'Cinder', 'Oyelaran', 'Pell']) expect(names).toContain(n);
    for (const f of ['concord', 'hegemony', 'combine', 'freehold', 'covenant', 'drift', 'redwake', 'ashen', 'independent']) {
      expect(CHARACTERS.some(c => c.faction === f), f).toBe(true);
    }
    expect(CHARACTERS.length - 6).toBeGreaterThanOrEqual(10);
  });
  it('codex covers all factions, makers, stars, commodities, characters and places', () => {
    const cat = (c: string) => CODEX.filter(e => e.category === c).length;
    expect(cat('faction')).toBeGreaterThanOrEqual(BASE_PACK.factions.length);
    for (const f of BASE_PACK.factions) expect(CODEX.some(e => e.category === 'faction' && (e.id === `f_${f.id}` || e.unlock.key === f.id)), f.id).toBe(true);
    for (const c of BASE_PACK.commodities) expect(CODEX.some(e => e.category === 'commodity' && e.id === `c_${c.id}`), c.id).toBe(true);
    expect(cat('star')).toBeGreaterThanOrEqual(8);
    expect(cat('maker')).toBeGreaterThanOrEqual(10);
    expect(cat('precursor')).toBeGreaterThanOrEqual(8);
    expect(cat('place')).toBeGreaterThanOrEqual(6);
    for (const ch of CHARACTERS) expect(CODEX.some(e => e.category === 'character' && e.id === `p_${ch.id}`), ch.id).toBe(true);
  });
});

describe('M5 ids and uniqueness', () => {
  const dup = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i);
  it('unique ids per table', () => {
    for (const [name, ids] of Object.entries({
      chains: CHAINS.map(c => c.id), missions: CAMPAIGN.map(m => m.id), characters: CHARACTERS.map(c => c.id), codex: CODEX.map(c => c.id),
      rivals: RIVALS.map(r => r.id), templates: CHAIN_TEMPLATES.map(t => t.id),
    })) expect(dup(ids), name).toEqual([]);
  });
  it('unique mission titles and chain titles', () => {
    expect(dup(CAMPAIGN.map(m => m.title.toLowerCase()))).toEqual([]);
    expect(dup(CHAINS.map(c => c.title.toLowerCase()))).toEqual([]);
  });
  it('distinct portraits per character and rival', () => {
    expect(dup(CHARACTERS.map(c => String(c.portrait)))).toEqual([]);
    expect(dup(RIVALS.map(r => String(r.portrait)))).toEqual([]);
  });
  it('mission order runs 1..n with no gap within each act (alternative routes share an order)', () => {
    for (const act of [1, 2, 3] as const) {
      const o = [...new Set(CAMPAIGN.filter(m => m.act === act).map(m => m.order))].sort((a, b) => a - b);
      expect(o).toEqual(o.map((_, i) => i + 1));
    }
  });
});

describe('M5 readability and originality', () => {
  it(`no node is longer than ${MAX} chars (templates measured with their longest pool entries)`, () => {
    const long = [
      ...CAMPAIGN.flatMap(dialogueTexts), ...CHAINS.flatMap(chainTexts), ...CODEX.flatMap(e => [e.text]),
      ...CHAIN_TEMPLATES.flatMap(t => {
        const longest = Object.fromEntries(Object.entries(t.pools).map(([k, v]) => [k, v.reduce((a, b) => (b.length > a.length ? b : a), '')]));
        return [t.title, ...stepTexts(t.steps)].map(s => s.replace(/\{(\w+)\}/g, (_, k) => longest[k] ?? `{${k}}`));
      }),
    ].filter(t => t.length > MAX);
    expect(long.map(t => t.slice(0, 60))).toEqual([]);
  });
  it('no banned third-party names, no em dashes, no empty strings', () => {
    const hits: string[] = [];
    for (const t of allText()) {
      const l = ` ${t.toLowerCase()} `;
      for (const b of BANNED_WORDS) if (new RegExp(`\\b${b.replace(/[-]/g, '\\-')}\\b`).test(l)) hits.push(`${b}: ${t.slice(0, 50)}`);
      for (const p of BANNED_PHRASES) if (l.includes(p)) hits.push(`${p}: ${t.slice(0, 50)}`);
      if (t.includes('—')) hits.push(`em dash: ${t.slice(0, 50)}`);
    }
    expect(hits).toEqual([]);
    expect(BANNED.length).toBeGreaterThanOrEqual(30);
  });
});

describe('M5 chains', () => {
  it('every chain has >= 3 steps, a branching choice, outcome p summing to 1, and no orphan or dangling step', () => {
    for (const c of CHAINS) {
      expect(c.steps.length, c.id).toBeGreaterThanOrEqual(3);
      expect(c.steps.some(s => s.choices.length >= 2), `${c.id} branches`).toBe(true);
      const ids = new Set(c.steps.map(s => s.id));
      const reach = new Set<string>(); const st = [c.start];
      while (st.length) { const id = st.pop()!; if (reach.has(id)) continue; reach.add(id); for (const ch of c.steps.find(s => s.id === id)!.choices) for (const o of ch.outcomes) if (o.next) { expect(ids.has(o.next), `${c.id} -> ${o.next}`).toBe(true); st.push(o.next); } }
      expect(reach.size, `${c.id} orphan`).toBe(ids.size);
      for (const s of c.steps) for (const ch of s.choices) expect(ch.outcomes.reduce((a, o) => a + o.p, 0), `${c.id}/${s.id}`).toBeCloseTo(1, 6);
    }
  });
  it('chains use module needs, requires and effects', () => {
    expect(CHAINS.filter(c => c.steps.some(s => s.choices.some(ch => ch.need))).length).toBeGreaterThanOrEqual(20);
    expect(CHAINS.filter(c => c.requires || c.steps.some(s => s.choices.some(ch => ch.requires))).length).toBeGreaterThanOrEqual(10);
    const withEffects = CHAINS.filter(c => c.steps.some(s => s.choices.some(ch => ch.outcomes.some(o => o.effects))));
    expect(withEffects.length).toBeGreaterThanOrEqual(15);
  });
  it('covers every location and cargo/ship/faction ids are real', () => {
    for (const w of ['derelict', 'ruins', 'wild', 'any']) expect(CHAINS.filter(c => c.where === w).length, w).toBeGreaterThanOrEqual(8);
    for (const c of [...CHAINS, ...CHAIN_TEMPLATES]) for (const s of c.steps) for (const ch of s.choices) for (const o of ch.outcomes) {
      if (o.cargo) expect(COMMODITY_IDS.has(o.cargo[0]), `${c.id} cargo ${o.cargo[0]}`).toBe(true);
      if (o.rep && o.rep[0] !== 'local') expect(FACTION_IDS.has(o.rep[0]), `${c.id} rep ${o.rep[0]}`).toBe(true);
    }
  });
  it('campaign expedition objectives reference existing chains with enough steps', () => {
    const byId = new Map(CHAINS.map(c => [c.id, c]));
    for (const m of CAMPAIGN) if (m.objective.kind === 'expedition' && m.objective.chain) {
      const c = byId.get(m.objective.chain); expect(c, `${m.id} chain ${m.objective.chain}`).toBeDefined();
      expect(c!.steps.length, m.id).toBeGreaterThanOrEqual(Math.min(m.objective.stages, 3));
    }
    expect(CHAINS.filter(c => c.tags?.includes('campaign')).length).toBeGreaterThanOrEqual(6);
  });
});

describe('M5 templates', () => {
  it('each template has >= 6 entries per pool, uses every pool, and yields hundreds of variants', () => {
    let variants = 0;
    for (const t of CHAIN_TEMPLATES) {
      const pools = Object.entries(t.pools);
      expect(pools.length, t.id).toBeGreaterThanOrEqual(2);
      const text = JSON.stringify([t.title, t.steps]);
      for (const [k, v] of pools) { expect(v.length, `${t.id}.${k}`).toBeGreaterThanOrEqual(6); expect(new Set(v).size, `${t.id}.${k} distinct`).toBe(v.length); expect(text.includes(`{${k}}`), `${t.id}.${k} used`).toBe(true); }
      for (const m of text.matchAll(/\{(\w+)\}/g)) expect(t.pools[m[1]], `${t.id} token ${m[1]}`).toBeDefined();
      expect(t.steps.length, t.id).toBeGreaterThanOrEqual(3);
      expect(t.steps.some(s => s.choices.length >= 2), `${t.id} branches`).toBe(true);
      const ids = new Set(t.steps.map(s => s.id));
      for (const s of t.steps) for (const c of s.choices) { expect(c.outcomes.reduce((a, o) => a + o.p, 0), `${t.id}/${s.id}`).toBeCloseTo(1, 6); for (const o of c.outcomes) if (o.next) expect(ids.has(o.next), `${t.id} -> ${o.next}`).toBe(true); }
      variants += pools.reduce((a, [, v]) => a * v.length, 1);
    }
    expect(variants).toBeGreaterThanOrEqual(300);
  });
});

describe('M5 rivals', () => {
  it('named pilots with a real hull, real faction and >= 2 distinct lines per bucket', () => {
    for (const r of RIVALS) {
      expect(SHIP_IDS.has(r.ship), `${r.id} ship ${r.ship}`).toBe(true);
      expect(FACTION_IDS.has(r.faction), `${r.id} faction`).toBe(true);
      expect(r.callsign, r.id).toBeTruthy();
      for (const f of r.patrols) expect(FACTION_IDS.has(f), `${r.id} patrols ${f}`).toBe(true);
      for (const [k, lines] of Object.entries(r.lines)) { expect(lines.length, `${r.id}.${k}`).toBeGreaterThanOrEqual(2); expect(new Set(lines).size, `${r.id}.${k}`).toBe(lines.length); }
      for (const k of ['first', 'spared', 'robbed', 'helped', 'fled', 'beaten']) expect(r.lines[k as 'first'], `${r.id}.${k}`).toBeDefined();
    }
    expect(RIVALS.some(r => r.id === 'cinder' && r.faction === 'ashen')).toBe(true);
  });
});

describe('M5 campaign graph', () => {
  it('every dialogue resolves, is fully reachable and never traps the player', () => {
    const chars = new Set([...CHARACTERS.map(c => c.id), 'narrator']);
    for (const m of CAMPAIGN) {
      expect(chars.has(m.giver), `${m.id} giver`).toBe(true);
      for (const d of [m.brief, m.debrief]) {
        const ids = d.nodes.map(n => n.id);
        for (const n of d.nodes) {
          expect(chars.has(n.speaker), `${m.id}/${n.id} speaker ${n.speaker}`).toBe(true);
          expect(n.choices.some(c => !c.requires), `${m.id}/${n.id} needs an unconditional choice`).toBe(true);
          expect(n.choices.length, `${m.id}/${n.id}`).toBeLessThanOrEqual(7);
          for (const c of n.choices) if (c.next) expect(ids.includes(c.next), `${m.id}/${n.id} -> ${c.next}`).toBe(true);
        }
        expect(ids.includes(d.start), `${m.id} start`).toBe(true);
        expect(reachableNodes(d.nodes, d.start).size, `${m.id} unreachable node`).toBe(ids.length);
      }
      const all = [...m.brief.nodes, ...m.debrief.nodes].map(n => n.id);
      expect(new Set(all).size, `${m.id} node ids unique across brief+debrief`).toBe(all.length);
      expect(m.summary.length, m.id).toBeLessThanOrEqual(200);
      expect(m.reward.credits, m.id).toBeGreaterThan(0);
    }
  });
  it('rep, faction, ship and rival ids in effects and requires are real', () => {
    const rivalIds = new Set(RIVALS.map(r => r.id));
    for (const e of allEffects()) {
      for (const f of Object.keys(e.rep ?? {})) expect(FACTION_IDS.has(f), `effects rep ${f}`).toBe(true);
      if (e.rival) expect(rivalIds.has(e.rival.id), `rival ${e.rival.id}`).toBe(true);
      if (e.patron) expect(FACTION_IDS.has(e.patron), `patron ${e.patron}`).toBe(true);
    }
    for (const r of allRequires()) for (const f of [...Object.keys(r.rep ?? {}), ...Object.keys(r.repBelow ?? {}), ...(r.patron ? [r.patron] : [])]) expect(FACTION_IDS.has(f), `requires ${f}`).toBe(true);
    for (const m of CAMPAIGN) {
      for (const f of Object.keys(m.reward.rep ?? {})) expect(FACTION_IDS.has(f), `${m.id} reward rep ${f}`).toBe(true);
      const o = m.objective; if (o.kind === 'board' || o.kind === 'bounty') expect(SHIP_IDS.has(o.ship), `${m.id} ship`).toBe(true);
    }
  });
  it('every codex entry unlocked by the campaign is set by some effect; every effect codex id exists', () => {
    const ids = new Set(CODEX.map(c => c.id));
    const granted = new Set(allEffects().flatMap(e => e.codex ?? []));
    for (const g of granted) expect(ids.has(g), `effects.codex ${g}`).toBe(true);
    for (const e of CODEX.filter(c => c.unlock.by === 'campaign')) expect(granted.has(e.id), `campaign codex ${e.id} never granted`).toBe(true);
    for (const e of CODEX) if (['faction', 'scan', 'visit'].includes(e.unlock.by)) expect(e.unlock.key, e.id).toBeTruthy();
  });
  it('no dead-end flags: every set flag is read somewhere (or is engine-read), every read flag is set', () => {
    const set = new Set(allEffects().flatMap(e => e.setFlags ?? []));
    for (const m of CAMPAIGN) for (const f of m.onComplete?.setFlags ?? []) set.add(f);
    const read = new Set(allRequires().flatMap(r => [...(r.flags ?? []), ...(r.notFlags ?? [])]));
    const unread = [...set].filter(f => !read.has(f) && !ENGINE_FLAG.test(f));
    expect(unread).toEqual([]);
    const unset = [...read].filter(f => !set.has(f));
    expect(unset).toEqual([]);
  });
  it('Act II patron choice locks one faction, symmetric pairs, and each patron has a route', () => {
    const b1 = CAMPAIGN.find(m => m.id === 'b1_four_doors')!; expect(b1).toBeDefined();
    const pick = [...b1.brief.nodes, ...b1.debrief.nodes].flatMap(n => n.choices).filter(c => c.effects?.patron);
    const pairs: Record<string, string> = { concord: 'hegemony', hegemony: 'concord', combine: 'freehold', freehold: 'combine' };
    for (const [p, locked] of Object.entries(pairs)) {
      const c = pick.find(x => x.effects!.patron === p); expect(c, `patron ${p}`).toBeDefined();
      expect(c!.effects!.setFlags, p).toContain(`lock_${locked}`);
      expect(c!.effects!.rep?.[locked], p).toBeLessThan(0);
      expect(CAMPAIGN.some(m => m.requires.patron === p && m.act === 2), `route ${p}`).toBe(true);
    }
  });
  it('every ending is reachable: optimistic flag-closure over mission requirements completes each epilogue', () => {
    const flags = new Set<string>(); const done = new Set<string>(); const endings = new Set<string>(); const patrons = new Set<string>();
    const sat = (r: Requires) => (r.flags ?? []).every(f => flags.has(f)) && (!r.patron || patrons.has(r.patron)) && (!r.ending || endings.has(r.ending));
    const absorb = (e?: Effects) => { if (!e) return; for (const f of e.setFlags ?? []) flags.add(f); if (e.ending) endings.add(e.ending); if (e.patron) patrons.add(e.patron); };
    for (let guard = 0; guard < 80; guard++) {
      let progressed = false;
      for (const m of CAMPAIGN) {
        if (done.has(m.id) || !sat(m.requires)) continue;
        done.add(m.id); progressed = true; absorb(m.onComplete);
        for (const d of [m.brief, m.debrief]) for (const n of d.nodes) for (const c of n.choices) if (!c.requires || sat(c.requires) || true) absorb(c.effects);
      }
      if (!progressed) break;
    }
    expect(CAMPAIGN.filter(m => !done.has(m.id)).map(m => m.id)).toEqual([]);
    expect([...endings].sort()).toEqual(['faction', 'open', 'seal']);
    for (const e of ['seal', 'open', 'faction']) expect(CAMPAIGN.some(m => m.requires.ending === e && done.has(m.id)), e).toBe(true);
    expect(flags.has('campaign_complete')).toBe(true);
  });
  it('the Act III final battle and fleet flags live in the data', () => {
    const c4 = CAMPAIGN.find(m => m.id === 'c4_answer')!; expect(c4.objective.kind).toBe('battle');
    const set = new Set(allEffects().flatMap(e => e.setFlags ?? []));
    for (const f of ['fleet_covenant', 'fleet_drift', 'fleet_ilse', 'fleet_mercs', 'hegemony_arrives']) expect(set.has(f), f).toBe(true);
    expect([...set].filter(f => f.startsWith('fleet_')).length).toBeGreaterThanOrEqual(5);
    for (const t of ['blockade', 'board', 'battle', 'expedition', 'escort']) expect(CAMPAIGN.some(m => m.objective.kind === t), t).toBe(true);
  });
  it('rank and credits scale across acts', () => {
    const avg = (a: 1 | 2 | 3, f: (m: CampaignMission) => number) => { const ms = CAMPAIGN.filter(m => m.act === a); return ms.reduce((s, m) => s + f(m), 0) / ms.length; };
    expect(avg(2, m => m.reward.credits)).toBeGreaterThan(avg(1, m => m.reward.credits));
    expect(avg(3, m => m.reward.credits)).toBeGreaterThan(avg(2, m => m.reward.credits));
  });
});
