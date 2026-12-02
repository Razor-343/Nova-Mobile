// Procedural mission generator (ISL-144, Addendum E5). Pure: it reads a `GenWorld` (a narrow view of the real world that the sim
// builds: the posting site, its system, nearby systems with their real sites and bodies, factions, hulls, goods) and returns plain
// records. Nothing here touches player state, so the same call gives the same board on every device and in every test.
//
//   generateBoard(world, day)         the contracts one station posts for one board period
//   generateArcStep(world, arc)       the next contract of a 3-10 step arc, offered where the last step ended
//   simulateStep(step)                the events that complete a step (the objective checker's contract; see sim/game/missionGen.ts)
//
// Grammar: patron (role + name from the site's faction) + goal (an archetype) + location (resolved from the world) +
// complications (0-3) + twist (revealed on completion) + reward (docs/generators.md, "Reward curve").

import type { RNG } from '../../core/util';
import { genStream, idOf } from './rng';
import { pickWeighted, sampleDistinct } from './tables';
import { expand, slotsOf, type Vars } from './grammar';
import {
  ARCHETYPES, ARC_LIMITS, ARC_THEMES, COMPLICATIONS, GOODS, GRAMMAR, REWARD, ROLES, TIME, TWISTS,
  type Archetype, type ArcTheme, type Complication, type LocType, type StepKind, type StepT, type Twist,
} from '../data/missionGen';
import { BOUNTY_RANK_BY_CLASS } from '../data/progression';
import type { SkillTrack } from '../data/progression';

// ---------------------------------------------------------------- the world as the generator sees it

export interface GenSite { id: string; name: string; kind: string; econ: string; services: string[]; tech: number; faction: string; sysId: number; }
export interface GenSystem { id: number; name: string; faction: string; danger: number; tech: number; dark: boolean; jumps: number; }
export interface GenBody { id: string; name: string; sysId: number; }
export interface GenHull { id: string; name: string; cls: string; cost: number; size: number; sizeClass: number; }
export interface GenGood { id: string; name: string; base: number; illegal?: boolean; }
export interface GenFaction { id: string; name: string; short: string; pirate?: boolean; enemies: string[]; }

export interface GenWorld {
  seed: number;
  site: GenSite; system: GenSystem;
  /** Systems within reach of the site, excluding its own, with jump counts. */
  near: readonly GenSystem[];
  /** Real sites and scannable bodies of a system (asked for only for systems the generator picks, so cost stays bounded). */
  sitesOf(sysId: number): readonly GenSite[];
  bodiesOf(sysId: number): readonly GenBody[];
  faction(id: string): GenFaction | undefined;
  /** Combat hulls up to `maxSize`; `pirate` asks for raider hulls. */
  hulls(maxSize: number, pirate: boolean): readonly GenHull[];
  hull(id: string): GenHull | undefined;
  good(id: string): GenGood | undefined;
  /** A person's name. */
  person(r: RNG): string;
}

// ---------------------------------------------------------------- output records

export interface GenStep {
  k: StepKind; sys: number; sysName: string;
  /** Dock steps: the site. Scan steps: the body. */
  site?: string; body?: string; place: string;
  cargo?: { id: string; qty: number }; pax?: number;
  /** Kill steps: the hull id, the ship's name, extra hostile ships spawned with it. */
  ship?: string; target?: string; escorts?: number;
  txt: string;
}
export interface GenArcRef { id: string; th: string; n: number; of: number; }
export interface GenMission {
  id: string; arch: string; comps: string[]; twist: string; loc: LocType;
  title: string; desc: string; faction: string; patron: string; role: string;
  steps: GenStep[]; reward: number; days: number; minRank: number;
  track: SkillTrack; fx: Archetype['fx']; illegal: boolean; arc?: GenArcRef;
}
/** What the save keeps of an arc between steps (src/sim/game/missionGen.ts stores it as P.arcs). */
export interface ArcState { id: string; th: string; n: number; of: number; sys: number; site: string; f: string; d: number; }

// ---------------------------------------------------------------- helpers

