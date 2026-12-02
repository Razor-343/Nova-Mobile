// Content-pack validator (ISL-20, addendum A7). Pure: no fs access, so it can ship in the bundle and run anywhere.
// Pass `fileExists` to enable the research-document check (tests/content.test.ts passes fs.existsSync).
//
// Checks, in order:
//   1. schema        every record has the right field types and enum values (hand-written, runtime)
//   2. unique ids    within each table
//   3. cross-refs    hull stdModules exist and fit slot counts, module size and power budget; faction enemies and
//                    module/hull factions exist; ammo fits its weapons' family and calibre; economies, event cargo and
//                    reputation targets resolve; event outcome probabilities sum to 1; chain `next` links resolve
//   4. ref           weapons, ammo, drive modules and armour modules carry { analogue, researchDoc }, the doc path is
//                    under docs/research/ and (if fileExists is given) exists
//   5. orphans       see below
//   7. story (M5)    see validateStory below: Requires/Effects factions, flags, speakers, dialogue graphs, mission order
//                    and act contiguity, patrons, codex ids, rival ships, template pool slots
//   6. combat data   every weapon has a defaultAmmo; every ammo states strength, drawback and 0..1 suitability for each
//                    engagement class (the A7 balance matrix inputs); availability names real factions; with `readDoc`,
//                    each weapon/ammo id appears in backticks in its research document
//
// ORPHAN, precisely. An id is an orphan when it is declared but nothing can ever reach it:
//   - weapon: also an orphan when no module's `weaponId` names it (it could never be bought or fitted).
//   - module / weapon / ammo: not marked `core: true` (declared base content sold by default outfitters) AND not
//     referenced (module by a hull's stdModules; weapon by nothing else, so it must be core; ammo by a weapon's
//     defaultAmmo).  Additionally, every ammo must fit at least one declared weapon, whether core or not.
//   - commodity: not referenced by any economy `in`/`out` list or any event/chain cargo outcome.
//   - chain step: not reachable from the chain's `start` by following `next` links.
// Hulls, factions and events are roots (always reachable); they are not orphan-checked.

import { SLOTS, QUALITY_TIERS, SIZE_CLASSES, SIZE_CLASS_HULL, STAT_KEYS, MK_TIERS, SIZE_VARIANTS, WEAPON_FAMILIES, HARDPOINT_SIZES, ENGAGEMENT_CLASSES, ARMOUR_MATERIALS, FUZE_KINDS, WARHEAD_KINDS, SEEKER_KINDS, ENDINGS, PATRON_FACTIONS, RIVAL_EVENTS } from './schema';
import type { ContentPack, ChainStep, DialogueNode, Effects, Requires } from './schema';
import { POOL_SLOT, CHAIN_VARIANTS, MANUFACTURERS } from './generators';
import { validateBoarding } from './validateBoarding';
import { validateJobs } from './validateJobs';
import { validateShipClasses, validateDesignLanguages } from './validateShips';
import { CONTACTS } from './data/exploration';

/** What a `find` codex entry can key on: each anomaly contact type (ISL-60) and the void storm. */
export const FIND_KEYS: ReadonlySet<string> = new Set([...CONTACTS.filter(c => c.kind === 'anomaly').map(c => c.id), 'void-storm']);

export interface ValidateOptions {
  fileExists?: (repoRelativePath: string) => boolean;
  /** Returns the text of a research document (undefined if missing). Enables the check that the document names each weapon/ammo id. */
  readDoc?: (repoRelativePath: string) => string | undefined;
}
export interface ValidationResult { ok: boolean; errors: string[]; }

type Check = (v: unknown, path: string, e: string[]) => void;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const str: Check = (v, p, e) => { if (typeof v !== 'string' || !v) e.push(`${p}: expected non-empty string`); };
const num: Check = (v, p, e) => { if (!fin(v)) e.push(`${p}: expected finite number`); };
const pos: Check = (v, p, e) => { if (!fin(v) || v <= 0) e.push(`${p}: expected number > 0`); };
const nonneg: Check = (v, p, e) => { if (!fin(v) || v < 0) e.push(`${p}: expected number >= 0`); };
const int: Check = (v, p, e) => { if (!fin(v) || !Number.isInteger(v)) e.push(`${p}: expected integer`); };
const bool: Check = (v, p, e) => { if (typeof v !== 'boolean') e.push(`${p}: expected boolean`); };
const oneOf = (opts: readonly string[]): Check => (v, p, e) => { if (typeof v !== 'string' || !opts.includes(v)) e.push(`${p}: expected one of ${opts.join('|')}, got ${JSON.stringify(v)}`); };
const arr = (c: Check): Check => (v, p, e) => { if (!Array.isArray(v)) e.push(`${p}: expected array`); else v.forEach((x, i) => c(x, `${p}[${i}]`, e)); };
const rec = (c: Check): Check => (v, p, e) => { if (!isObj(v)) e.push(`${p}: expected object`); else for (const k of Object.keys(v)) c(v[k], `${p}.${k}`, e); };
const opt = (c: Check): Check => (v, p, e) => { if (v !== undefined) c(v, p, e); };
const range = (v: unknown, p: string, e: string[]) => {
  if (!Array.isArray(v) || v.length !== 2 || !fin(v[0]) || !fin(v[1])) e.push(`${p}: expected [min, max] numbers`);
  else if (v[0] > v[1]) e.push(`${p}: min ${v[0]} > max ${v[1]}`);
};
const obj = (fields: Record<string, Check>): Check => (v, p, e) => {
  if (!isObj(v)) { e.push(`${p}: expected object`); return; }
  for (const k of Object.keys(fields)) fields[k](v[k], `${p}.${k}`, e);
};

