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

import { SLOTS, QUALITY_TIERS, SIZE_CLASSES, SIZE_CLASS_HULL, STAT_KEYS, WEAPON_FAMILIES, HARDPOINT_SIZES, ENGAGEMENT_CLASSES, ARMOUR_MATERIALS, FUZE_KINDS, WARHEAD_KINDS, SEEKER_KINDS } from './schema';
import type { ContentPack } from './schema';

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
  chain: obj({
    id: str, title: str, where: oneOf(['ruins', 'wild', 'derelict', 'any']), start: str,
    steps: arr(obj({ id: str, title: str, text: str, choices: arr(obj({ ...CHOICE_FIELDS, outcomes: arr(obj({ ...OUTCOME_FIELDS, next: opt(str) })) })) })),
  }),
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
  if (!isObj(input.economies)) { e.push('economies: expected object'); schemaOk = false; }
  else for (const k of Object.keys(input.economies)) SCHEMA.economy(input.economies[k], `economies.${k}`, e);
  if (!schemaOk || e.length) return { ok: false, errors: e }; // cross-checks assume well-formed records

  const pack = input as unknown as ContentPack;

  // 2. unique ids -------------------------------------------------------
  for (const t of TABLES) {
    const seen = new Set<string>();
    for (const r of pack[t] as { id: string }[]) { if (seen.has(r.id)) e.push(`${t}: duplicate id '${r.id}'`); seen.add(r.id); }
  }
  const ids = (rows: { id: string }[]) => new Set(rows.map(r => r.id));
  const factionIds = ids(pack.factions), commodityIds = ids(pack.commodities);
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
  for (const ch of pack.chains) {
    const stepIds = new Set<string>();
    for (const s of ch.steps) { if (stepIds.has(s.id)) e.push(`chains[${ch.id}]: duplicate step id '${s.id}'`); stepIds.add(s.id); }
    if (!stepIds.has(ch.start)) e.push(`chains[${ch.id}].start: unknown step '${ch.start}'`);
    for (const s of ch.steps) {
      if (s.choices.length === 0) e.push(`chains[${ch.id}].steps[${s.id}]: no choices`);
      s.choices.forEach((c, i) => checkOutcomes(`chains[${ch.id}].steps[${s.id}].choices[${i}]`, c.outcomes, stepIds));
    }
    // orphan steps: unreachable from start
    const byId = new Map(ch.steps.map(s => [s.id, s]));
    const reach = new Set<string>(); const stack = stepIds.has(ch.start) ? [ch.start] : [];
    while (stack.length) {
      const id = stack.pop()!; if (reach.has(id)) continue; reach.add(id);
      for (const c of byId.get(id)!.choices) for (const o of c.outcomes) if (o.next && byId.has(o.next)) stack.push(o.next);
    }
    for (const s of ch.steps) if (!reach.has(s.id)) e.push(`chains[${ch.id}]: orphan step '${s.id}' is unreachable from start '${ch.start}'`);
  }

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

  return { ok: e.length === 0, errors: e };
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