const ARCH = new Map(ARCHETYPES.map(a => [a.id, a]));
const COMP = new Map(COMPLICATIONS.map(c => [c.id, c]));
const TWIST = new Map(TWISTS.map(t => [t.id, t]));
const THEME = new Map(ARC_THEMES.map(t => [t.id, t]));
export const archetype = (id: string): Archetype | undefined => ARCH.get(id);
export const complication = (id: string): Complication | undefined => COMP.get(id);
export const twistOf = (id: string): Twist | undefined => TWIST.get(id);
export const arcTheme = (id: string): ArcTheme | undefined => THEME.get(id);

const PORT_END: StepKind[] = ['dock', 'carry', 'pax', 'bring'];
/** An archetype whose last step happens at a station, so an arc can continue from there. */
export const endsAtPort = (a: Archetype): boolean => PORT_END.includes(a.steps[a.steps.length - 1].k);
const INDUSTRY = ['refinery', 'industrial', 'mining', 'hightech'];
const hasMarket = (s: GenSite) => s.services.includes('market');
const dockable = (s: GenSite) => hasMarket(s) && !s.services.includes('black');
const hasBoard = (s: GenSite) => s.services.includes('missions');
const isBlack = (s: GenSite) => s.services.includes('black');

interface Resolved { sys: GenSystem; site?: GenSite; body?: GenBody; }

class Placer {
  used = new Set<string>();
  constructor(private w: GenWorld, private r: RNG, private maxJ: number, private needBoard: boolean, private patronFac: string) {}
  private within(lo: number, hi = this.maxJ): GenSystem[] { return this.w.near.filter(s => s.jumps >= lo && s.jumps <= hi); }
  private pickSys(c: GenSystem[]): GenSystem | undefined { return c.length ? this.r.pick(c.slice()) : undefined; }
  private siteIn(sys: GenSystem, pred: (s: GenSite) => boolean): GenSite | undefined {
    const c = this.w.sitesOf(sys.id).filter(s => pred(s) && !this.used.has(s.id));
    return c.length ? this.r.pick(c.slice()) : undefined;
  }
  private port(cands: GenSystem[], pred: (s: GenSite) => boolean): Resolved | undefined {
    const pool = cands.slice();
    for (let tries = 0; tries < 4 && pool.length; tries++) {
      const sys = pool.splice(this.r.int(0, pool.length - 1), 1)[0];
      const site = this.siteIn(sys, s => pred(s) && (!this.needBoard || hasBoard(s)));
      if (site) { this.used.add(site.id); return { sys, site }; }
    }
    return undefined;
  }
  private bodyIn(c: GenSystem[]): Resolved | undefined {
    const cands = c.slice();
    for (let tries = 0; tries < 4 && cands.length; tries++) {
      const sys = cands.splice(this.r.int(0, cands.length - 1), 1)[0];
      const bs = this.w.bodiesOf(sys.id).filter(b => !this.used.has(b.id));
      if (bs.length) { const body = this.r.pick(bs.slice()); this.used.add(body.id); return { sys, body }; }
    }
    return undefined;
  }
  resolve(t: StepT): Resolved | undefined {
    const w = this.w;
    switch (t.at) {
      case 'here': return { sys: w.system, site: w.site };
      case 'home': return { sys: w.system };
      case 'port': return this.port(this.within(1), dockable);
      case 'far':
        if (t.k === 'scan') return this.bodyIn(this.within(1, Math.min(2, this.maxJ)));
        return this.port(this.within(Math.min(2, this.maxJ)), dockable) ?? this.port(this.within(1), dockable);
      case 'remote': return this.port(this.within(1), s => hasMarket(s) && !isBlack(s) && ['outpost', 'dig', 'colony'].includes(s.kind)) ?? this.port(this.within(1), dockable);
      case 'rival': {
        const f = w.faction(this.patronFac); const foes = new Set(f?.enemies ?? []);
        const enemy = this.within(1).filter(s => s.faction !== this.patronFac && s.faction !== 'none' && (foes.has(s.faction) || w.faction(s.faction)?.pirate === false));
        return this.port(enemy.filter(s => foes.has(s.faction)), dockable) ?? this.port(enemy, dockable);
      }
      case 'near': { const sys = this.pickSys(this.within(1)); return sys ? { sys } : undefined; }
      case 'body': case 'dark': {
        const pool = t.at === 'dark' ? this.within(1).filter(s => s.dark || s.faction === 'none') : [];
        return this.bodyIn(pool.length ? pool : this.within(t.at === 'dark' ? 1 : 0));
      }
    }
  }
}