const unit: Check = (v, p, e) => { if (!fin(v) || v < 0 || v > 1) e.push(`${p}: expected number in 0..1`); };
const table = (keys: readonly string[], c: Check): Check => (v, p, e) => {
  if (!isObj(v)) { e.push(`${p}: expected object`); return; }
  for (const k of Object.keys(v)) { if (!keys.includes(k)) e.push(`${p}.${k}: unknown key (expected ${keys.join('|')})`); else c(v[k], `${p}.${k}`, e); }
};
const fullTable = (keys: readonly string[], c: Check): Check => (v, p, e) => {
  table(keys, c)(v, p, e);
  if (isObj(v)) for (const k of keys) if (v[k] === undefined) e.push(`${p}.${k}: required`);
};

const REF: Check = obj({ analogue: str, researchDoc: str });
const OUTCOME_FIELDS: Record<string, Check> = {
  p: (v, p, e) => { if (!fin(v) || v <= 0 || v > 1) e.push(`${p}: probability must be in (0, 1]`); },
  text: str, credits: opt(range), cargo: opt((v, p, e) => { if (!Array.isArray(v) || v.length !== 3 || typeof v[0] !== 'string' || !fin(v[1]) || !fin(v[2]) || v[1] > v[2]) e.push(`${p}: expected [commodityId, min, max]`); }),
  hull: opt((v, p, e) => { if (!fin(v) || v < 0 || v > 1) e.push(`${p}: expected fraction 0..1`); }), data: opt(range),
  rep: opt((v, p, e) => { if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== 'string' || !fin(v[1])) e.push(`${p}: expected [factionId, delta]`); }),
  days: opt(num), fuel: opt(num),
};
const CHOICE_FIELDS: Record<string, Check> = { label: str, need: opt(str), needLabel: opt(str), cost: opt(nonneg) };

/** Like obj, but unknown keys are errors too (a typo such as `flag:` would otherwise silently never match). */
const strict = (fields: Record<string, Check>): Check => (v, p, e) => {
  obj(fields)(v, p, e);
  if (isObj(v)) for (const k of Object.keys(v)) if (!(k in fields)) e.push(`${p}.${k}: unknown key (expected ${Object.keys(fields).join('|')})`);
};
const oneOfNum = (opts: readonly number[]): Check => (v, p, e) => { if (!opts.includes(v as number)) e.push(`${p}: expected one of ${opts.join('|')}, got ${JSON.stringify(v)}`); };
const posInt: Check = (v, p, e) => { if (!fin(v) || !Number.isInteger(v) || v < 1) e.push(`${p}: expected integer >= 1`); };
const REQUIRES: Check = strict({
  rep: opt(rec(num)), repBelow: opt(rec(num)), flags: opt(arr(str)), notFlags: opt(arr(str)), rank: opt(posInt), act: opt(oneOfNum([1, 2, 3])),
  patron: opt(str), ending: opt(oneOf(ENDINGS)), credits: opt(nonneg),
});
const EFFECTS: Check = strict({
  setFlags: opt(arr(str)), clearFlags: opt(arr(str)), rep: opt(rec(num)), credits: opt(num), codex: opt(arr(str)),
  rival: opt(strict({ id: str, event: oneOf(RIVAL_EVENTS) })), patron: opt(str), ending: opt(oneOf(ENDINGS)),
});
const SYSREF: Check = strict({ rule: oneOf(['near', 'faction', 'frontier', 'gate']), faction: opt(str), jumps: opt(posInt) });
const SITEREF: Check = strict({ rule: oneOf(['giver', 'faction', 'frontier', 'gate']), faction: opt(str) });
const OBJECTIVE_FIELDS: Record<string, Record<string, Check>> = {
  dialogue: {}, deliver: { cargo: str, qty: posInt, to: SITEREF }, go: { to: SITEREF },
  bounty: { target: str, ship: str, sys: SYSREF }, escort: { sys: SYSREF, ships: posInt }, expedition: { sys: SYSREF, stages: posInt, chain: opt(str) },
  blockade: { sys: SYSREF }, board: { sys: SYSREF, ship: str }, battle: { sys: SYSREF, waves: posInt },
};
const OBJECTIVE: Check = (v, p, e) => {
  if (!isObj(v) || typeof v.kind !== 'string' || !(v.kind in OBJECTIVE_FIELDS)) { e.push(`${p}.kind: expected one of ${Object.keys(OBJECTIVE_FIELDS).join('|')}`); return; }
  strict({ kind: str, ...OBJECTIVE_FIELDS[v.kind] })(v, p, e);
};
const NODE: Check = obj({ id: str, speaker: str, text: str, choices: arr(strict({ label: str, requires: opt(REQUIRES), effects: opt(EFFECTS), next: opt(str) })) });
const DIALOGUE: Check = obj({ start: str, nodes: arr(NODE) });
const CHAIN_STEPS: Check = arr(obj({ id: str, title: str, text: str, choices: arr(obj({ ...CHOICE_FIELDS, requires: opt(REQUIRES), outcomes: arr(obj({ ...OUTCOME_FIELDS, next: opt(str), effects: opt(EFFECTS) })) })) }));
const LINES: Check = (v, p, e) => {
  if (!isObj(v)) { e.push(`${p}: expected object`); return; }
  for (const k of ['first', 'spared', 'robbed', 'helped', 'fled', 'beaten', 'killedAlly']) {
    if (v[k] === undefined && k === 'killedAlly') continue;
    arr(str)(v[k], `${p}.${k}`, e);
    if (Array.isArray(v[k]) && v[k].length < 2) e.push(`${p}.${k}: needs at least 2 lines so repeat meetings differ`);
  }
};

