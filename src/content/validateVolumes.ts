// Content check for the volume and property tables (ISL-148, Addendum E7). Every commodity, module slot, family override, ship size
// class and property kind must have a positive figure AND be named in backticks in docs/research/storage-volumes.md.
import { COMMODITIES } from './data/commodities';
import { SLOTS, SIZE_CLASSES } from './schema';
import { COMMODITY_DENSITY, JOB_ITEM_M3, FAMILY_DENSITY, PROPERTY, PROPERTY_KINDS, SHIP_BERTH_M3, SLOT_DENSITY, STORAGE_RULES, ECON_FACTOR, SITE_KIND_FACTOR } from './data/volumes';
import { JOB_ITEMS } from './jobs';
import { ECON } from './data/commodities';

export const VOLUME_DOC = 'docs/research/storage-volumes.md';
export interface VolumeCheckOpts { readDoc: (path: string) => string | undefined }

export function validateVolumes(opts: VolumeCheckOpts): string[] {
  const e: string[] = [], doc = opts.readDoc(VOLUME_DOC);
  if (doc === undefined) return [`${VOLUME_DOC} does not exist`];
  const named = (what: string, key: string) => { if (!doc.includes('`' + key + '`')) e.push(`${what}: ${VOLUME_DOC} does not name \`${key}\``); };
  const positive = (what: string, n: unknown) => { if (!(typeof n === 'number' && n > 0 && Number.isFinite(n))) e.push(`${what}: must be a positive number`); };
  for (const c of COMMODITIES) { positive(`COMMODITY_DENSITY.${c.id}`, COMMODITY_DENSITY[c.id]); named(`COMMODITY_DENSITY.${c.id}`, c.id); }
  for (const k of Object.keys(COMMODITY_DENSITY)) if (!COMMODITIES.some(c => c.id === k)) e.push(`COMMODITY_DENSITY.${k}: no such commodity`);
  for (const i of JOB_ITEMS) { positive(`JOB_ITEM_M3.${i.id}`, JOB_ITEM_M3[i.id]); named(`JOB_ITEM_M3.${i.id}`, `item ${i.id}`); }
  for (const k of Object.keys(JOB_ITEM_M3)) if (!JOB_ITEMS.some(i => i.id === k)) e.push(`JOB_ITEM_M3.${k}: no such job item`);
  for (const s of SLOTS) { positive(`SLOT_DENSITY.${s}`, SLOT_DENSITY[s]); named(`SLOT_DENSITY.${s}`, `slot ${s}`); }
  for (const f of Object.keys(FAMILY_DENSITY)) { positive(`FAMILY_DENSITY.${f}`, FAMILY_DENSITY[f]); named(`FAMILY_DENSITY.${f}`, `family ${f}`); }
  for (const c of SIZE_CLASSES) { positive(`SHIP_BERTH_M3.${c}`, SHIP_BERTH_M3[c]); named(`SHIP_BERTH_M3.${c}`, `class ${c}`); }
  for (const k of PROPERTY_KINDS) {
    const d = PROPERTY[k]; positive(`PROPERTY.${k}.m3`, d.m3); positive(`PROPERTY.${k}.perM3`, d.perM3); positive(`PROPERTY.${k}.maxPerSite`, d.maxPerSite); named(`PROPERTY.${k}`, k);
  }
  if (STORAGE_RULES.freeM3 !== 1000) e.push('STORAGE_RULES.freeM3: Addendum E15.6 sets the free storage at 1,000 m3');
  if (!(STORAGE_RULES.sellFraction > 0 && STORAGE_RULES.sellFraction < 1)) e.push('STORAGE_RULES.sellFraction: must be between 0 and 1 (a lot must not pay back more than it cost)');
  for (const k of Object.keys(ECON)) { positive(`ECON_FACTOR.${k}`, ECON_FACTOR[k]); named(`ECON_FACTOR.${k}`, `econ ${k}`); }
  for (const k of Object.keys(SITE_KIND_FACTOR)) { positive(`SITE_KIND_FACTOR.${k}`, SITE_KIND_FACTOR[k]); named(`SITE_KIND_FACTOR.${k}`, `site ${k}`); }
  return e;
}