// ---------------------------------------------------------------- one mission

interface Options { arc?: { id: string; th: string; n: number; of: number; f: string; contact: string; }; needBoard?: boolean; }

function fits(a: Archetype, w: GenWorld): number {
  const s = w.site; const f = w.faction(s.faction);
  switch (a.need) {
    case 'lawful': return !isBlack(s) && f && !f.pirate ? a.w : 0;
    case 'black': return isBlack(s) ? a.w * 3 : 0;
    case 'industry': return INDUSTRY.includes(s.econ) ? a.w * 2 : a.w * 0.15;
    default: return isBlack(s) && !['smuggle-run'].includes(a.id) ? a.w * 0.6 : a.w;
  }
}

function pickGoods(r: RNG, w: GenWorld, pool: keyof typeof GOODS, qty: [number, number]): { id: string; qty: number; name: string } | undefined {
  const ids = GOODS[pool].filter(id => w.good(id)); if (!ids.length) return undefined;
  const id = r.pick(ids.slice()); const q = qty[0] + Math.floor(r.next() * (qty[1] - qty[0] + 1));
  return { id, qty: q, name: w.good(id)!.name };
}

function hullFor(r: RNG, w: GenWorld, kind: 'raider' | 'warlord' | 'rival' | 'pursuer', tech: number): GenHull | undefined {
  const cap = tech >= 4 ? 3 : tech >= 2 ? 2 : 1;
  const max = kind === 'warlord' ? Math.max(2, Math.min(3, cap + 1)) : kind === 'raider' ? cap : Math.max(1, Math.min(2, cap));
  const pool = w.hulls(max, kind !== 'rival');
  const big = kind === 'warlord' ? pool.filter(h => h.size >= 2) : pool;
  const c = big.length ? big : pool; return c.length ? r.pick(c.slice()) : undefined;
}

const NAME_PRE: Record<string, string[]> = {
  raider: ['Red', 'Mad', 'Old', 'Black', 'Lucky', 'Silent', 'Captain'], warlord: ['Warlord', 'Iron', 'Grim', 'Hollow'],
  rival: ['Doctor', 'Mister', 'Madame', 'Sir'], pursuer: ['Shadow', 'Pale', 'Quiet', 'Nameless'],
};

