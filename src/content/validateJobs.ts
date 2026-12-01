// Content validation for the industry jobs tables (ISL-66, Addendum D3). Called from validatePack when a pack carries `jobs`.
import { JOB_KINDS, STATION_BAYS, type JobsContent } from './jobs';
import { BASE_MODULE } from './data/bases';
import { CREW_ROLES } from './data/crew';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const DOC = /^docs\/research\/[A-Za-z0-9._-]+\.md$/;
const WILD = '*';

/** Appends errors for `v` (the pack's `jobs` field). `commodityIds` and `codexIds` are the pack's; `fileExists` / `readDoc` enable the research-document checks. */
export function validateJobs(v: unknown, commodityIds: Set<string>, codexIds: Set<string>, e: string[], fileExists?: (p: string) => boolean, readDoc?: (p: string) => string | undefined): void {
  if (!isObj(v) || !Array.isArray(v.recipes) || !Array.isArray(v.items)) { e.push('jobs: expected { recipes, items }'); return; }
  const { recipes, items } = v as unknown as JobsContent;
  const itemIds = new Set<string>(), recipeIds = new Set<string>();
  const checkRef = (p: string, r: { analogue?: string; researchDoc?: string } | undefined, id: string) => {
    if (!r || !r.analogue) { e.push(`${p}.ref: needs an analogue (research note, A5)`); return; }
    if (!r.researchDoc || !DOC.test(r.researchDoc)) { e.push(`${p}.ref.researchDoc: must be docs/research/<name>.md`); return; }
    if (fileExists && !fileExists(r.researchDoc)) e.push(`${p}.ref.researchDoc: file '${r.researchDoc}' does not exist`);
    else if (readDoc && !(readDoc(r.researchDoc) ?? '').includes('`' + id + '`')) e.push(`${p}.ref: ${r.researchDoc} has no entry naming \`${id}\``);
  };
  for (const i of items) {
    const p = `jobs.items[${i.id}]`;
    if (!i.id || itemIds.has(i.id)) e.push(`${p}: missing or duplicate id`); itemIds.add(i.id);
    if (!i.name || !i.desc) e.push(`${p}: needs a name and a description`);
    if (!(i.value > 0)) e.push(`${p}: value must be positive`);
    if (!['repair', 'outpost', 'station', 'stock'].includes(i.use)) e.push(`${p}: unknown use '${i.use}'`);
    checkRef(p, i.ref, i.id);
  }
  for (const r of recipes) { if (recipeIds.has(r.id)) e.push(`jobs.recipes: duplicate id '${r.id}'`); recipeIds.add(r.id); }
  const unlocked = new Set<string>();
  for (const r of recipes) {
    const p = `jobs.recipes[${r.id}]`;
    if (!r.id || !r.name || !r.desc) e.push(`${p}: needs an id, a name and a description`);
    if (!JOB_KINDS.includes(r.kind)) e.push(`${p}: unknown kind '${r.kind}'`);
    if (!['ship', 'station', 'both'].includes(r.where)) e.push(`${p}: where must be ship, station or both`);
    if (!(r.ms >= 60_000)) e.push(`${p}: a job takes at least a real minute`);
    if (!(Number.isInteger(r.power) && r.power >= 0 && r.power <= 10)) e.push(`${p}: power must be an integer 0..10`);
    if (r.role && !CREW_ROLES.includes(r.role)) e.push(`${p}: unknown crew role '${r.role}'`);
    if (!r.note || r.note.length < 40) e.push(`${p}: needs a research note (at least a sentence)`);
    checkRef(p, r.ref, r.id);
    if (r.pick && !['crew', 'commodity'].includes(r.pick)) e.push(`${p}: unknown pick '${r.pick}'`);
    if (r.kind === 'train' && r.pick !== 'crew') e.push(`${p}: a training recipe picks a crew member`);
    if (r.pick === 'commodity' && !r.in.cargo?.[WILD]) e.push(`${p}: a commodity pick needs in.cargo['*']`);
    if (r.relay !== true && (r.kind === 'comms' || r.kind === 'trade')) e.push(`${p}: communications and trade jobs need a relay`);
    for (const k of Object.keys(r.in.cargo ?? {})) { if (k !== WILD && !commodityIds.has(k)) e.push(`${p}.in.cargo: unknown commodity '${k}'`); if (!(r.in.cargo![k] > 0)) e.push(`${p}.in.cargo.${k}: quantity must be positive`); }
    for (const k of Object.keys(r.out.cargo ?? {})) { if (!commodityIds.has(k)) e.push(`${p}.out.cargo: unknown commodity '${k}'`); if (!(r.out.cargo![k] > 0)) e.push(`${p}.out.cargo.${k}: quantity must be positive`); }
    for (const k of [...Object.keys(r.in.items ?? {}), ...Object.keys(r.out.items ?? {})]) if (!itemIds.has(k)) e.push(`${p}: unknown item '${k}'`);
    for (const k of r.out.unlocks ?? []) { if (!recipeIds.has(k)) e.push(`${p}.out.unlocks: unknown recipe '${k}'`); else unlocked.add(k); }
    for (const k of r.out.codex ?? []) if (codexIds.size && !codexIds.has(k)) e.push(`${p}.out.codex: unknown codex entry '${k}'`);
    for (const k of r.needs?.codexAny ?? []) if (codexIds.size && !codexIds.has(k)) e.push(`${p}.needs.codexAny: unknown codex entry '${k}'`);
    if (r.kind === 'research' && !r.out.codex?.length) e.push(`${p}: a research job unlocks a codex entry`);
    if (r.kind === 'train' && !(r.out.xp! > 0)) e.push(`${p}: a training job gives xp`);
    if (r.kind === 'maintain' && !(r.out.repair! > 0 && r.out.repair! <= 1)) e.push(`${p}: a maintenance job restores a hull fraction in (0, 1]`);
    if (r.kind === 'comms' && !(r.in.data! > 0 && r.out.credits! > 0)) e.push(`${p}: an uplink trades data for credits`);
    if (r.kind === 'comms' && r.out.credits! < r.in.data!) e.push(`${p}: an uplink must not pay less than the data is worth`);
    if (r.kind === 'research' && !(r.in.data! > 0)) e.push(`${p}: research consumes survey data`);
    if (r.kind === 'research' && r.out.data! < r.in.data!) e.push(`${p}: analysis must not make the data worth less`);
    if (r.where !== 'ship' && r.kind !== 'trade' && r.kind !== 'train' && !Object.values(STATION_BAYS).some(k => k!.includes(r.kind))) e.push(`${p}: no station module offers '${r.kind}' bays`);
  }
  for (const r of recipes) if (r.locked && !unlocked.has(r.id)) e.push(`jobs.recipes[${r.id}]: locked but no research unlocks it`);
  for (const k of Object.keys(STATION_BAYS)) if (!BASE_MODULE[k]) e.push(`jobs.bays: unknown station module '${k}'`);
  for (const i of items) if (!recipes.some(r => r.out.items?.[i.id])) e.push(`jobs.items[${i.id}]: no recipe makes it`);
}
