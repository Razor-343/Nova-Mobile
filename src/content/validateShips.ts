// Validation for the ISL-146 ship data (addendum E9): the class table and the hull -> class map, the design languages, and the
// generated manufacturers. Pure, like validate.ts; called from validatePack when a pack carries the optional tables, and directly
// by tests for the generated makers (which are not pack records: they are derived from the seed).
import { SHIP_CLASS_IDS, SIZE_CLASSES, SIZE_CLASS_HULL, HULL_PRIMITIVES, SYMMETRIES, SILHOUETTES, ENGINE_LAYOUTS, RADIATOR_LAYOUTS, WING_RULES, FIN_RULES, WINDOW_PATTERNS, PANEL_PATTERNS, NOSE_KINDS, HAB_RULES, DECAL_RULES, DECK_RULES, MK_TIERS } from './schema';

/** The ranged parameters every language carries. */
export const RANGE_KEYS = ['beam', 'depth', 'taper', 'tailTaper', 'fwdAt', 'wingSpan', 'wingSweep', 'radSpan', 'nozzleR', 'greeble'] as const;
import type { ContentPack, DesignLanguage, ShipClassDef } from './schema';
import type { ShipMaker } from './shipMakers';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const band = (v: unknown, p: string, e: string[], min = -Infinity) => {
  if (!Array.isArray(v) || v.length !== 2 || !fin(v[0]) || !fin(v[1])) { e.push(`${p}: expected [min, max] numbers`); return; }
  if (v[0] > v[1]) e.push(`${p}: min ${v[0]} > max ${v[1]}`);
  if (v[0] < min) e.push(`${p}: min ${v[0]} < ${min}`);
};
const enumList = (opts: readonly string[], v: unknown, p: string, e: string[]) => {
  if (!Array.isArray(v) || !v.length) { e.push(`${p}: expected non-empty array`); return; }
  for (const x of v) if (!opts.includes(x)) e.push(`${p}: unknown value ${JSON.stringify(x)} (expected ${opts.join('|')})`);
};
const text = (v: unknown, p: string, e: string[]) => { if (typeof v !== 'string' || !v) e.push(`${p}: expected non-empty string`); };