/** Builds one mission from an archetype, or undefined when the world cannot host it (no port nearby, no hull to hunt). */
function build(w: GenWorld, r: RNG, a: Archetype, id: string, o: Options = {}): GenMission | undefined {
  const arcF = o.arc?.f;
  const faction = arcF && w.faction(arcF) ? arcF : w.site.faction;
  if (!w.faction(faction)) return undefined;
  const placer = new Placer(w, r, a.maxJ, !!o.needBoard || (!!o.arc && endsAtPort(a)), faction);
  placer.used.add(w.site.id);
  const steps: GenStep[] = []; const jumps: number[] = [0]; let escort = 0;
  let prevSite = w.site.id;
  // complications first (they may add escorts), then steps
  const kinds = new Set(a.steps.map(s => s.k));
  const okComps = COMPLICATIONS.filter(c => !(c.not && [...kinds].every(k => c.not!.includes(k))) && !(c.id === 'law' && !(a.illegal || a.need === 'black' || kinds.has('carry'))));
  const nComp = pickWeighted(r, [{ n: 0, w: 32 }, { n: 1, w: 40 }, { n: 2, w: 22 }, { n: 3, w: 6 }]).n;
  const comps = sampleDistinct(r, okComps, nComp, () => 1);
  const compPay = comps.reduce((p, c) => p * c.pay, 1), compTime = comps.reduce((p, c) => p * c.time, 1);
  escort = comps.reduce((n, c) => n + c.escorts, 0);
  let compRank = comps.reduce((n, c) => Math.max(n, c.rank), 0);
  let sizeMul = 1, haveSize = false, hullCost = 0;

  for (const t of a.steps) {
    const res = placer.resolve(t); if (!res) return undefined;
    if (t.k === 'scan' && !res.body) return undefined;
    // consecutive steps at the same place would complete on one event; keep them apart
    if (res.site && res.site.id === prevSite && t.at !== 'here') return undefined;
    const place = res.site?.name ?? res.body?.name ?? res.sys.name;
    const st: GenStep = { k: t.k, sys: res.sys.id, sysName: res.sys.name, place, txt: '' };
    if (res.site) { st.site = res.site.id; prevSite = res.site.id; }
    if (res.body) st.body = res.body.id;
    if (t.k === 'carry' || t.k === 'bring') {
      const g = pickGoods(r, w, t.pool ?? 'general', t.qty ?? [4, 20]); if (!g) return undefined;
      st.cargo = { id: g.id, qty: g.qty };
      if (!haveSize && t.qty) { sizeMul = 0.75 + 0.5 * (g.qty - t.qty[0]) / Math.max(1, t.qty[1] - t.qty[0]); haveSize = true; }
    }
    if (t.k === 'pax') {
      const [lo, hi] = t.pax ?? [1, 4]; st.pax = lo + Math.floor(r.next() * (hi - lo + 1));
      if (!haveSize) { sizeMul = 0.75 + 0.5 * (st.pax - lo) / Math.max(1, hi - lo); haveSize = true; }
    }
    if (t.k === 'kill') {
      const kind = t.target ?? 'raider'; const hull = hullFor(r, w, kind, w.site.tech); if (!hull) return undefined;
      const pre = r.pick(NAME_PRE[kind].slice()); st.ship = hull.id;
      st.target = `${pre} ${w.person(r)}`;
      hullCost = Math.max(hullCost, hull.cost);
      compRank = Math.max(compRank, BOUNTY_RANK_BY_CLASS[hull.sizeClass] ?? 1);
      if (kind === 'warlord') escort += 2;
    }
    steps.push(st); jumps.push(res.sys.jumps);
  }
  // escorts ride with the kill step when there is one, else with the first step away from home
  const carrier = steps.find(s => s.k === 'kill') ?? steps.find(s => s.sys !== w.system.id) ?? steps[0];
  if (escort > 0) carrier.escorts = Math.min(5, escort);

  // reward: sqrt of estimated jumps, not distance or radius
  let legs = 0;
  for (let i = 1; i < jumps.length; i++) legs += (i === 1 ? w.system.id : steps[i - 2].sys) === steps[i - 1].sys ? 0.5 : Math.max(1, (jumps[i] + jumps[i - 1]) / 2);
  const dist = 1 + REWARD.distPerRootJump * Math.sqrt(legs);
  const tier = 1 + REWARD.techPerLevel * Math.max(0, w.site.tech - 1);
  const arcMul = o.arc ? (o.arc.n >= o.arc.of ? REWARD.arcFinaleMul : REWARD.arcStepMul) : 1;
  const reward = Math.round(Math.min(REWARD.cap, Math.max(REWARD.min, (a.base * sizeMul * dist * tier * compPay * arcMul + Math.min(hullCost * REWARD.hullShare, REWARD.hullBonusCap))) ) / 10) * 10;
  const days = Math.round(Math.min(TIME.max, Math.max(TIME.min, (a.days + TIME.perJump * legs) * compTime)));

  // patron and text
  const roleKey = isBlack(w.site) ? 'black' : INDUSTRY.includes(w.site.econ) && r.chance(0.5) ? 'industry' : w.faction(faction)?.pirate ? 'black' : r.chance(0.8) ? 'lawful' : 'neutral';
  const role = r.pick(ROLES[roleKey].slice()); const patron = o.arc?.contact ?? w.person(r);
  const f = w.faction(faction)!;
  const first = steps.find(s => s.k !== 'dock' || s.sys !== w.system.id) ?? steps[0];
  const cargoStep = steps.find(s => s.cargo), paxStep = steps.find(s => s.pax), killStep = steps.find(s => s.k === 'kill');
  const killHull = killStep?.ship ? w.hull(killStep.ship) : undefined;
  const vars: Vars = {
    patron, role, fac: f.short, home: w.site.name, sys: first.sysName, place: first.place, body: steps.find(s => s.body)?.place ?? first.place,
    cargo: cargoStep ? w.good(cargoStep.cargo!.id)!.name : '', qty: cargoStep?.cargo!.qty ?? 0, pax: paxStep?.pax ?? 0, s: (paxStep?.pax ?? 0) === 1 ? '' : 's',
    target: killStep?.target ?? '', hull: killHull ? `${killHull.name} (${killHull.cls})` : '',
  };
  const text = (tpl: string) => expand(r, tpl, GRAMMAR, vars);
  const stepVars = (s: GenStep): Vars => ({ ...vars, place: s.place, sys: s.sysName, body: s.place, cargo: s.cargo ? w.good(s.cargo.id)!.name : '', qty: s.cargo?.qty ?? 0, pax: s.pax ?? 0, target: s.target ?? '', hull: s.ship ? (w.hull(s.ship)?.name ?? '') : '' });
  const defTxt: Record<StepKind, string> = {
    dock: 'Dock at {place}, {sys}', carry: 'Carry {qty} t of {cargo} to {place}, {sys}', bring: 'Bring {qty} t of {cargo} to {place}, {sys}',
    pax: 'Carry {pax} passenger{s} to {place}, {sys}', scan: 'Run a survey scan of {body}, {sys}', kill: 'Destroy {target} ({hull}) in {sys}',
  };
  for (const s of steps) s.txt = expand(r, defTxt[s.k].replace('passenger{s}', s.pax === 1 ? 'passenger' : 'passengers'), GRAMMAR, stepVars(s));
  const title = text(r.pick(a.titles.slice()));
  const brief = text(r.pick(a.briefs.slice()));
  const desc = [brief, ...comps.map(c => expand(r, c.text, GRAMMAR, vars))].join(' ');
  const twist = pickWeighted(r, TWISTS, t => (t.id === 'none' ? 6 : 1)).id;
  const out: GenMission = { id, arch: a.id, comps: comps.map(c => c.id), twist, loc: a.loc, title, desc, faction, patron, role, steps, reward, days, minRank: Math.max(a.rank ?? 1, compRank), track: a.track, fx: a.fx, illegal: !!a.illegal };
  if (o.arc) { out.arc = { id: o.arc.id, th: o.arc.th, n: o.arc.n, of: o.arc.of }; out.title = `${arcTheme(o.arc.th)!.name} ${o.arc.n}/${o.arc.of}: ${title}`; }
  return out;
}

