// ISL-148 AC1: every commodity, module slot and ship class has a real volume with a research note, and the validator enforces it.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateVolumes, VOLUME_DOC } from '../../src/content/validateVolumes';
import { COMMODITIES, MODULES, SHIP } from '../../src/content/tables';
import { commodityM3, moduleM3, shipM3 } from '../../src/sim/game/volume';
import { JOB_ITEMS } from '../../src/content/jobs';
import { jobItemM3 } from '../../src/sim/game/volume';
import { JOB_ITEM_M3, STORAGE_RULES } from '../../src/content/data/volumes';

const root = resolve(__dirname, '../..');
const readDoc = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), 'utf8') : undefined);

describe('volume content', () => {
  it('the real tables validate against the research note', () => { expect(validateVolumes({ readDoc })).toEqual([]); });
  it('fails when the research note is missing or does not name a figure', () => {
    expect(validateVolumes({ readDoc: () => undefined })[0]).toMatch(/does not exist/);
    const doc = readDoc(VOLUME_DOC)!;
    expect(validateVolumes({ readDoc: () => doc.replace('`ferrous`', 'ferrous') }).some(m => /COMMODITY_DENSITY.ferrous: .* does not name `ferrous`/.test(m))).toBe(true);
    expect(validateVolumes({ readDoc: () => doc.replace('`class 4`', 'class 4') }).some(m => /SHIP_BERTH_M3.4/.test(m))).toBe(true);
  });
  it('every commodity, module and hull has a positive, finite volume', () => {
    for (const c of COMMODITIES) { const v = commodityM3(c.id); expect(v, c.id).toBeGreaterThan(0); expect(Number.isFinite(v)).toBe(true); }
    for (const m of MODULES) expect(moduleM3(m.id), m.id).toBeGreaterThanOrEqual(0.5);
    for (const s of Object.values(SHIP)) expect(shipM3(s.id), s.id).toBeGreaterThan(0);
  });
  it('every fabricated job item has a volume and a research note', () => {
    for (const i of JOB_ITEMS) { expect(JOB_ITEM_M3[i.id], i.id).toBeGreaterThan(0); expect(jobItemM3(i.id)).toBe(JOB_ITEM_M3[i.id]); }
    const doc = readDoc(VOLUME_DOC)!;
    expect(validateVolumes({ readDoc: () => doc.replace('`item repair-parts`', 'item repair-parts') }).some(m => /JOB_ITEM_M3.repair-parts/.test(m))).toBe(true);
  });
  it('volumes are physical: ore is denser than helium, bigger hulls take more room, a fighter fits the free storage', () => {
    expect(commodityM3('ferrous')).toBeLessThan(commodityM3('food')); expect(commodityM3('food')).toBeLessThan(commodityM3('helium'));
    expect(moduleM3('cargo3')).toBeGreaterThan(moduleM3('cargo1'));
    const classes = Object.values(SHIP).map(s => ({ c: s.sizeClass, v: shipM3(s.id) })); for (const a of classes) for (const b of classes) if (a.c < b.c) expect(a.v).toBeLessThan(b.v);
    const fighter = Object.values(SHIP).find(s => s.sizeClass === 1)!; expect(shipM3(fighter.id)).toBeLessThan(STORAGE_RULES.freeM3);
  });
});