/** Classes: well-formed real bands, size-class bands inside 1..6, every hull mapped to a class whose band and roles admit it. */
export function validateShipClasses(pack: ContentPack, e: string[], fileExists?: (p: string) => boolean, readDoc?: (p: string) => string | undefined): void {
  const classes = pack.shipClasses ?? [], map = pack.hullClasses ?? {};
  const ids = new Set<string>();
  for (const c of classes as unknown[]) {
    if (!isObj(c)) { e.push('shipClasses: expected object'); continue; }
    const p = `shipClasses[${c.id}]`;
    if (!SHIP_CLASS_IDS.includes(c.id as never)) e.push(`${p}.id: unknown class id`);
    if (ids.has(String(c.id))) e.push(`${p}: duplicate id`); ids.add(String(c.id));
    text(c.name, `${p}.name`, e); text(c.armament, `${p}.armament`, e); text(c.drive, `${p}.drive`, e); text(c.cargo, `${p}.cargo`, e);
    if (!['warship', 'hauler', 'industrial'].includes(c.group as string)) e.push(`${p}.group: expected warship|hauler|industrial`);
    band(c.lengthM, `${p}.lengthM`, e, 1); band(c.massT, `${p}.massT`, e, 0.1); band(c.crew, `${p}.crew`, e, 0); band(c.cargoT, `${p}.cargoT`, e, 0);
    band(c.sizeClasses, `${p}.sizeClasses`, e, 1);
    if (Array.isArray(c.sizeClasses)) for (const s of c.sizeClasses) if (!SIZE_CLASSES.includes(s as never)) e.push(`${p}.sizeClasses: ${s} is not a size class`);
    enumList(['civ', 'trade', 'mine', 'war', 'explore'], c.roles, `${p}.roles`, e);
    const ref = c.ref;
    if (!isObj(ref) || typeof ref.analogue !== 'string' || typeof ref.researchDoc !== 'string') e.push(`${p}.ref: required { analogue, researchDoc }`);
    else {
      if (!/^docs\/research\/[A-Za-z0-9._-]+\.md$/.test(ref.researchDoc)) e.push(`${p}.ref.researchDoc: must be docs/research/<name>.md`);
      else if (fileExists && !fileExists(ref.researchDoc)) e.push(`${p}.ref.researchDoc: file '${ref.researchDoc}' does not exist`);
      else if (readDoc && !(readDoc(ref.researchDoc) ?? '').includes('`' + c.id + '`')) e.push(`${p}.ref: ${ref.researchDoc} has no entry naming \`${c.id}\``);
    }
  }
  if (classes.length) for (const id of SHIP_CLASS_IDS) if (!ids.has(id)) e.push(`shipClasses: class '${id}' is missing`);
  const byId = new Map(classes.map(c => [c.id, c]));
  const hulls = new Map(pack.hulls.map(h => [h.id, h]));
  for (const [hid, cid] of Object.entries(map)) {
    if (!hulls.has(hid)) e.push(`hullClasses.${hid}: unknown hull`);
    if (!byId.has(cid)) e.push(`hullClasses.${hid}: unknown class '${cid}'`);
  }
  if (!classes.length) return;
  for (const h of pack.hulls) {
    if (h.variantOf) continue;
    const cid = map[h.id]; if (!cid) { e.push(`hullClasses: hull '${h.id}' has no class`); continue; }
    const c = byId.get(cid); if (!c) continue;
    if (h.sizeClass < c.sizeClasses[0] || h.sizeClass > c.sizeClasses[1]) e.push(`hullClasses.${h.id}: size class ${h.sizeClass} outside ${cid}'s band ${c.sizeClasses[0]}-${c.sizeClasses[1]}`);
    if (!c.roles.includes(h.role)) e.push(`hullClasses.${h.id}: role '${h.role}' is not one ${cid} is made of (${c.roles.join('|')})`);
  }
  // the hull-point band a class covers must be real: its size classes exist in SIZE_CLASS_HULL
  for (const c of classes) for (const s of c.sizeClasses) if (!SIZE_CLASS_HULL[s]) e.push(`shipClasses[${c.id}].sizeClasses: ${s} has no hull-point band`);
}

/** Design languages: closed enumerations, non-empty option lists and sane ranges, unique ids, and about 30 of them. */
export function validateDesignLanguages(langs: readonly DesignLanguage[], e: string[]): void {
  const ids = new Set<string>();
  for (const l of langs as unknown[]) {
    if (!isObj(l)) { e.push('designLanguages: expected object'); continue; }
    const p = `designLanguages[${l.id}]`;
    if (typeof l.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(l.id)) e.push(`${p}.id: expected a kebab-case id`);
    if (ids.has(String(l.id))) e.push(`${p}: duplicate id`); ids.add(String(l.id));
    text(l.name, `${p}.name`, e); text(l.summary, `${p}.summary`, e);
    enumList(HULL_PRIMITIVES, l.primitives, `${p}.primitives`, e); enumList(SYMMETRIES, l.symmetry, `${p}.symmetry`, e);
    if (!SILHOUETTES.includes(l.silhouette as never)) e.push(`${p}.silhouette: unknown value ${JSON.stringify(l.silhouette)}`);
    if (!['angular', 'round', 'ragged'].includes(l.cross as string)) e.push(`${p}.cross: expected angular|round|ragged`);
    enumList(NOSE_KINDS, l.nose, `${p}.nose`, e); enumList(HAB_RULES, l.hab, `${p}.hab`, e); enumList(WING_RULES, l.wings, `${p}.wings`, e); enumList(FIN_RULES, l.fins, `${p}.fins`, e);
    enumList(ENGINE_LAYOUTS, l.engines, `${p}.engines`, e); enumList(RADIATOR_LAYOUTS, l.radiators, `${p}.radiators`, e);
    enumList(WINDOW_PATTERNS, l.windows, `${p}.windows`, e); enumList(PANEL_PATTERNS, l.panels, `${p}.panels`, e); enumList(DECAL_RULES, l.decals, `${p}.decals`, e);
    if (l.decks !== undefined) enumList(DECK_RULES, l.decks, `${p}.decks`, e);
    const r = l.ranges;
    if (!isObj(r)) { e.push(`${p}.ranges: expected object`); continue; }
    for (const k of RANGE_KEYS) band(r[k], `${p}.ranges.${k}`, e, 0);
    band(r.radiators, `${p}.ranges.radiators`, e, 0);
    if (Array.isArray(r.radiators) && r.radiators.some(x => !Number.isInteger(x))) e.push(`${p}.ranges.radiators: expected integers`);
    if (Array.isArray(r.fwdAt) && fin(r.fwdAt[1]) && r.fwdAt[1] > 0.5) e.push(`${p}.ranges.fwdAt: forward section past the nose (${r.fwdAt[1]} > 0.5)`);
    if (Array.isArray(r.beam) && fin(r.beam[0]) && r.beam[0] < 0.3) e.push(`${p}.ranges.beam: ${r.beam[0]} would make a paper-thin hull`);
  }
  if (langs.length && (langs.length < 25 || langs.length > 40)) e.push(`designLanguages: expected about 30 languages, got ${langs.length}`);
}