/** Text of a twist for the completion message. */
export function twistText(twistId: string, patron: string, fac: string): string {
  const t = TWIST.get(twistId); if (!t || !t.text) return '';
  return t.text.replace(/\{patron\}/g, patron).replace(/\{fac\}/g, fac);
}

// ---------------------------------------------------------------- boards and arcs

const ARC_LEN: { n: number; w: number }[] = [{ n: 3, w: 20 }, { n: 4, w: 20 }, { n: 5, w: 18 }, { n: 6, w: 14 }, { n: 7, w: 10 }, { n: 8, w: 8 }, { n: 9, w: 5 }, { n: 10, w: 5 }];
export const BOARD_DAYS = 3;
/** The board period a day belongs to; a station's contracts change when this does. */
export const boardEpoch = (day: number): number => Math.floor(day / BOARD_DAYS);

/** The contracts `world.site` posts in board period `epoch`: 3-8 distinct archetypes, the same for everyone. */
export function generateBoard(w: GenWorld, epoch: number): GenMission[] {
  const r = genStream(w.seed, 'board', w.site.id, epoch);
  const big = w.site.kind === 'city' || w.site.econ === 'trade';
  const want = big ? r.int(5, 8) : r.int(3, 6);
  const out: GenMission[] = []; const seen = new Set<string>();
  const chosen = sampleDistinct(r, ARCHETYPES, ARCHETYPES.length, a => fits(a, w));
  for (const a of chosen) {
    if (out.length >= want) break;
    const id = `${w.site.id}|${epoch}|g${a.id}`;
    const mr = genStream(w.seed, 'mission', id);
    let arc: Options['arc'];
    if (endsAtPort(a) && mr.chance(ARC_LIMITS.chance)) {
      const of = pickWeighted(mr, ARC_LEN).n; const th = mr.pick(ARC_THEMES.slice());
      arc = { id: idOf(id), th: th.id, n: 1, of, f: w.site.faction, contact: w.person(mr) };
    }
    const m = build(w, mr, a, id, { arc, needBoard: !!arc });
    if (!m) continue;
    const sig = `${m.arch}|${m.title}|${m.desc}`; if (seen.has(sig)) continue; seen.add(sig);
    out.push(m);
  }
  return out;
}