const SCHEMA = {
  faction: obj({ id: str, name: str, short: str, color: num, desc: str, pirate: opt(bool), enemies: arr(str), style: str, startRep: num, minor: opt(bool) }),
  commodity: obj({ id: str, name: str, base: pos, illegal: opt(bool), ore: opt(bool) }),
  economy: obj({ name: str, out: arr(str), in: arr(str) }),
  module: obj({
    id: str, name: str, slot: oneOf(SLOTS), size: int, cost: nonneg, mass: nonneg, power: num, tech: int, desc: str, fam: str,
    w: opt(obj({ kind: oneOf(['bolt', 'beam', 'missile']), dmg: num, shield: num, hull: num, rate: num, speed: num, range: num, energy: num, color: num, mining: opt(num), homing: opt(num) })),
    s: (v, p, e) => { rec(num)(v, p, e); if (isObj(v)) for (const k of Object.keys(v)) if (!STAT_KEYS.includes(k)) e.push(`${p}.${k}: unknown stat key (computeStats reads ${STAT_KEYS.join(',')})`); },
    faction: opt(str), pirateOnly: opt(bool), kind: opt(oneOf(['drive', 'armour'])), ref: opt(REF), core: opt(bool), weaponId: opt(str), ammoId: opt(str),
    variantOf: opt(str), tier: opt(oneOf(QUALITY_TIERS)), fault: opt(str), maker: opt(str),
  }),
  hull: obj({
    id: str, name: str, cls: str, size: int, faction: opt(str), cost: nonneg, hull: pos, mass: pos, cargo: nonneg, fuel: nonneg,
    slots: obj({ W: nonneg, T: nonneg, D: nonneg, C: nonneg, U: nonneg }), accel: pos, turn: pos, speed: pos, power: num,
    shape: str, tech: int, desc: str, role: oneOf(['civ', 'trade', 'mine', 'war', 'explore']), stdModules: opt(arr(str)),
    sizeClass: (v, p, e) => { if (!SIZE_CLASSES.includes(v as never)) e.push(`${p}: expected size class 1..6, got ${JSON.stringify(v)}`); }, ref: REF, maker: opt(str), variantOf: opt(str),
    mk: opt((v, p, e) => { if (!MK_TIERS.includes(v as never)) e.push(`${p}: expected Mk tier 1..5, got ${JSON.stringify(v)}`); }), sizeVariant: opt(oneOf(SIZE_VARIANTS)),
  }),
  weapon: obj({
    id: str, name: str, desc: str, family: oneOf(WEAPON_FAMILIES), hardpoint: oneOf(HARDPOINT_SIZES), calibreMm: pos, mass: pos,
    powerDraw: nonneg, rpm: pos, muzzleVelocity: nonneg, rangeM: pos, cost: nonneg, tech: int, defaultAmmo: opt(str), ref: REF, core: opt(bool),
    heatPerShot: opt(nonneg), chargeTimeS: opt(nonneg), barrelWearPerShot: opt((v, p, e) => { if (!fin(v) || v < 0 || v > 1) e.push(`${p}: expected fraction 0..1`); }),
    seeker: opt(oneOf(SEEKER_KINDS)), ecmSusceptibility: opt(unit), vsClass: opt(table(ENGAGEMENT_CLASSES, nonneg)), magazine: opt(pos), spreadMrad: opt(nonneg),
  }),
  ammo: obj({
    id: str, name: str, desc: str, kind: oneOf(['kinetic', 'explosive', 'fuzed', 'special', 'payload']), families: arr(oneOf(WEAPON_FAMILIES)),
    calibreMm: range, massKg: pos, velocityFactor: pos, penetration: nonneg, price: nonneg, illegal: opt(bool), ref: REF, core: opt(bool),
    refCalibreMm: opt(pos), warhead: opt(oneOf(WARHEAD_KINDS)), fuze: opt(oneOf(FUZE_KINDS)), fillKg: opt(nonneg), blastRadiusM: opt(nonneg),
    armourMult: opt(fullTable(ARMOUR_MATERIALS, nonneg)), vsClass: opt(fullTable(ENGAGEMENT_CLASSES, nonneg)), suitability: opt(fullTable(ENGAGEMENT_CLASSES, unit)),
    strength: opt(str), drawback: opt(str), availability: opt(arr(str)), tracer: opt(bool), seeker: opt(oneOf(SEEKER_KINDS)), ecmSusceptibility: opt(unit), signature: opt(pos),
  }),
  event: obj({ id: str, where: oneOf(['ruins', 'wild', 'derelict']), title: str, text: str, choices: arr(obj({ ...CHOICE_FIELDS, outcomes: arr(obj(OUTCOME_FIELDS)) })) }),
  chain: obj({ id: str, title: str, where: oneOf(['ruins', 'wild', 'derelict', 'any']), requires: opt(REQUIRES), tags: opt(arr(str)), start: str, steps: CHAIN_STEPS }),
  character: obj({ id: str, name: str, title: str, faction: str, portrait: (v, p, e) => { if (!fin(v) || !Number.isInteger(v) || v < 0) e.push(`${p}: expected integer >= 0`); }, oneLine: str }),
  mission: obj({
    id: str, act: oneOfNum([1, 2, 3]), order: posInt, title: str, summary: str, giver: str, requires: REQUIRES, brief: DIALOGUE, debrief: DIALOGUE,
    objective: OBJECTIVE, reward: strict({ credits: nonneg, rep: opt(rec(num)), xp: opt(nonneg) }), onComplete: opt(EFFECTS), noRetry: opt(bool),
  }),
  codex: obj({ id: str, category: oneOf(['faction', 'maker', 'precursor', 'star', 'commodity', 'character', 'place']), title: str, text: str,
    unlock: strict({ by: oneOf(['start', 'scan', 'relic', 'campaign', 'faction', 'visit', 'find', 'research']), key: opt(str) }) }),
  rival: obj({ id: str, name: str, callsign: opt(str), faction: str, portrait: (v, p, e) => { if (!fin(v) || !Number.isInteger(v) || v < 0) e.push(`${p}: expected integer >= 0`); },
    ship: str, mods: opt(arr(str)), oneLine: str, lines: LINES, patrols: arr(str) }),
  template: obj({ id: str, title: str, where: oneOf(['ruins', 'wild', 'derelict', 'any']), tags: opt(arr(str)), requires: opt(REQUIRES), pools: rec(arr(str)), start: str, steps: CHAIN_STEPS }),
};
/** M5 tables (ISL-26). Optional in the input so packs that predate them still validate; absent = empty. */
const STORY_TABLES = ['characters', 'campaign', 'codex', 'rivals', 'chainTemplates'] as const;
const STORY_SCHEMA: Record<typeof STORY_TABLES[number], Check> = {
  characters: SCHEMA.character, campaign: SCHEMA.mission, codex: SCHEMA.codex, rivals: SCHEMA.rival, chainTemplates: SCHEMA.template,
};