/** Generated manufacturers: unique ids and names, a known language, real faction ties, classes that exist, a tech tier, lore and a home. */
export function validateShipMakers(makers: readonly ShipMaker[], pack: ContentPack, languages: readonly DesignLanguage[]): string[] {
  const e: string[] = [];
  const langIds = new Set(languages.map(l => l.id)), factionIds = new Set(pack.factions.map(f => f.id)), classIds = new Set((pack.shipClasses ?? []).map(c => c.id));
  const ids = new Set<string>(), names = new Set<string>();
  for (const m of makers) {
    const p = `makers[${m.id}]`;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(m.id)) e.push(`${p}.id: expected a slug without '~'`);
    if (ids.has(m.id)) e.push(`${p}: duplicate id`); ids.add(m.id);
    if (names.has(m.name)) e.push(`${p}: duplicate name '${m.name}'`); names.add(m.name);
    text(m.name, `${p}.name`, e); text(m.short, `${p}.short`, e); text(m.lore, `${p}.lore`, e); text(m.homeName, `${p}.homeName`, e);
    if (!langIds.has(m.language)) e.push(`${p}.language: unknown language '${m.language}'`);
    if (!MK_TIERS.includes(m.tech)) e.push(`${p}.tech: expected 1..5`);
    if (!isObj(m.home) || !fin(m.home.u) || !fin(m.home.v) || m.home.u < 0 || m.home.u > 1 || m.home.v < 0 || m.home.v > 1) e.push(`${p}.home: expected { u, v } in 0..1`);
    for (const f of m.factions) if (!factionIds.has(f)) e.push(`${p}.factions: unknown faction '${f}'`);
    if (m.factions.length > 2) e.push(`${p}.factions: at most 2 ties`);
    if (!m.classes.length) e.push(`${p}.classes: builds nothing`);
    for (const c of m.classes) if (!classIds.has(c)) e.push(`${p}.classes: unknown class '${c}'`);
    const lang = languages.find(l => l.id === m.language);
    if (lang) {
      const pr = m.params;
      if (!lang.primitives.includes(pr.primitive)) e.push(`${p}.params.primitive: '${pr.primitive}' is not in its language`);
      if (!lang.engines.includes(pr.engines)) e.push(`${p}.params.engines: '${pr.engines}' is not in its language`);
      if (!lang.symmetry.includes(pr.symmetry)) e.push(`${p}.params.symmetry: '${pr.symmetry}' is not in its language`);
      if (!(lang.decks ?? DECK_RULES).includes(pr.deck)) e.push(`${p}.params.deck: '${pr.deck}' is not in its language`);
      for (const k of RANGE_KEYS) {
        const [lo, hi] = lang.ranges[k]; if (pr[k] < lo - 1e-9 || pr[k] > hi + 1e-9) e.push(`${p}.params.${k}: ${pr[k]} outside the language range ${lo}-${hi}`);
      }
    }
  }
  return e;
}

/** The ShipClassDef fields a UI may print, for the gallery and the shipyard card. */
export const CLASS_FACTS = (c: ShipClassDef) => `${c.lengthM[0]}-${c.lengthM[1]} m, ${c.massT[0]}-${c.massT[1]} t, crew ${c.crew[0]}-${c.crew[1]}`;