/** Archetype for arc step `n` (1-based) of `of`: open, middle or finale pool of the theme, port-ending until the finale. */
export function arcArchetypes(th: ArcTheme, n: number, of: number): Archetype[] {
  const ids = n === 1 ? th.open : n === of ? th.finale : th.mid;
  const list = ids.map(id => ARCH.get(id)!).filter(Boolean);
  return n === of ? list : list.filter(endsAtPort);
}

/** The contract that follows `arc` (n steps done): step n+1, posted by the arc's contact at the site where the last step ended. */
export function generateArcStep(w: GenWorld, arc: ArcState): GenMission | undefined {
  const th = THEME.get(arc.th); if (!th || arc.n >= arc.of) return undefined;
  const n = arc.n + 1; const id = `arc|${arc.id}|${n}`;
  const r = genStream(w.seed, 'arc', arc.id, n);
  const contact = genStream(w.seed, 'arc-contact', arc.id); const name = w.person(contact);
  const pool = arcArchetypes(th, n, arc.of).slice();
  while (pool.length) {
    const a = pool.splice(r.int(0, pool.length - 1), 1)[0];
    const m = build(w, genStream(w.seed, 'arc-build', arc.id, n, a.id), a, id, { arc: { id: arc.id, th: arc.th, n, of: arc.of, f: arc.f, contact: name }, needBoard: n < arc.of });
    if (m) return m;
  }
  return undefined;
}

// ---------------------------------------------------------------- objective checker contract

/** The player events a step waits for. The sim feeds these in (arrive at a site, scan a body, kill the target's mission ship). */
export type StepEvent = { e: 'dock'; site: string; cargo: Record<string, number> } | { e: 'scan'; body: string } | { e: 'kill'; sys: number };

/** True when `ev` completes `step`. The one definition both the sim and the completability test use. */
export function stepSatisfied(step: GenStep, ev: StepEvent): boolean {
  switch (step.k) {
    case 'dock': case 'carry': case 'pax': return ev.e === 'dock' && ev.site === step.site;
    case 'bring': return ev.e === 'dock' && ev.site === step.site && (ev.cargo[step.cargo!.id] ?? 0) >= step.cargo!.qty;
    case 'scan': return ev.e === 'scan' && ev.body === step.body;
    case 'kill': return ev.e === 'kill' && ev.sys === step.sys;
  }
}
/** The event a perfect player produces to finish `step`. */
export function simulateStep(step: GenStep): StepEvent {
  switch (step.k) {
    case 'scan': return { e: 'scan', body: step.body! };
    case 'kill': return { e: 'kill', sys: step.sys };
    case 'bring': return { e: 'dock', site: step.site!, cargo: { [step.cargo!.id]: step.cargo!.qty } };
    default: return { e: 'dock', site: step.site!, cargo: {} };
  }
}

// ---------------------------------------------------------------- validator