const TABLES = ['factions', 'commodities', 'modules', 'hulls', 'weapons', 'ammo', 'events', 'chains'] as const;
const SCHEMA_OF: Record<typeof TABLES[number], Check> = {
  factions: SCHEMA.faction, commodities: SCHEMA.commodity, modules: SCHEMA.module, hulls: SCHEMA.hull,
  weapons: SCHEMA.weapon, ammo: SCHEMA.ammo, events: SCHEMA.event, chains: SCHEMA.chain,
};

export function validatePack(input: unknown, opts: ValidateOptions = {}): ValidationResult {
  const e: string[] = [];
  if (!isObj(input)) return { ok: false, errors: ['pack: expected object'] };

  // 1. schema -----------------------------------------------------------
  let schemaOk = true;
  for (const t of TABLES) {
    const rows = input[t];
    if (!Array.isArray(rows)) { e.push(`${t}: expected array`); schemaOk = false; continue; }
    rows.forEach((r, i) => SCHEMA_OF[t](r, `${t}[${isObj(r) && typeof r.id === 'string' ? r.id : i}]`, e));
  }
  for (const t of STORY_TABLES) {
    const rows = input[t] ?? [];
    if (!Array.isArray(rows)) { e.push(`${t}: expected array`); schemaOk = false; continue; }
    rows.forEach((r, i) => STORY_SCHEMA[t](r, `${t}[${isObj(r) && typeof r.id === 'string' ? r.id : i}]`, e));
  }
  if (!isObj(input.economies)) { e.push('economies: expected object'); schemaOk = false; }
  else for (const k of Object.keys(input.economies)) SCHEMA.economy(input.economies[k], `economies.${k}`, e);
  if (!schemaOk || e.length) return { ok: false, errors: e }; // cross-checks assume well-formed records

  const pack = { ...input, ...Object.fromEntries(STORY_TABLES.map(t => [t, input[t] ?? []])) } as unknown as ContentPack;

  // 2. unique ids -------------------------------------------------------
  for (const t of TABLES) {
    const seen = new Set<string>();
    for (const r of pack[t] as { id: string }[]) { if (seen.has(r.id)) e.push(`${t}: duplicate id '${r.id}'`); seen.add(r.id); }
  }
  const ids = (rows: { id: string }[]) => new Set(rows.map(r => r.id));
  const factionIds = ids(pack.factions), commodityIds = ids(pack.commodities);
  if (input.boarding !== undefined) validateBoarding(input.boarding, factionIds, e); // ISL-59: optional, absent in older packs
  if (input.jobs !== undefined) validateJobs(input.jobs, commodityIds, ids(pack.codex), e, opts.fileExists, opts.readDoc); // ISL-66: optional, absent in older packs
  if (input.shipClasses !== undefined || input.hullClasses !== undefined) validateShipClasses(pack, e, opts.fileExists, opts.readDoc); // ISL-146: optional
  if (input.designLanguages !== undefined) validateDesignLanguages(Array.isArray(input.designLanguages) ? pack.designLanguages! : [], e);
  const moduleById = new Map(pack.modules.map(m => [m.id, m]));
  const ammoById = new Map(pack.ammo.map(a => [a.id, a]));

  // 3. cross-references -------------------------------------------------
  for (const f of pack.factions) for (const en of f.enemies) if (!factionIds.has(en)) e.push(`factions[${f.id}].enemies: unknown faction '${en}'`);
  for (const [k, ec] of Object.entries(pack.economies)) for (const side of ['out', 'in'] as const) for (const c of ec[side]) if (!commodityIds.has(c)) e.push(`economies.${k}.${side}: unknown commodity '${c}'`);
  for (const m of pack.modules) if (m.faction && !factionIds.has(m.faction)) e.push(`modules[${m.id}].faction: unknown faction '${m.faction}'`);
  const weaponById = new Map(pack.weapons.map(w => [w.id, w]));
  for (const m of pack.modules) {
    if (m.ammoId && !m.weaponId) e.push(`modules[${m.id}].ammoId: needs a weaponId`);
    if (!m.weaponId) continue;
    const w = weaponById.get(m.weaponId);
    if (!w) { e.push(`modules[${m.id}].weaponId: unknown weapon '${m.weaponId}'`); continue; }
    if (m.ammoId) {
      const a = ammoById.get(m.ammoId);
      if (!a) e.push(`modules[${m.id}].ammoId: unknown ammo '${m.ammoId}'`);
      else if (!a.families.includes(w.family) || w.calibreMm < a.calibreMm[0] || w.calibreMm > a.calibreMm[1]) e.push(`modules[${m.id}].ammoId: ammo '${a.id}' does not fit weapon '${w.id}'`);
    }
  }
  for (const h of pack.hulls) {
    if (h.faction && !factionIds.has(h.faction)) e.push(`hulls[${h.id}].faction: unknown faction '${h.faction}'`);
    const [lo, hi] = SIZE_CLASS_HULL[h.sizeClass];
    if (h.hull < lo || h.hull > hi) e.push(`hulls[${h.id}].sizeClass: ${h.sizeClass} needs hull ${lo}-${hi}, got ${h.hull}`);
    if (h.size < 1 || h.size > 3) e.push(`hulls[${h.id}].size: mount tier must be 1..3, got ${h.size}`);
    if (h.variantOf && !pack.hulls.some(b => b.id === h.variantOf)) e.push(`hulls[${h.id}].variantOf: unknown hull '${h.variantOf}'`);
    if (!h.stdModules) continue;
    const used: Record<string, number> = { W: 0, T: 0, D: 0, C: 0, U: 0 };
    let power = h.power;
    h.stdModules.forEach((mid, i) => {
      const m = moduleById.get(mid);
      if (!m) { e.push(`hulls[${h.id}].stdModules[${i}]: unknown module '${mid}'`); return; }
      used[m.slot]++; power += m.power;
      if (m.size > h.size) e.push(`hulls[${h.id}].stdModules[${i}]: module '${mid}' size ${m.size} exceeds hull size ${h.size}`);
    });
    for (const s of SLOTS) if (used[s] > h.slots[s]) e.push(`hulls[${h.id}].stdModules: ${used[s]} '${s}' modules exceed ${h.slots[s]} slots`);
    if (power < 0) e.push(`hulls[${h.id}].stdModules: power budget ${power} < 0`);
  }
  const fits = (a: { families: string[]; calibreMm: [number, number] }, w: { family: string; calibreMm: number }) =>
    a.families.includes(w.family) && w.calibreMm >= a.calibreMm[0] && w.calibreMm <= a.calibreMm[1];
  for (const w of pack.weapons) {
    if (!w.defaultAmmo) continue;
    const a = ammoById.get(w.defaultAmmo);
    if (!a) e.push(`weapons[${w.id}].defaultAmmo: unknown ammo '${w.defaultAmmo}'`);
    else if (!fits(a, w)) e.push(`weapons[${w.id}].defaultAmmo: ammo '${a.id}' does not fit ${w.family} ${w.calibreMm} mm`);
  }
  const cargoRefs = new Set<string>();
  const checkOutcomes = (path: string, outs: { p: number; cargo?: [string, number, number]; rep?: [string, number]; next?: string }[], steps?: Set<string>) => {
    const sum = outs.reduce((s, o) => s + o.p, 0);
    if (outs.length === 0) e.push(`${path}: no outcomes`);
    else if (Math.abs(sum - 1) > 1e-6) e.push(`${path}: outcome probabilities sum to ${sum}, expected 1`);
    outs.forEach((o, i) => {
      if (o.cargo) { cargoRefs.add(o.cargo[0]); if (!commodityIds.has(o.cargo[0])) e.push(`${path}.outcomes[${i}].cargo: unknown commodity '${o.cargo[0]}'`); }
      if (o.rep && o.rep[0] !== 'local' && !factionIds.has(o.rep[0])) e.push(`${path}.outcomes[${i}].rep: unknown faction '${o.rep[0]}'`);
      if (o.next !== undefined && (!steps || !steps.has(o.next))) e.push(`${path}.outcomes[${i}].next: unknown step '${o.next}'`);
    });
  };
  for (const ev of pack.events) {
    if (ev.choices.length === 0) e.push(`events[${ev.id}]: no choices`);
    ev.choices.forEach((c, i) => checkOutcomes(`events[${ev.id}].choices[${i}]`, c.outcomes));
  }
  const checkChain = (label: string, ch: { start: string; steps: ChainStep[] }) => {
    const stepIds = new Set<string>();
    for (const s of ch.steps) { if (stepIds.has(s.id)) e.push(`${label}: duplicate step id '${s.id}'`); stepIds.add(s.id); }
    if (!stepIds.has(ch.start)) e.push(`${label}.start: unknown step '${ch.start}'`);
    for (const s of ch.steps) {
      if (s.choices.length === 0) e.push(`${label}.steps[${s.id}]: no choices`);
      s.choices.forEach((c, i) => checkOutcomes(`${label}.steps[${s.id}].choices[${i}]`, c.outcomes, stepIds));
    }
    // orphan steps: unreachable from start
    const byId = new Map(ch.steps.map(s => [s.id, s]));
    const reach = new Set<string>(); const stack = stepIds.has(ch.start) ? [ch.start] : [];
    while (stack.length) {
      const id = stack.pop()!; if (reach.has(id)) continue; reach.add(id);
      for (const c of byId.get(id)!.choices) for (const o of c.outcomes) if (o.next && byId.has(o.next)) stack.push(o.next);
    }
    for (const s of ch.steps) if (!reach.has(s.id)) e.push(`${label}: orphan step '${s.id}' is unreachable from start '${ch.start}'`);
  };
  for (const ch of pack.chains) checkChain(`chains[${ch.id}]`, ch);
  for (const t of pack.chainTemplates) checkChain(`chainTemplates[${t.id}]`, t);

  // 4. ref + research docs ----------------------------------------------
  const checkRef = (path: string, r: { analogue: string; researchDoc: string } | undefined) => {
    if (!r) { e.push(`${path}.ref: required`); return; }
    const d = r.researchDoc;
    if (!/^docs\/research\/[A-Za-z0-9._-]+\.md$/.test(d)) e.push(`${path}.ref.researchDoc: '${d}' must be docs/research/<name>.md`);
    else if (opts.fileExists && !opts.fileExists(d)) e.push(`${path}.ref.researchDoc: file '${d}' does not exist`);
  };
  for (const w of pack.weapons) checkRef(`weapons[${w.id}]`, w.ref);
  for (const a of pack.ammo) checkRef(`ammo[${a.id}]`, a.ref);
  for (const h of pack.hulls) checkRef(`hulls[${h.id}]`, h.ref);
  const isWeaponModule = (m: { w?: unknown; weaponId?: string }) => !!m.w || !!m.weaponId;
  for (const m of pack.modules) if (m.variantOf && !pack.modules.some(b => b.id === m.variantOf)) e.push(`modules[${m.id}].variantOf: unknown module '${m.variantOf}'`);
  for (const m of pack.modules) {
    if (m.kind === 'drive' || m.kind === 'armour' || !isWeaponModule(m)) checkRef(`modules[${m.id}]`, m.ref);
    else if (m.ref) checkRef(`modules[${m.id}]`, m.ref);
  }

  // 6. combat data -------------------------------------------------------
  for (const w of pack.weapons) if (!w.defaultAmmo) e.push(`weapons[${w.id}].defaultAmmo: required (every weapon needs a default ammo that fits)`);
  for (const a of pack.ammo) {
    if (!a.suitability) e.push(`ammo[${a.id}].suitability: required (per-engagement-class balance inputs)`);
    if (!a.strength) e.push(`ammo[${a.id}].strength: required (A4: the situation where this ammo is the right choice)`);
    if (!a.drawback) e.push(`ammo[${a.id}].drawback: required (A4: the cost that stops it being used everywhere)`);
    for (const f of a.availability ?? []) if (!factionIds.has(f)) e.push(`ammo[${a.id}].availability: unknown faction '${f}'`);
    if (a.refCalibreMm !== undefined && (a.refCalibreMm < a.calibreMm[0] || a.refCalibreMm > a.calibreMm[1])) e.push(`ammo[${a.id}].refCalibreMm: ${a.refCalibreMm} lies outside its calibre range ${a.calibreMm[0]}-${a.calibreMm[1]}`);
  }
  if (opts.readDoc) {
    const mentions = (path: string, id: string) => (opts.readDoc!(path) ?? '').includes('`' + id + '`');
    for (const w of pack.weapons) if (!mentions(w.ref.researchDoc, w.id)) e.push(`weapons[${w.id}].ref: ${w.ref.researchDoc} has no entry naming \`${w.id}\``);
    for (const a of pack.ammo) if (!mentions(a.ref.researchDoc, a.id)) e.push(`ammo[${a.id}].ref: ${a.ref.researchDoc} has no entry naming \`${a.id}\``);
    // A generated variant inherits its base's ref, so its research entry is the base record's (variantOf is checked to exist below).
    for (const h of pack.hulls) { const rid = h.variantOf ?? h.id; if (!mentions(h.ref.researchDoc, rid)) e.push(`hulls[${h.id}].ref: ${h.ref.researchDoc} has no entry naming \`${rid}\``); }
    for (const m of pack.modules) { const rid = m.variantOf ?? m.id; if (m.ref && !isWeaponModule(m) && !mentions(m.ref.researchDoc, rid)) e.push(`modules[${m.id}].ref: ${m.ref.researchDoc} has no entry naming \`${rid}\``); }
  }

  // 5. orphans -----------------------------------------------------------
  const referencedModules = new Set(pack.hulls.flatMap(h => h.stdModules ?? []));
  for (const m of pack.modules) if (!m.core && !referencedModules.has(m.id)) e.push(`orphan: module '${m.id}' is neither core nor in any hull's stdModules`);
  for (const w of pack.weapons) if (!w.core) e.push(`orphan: weapon '${w.id}' is not core (nothing else can reference a weapon)`);
  const mountedWeapons = new Set(pack.modules.map(m => m.weaponId).filter(Boolean));
  for (const w of pack.weapons) if (!mountedWeapons.has(w.id)) e.push(`orphan: weapon '${w.id}' has no module that mounts it (a player could never fit it)`);
  const defaultAmmo = new Set(pack.weapons.map(w => w.defaultAmmo).filter(Boolean));
  for (const a of pack.ammo) {
    if (!pack.weapons.some(w => fits(a, w))) e.push(`orphan: ammo '${a.id}' fits no declared weapon`);
    if (!a.core && !defaultAmmo.has(a.id)) e.push(`orphan: ammo '${a.id}' is neither core nor any weapon's defaultAmmo`);
  }
  const usedCommodities = new Set<string>(cargoRefs);
  for (const ec of Object.values(pack.economies)) for (const c of [...ec.out, ...ec.in]) usedCommodities.add(c);
  for (const c of pack.commodities) if (!usedCommodities.has(c.id)) e.push(`orphan: commodity '${c.id}' is not used by any economy or event cargo`);

  validateStory(pack, e);

  return { ok: e.length === 0, errors: e };
}