/** Problems in the authored mission data: unknown ids, bad text slots, empty pools, missing research. `docText` is docs/research/mission-gen.md. */
export function validateMissionData(docText: string | undefined): string[] {
  const e: string[] = [];
  const known = new Set(['patron', 'role', 'fac', 'home', 'sys', 'place', 'body', 'cargo', 'qty', 'pax', 's', 'target', 'hull', ...Object.keys(GRAMMAR)]);
  const seenIds = new Set<string>();
  const checkRef = (path: string, id: string, r: { analogue: string; researchDoc: string } | undefined) => {
    if (!r || !r.analogue || !/^docs\/research\/[A-Za-z0-9._-]+\.md$/.test(r.researchDoc)) e.push(`${path}: bad ref`);
    else if (docText !== undefined && !docText.includes('`' + id + '`')) e.push(`${path}: ${r.researchDoc} has no entry naming \`${id}\``);
  };
  const checkText = (path: string, tpl: string, extra: string[] = []) => { for (const s of slotsOf(tpl)) if (!known.has(s) && !extra.includes(s)) e.push(`${path}: unknown slot {${s}}`); };
  for (const a of ARCHETYPES) {
    if (seenIds.has(a.id)) e.push(`archetype ${a.id}: duplicate`); seenIds.add(a.id);
    if (!a.steps.length || a.steps.length > 4) e.push(`archetype ${a.id}: needs 1-4 steps`);
    if (!(a.base > 0) || a.base > REWARD.cap) e.push(`archetype ${a.id}: base ${a.base} out of range`);
    if (!a.titles.length || !a.briefs.length) e.push(`archetype ${a.id}: needs titles and briefs`);
    a.titles.forEach((t, i) => checkText(`archetype ${a.id}.titles[${i}]`, t)); a.briefs.forEach((t, i) => checkText(`archetype ${a.id}.briefs[${i}]`, t));
    for (const s of a.steps) {
      if ((s.k === 'carry' || s.k === 'bring') && !(s.pool && s.qty && s.qty[0] > 0 && s.qty[1] >= s.qty[0])) e.push(`archetype ${a.id}: ${s.k} step needs a pool and qty`);
      if (s.k === 'pax' && !s.pax) e.push(`archetype ${a.id}: pax step needs pax`);
      if (s.k === 'kill' && !s.target) e.push(`archetype ${a.id}: kill step needs a target kind`);
      if (s.k === 'scan' && !['body', 'dark', 'far'].includes(s.at)) e.push(`archetype ${a.id}: scan step needs a body place`);
    }
    checkRef(`archetype ${a.id}`, a.id, a.ref);
  }
  for (const c of COMPLICATIONS) { checkText(`complication ${c.id}`, c.text); checkRef(`complication ${c.id}`, c.id, c.ref); if (!(c.pay > 0) || !(c.time > 0)) e.push(`complication ${c.id}: bad multipliers`); }
  for (const t of TWISTS) { checkText(`twist ${t.id}`, t.text); checkRef(`twist ${t.id}`, t.id, t.ref); }
  for (const th of ARC_THEMES) {
    checkRef(`arc theme ${th.id}`, th.id, th.ref);
    for (const id of [...th.open, ...th.mid, ...th.finale]) if (!ARCH.has(id)) e.push(`arc theme ${th.id}: unknown archetype ${id}`);
    if (!th.mid.some(id => ARCH.has(id) && endsAtPort(ARCH.get(id)!)) || !th.open.some(id => ARCH.has(id) && endsAtPort(ARCH.get(id)!))) e.push(`arc theme ${th.id}: needs port-ending open and mid archetypes`);
  }
  for (const [k, g] of Object.entries(GRAMMAR)) g.forEach((t, i) => checkText(`grammar ${k}[${i}]`, t));
  if (ARCHETYPES.length < 40) e.push(`only ${ARCHETYPES.length} archetypes (need 40)`);
  if (COMPLICATIONS.length < 15) e.push(`only ${COMPLICATIONS.length} complications (need 15)`);
  return e;
}

/** One mission of a given archetype at `w.site`, or undefined if the world cannot host it. For tests and tools; boards use `generateBoard`. */
export function generateMission(w: GenWorld, archId: string, key: string): GenMission | undefined {
  const a = ARCH.get(archId); if (!a) return undefined;
  return build(w, genStream(w.seed, 'mission', `${w.site.id}|${key}|${a.id}`), a, `${w.site.id}|${key}|g${a.id}`);
}