/**
 * 7. Story cross-references (ISL-50). Assumes the schema pass succeeded.
 *   - unique ids in characters, campaign, codex, rivals, chainTemplates; `~` is reserved for generated chain ids
 *   - every Requires / Effects: factions exist; `patron` names a PATRON_FACTIONS id; codex and rival ids exist;
 *     `patron` / `ending` effects appear only in the campaign
 *   - flags: a flag some Requires.flags needs but no Effects.setFlags anywhere sets is an error (set-but-unread is fine)
 *   - characters: faction exists. Rivals: faction, ship, mods and patrol factions exist
 *   - campaign: giver and speakers are characters ('narrator' allowed); node ids unique across the mission; dialogue
 *     `start` / `next` resolve within the same dialogue; no orphan nodes; every reachable node can still reach an end;
 *     no node whose every choice is gated by `requires`; acts are 1..n with no gap and orders within an act are 1..n
 *     with no gap; objective commodities, ships, factions and chains exist; each of the three endings is set somewhere
 *   - codex: `scan`/`faction`/`visit` entries have a key, `faction` (and `relic`, if keyed) name a faction, `visit` names
 *     a faction, `sys:<n>`, `gate` or `frontier`; a `campaign` entry that no Effects.codex unlocks is unreachable
 *   - chain templates: pools non-empty; every `{slot}` used in the template's text names one of its pools
 */
function validateStory(pack: ContentPack, e: string[]): void {
  const factionIds = new Set(pack.factions.map(f => f.id));
  for (const t of ['characters', 'campaign', 'codex', 'rivals', 'chainTemplates'] as const) {
    const seen = new Set<string>();
    for (const r of pack[t] as { id: string }[]) { if (seen.has(r.id)) e.push(`${t}: duplicate id '${r.id}'`); seen.add(r.id); }
  }
  const tplIds = new Set(pack.chainTemplates.map(t => t.id));
  // `tpl~n` is a generated chain id: fine when the pack carries the template (expandChains output), reserved otherwise.
  for (const c of pack.chains) if (c.id.includes('~') && !tplIds.has(c.id.slice(0, c.id.lastIndexOf('~')))) e.push(`chains[${c.id}]: '~' is reserved for generated chain ids`);
  for (const t of pack.chainTemplates) if (t.id.includes('~')) e.push(`chainTemplates[${t.id}]: '~' is reserved for generated chain ids`);
  const charIds = new Set(pack.characters.map(c => c.id)), codexIds = new Set(pack.codex.map(c => c.id)), rivalIds = new Set(pack.rivals.map(r => r.id));
  const hullIds = new Set(pack.hulls.map(h => h.id)), moduleIds = new Set(pack.modules.map(m => m.id)), commodityIds = new Set(pack.commodities.map(c => c.id));
  const makerIds = new Set(MANUFACTURERS.map(m => m.id));
  const chainIds = new Set([...pack.chains.map(c => c.id), ...pack.chainTemplates.flatMap(t => Array.from({ length: CHAIN_VARIANTS }, (_, n) => `${t.id}~${n}`))]);
  const flagReads = new Map<string, string>(), flagSets = new Set<string>(), codexUnlocked = new Set<string>();
  const endingsSet = new Set<string>();
  const faction = (path: string, f: string) => { if (!factionIds.has(f)) e.push(`${path}: unknown faction '${f}'`); };
  const patron = (path: string, f: string) => { if (!PATRON_FACTIONS.includes(f)) e.push(`${path}: '${f}' is not a patron (expected ${PATRON_FACTIONS.join('|')})`); };
  const req = (path: string, r: Requires | undefined) => {
    if (!r) return;
    for (const f of Object.keys(r.rep ?? {})) faction(`${path}.rep`, f);
    for (const f of Object.keys(r.repBelow ?? {})) faction(`${path}.repBelow`, f);
    for (const fl of r.flags ?? []) if (!flagReads.has(fl)) flagReads.set(fl, path);
    if (r.patron !== undefined) patron(`${path}.patron`, r.patron);
  };
  const fx = (path: string, x: Effects | undefined, campaign: boolean) => {
    if (!x) return;
    for (const fl of x.setFlags ?? []) flagSets.add(fl);
    for (const f of Object.keys(x.rep ?? {})) faction(`${path}.rep`, f);
    for (const c of x.codex ?? []) { codexUnlocked.add(c); if (!codexIds.has(c)) e.push(`${path}.codex: unknown codex entry '${c}'`); }
    if (x.rival && !rivalIds.has(x.rival.id)) e.push(`${path}.rival: unknown rival '${x.rival.id}'`);
    if (x.patron !== undefined) { if (!campaign) e.push(`${path}.patron: only campaign effects may set the patron`); patron(`${path}.patron`, x.patron); }
    if (x.ending !== undefined) { if (!campaign) e.push(`${path}.ending: only campaign effects may set the ending`); endingsSet.add(x.ending); }
  };
  const chainLike = (label: string, ch: { requires?: Requires; steps: ChainStep[] }) => {
    req(`${label}.requires`, ch.requires);
    for (const s of ch.steps) s.choices.forEach((c, i) => {
      req(`${label}.steps[${s.id}].choices[${i}].requires`, c.requires);
      c.outcomes.forEach((o, j) => fx(`${label}.steps[${s.id}].choices[${i}].outcomes[${j}].effects`, o.effects, false));
    });
  };
  for (const c of pack.chains) chainLike(`chains[${c.id}]`, c);
  for (const t of pack.chainTemplates) chainLike(`chainTemplates[${t.id}]`, t);

  for (const c of pack.characters) faction(`characters[${c.id}].faction`, c.faction);
  for (const r of pack.rivals) {
    const p = `rivals[${r.id}]`;
    faction(`${p}.faction`, r.faction);
    if (!hullIds.has(r.ship)) e.push(`${p}.ship: unknown hull '${r.ship}'`);
    for (const m of r.mods ?? []) if (!moduleIds.has(m)) e.push(`${p}.mods: unknown module '${m}'`);
    for (const f of r.patrols) faction(`${p}.patrols`, f);
    if (!r.patrols.length) e.push(`${p}.patrols: needs at least one faction (where they can be met)`);
  }

  // campaign
  const dialogue = (path: string, d: { start: string; nodes: DialogueNode[] }) => {
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    if (!byId.has(d.start)) e.push(`${path}.start: unknown node '${d.start}'`);
    for (const n of d.nodes) {
      const np = `${path}.nodes[${n.id}]`;
      if (n.speaker !== 'narrator' && !charIds.has(n.speaker)) e.push(`${np}.speaker: unknown character '${n.speaker}'`);
      if (!n.choices.length) e.push(`${np}: no choices (a node needs at least one way on or out)`);
      else if (n.choices.every(c => c.requires)) e.push(`${np}: every choice has requires; add an unconditional choice so the conversation cannot stall`);
      n.choices.forEach((c, i) => {
        if (c.next !== undefined && !byId.has(c.next)) e.push(`${np}.choices[${i}].next: unknown node '${c.next}'`);
        req(`${np}.choices[${i}].requires`, c.requires); fx(`${np}.choices[${i}].effects`, c.effects, true);
      });
    }
    const reach = new Set<string>(); const stack = byId.has(d.start) ? [d.start] : [];
    while (stack.length) { const id = stack.pop()!; if (reach.has(id)) continue; reach.add(id); for (const c of byId.get(id)!.choices) if (c.next && byId.has(c.next)) stack.push(c.next); }
    for (const n of d.nodes) if (!reach.has(n.id)) e.push(`${path}: orphan node '${n.id}' is unreachable from start '${d.start}'`);
    // Every reachable node must be able to reach an ending choice (no `next`), else the talk loops forever.
    const ends = new Set(d.nodes.filter(n => n.choices.some(c => !c.next)).map(n => n.id));
    for (let grew = true; grew;) { grew = false; for (const n of d.nodes) if (!ends.has(n.id) && n.choices.some(c => c.next && ends.has(c.next))) { ends.add(n.id); grew = true; } }
    for (const id of reach) if (!ends.has(id)) e.push(`${path}.nodes[${id}]: dead end, no path from here ends the conversation`);
  };
  const sysRef = (path: string, r: { rule: string; faction?: string }) => {
    if (r.faction !== undefined) faction(`${path}.faction`, r.faction);
    else if (r.rule === 'faction') e.push(`${path}.faction: required when rule is 'faction'`);
  };
  for (const m of pack.campaign) {
    const p = `campaign[${m.id}]`;
    if (!charIds.has(m.giver)) e.push(`${p}.giver: unknown character '${m.giver}'`);
    req(`${p}.requires`, m.requires); fx(`${p}.onComplete`, m.onComplete, true);
    for (const f of Object.keys(m.reward.rep ?? {})) faction(`${p}.reward.rep`, f);
    const ids = new Set<string>();
    for (const n of [...m.brief.nodes, ...m.debrief.nodes]) { if (ids.has(n.id)) e.push(`${p}: duplicate node id '${n.id}' (node ids are unique across the mission)`); ids.add(n.id); }
    dialogue(`${p}.brief`, m.brief); dialogue(`${p}.debrief`, m.debrief);
    const o = m.objective;
    if (o.kind === 'deliver' && !commodityIds.has(o.cargo)) e.push(`${p}.objective.cargo: unknown commodity '${o.cargo}'`);
    if ((o.kind === 'bounty' || o.kind === 'board') && !hullIds.has(o.ship)) e.push(`${p}.objective.ship: unknown hull '${o.ship}'`);
    if (o.kind === 'expedition' && o.chain !== undefined && !chainIds.has(o.chain)) e.push(`${p}.objective.chain: unknown chain '${o.chain}'`);
    if ('sys' in o) sysRef(`${p}.objective.sys`, o.sys);
    if ('to' in o) sysRef(`${p}.objective.to`, o.to);
  }
  if (pack.campaign.length) {
    const acts = [...new Set(pack.campaign.map(m => m.act))].sort();
    acts.forEach((a, i) => { if (a !== i + 1) e.push(`campaign: acts must run 1..${acts.length} with no gap, found ${acts.join(',')}`); });
    for (const a of acts) {
      const orders = [...new Set(pack.campaign.filter(m => m.act === a).map(m => m.order))].sort((x, y) => x - y);
      if (orders.some((o, i) => o !== i + 1)) e.push(`campaign: act ${a} orders must run 1..${orders.length} with no gap, found ${orders.join(',')}`);
    }
    for (const end of ENDINGS) if (!endingsSet.has(end)) e.push(`campaign: no effect sets ending '${end}' (all three endings must be reachable)`);
  }

  for (const [fl, path] of flagReads) if (!flagSets.has(fl)) e.push(`${path}.flags: flag '${fl}' is required but no effect ever sets it`);

  for (const c of pack.codex) {
    const p = `codex[${c.id}].unlock`; const { by, key } = c.unlock;
    if ((by === 'scan' || by === 'faction' || by === 'visit') && !key) e.push(`${p}.key: required for '${by}'`);
    if (key && (by === 'faction' || by === 'relic')) faction(`${p}.key`, key);
    if (key && by === 'visit' && !factionIds.has(key) && !/^sys:\d+$/.test(key) && key !== 'gate' && key !== 'frontier' && !commodityIds.has(key) && !makerIds.has(key)) e.push(`${p}.key: '${key}' is not a faction, sys:<id>, gate, frontier, commodity or maker`);
    if (by === 'find' && (!key || !FIND_KEYS.has(key))) e.push(`${p}.key: 'find' needs an anomaly contact id or 'void-storm', got '${key ?? ''}'`);
    if (by === 'research' && (!key || (pack.jobs && !pack.jobs.recipes.some((r: { id: string; kind: string }) => r.id === key && r.kind === 'research')))) e.push(`${p}.key: 'research' needs a research recipe id, got '${key ?? ''}'`);
    if (by === 'campaign' && !codexUnlocked.has(c.id)) e.push(`orphan: codex '${c.id}' unlocks by campaign but no effect unlocks it`);
  }

  // ISL-27: every anomaly type, and the void storm, has a codex entry that unlocks when it is found
  if (pack.codex.length) for (const k of FIND_KEYS) if (!pack.codex.some(c => c.unlock.by === 'find' && c.unlock.key === k)) e.push(`codex: no entry unlocks on finding '${k}' (every anomaly type and the void storm need one)`);

  for (const t of pack.chainTemplates) {
    const p = `chainTemplates[${t.id}]`;
    for (const [k, v] of Object.entries(t.pools)) if (!v.length) e.push(`${p}.pools.${k}: empty pool`);
    const texts = [t.title, ...t.steps.flatMap(s => [s.title, s.text, ...s.choices.flatMap(c => [c.label, c.needLabel ?? '', ...c.outcomes.map(o => o.text)])])];
    const missing = new Set<string>();
    for (const x of texts) for (const m of x.matchAll(POOL_SLOT)) if (!(m[1] in t.pools)) missing.add(m[1]);
    for (const k of missing) e.push(`${p}: text uses {${k}} but there is no pool '${k}'`);
  }
}

/** Addendum A1 content minimums. Pass the pack and it returns one error per missed target (empty = all met). */
export const CONTENT_TARGETS = { hulls: 120, modules: 300, weapons: 150, factions: 24 } as const;
export function checkTargets(pack: ContentPack): string[] {
  const e: string[] = [];
  const nonWeaponModules = pack.modules.filter(m => !m.w && !m.weaponId);
  const major = pack.factions.filter(f => !f.minor);
  const need = (what: string, have: number, min: number) => { if (have < min) e.push(`targets: ${what} ${have} < ${min}`); };
  need('hulls', pack.hulls.length, CONTENT_TARGETS.hulls);
  need('non-weapon modules', nonWeaponModules.length, CONTENT_TARGETS.modules);
  need('weapons', pack.weapons.length, CONTENT_TARGETS.weapons);
  need('major factions', major.length, CONTENT_TARGETS.factions);
  for (const c of SIZE_CLASSES) need(`hulls in size class ${c}`, pack.hulls.filter(h => h.sizeClass === c).length, 1);
  return e;
}
